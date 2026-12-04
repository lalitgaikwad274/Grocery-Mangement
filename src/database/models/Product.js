import { Model } from '@nozbe/watermelondb';
import { field, readonly, date, text } from '@nozbe/watermelondb/decorators';

export default class Product extends Model {
  static table = 'products';

  @text('barcode') barcode;
  @text('name') name;
  @text('brand') brand;
  @text('category') category;
  @text('unit') unit;
  @field('mrp') mrp;
  @field('selling_price') sellingPrice;
  @field('purchase_price') purchasePrice;
  @field('stock_quantity') stockQuantity;
  @field('tax_percentage') taxPercentage;
  @text('description') description;
  @text('image_uri') imageUri;
  @readonly @date('created_at') createdAt;
  @readonly @date('updated_at') updatedAt;
}
