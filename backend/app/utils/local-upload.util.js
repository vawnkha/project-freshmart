const fs = require("node:fs/promises");
const path = require("node:path");

const UPLOAD_ROOT = path.resolve(__dirname, "../../public/uploads");
const UPLOAD_SCOPES = ["products", "categories", "banners", "news", "users"];
// Current generated names and legacy uploads all use these simple filenames.
// Leave unusual names untouched rather than risk ambiguous URL interpretation.
const IMAGE_FILENAME = /^[a-z0-9_-][a-z0-9_.-]*\.(?:jpe?g|png|gif|webp)$/i;

function normalizeUploadUrl(url) {
  if (typeof url !== "string") return null;
  let value;
  try { value = decodeURIComponent(url.trim().split(/[?#]/, 1)[0]); }
  catch { return null; }
  const parts = value.split("/");
  if (parts.length !== 4 || parts[0] !== "" || parts[1].toLowerCase() !== "uploads"
    || !UPLOAD_SCOPES.includes(parts[2].toLowerCase()) || !IMAGE_FILENAME.test(parts[3])) return null;
  return `/uploads/${parts[2].toLowerCase()}/${parts[3]}`;
}

function resolveLocalUploadPath(scope, url) {
  const normalized = normalizeUploadUrl(url);
  if (!normalized || normalized.split("/")[2] !== scope) return null;
  return path.join(UPLOAD_ROOT, scope, normalized.split("/")[3]);
}

function isProtectedUpload(url) {
  const normalized = normalizeUploadUrl(url);
  if (!normalized) return true;
  const name = path.basename(normalized);
  return /(?:^|[-_.])(?:default|placeholder|no[-_]?image)(?:[-_.]|$)/i.test(name)
    || /^avatar\.(?:jpe?g|png|gif|webp)$/i.test(name);
}

// Also cover cart/order/subscription snapshots, HTML and legacy fields without
// maintaining a second database schema for this small localhost application.
function collectUploadUrls(value, { references = false } = {}, urls = new Set()) {
  if (typeof value === "string") {
    if (references) {
      value = value.replace(/%2f/gi, "/");
    }
    const pattern = references
      ? /\/uploads\/(?:products|categories|banners|news|users)\/[^\s"'<>?#\\),;]+/gi
      : /(?:^|[\s"'=(])((?:\/uploads\/(?:products|categories|banners|news|users)\/)[^\s"'<>?#\\),;]+)/gi;
    for (const match of value.matchAll(pattern)) {
      const url = normalizeUploadUrl(references ? match[0] : match[1]);
      if (url) urls.add(url);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectUploadUrls(item, { references }, urls);
  } else if (value && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    for (const item of Object.values(value)) collectUploadUrls(item, { references }, urls);
  }
  return urls;
}

async function readUploadReferences(client) {
  const db = client.db();
  const references = new Set();
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of collections) {
    if (name.startsWith("system.")) continue;
    for await (const document of db.collection(name).find({})) {
      for (const url of collectUploadUrls(document, { references: true })) {
        references.add(url.toLowerCase());
      }
    }
  }
  return references;
}

async function isManagedUploadFile(scope, url) {
  const filePath = resolveLocalUploadPath(scope, url);
  if (!filePath || isProtectedUpload(url)) return false;
  // Never follow a link/junction out of the allowed upload folders.
  for (const directory of [UPLOAD_ROOT, path.join(UPLOAD_ROOT, scope)]) {
    const stat = await fs.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
  }
  const stat = await fs.lstat(filePath);
  return stat.isFile() && !stat.isSymbolicLink();
}

// Keep files on ANY inspection error; cleanup must not turn a committed DB
// mutation into an API failure. Call only after the database commit.
async function deleteUnreferencedUpload(client, scope, url) {
  try {
    if (!await isManagedUploadFile(scope, url)) return false;
    const references = await readUploadReferences(client);
    if (references.has(normalizeUploadUrl(url).toLowerCase())) return false;
    await fs.unlink(resolveLocalUploadPath(scope, url));
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("Cannot safely clean upload:", error.code || error.name);
    return false;
  }
}

async function cleanupUploadValues(client, ...values) {
  for (const url of collectUploadUrls(values)) {
    await deleteUnreferencedUpload(client, url.split("/")[2], url);
  }
}

function requestUploadValues(req) {
  const files = [req.file, ...Object.values(req.files || {}).flat()].filter(Boolean);
  return [req.body, files.map((file) => {
    if (!file.path) return null;
    const relative = path.relative(UPLOAD_ROOT, file.path).split(path.sep).join("/");
    return `/uploads/${relative}`;
  })];
}

module.exports = {
  UPLOAD_ROOT, UPLOAD_SCOPES, normalizeUploadUrl, resolveLocalUploadPath,
  isProtectedUpload, isManagedUploadFile, collectUploadUrls, readUploadReferences,
  deleteUnreferencedUpload, cleanupUploadValues, requestUploadValues,
};
