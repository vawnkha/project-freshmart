const { ObjectId } = require("mongodb");
const ApiError = require("../api-error");
const CategoryService = require("../services/categories.service");
const MongoDB = require("../utils/mongodb.util");
const { cleanupUploadValues, requestUploadValues } = require("../utils/local-upload.util");

exports.create = async (req, res, next) => {
  try {
    const { name, slug, description, status } = req.body;

    if (!name) {
      throw new ApiError(400, "Tên danh mục là bắt buộc");
    }

    if (!req.file) {
      throw new ApiError(400, "Vui lòng chọn 1 ảnh đại diện (field: image)");
    }

    const service = new CategoryService(MongoDB.client);

    const existedSlug = slug && await service.findBySlug(slug);
    if (existedSlug) {
      throw new ApiError(400, "Slug đã tồn tại");
    }

    const image_url = `/uploads/categories/${req.file.filename}`;

    const created = await service.create({
      name,
      slug,
      description,
      status,
      image_url,
    });

    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return res.status(201).send({
      message: "Tạo danh mục thành công",
      data: created,
    });
  } catch (error) {
    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return next(new ApiError(400, error.message || "Lỗi tạo danh mục"));
  }
};

exports.findAll = async (req, res, next) => {
  let documents = [];
  try {
    const categoryService = new CategoryService(MongoDB.client);
    const { name } = req.query;
    if (name) {
      documents = await categoryService.findByName(name);
    } else {
      documents = await categoryService.find({});
    }
  } catch (error) {
    return next(new ApiError(500, "Lỗi khi truy xuất danh mục"));
  }
  return res.send(documents);
};

exports.findOne = async (req, res, next) => {
  try {
    const categoryService = new CategoryService(MongoDB.client);
    const document = ObjectId.isValid(req.params.slug)
      ? await categoryService.findById(req.params.slug)
      : await categoryService.findBySlug(req.params.slug);
    if (!document) {
      return next(new ApiError(404, "Danh mục không tồn tại"));
    }
    return res.send(document);
  } catch (error) {
    return next(new ApiError(500, "Lỗi khi truy xuất danh mục"));
  }
};
exports.update = async (req, res, next) => {
  try {
    if (Object.keys(req.body).length === 0) {
      throw new ApiError(400, "Dữ liệu để cập nhật không được để trống");
    }
    const categoryService = new CategoryService(MongoDB.client);
    const existed = await categoryService.findById(req.params.id);
    if (!existed) {
      throw new ApiError(404, "Danh mục không tồn tại");
    }
    const payload = {
      name: req.body.name,
      slug: req.body.slug,
      description: req.body.description,
      status: req.body.status,
    };

    if (payload.slug && payload.slug !== existed.slug) {
      const check = await categoryService.findBySlug(payload.slug);
      if (check) {
        throw new ApiError(400, "Slug đã tồn tại");
      }
    }
    if (req.file) {
      payload.image_url = `/uploads/categories/${req.file.filename}`;
    } else if (req.body.removeImage === true) {
      payload.image_url = "";
    }

    const result = await categoryService.update(req.params.id, payload);
    if (!result) {
      throw new ApiError(500, "Lỗi khi cập nhật danh mục");
    }
    await cleanupUploadValues(MongoDB.client, existed, requestUploadValues(req));
    return res.send({
      message: "Cập nhật danh mục thành công",
      data: result,
    });
  } catch (error) {
    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return next(error instanceof ApiError ? error : new ApiError(400, error.message || "Lỗi cập nhật danh mục"));
  }
};

exports.delete = async (req, res, next) => {
  try {
    const categoryService = new CategoryService(MongoDB.client);
    const deleted = await categoryService.delete(req.params.id);
    if (!deleted) {
      return next(new ApiError(404, "Danh mục không tồn tại"));
    }
    await cleanupUploadValues(MongoDB.client, deleted);
    return res.send({ message: "Xóa danh mục thành công" });
  } catch (error) {
    return next(error instanceof ApiError ? error : new ApiError(500, "Lỗi khi xóa danh mục"));
  }
};
