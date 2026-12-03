const { read } = require("../config/environment");
const UserService = require("../services/users.service");
const RbacService = require("../services/rbac.service");
const MongoDB = require("../utils/mongodb.util");
const ApiError = require("../api-error");
const authMiddleware = require("../middlewares/auth.middleware");
const { pickUserUpdate, sanitizeUser } = require("../utils/user.util");
const { deleteUnreferencedUpload, cleanupUploadValues } = require("../utils/local-upload.util");

async function safeDeleteLocalImage(imageUrl) {
  return deleteUnreferencedUpload(MongoDB.client, "users", imageUrl);
}

async function sanitizeUserWithRbac(user) {
  if (!user) return user;

  const rbacService = new RbacService(MongoDB.client);
  const authContext = await rbacService.getAuthContextForUser(user);

  return sanitizeUser({
    ...user,
    role_id: authContext.role_id,
    role: authContext.role,
    roleName: authContext.roleName,
    permissions: authContext.permissions,
  });
}

async function sanitizeUsersWithRbac(users = []) {
  return Promise.all(users.map((user) => sanitizeUserWithRbac(user)));
}

exports.create = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const missingRequiredFields = [name, email, password].some(
      (value) =>
        value === undefined || value === null || String(value).trim() === "",
    );

    if (missingRequiredFields) {
      return next(new ApiError(400, "name, email va password la bat buoc"));
    }

    const userService = new UserService(MongoDB.client);
    const existed = await userService.findByEmail(req.body.email);
    if (existed) {
      return next(new ApiError(400, "Không thể đăng ký bằng email này. Nếu đã đăng ký, hãy đăng nhập hoặc yêu cầu gửi lại email kích hoạt.", 'EMAIL_UNAVAILABLE'));
    }
    const { insertedId } = await userService.create(req.body);
    return res.status(201).json({
      message:
        "Đăng ký thành công! Vui lòng kiểm tra email để kích hoạt tài khoản.",
      userId: insertedId,
    });
  } catch (error) {
    next(error);
  }
};

exports.resendActivation = async (req, res, next) => {
  try {
    await new UserService(MongoDB.client).resendActivation(req.body.email);
    return res.json({ message: 'Nếu email đủ điều kiện, liên kết kích hoạt mới sẽ được gửi. Vui lòng kiểm tra email và thư rác để hoàn tất kích hoạt. Tài khoản nhân viên/quản trị cần liên hệ quản trị viên.' });
  } catch (_) { return next(new ApiError(500, 'Chưa thể xử lý yêu cầu. Vui lòng thử lại sau.')); }
};

exports.activate = async (req, res, next) => {
  const frontendBaseUrl =
    read("FRONTEND_BASE_URL");

  try {
    const { id } = req.params;
    const token = req.query.token;

    if (!token) {
      return res.redirect(
        `${frontendBaseUrl}/login?status=error&message=${encodeURIComponent(
          "Token kích hoạt không được để trống",
        )}`,
      );
    }

    const userService = new UserService(MongoDB.client);
    const existed = await userService.findById(id);

    if (!existed) {
      return res.redirect(
        `${frontendBaseUrl}/login?status=error&message=${encodeURIComponent(
          "Tài khoản không tồn tại",
        )}`,
      );
    }

    if (existed.status === "active") {
      return res.redirect(
        `${frontendBaseUrl}/login?status=success&message=${encodeURIComponent(
          "Tài khoản đã được kích hoạt trước đó. Bạn có thể đăng nhập.",
        )}`,
      );
    }

    const user = await userService.activateByUserIdAndToken(id, token);

    if (!user) {
      return res.redirect(
        `${frontendBaseUrl}/login?activation=required&status=error&message=${encodeURIComponent(
          "Token kích hoạt không hợp lệ hoặc đã hết hạn",
        )}`,
      );
    }

    return res.redirect(
      `${frontendBaseUrl}/login?status=success&message=${encodeURIComponent(
        "Kích hoạt tài khoản thành công! Bạn có thể đăng nhập.",
      )}`,
    );
  } catch (error) {
    return res.redirect(
      `${frontendBaseUrl}/login?status=error&message=${encodeURIComponent(
        "Có lỗi xảy ra khi kích hoạt tài khoản",
      )}`,
    );
  }
};

