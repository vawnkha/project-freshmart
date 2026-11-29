const InventoryTransactionRepository = require("../repositories/inventory-transaction.repository");

class InventoryTransactionService {
  constructor(client) {
    this.repository = new InventoryTransactionRepository(client);
    this.users = client.db().collection("users");
  }

  async withCreatorNames(transactions) {
    const ids = [...new Set(transactions.map(item =>
      this.repository.toObjectId(item.createdBy)?.toHexString(),
    ).filter(Boolean))].map(id => this.repository.toObjectId(id));
    const users = ids.length ? await this.users.find(
      { _id: { $in: ids } }, { projection: { name: 1 } },
    ).toArray() : [];
    const names = new Map(users.map(user => [String(user._id), user.name?.trim()]));
    return transactions.map(item => ({
      ...item,
      createdByName: names.get(String(item.createdBy)) || "Không ghi nhận",
    }));
  }

  buildFilter(query = {}) {
    const filter = {};
    if (query.type) filter.type = query.type;
    if (query.inventoryItemId) {
      filter.inventoryItemId = this.repository.toObjectId(query.inventoryItemId);
    }
    return filter;
  }

  async find(query = {}) {
    return this.withCreatorNames(await this.repository.findList(this.buildFilter(query), {
      sort: { createdAt: -1 },
    }));
  }

  async findById(id) {
    const transaction = await this.repository.findById(id);
    return transaction ? (await this.withCreatorNames([transaction]))[0] : null;
  }

  async findByInventoryItemId(inventoryItemId) {
    return this.withCreatorNames(await this.repository.findByInventoryItemId(inventoryItemId, {
      sort: { createdAt: -1 },
    }));
  }
}

module.exports = InventoryTransactionService;
