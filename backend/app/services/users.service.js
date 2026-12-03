const { read } = require("../config/environment");
const { ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const RbacService = require("./rbac.service");
const OutboxService = require("./outbox.service");
const ApiError = require("../api-error");
const { protectAdminAccount } = require("./admin-protection.service");
const { ACTIVATION_TTL_MS, activationEvents } = require('../utils/activation.util');

class UsersService {
  constructor(client) {
    this.client = client;
    const ResourceDeletionService = require("./resource-deletion.service");
    this.deletion = new ResourceDeletionService(client);
    this.User = client.db().collection("users");
    this.outbox = new OutboxService(client);
  }

  extractData(payload, options = {}) {
    const includeCreatedAt = options.includeCreatedAt !== false;
    const user = {
      name: payload.name,
      email: payload.email,
      password: payload.password,
      phone: payload.phone,
      avatar_url: payload.avatar_url,
      address: payload.address,
      role_id: payload.role_id,
      role: payload.role,
      status: payload.status,
      activation_token: payload.activation_token,
      activation_token_expires: payload.activation_token_expires,
      created_at: includeCreatedAt ? new Date() : undefined,
      updated_at: new Date(),
    };

    Object.keys(user).forEach(
      (key) => user[key] === undefined && delete user[key],
    );
    return user;
  }

  async create(payload) {
    const data = this.extractData(payload);
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");
    const expiresAt = new Date(Date.now() + ACTIVATION_TTL_MS);
    if (data.password) {
      const salt = await bcrypt.genSalt(10);
      data.password = await bcrypt.hash(data.password, salt);
    }
    const rbacService = new RbacService(this.client);
    await rbacService.ensureDefaults();
    const defaultRole = await rbacService.findRoleByCode("user");

    data.activation_token = tokenHash;
    data.activation_token_expires = expiresAt;
    data.status = "pending";
    data.role_id = defaultRole?._id;
    data.role = "user";
    data.phone = "";
    data.avatar_url = "";
    data.address = "";
    const session = this.client.startSession();
    let insertedId;
    try {
      await session.withTransaction(async () => {
        await this.deletion.withReferences(this.deletion.referencesFor("users", data), async () => {}, { session });
        const result = await this.User.insertOne(data, { session });
        insertedId = result.insertedId;
        const baseUrl = read("APP_URL");
        await this.outbox.enqueue(
          "mail.activation",
          {
            to: data.email,
            name: data.name,
            activationLink: `${baseUrl}/api/users/activate/${insertedId}?token=${rawToken}`,
          },
          { session, idempotencyKey: `activation:${insertedId}:${tokenHash}` },
        );
      });
    } finally {
      await session.endSession();
    }
    return { insertedId, rawToken };
  }

  async findByEmail(email) {
    return this.User.findOne({ email });
  }

  async resendActivation(email) {
    const session = this.client.startSession();
    try {
      await session.withTransaction(async () => {
        const user = await this.User.findOne({ email, status: 'pending' }, { session });
        if (!user) return;
        // Public signup creates only customers. Staff/Admin activation stays
        // within the existing administrator-controlled provisioning policy.
        const roleId = ObjectId.isValid(user.role_id) ? new ObjectId(user.role_id) : null;
        const role = await this.client.db().collection('roles').findOne(roleId ? { _id: roleId } : { code: user.role || 'user' }, { session });
        if (!role || role.code !== 'user' || role.status !== 'active' || (user.role && user.role !== 'user')) return;
        await this.User.updateOne({ _id: user._id }, { $inc: { referenceVersion: 1 } }, { session });
        const events = activationEvents(user._id), outbox = this.outbox.Outbox;
        if (await outbox.findOne({ ...events, $or: [{ status: 'processing' }, { lockedAt: { $exists: true } }] }, { session })) return;
        const now = new Date(), recent = await outbox.find({ ...events, createdAt: { $gte: new Date(+now - 3600000) } }, { session }).sort({ createdAt: -1 }).toArray();
        // Silent account throttling keeps the public response identical.
        if (recent.length >= 3 || (recent[0] && +now - +recent[0].createdAt < 60000)) return;
        const rawToken = crypto.randomBytes(32).toString('hex'), tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(+now + ACTIVATION_TTL_MS);
        await outbox.updateMany({ ...events, status: 'pending' }, {
          $set: { status: 'processed', processedAt: now, updatedAt: now, skipReason: 'activation_superseded' },
          $unset: { lockedAt: '', lastError: '' },
        }, { session });
        await this.User.updateOne({ _id: user._id, status: 'pending' }, {
          $set: { activation_token: tokenHash, activation_token_expires: expiresAt, updated_at: now },
        }, { session });
        await this.outbox.enqueue('mail.activation', {
          to: user.email, name: user.name,
          activationLink: `${read('APP_URL')}/api/users/activate/${user._id}?token=${rawToken}`,
        }, { session, idempotencyKey: `activation:${user._id}:${tokenHash}` });
      });
    } finally { await session.endSession(); }
  }

  async activateByUserIdAndToken(userId, rawToken) {
    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    const result = await this.User.findOneAndUpdate(
      {
        _id: ObjectId.isValid(userId) ? new ObjectId(userId) : null,
        activation_token: tokenHash,
        activation_token_expires: { $gt: new Date() },
        status: "pending",
      },
      {
        $set: { status: "active", updated_at: new Date() },
        $unset: { activation_token: "", activation_token_expires: "" },
      },
      { returnDocument: "after" },
    );

    if (!result) return null;

    return {
      userId: result._id,
      status: result.status,
    };
  }

  async setResetPasswordTokenByEmail(email, expiresMinutes = 15) {
    const user = await this.User.findOne({ email, status: "active" });
    if (!user) return null;

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");
    const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);

    const session = this.client.startSession();
    try {
      await session.withTransaction(async () => {
        const updated = await this.User.updateOne(
          { _id: user._id, status: "active" },
          {
            $set: {
              resetToken: tokenHash,
              resetTokenExpiresAt: expiresAt,
              updated_at: new Date(),
            },
          },
          { session },
        );
        if (updated.modifiedCount !== 1) {
          throw new Error("User changed while creating reset token");
        }

        const frontendBaseUrl =
          read("FRONTEND_BASE_URL");
        await this.outbox.enqueue(
          "mail.reset-password",
          {
            to: user.email,
            name: user.name,
            resetLink: `${frontendBaseUrl}/reset-password/${user._id}/${rawToken}`,
            expiresMinutes,
          },
          {
            session,
            idempotencyKey: `password-reset:${user._id}:${tokenHash}`,
          },
        );
      });
    } finally {
      await session.endSession();
    }

    return {
      userId: user._id,
      email: user.email,
      name: user.name,
      rawToken,
      expiresAt,
      expiresMinutes,
    };
  }

  async resetPasswordByToken(userId, rawToken, newPassword) {
    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);
    const result = await this.User.findOneAndUpdate(
      {
        _id: ObjectId.isValid(userId) ? new ObjectId(userId) : null,
        resetToken: tokenHash,
        resetTokenExpiresAt: { $gt: new Date() },
        status: "active",
      },
      {
        $set: {
          password: passwordHash,
          updated_at: new Date(),
        },
        $unset: {
          resetToken: "",
          resetTokenExpiresAt: "",
        },
      },
      { returnDocument: "after" },
    );
    if (!result) return null;

    return {
      userId: result._id,
    };
  }

  async findById(id) {
    return await this.User.findOne({
      _id: ObjectId.isValid(id) ? new ObjectId(id) : null,
    });
  }
  async findOne(filter) {
    return await this.User.findOne(filter);
  }

  async find(filter) {
    const cursor = await this.User.find(filter);
    return await cursor.toArray();
  }

  async findAll() {
    return await this.find({});
  }

  async customerExportRows() {
    const rows = await this.User.aggregate([
      { $project: { name: 1, email: 1, phone: 1, address: 1, city: 1, role: 1, role_id: 1 } },
      { $lookup: {
        from: "addresses", let: { userId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$user_id", "$$userId"] } } },
          { $sort: { is_default: -1, created_at: -1, _id: -1 } },
          { $limit: 1 },
          { $project: { _id: 0, phone: 1, address_line: 1, city: 1 } },
        ],
        as: "shippingAddresses",
      } },
    ]).toArray();
    const rbac = new RbacService(this.client);
    const text = value => typeof value === "string" ? value.trim() : "";
    const customers = await Promise.all(rows.map(async row => {
      // Resolve the same effective role as the account list, including role_id.
      const role = await rbac.resolveRoleForUser(row);
      if (role?.code !== "user") return null;
      const shipping = row.shippingAddresses[0] || {};
      const profileAddress = text(row.address);
      const line = profileAddress || text(shipping.address_line);
      const city = profileAddress ? text(row.city) : text(shipping.city) || text(row.city);
      const address = line && city && !line.toLocaleLowerCase('vi').endsWith(city.toLocaleLowerCase('vi'))
        ? `${line}, ${city}` : line || city;
      return { _id: row._id, name: row.name || "", email: row.email || "", phone: text(row.phone) || text(shipping.phone), address };
    }));
    return customers.filter(Boolean);
  }

  async update(id, payload, options = {}) {
    const update = this.extractData(payload, { includeCreatedAt: false });
    if (update.role_id !== undefined || update.role !== undefined) {
      throw new ApiError(400, "Thay đổi vai trò phải thực hiện qua API phân quyền.");
    }

    if (update.password) {
      const salt = await bcrypt.genSalt(10);
      update.password = await bcrypt.hash(update.password, salt);
    }
    const filter = {
      _id: ObjectId.isValid(id) ? new ObjectId(id) : null,
    };
    const result = await this.deletion.withReferences(
      this.deletion.referencesFor("users", update),
      async (session) => {
        const target = await this.User.findOne(filter, { session });
        if (!target) return null;
        await protectAdminAccount(this.client.db(), session, options.actorId, target, {
          action: "user:update", status: update.status, fields: Object.keys(payload),
        });
        return this.User.findOneAndUpdate(filter, { $set: update }, { returnDocument: "after", session });
      },
    );
    return result;
  }

  async delete(id, options = {}) {
    const result = await this.deletion.remove("users", id, options);
    if (result) require('../utils/socket.util').disconnectUserSessions(id);
    return result;
  }
}

module.exports = UsersService;
