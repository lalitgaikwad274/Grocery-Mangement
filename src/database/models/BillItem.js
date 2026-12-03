import { Model } from '@nozbe/watermelondb';
import { field, readonly, date, text, relation } from '@nozbe/watermelondb/decorators';

export default class BillItem extends Model {
  static table = 'bill_items';

  static associations = {
    bills: { type: 'belongs_to', key: 'bill_id' },
  };

  @text('bill_id') billId;
  @text('product_id') productId;
  @text('barcode') barcode;
  @text('product_name') productName;
  @text('unit') unit;
  @field('unit_price') unitPrice;
  @field('purchase_price') purchasePrice;
  @field('quantity') quantity;
  @field('discount') discount;
  @field('tax_percentage') taxPercentage;
  @field('tax_amount') taxAmount;
  @field('total') total;
  @readonly @date('created_at') createdAt;

  @relation('bills', 'bill_id') bill;
}
