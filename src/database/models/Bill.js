import { Model } from '@nozbe/watermelondb';
import { field, readonly, date, text, children } from '@nozbe/watermelondb/decorators';

export default class Bill extends Model {
  static table = 'bills';

  static associations = {
    bill_items: { type: 'has_many', foreignKey: 'bill_id' },
  };

  @text('bill_number') billNumber;
  @text('customer_name') customerName;
  @text('customer_phone') customerPhone;
  @text('customer_address') customerAddress;
  @field('subtotal') subtotal;
  @field('item_discount_total') itemDiscountTotal;
  @field('bill_discount') billDiscount;
  @field('tax_total') taxTotal;
  @field('final_amount') finalAmount;
  @text('payment_method') paymentMethod;
  @text('payment_status') paymentStatus;
  @text('notes') notes;
  @readonly @date('created_at') createdAt;
  @readonly @date('updated_at') updatedAt;

  @children('bill_items') items;
}
