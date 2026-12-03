import { Model } from '@nozbe/watermelondb';
import { readonly, date, text } from '@nozbe/watermelondb/decorators';

export default class Setting extends Model {
  static table = 'settings';

  @text('key') key;
  @text('value') value;
  @readonly @date('updated_at') updatedAt;
}
