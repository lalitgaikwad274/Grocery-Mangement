import { database } from '../database';
import { Q } from '@nozbe/watermelondb';

export const DEFAULT_SHOP_SETTINGS = {
  name: 'Smart Retail Store',
  address: '123 Market Road, City Center',
  phone: '+91 98765 43210',
  gstin: '',
  invoiceFooter: 'Thank you for shopping with us! Visit again.',
  merchantUpiId: '', // e.g. merchant@upi
};

export const DEFAULT_BILLING_SETTINGS = {
  defaultPaymentMethod: 'cash',
  currency: '₹',
  billPrefix: 'INV',
  allowItemDiscount: true,
  allowBillDiscount: true,
  defaultTaxRate: 0,
};

export const DEFAULT_INVENTORY_SETTINGS = {
  enableStockTracking: true,
  lowStockThreshold: 5,
};

export const DEFAULT_LANGUAGE = 'en';
export const SUPPORTED_LANGUAGES = ['en', 'hi'];

class SettingsService {
  async getSetting(key, defaultValue = null) {
    try {
      const settingsCollection = database.get('settings');
      const records = await settingsCollection.query(Q.where('key', key)).fetch();
      if (records.length > 0) {
        return JSON.parse(records[0].value);
      }
      return defaultValue;
    } catch (error) {
      console.error(`Error getting setting ${key}:`, error);
      return defaultValue;
    }
  }

  async prepareSetSettingOps(key, value) {
    const settingsCollection = database.get('settings');
    const records = await settingsCollection.query(Q.where('key', key)).fetch();
    const safeValue = value === undefined ? null : value;
    const jsonString = JSON.stringify(safeValue);
    const ops = [];

    if (records.length > 0) {
      ops.push(
        records[0].prepareUpdate(record => {
          record.value = jsonString;
        })
      );
      // Clean up any duplicate rows for the same key
      for (const dup of records.slice(1)) {
        ops.push(dup.prepareDestroyPermanently());
      }
    } else {
      ops.push(
        settingsCollection.prepareCreate(record => {
          record.key = key;
          record.value = jsonString;
        })
      );
    }
    return ops;
  }

  async setSetting(key, value) {
    try {
      await database.write(async () => {
        const ops = await this.prepareSetSettingOps(key, value);
        if (ops.length > 0) {
          await database.batch(...ops);
        }
      });
      return true;
    } catch (error) {
      console.error(`Error saving setting ${key}:`, error);
      throw error;
    }
  }

  async getShopDetails() {
    const saved = await this.getSetting('shop_details', null);
    return { ...DEFAULT_SHOP_SETTINGS, ...(saved || {}) };
  }

  async saveShopDetails(details) {
    return this.setSetting('shop_details', details);
  }

  async getBillingSettings() {
    const saved = await this.getSetting('billing_settings', null);
    return { ...DEFAULT_BILLING_SETTINGS, ...(saved || {}) };
  }

  async saveBillingSettings(settings) {
    return this.setSetting('billing_settings', settings);
  }

  async getInventorySettings() {
    const saved = await this.getSetting('inventory_settings', null);
    return { ...DEFAULT_INVENTORY_SETTINGS, ...(saved || {}) };
  }

  async saveInventorySettings(settings) {
    return this.setSetting('inventory_settings', settings);
  }

  async getLanguage() {
    const saved = await this.getSetting('app_language', DEFAULT_LANGUAGE);
    return SUPPORTED_LANGUAGES.includes(saved) ? saved : DEFAULT_LANGUAGE;
  }

  async saveLanguage(language) {
    const valid = SUPPORTED_LANGUAGES.includes(language) ? language : DEFAULT_LANGUAGE;
    return this.setSetting('app_language', valid);
  }

  async getLastBackupInfo() {
    return this.getSetting('last_backup_info', {
      date: null,
      filename: null,
      status: null,
    });
  }

  async setLastBackupInfo(info) {
    return this.setSetting('last_backup_info', info);
  }

  async getAllSettingsExport() {
    try {
      const settingsCollection = database.get('settings');
      const records = await settingsCollection.query().fetch();
      return records.map(r => ({
        key: r.key,
        value: r.value,
        updatedAt: r.updatedAt ? r.updatedAt.toISOString() : new Date().toISOString(),
      }));
    } catch (error) {
      console.error('Error fetching all settings:', error);
      return [];
    }
  }
}

export const settingsService = new SettingsService();
