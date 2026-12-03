const { encryptOutboxPayload } = require("../utils/outbox-crypto.util");

class OutboxService {
  constructor(client) {
    this.client = client;
    this.Outbox = client.db().collection("outbox_events");
  }

  async enqueue(type, payload, options = {}) {
    const idempotencyKey = String(options.idempotencyKey || "").trim();
    if (!idempotencyKey) {
      throw new Error("Outbox idempotencyKey is required");
    }
    const now = new Date();
    const { userReferences } = require('../utils/user-reference.util');
    const authId = require('../utils/activation.util').authenticationUserId({ type, idempotencyKey });
    const references = userReferences(payload).map(id => ({ collection: 'users', id }));
    if (authId) references.push({ collection: 'users', id: authId });
    const write = async session => {
    await this.Outbox.updateOne(
      { idempotencyKey },
      {
        $setOnInsert: {
          type,
          payload: encryptOutboxPayload(payload),
          idempotencyKey,
          status: "pending",
          attempts: 0,
          nextAttemptAt: now,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, session },
    );
    return this.Outbox.findOne(
      { idempotencyKey },
      { session },
    );
    };
    if (!references.length) return write(options.session);
    const ResourceDeletionService = require('./resource-deletion.service');
    return new ResourceDeletionService(this.client).withReferences(references, write, { session: options.session });
  }
}

module.exports = OutboxService;
