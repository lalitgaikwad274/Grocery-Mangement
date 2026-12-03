import { Model } from '@nozbe/watermelondb';
import { field, readonly, date, text, relation } from '@nozbe/watermelondb/decorators';

export default class InventoryMovement extends Model {
  static table = 'inventory_movements';

  static associations = {
    products: { type: 'belongs_to', key: 'product_id' },
  };

  @text('product_id') productId;
  @text('barcode') barcode;
  @text('product_name') productName;
  @text('movement_type') movementType; // 'sale', 'restock', 'adjustment', 'return', 'damage'
  @field('quantity') quantity;
  @field('previous_stock') previousStock;
  @field('new_stock') newStock;
  @text('reference_id') referenceId;
  @text('remarks') remarks;
  @readonly @date('created_at') createdAt;

  @relation('products', 'product_id') product;
}
