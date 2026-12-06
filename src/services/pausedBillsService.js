import { DeviceEventEmitter } from 'react-native';
import { settingsService } from './settingsService';

const PAUSED_BILLS_KEY = 'paused_bills';
export const PAUSED_BILLS_CHANGED_EVENT = 'PAUSED_BILLS_CHANGED';

class PausedBillsService {
  constructor() {
    this._mutex = Promise.resolve();
  }

  _enqueue(task) {
    const run = this._mutex.then(task, task);
    this._mutex = run.catch(() => {});
    return run;
  }

  async getPausedBills() {
    const list = await settingsService.getSetting(PAUSED_BILLS_KEY, []);
    if (!Array.isArray(list)) {
      return [];
    }
    return [...list].sort((a, b) => (Number(b.pausedAt) || 0) - (Number(a.pausedAt) || 0));
  }

  async saveList(list) {
    await settingsService.setSetting(PAUSED_BILLS_KEY, list);
    DeviceEventEmitter.emit(PAUSED_BILLS_CHANGED_EVENT, list);
  }

  async pauseBill({
    cart = [],
    billDiscount = '0',
    paymentMethod = 'cash',
    customer = {},
    totalAmount = 0,
  }) {
    if (!Array.isArray(cart) || cart.length === 0) {
      return null;
    }

    return this._enqueue(async () => {
      const existing = await this.getPausedBills();
      const rawDiscount = Number(billDiscount);
      const safeDiscount =
        Number.isFinite(rawDiscount) && rawDiscount > 0 ? String(rawDiscount) : '0';
      const rawTotal = Number(totalAmount);
      const safeTotal = Number.isFinite(rawTotal) && rawTotal >= 0 ? rawTotal : 0;

      const pausedBill = {
        id: `pause-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pausedAt: Date.now(),
        cart,
        billDiscount: safeDiscount,
        paymentMethod: paymentMethod || 'cash',
        customer: {
          name: (customer?.name || '').trim(),
          phone: (customer?.phone || '').trim(),
          address: (customer?.address || '').trim(),
        },
        totalAmount: safeTotal,
        itemCount: cart.length,
      };

      const updated = [pausedBill, ...existing];
      await this.saveList(updated);
      return pausedBill;
    });
  }

  async removePausedBill(id) {
    return this._enqueue(async () => {
      const existing = await this.getPausedBills();
      const updated = existing.filter(bill => bill.id !== id);
      await this.saveList(updated);
      return updated;
    });
  }

  async resumePausedBill(id) {
    return this._enqueue(async () => {
      const existing = await this.getPausedBills();
      const target = existing.find(bill => bill.id === id) || null;
      if (!target) {
        return null;
      }
      const updated = existing.filter(bill => bill.id !== id);
      await this.saveList(updated);
      return target;
    });
  }
}

export const pausedBillsService = new PausedBillsService();