exports.findAll = async (req, res, next) => {
  try {
    const userService = new UserService(MongoDB.client);
    const users = await userService.findAll();
    res.send(await sanitizeUsersWithRbac(users));
  } catch (error) {
    next(error);
  }
};

exports.exportCustomers = async (req, res, next) => {
  try {
    const data = await new UserService(MongoDB.client).customerExportRows();
    res.set("Cache-Control", "no-store").send({ data });
  } catch (error) {
    next(error);
  }
};

exports.findOne = async (req, res, next) => {
  try {
    const userService = new UserService(MongoDB.client);
    const user = await userService.findById(req.params.id);

    if (!user) {
      return res.status(404).send({ message: "User not found" });
    }

    res.send(await sanitizeUserWithRbac(user));
  } catch (error) {
    next(error);
  }
};

exports.update = async (req, res, next) => {
  const canUpdateAdminFields = authMiddleware.hasPermission(req.user, [
    "user:update",
  ]);
  const updatePayload = pickUserUpdate(req.body, {
    allowAdminFields: canUpdateAdminFields,
  });

  if (Object.keys(updatePayload).length === 0) {
    return next(new ApiError(400, "Data to update can not be empty"));
  }
  try {
    const userService = new UserService(MongoDB.client);
    const result = await userService.update(req.params.id, updatePayload, { actorId: req.user.id });
    if (!result) {
      return next(new ApiError(404, "User not found"));
    }
    return res.send({
      message: "User updated successfully",
      data: await sanitizeUserWithRbac(result),
    });
  } catch (error) {
    return next(
      error instanceof ApiError ? error : new ApiError(500, `Error updating user with id=${req.params.id}`),
    );
  }
};

exports.delete = async (req, res, next) => {
  try {
    const userService = new UserService(MongoDB.client);
    const result = await userService.delete(req.params.id, { actorId: req.user?.id });
    if (!result) {
      return next(new ApiError(404, "User not found"));
    }
    await cleanupUploadValues(MongoDB.client, result);
    return res.send({ message: "User deleted successfully" });
  } catch (error) {
    next(error);
  }
};

exports.updateAvatar = async (req, res, next) => {
  try {
    const userService = new UserService(MongoDB.client);
    const existed = await userService.findById(req.params.id);

    if (!existed) {
      if (req.file) {
        await safeDeleteLocalImage(`/uploads/users/${req.file.filename}`);
      }
      return next(new ApiError(404, "User không tồn tại"));
    }

    if (!req.file) {
      return next(new ApiError(400, "Vui lòng chọn ảnh đại diện"));
    }

    const newAvatarUrl = `/uploads/users/${req.file.filename}`;

    const result = await userService.update(req.params.id, {
      avatar_url: newAvatarUrl,
    }, { actorId: req.user.id });

    if (!result) {
      await safeDeleteLocalImage(newAvatarUrl);
      return next(new ApiError(500, "Cập nhật ảnh đại diện thất bại"));
    }

    if (existed.avatar_url) await safeDeleteLocalImage(existed.avatar_url);

    return res.send({
      message: "Cập nhật ảnh đại diện thành công",
      data: await sanitizeUserWithRbac(result),
    });
  } catch (error) {
    if (req.file) {
      await safeDeleteLocalImage(`/uploads/users/${req.file.filename}`);
    }
    return next(error instanceof ApiError ? error : new ApiError(500, "Lỗi cập nhật avatar"));
  }
};

exports.getProfile = async (req, res, next) => {
  try {
    const userService = new UserService(MongoDB.client);
    const user = await userService.findById(req.user.id);
    if (!user) {
      return res.status(404).send({
        message: "Không tìm thấy user",
      });
    }
    res.send(await sanitizeUserWithRbac(user));
  } catch (error) {
    next(error);
  }
};
