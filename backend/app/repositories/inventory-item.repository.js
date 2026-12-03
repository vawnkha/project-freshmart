const BaseRepository = require("./base.repository");

class InventoryItemRepository extends BaseRepository {
  constructor(client) {
    super(client, "inventory_items");
  }

}

module.exports = InventoryItemRepository;
