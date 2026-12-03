import { DeviceEventEmitter } from 'react-native';
import { settingsService } from './settingsService';

const PAUSED_BILLS_KEY = 'paused_bills';
export const PAUSED_BILLS_CHANGED_EVENT = 'PAUSED_BILLS_CHANGED';

class PausedBillsService {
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

    const existing = await this.getPausedBills();
    const pausedBill = {
      id: `pause-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pausedAt: Date.now(),
      cart,
      billDiscount: String(billDiscount || '0'),
      paymentMethod: paymentMethod || 'cash',
      customer: {
        name: (customer?.name || '').trim(),
        phone: (customer?.phone || '').trim(),
        address: (customer?.address || '').trim(),
      },
      totalAmount: Number(totalAmount) || 0,
      itemCount: cart.length,
    };

    const updated = [pausedBill, ...existing];
    await this.saveList(updated);
    return pausedBill;
  }

  async removePausedBill(id) {
    const existing = await this.getPausedBills();
    const updated = existing.filter(bill => bill.id !== id);
    await this.saveList(updated);
    return updated;
  }

  async resumePausedBill(id) {
    const existing = await this.getPausedBills();
    const target = existing.find(bill => bill.id === id) || null;
    if (!target) {
      return null;
    }
    const updated = existing.filter(bill => bill.id !== id);
    await this.saveList(updated);
    return target;
  }
}

export const pausedBillsService = new PausedBillsService();
