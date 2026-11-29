const ApiError = require("../api-error");
const BannerService = require("../services/banner.service");
const MongoDB = require("../utils/mongodb.util");
const { cleanupUploadValues, requestUploadValues } = require("../utils/local-upload.util");

function getService() {
  return new BannerService(MongoDB.client);
}

exports.findAll = async (req, res, next) => {
  try {
    const data = await getService().find(req.query);
    return res.send({ data });
  } catch (error) {
    return next(error);
  }
};

exports.findOne = async (req, res, next) => {
  try {
    const document = await getService().findById(req.params.id);
    if (!document) return next(new ApiError(404, "Banner khong ton tai"));
    return res.send(document);
  } catch (error) {
    return next(error);
  }
};

exports.findPublic = async (req, res, next) => {
  try {
    const data = await getService().find(req.query, { publicOnly: true });
    return res.send({ data });
  } catch (error) {
    return next(error);
  }
};

exports.create = async (req, res, next) => {
  try {
    const document = await getService().create(req.body, {
      userId: req.user?.id,
    });
    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return res.status(201).send({
      message: "Tao banner thanh cong",
      data: document,
    });
  } catch (error) {
    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return next(error);
  }
};

exports.update = async (req, res, next) => {
  try {
    const document = await getService().update(req.params.id, req.body, {
      userId: req.user?.id,
    });
    if (!document) throw new ApiError(404, "Banner khong ton tai");
    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return res.send({
      message: "Cap nhat banner thanh cong",
      data: document,
    });
  } catch (error) {
    await cleanupUploadValues(MongoDB.client, requestUploadValues(req));
    return next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const document = await getService().remove(req.params.id);
    if (!document) return next(new ApiError(404, "Banner khong ton tai"));
    return res.send({
      success: true,
      message: "Xoa banner thanh cong",
    });
  } catch (error) {
    return next(error);
  }
};
