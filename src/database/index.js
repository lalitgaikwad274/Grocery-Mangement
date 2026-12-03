import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { schema } from './schema';
import { migrations } from './migrations';
import Product from './models/Product';
import Bill from './models/Bill';
import BillItem from './models/BillItem';
import InventoryMovement from './models/InventoryMovement';
import Setting from './models/Setting';

const adapter = new SQLiteAdapter({
  schema,
  migrations,
  dbName: 'smart_billing_pos_db',
  jsi: false,
  onSetUpError: error => {
    console.error('[WatermelonDB] Adapter setup error:', error);
  },
});

export const database = new Database({
  adapter,
  modelClasses: [
    Product,
    Bill,
    BillItem,
    InventoryMovement,
    Setting,
  ],
});

export { Product, Bill, BillItem, InventoryMovement, Setting };
