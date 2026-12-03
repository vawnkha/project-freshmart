const { ObjectId } = require('mongodb');
const userFields = new Set(['userId','user_id','userIds','user_ids','customerId','recipientId','actorId','ownerId','createdBy','updatedBy','handledBy','assignedAdminId','targetUserId']);
const containers = new Set(['user','customer','recipient','actor','owner']);
function userReferences(value) {
  const ids = new Map();
  const add = x => { for (const item of Array.isArray(x) ? x : [x]) if (ObjectId.isValid(item)) { const id = new ObjectId(item); ids.set(String(id), id); } };
  function walk(x) {
    if (!x || typeof x !== 'object' || x._bsontype || x instanceof Date) return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    for (const [key,item] of Object.entries(x)) {
      if (userFields.has(key)) add(item);
      if (containers.has(key) && item && typeof item === 'object') add(item._id || item.id);
      walk(item);
    }
  }
  walk(value); return [...ids.values()];
}
module.exports = { userReferences };
