import { database } from '../database';
import { Q } from '@nozbe/watermelondb';
import { settingsService } from './settingsService';
import { convertQuantity } from '../utils/units';

// Money utility: calculations in paise (cents) to eliminate floating-point rounding errors
export const toPaise = (rupees) => Math.round((Number(rupees) || 0) * 100);
export const toRupees = (paise) => Number(((Number(paise) || 0) / 100).toFixed(2));

class BillingService {
  getBillsCollection() {
    return database.get('bills');
  }

  getBillItemsCollection() {
    return database.get('bill_items');
  }

  getInventoryCollection() {
    return database.get('inventory_movements');
  }

  getProductsCollection() {
    return database.get('products');
  }

  // Calculate line item totals with precision
  calculateItemTotals(item) {
    const qty = Number(item.quantity) || 1;
    const unitPrice = Number(item.unitPrice) || 0;
    const discountAmount = Number(item.discount) || 0; // Absolute discount per unit or line
    const taxRate = Number(item.taxPercentage) || 0;

    const baseLinePaise = toPaise(qty * unitPrice);
    const lineDiscountPaise = Math.min(toPaise(discountAmount), baseLinePaise);
    const taxablePaise = baseLinePaise - lineDiscountPaise;

    const taxPaise = Math.round((taxablePaise * taxRate) / 100);
    const totalPaise = taxablePaise + taxPaise;

    return {
      quantity: qty,
      unitPrice: unitPrice,
      discount: toRupees(lineDiscountPaise),
      taxPercentage: taxRate,
      taxAmount: toRupees(taxPaise),
      total: toRupees(totalPaise),
    };
  }

  // Calculate full bill summary
  calculateBillTotals(cartItems, billDiscount = 0) {
    let subtotalPaise = 0;
    let itemDiscountPaise = 0;
    let taxTotalPaise = 0;
    let itemsTotalPaise = 0;

    const calculatedItems = cartItems.map(item => {
      const calc = this.calculateItemTotals(item);
      const lineSubtotalPaise = toPaise(calc.quantity * calc.unitPrice);
      const lineDiscPaise = toPaise(calc.discount);
      const lineTaxPaise = toPaise(calc.taxAmount);
      const lineTotalPaise = toPaise(calc.total);

      subtotalPaise += lineSubtotalPaise;
      itemDiscountPaise += lineDiscPaise;
      taxTotalPaise += lineTaxPaise;
      itemsTotalPaise += lineTotalPaise;

      return {
        ...item,
        ...calc,
      };
    });

    const parsedBillDiscount = Number(billDiscount) || 0;
    const billDiscountPaise = Math.min(toPaise(parsedBillDiscount), itemsTotalPaise);
    const finalAmountPaise = Math.max(0, itemsTotalPaise - billDiscountPaise);

    return {
      items: calculatedItems,
      totalItemCount: calculatedItems.reduce((acc, i) => acc + (Number(i.quantity) || 1), 0),
      subtotal: toRupees(subtotalPaise),
      itemDiscountTotal: toRupees(itemDiscountPaise),
      billDiscount: toRupees(billDiscountPaise),
      taxTotal: toRupees(taxTotalPaise),
      finalAmount: toRupees(finalAmountPaise),
    };
  }

  async generateNextBillNumber() {
    const billingSettings = await settingsService.getBillingSettings();
    const prefix = billingSettings.billPrefix || 'INV';

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const dateStr = `${year}${month}${day}`;

    // Get count of bills created today
    const startOfDay = new Date(year, now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const endOfDay = new Date(year, now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

    const billsToday = await this.getBillsCollection()
      .query(Q.where('created_at', Q.between(startOfDay, endOfDay)))
      .fetch();

    const sequence = String(billsToday.length + 1).padStart(4, '0');
    return `${prefix}-${dateStr}-${sequence}`;
  }

  // Save bill atomically inside database transaction
  async createBill({ customer = {}, items = [], billDiscount = 0, paymentMethod = 'cash', notes = '' }) {
    if (!items || items.length === 0) {
      throw new Error('Cannot create an empty bill. Add items first.');
    }

    const inventorySettings = await settingsService.getInventorySettings();
    const trackInventory = inventorySettings.enableStockTracking;

    const summary = this.calculateBillTotals(items, billDiscount);
    const billNumber = await this.generateNextBillNumber();

    let createdBill = null;

    await database.write(async () => {
      // 1. Create Bill record
      createdBill = await this.getBillsCollection().create(bill => {
        bill.billNumber = billNumber;
        bill.customerName = (customer.name || '').trim();
        bill.customerPhone = (customer.phone || '').trim();
        bill.customerAddress = (customer.address || '').trim();
        bill.subtotal = summary.subtotal;
        bill.itemDiscountTotal = summary.itemDiscountTotal;
        bill.billDiscount = summary.billDiscount;
        bill.taxTotal = summary.taxTotal;
        bill.finalAmount = summary.finalAmount;
        bill.paymentMethod = paymentMethod || 'cash';
        bill.paymentStatus = 'paid';
        bill.notes = (notes || '').trim();
      });

      // 2. Create BillItems records (snapshots)
      for (const item of summary.items) {
        await this.getBillItemsCollection().create(billItem => {
          billItem.billId = createdBill.id;
          billItem.productId = item.productId || item.id || '';
          billItem.barcode = item.barcode || '';
          billItem.productName = item.name || item.productName || 'Item';
          billItem.unit = item.unit || 'pcs';
          billItem.unitPrice = Number(item.unitPrice) || 0;
          billItem.purchasePrice = Number(item.purchasePrice) || 0;
          billItem.quantity = Number(item.quantity) || 1;
          billItem.discount = Number(item.discount) || 0;
          billItem.taxPercentage = Number(item.taxPercentage) || 0;
          billItem.taxAmount = Number(item.taxAmount) || 0;
          billItem.total = Number(item.total) || 0;
        });

        // 3. Deduct inventory if enabled
        if (trackInventory && item.productId) {
          try {
            const product = await this.getProductsCollection().find(item.productId);
            if (product) {
              const prevStock = product.stockQuantity || 0;
              const soldQty = convertQuantity(
                Number(item.quantity) || 1,
                item.unit || product.unit,
                product.unit
              );
              const newStock = Math.max(0, Number((prevStock - soldQty).toFixed(6)));

              await product.update(p => {
                p.stockQuantity = newStock;
              });

              // Log inventory movement
              await this.getInventoryCollection().create(movement => {
                movement.productId = product.id;
                movement.barcode = product.barcode || '';
                movement.productName = product.name;
                movement.movementType = 'sale';
                movement.quantity = -soldQty;
                movement.previousStock = prevStock;
                movement.newStock = newStock;
                movement.referenceId = createdBill.id;
                movement.remarks = `Sold on ${createdBill.billNumber}`;
              });
            }
          } catch (err) {
            console.warn(`Product ${item.productId} stock update skipped:`, err);
          }
        }
      }
    });

    return createdBill;
  }

  async getBills({ search = '', dateFilter = 'all', paymentStatus = 'all' } = {}) {
    try {
      let conditions = [];

      // Date filtering
      const now = new Date();
      if (dateFilter === 'today') {
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
        const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
        conditions.push(Q.where('created_at', Q.between(startOfDay, endOfDay)));
      } else if (dateFilter === 'yesterday') {
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        const startOfDay = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 0, 0, 0, 0).getTime();
        const endOfDay = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 23, 59, 59, 999).getTime();
        conditions.push(Q.where('created_at', Q.between(startOfDay, endOfDay)));
      } else if (dateFilter === 'this_week') {
        const startOfWeek = new Date(now);
        startOfWeek.setDate(now.getDate() - now.getDay());
        startOfWeek.setHours(0, 0, 0, 0);
        conditions.push(Q.where('created_at', Q.gte(startOfWeek.getTime())));
      } else if (dateFilter === 'this_month') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
        conditions.push(Q.where('created_at', Q.gte(startOfMonth)));
      }

      if (paymentStatus && paymentStatus !== 'all') {
        conditions.push(Q.where('payment_status', paymentStatus));
      }

      // Order newest first
      conditions.push(Q.sortBy('created_at', Q.desc));

      let query = this.getBillsCollection().query(...conditions);
      let bills = await query.fetch();

      // Search by bill number or customer name/phone
      if (search && search.trim().length > 0) {
        const qTerm = search.trim().toLowerCase();
        bills = bills.filter(b => {
          const numMatch = b.billNumber && b.billNumber.toLowerCase().includes(qTerm);
          const custMatch = b.customerName && b.customerName.toLowerCase().includes(qTerm);
          const phoneMatch = b.customerPhone && b.customerPhone.includes(qTerm);
          return numMatch || custMatch || phoneMatch;
        });
      }

      return bills;
    } catch (error) {
      console.error('Error fetching bills:', error);
      return [];
    }
  }

  async getBillWithItems(billId) {
    try {
      const bill = await this.getBillsCollection().find(billId);
      if (!bill) return null;

      const items = await this.getBillItemsCollection()
        .query(Q.where('bill_id', billId))
        .fetch();

      return {
        bill,
        items,
      };
    } catch (error) {
      console.error(`Error fetching bill details ${billId}:`, error);
      return null;
    }
  }

  // Cancel bill & restore stock
  async cancelBill(billId, reason = '') {
    const billDetails = await this.getBillWithItems(billId);
    if (!billDetails || !billDetails.bill) {
      throw new Error(`Bill ${billId} not found`);
    }

    const { bill, items } = billDetails;
    if (bill.paymentStatus === 'cancelled') {
      throw new Error('Bill is already cancelled');
    }

    const inventorySettings = await settingsService.getInventorySettings();
    const trackInventory = inventorySettings.enableStockTracking;

    await database.write(async () => {
      // 1. Mark bill as cancelled
      await bill.update(b => {
        b.paymentStatus = 'cancelled';
        b.notes = [b.notes, `Cancelled: ${reason || 'Customer request'}`].filter(Boolean).join(' | ');
      });

      // 2. Restore stock if inventory tracking is enabled
      if (trackInventory) {
        for (const item of items) {
          if (item.productId) {
            try {
              const product = await this.getProductsCollection().find(item.productId);
              if (product) {
                const prevStock = product.stockQuantity || 0;
                const returnQty = convertQuantity(
                  Number(item.quantity) || 1,
                  item.unit || product.unit,
                  product.unit
                );
                const newStock = Number((prevStock + returnQty).toFixed(6));

                await product.update(p => {
                  p.stockQuantity = newStock;
                });

                await this.getInventoryCollection().create(movement => {
                  movement.productId = product.id;
                  movement.barcode = product.barcode || '';
                  movement.productName = product.name;
                  movement.movementType = 'return';
                  movement.quantity = returnQty;
                  movement.previousStock = prevStock;
                  movement.newStock = newStock;
                  movement.referenceId = bill.id;
                  movement.remarks = `Restocked from cancelled bill ${bill.billNumber}`;
                });
              }
            } catch (err) {
              console.warn(`Product ${item.productId} restore skipped:`, err);
            }
          }
        }
      }
    });

    return true;
  }

  // Dashboard Statistics
  async getDashboardStats() {
    try {
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

      // Today's non-cancelled bills
      const todayBills = await this.getBillsCollection()
        .query(
          Q.where('created_at', Q.between(startOfDay, endOfDay)),
          Q.where('payment_status', Q.notEq('cancelled'))
        )
        .fetch();

      const todaySalesPaise = todayBills.reduce((acc, b) => acc + toPaise(b.finalAmount), 0);
      const todaySales = toRupees(todaySalesPaise);
      const todayCount = todayBills.length;
      const averageBill = todayCount > 0 ? toRupees(Math.round(todaySalesPaise / todayCount)) : 0;

      let todayUpiPaise = 0;
      let todayCashPaise = 0;
      let todayOtherPaise = 0;
      todayBills.forEach(b => {
        const method = (b.paymentMethod || 'cash').toLowerCase();
        const amtPaise = toPaise(b.finalAmount);
        if (method === 'upi') {
          todayUpiPaise += amtPaise;
        } else if (method === 'cash') {
          todayCashPaise += amtPaise;
        } else {
          todayOtherPaise += amtPaise;
        }
      });

      const pendingBills = await this.getBillsCollection()
        .query(Q.where('payment_status', 'pending'))
        .fetch();

      // Products count & low stock
      const allProducts = await this.getProductsCollection().query().fetch();
      const totalProducts = allProducts.length;

      const inventorySettings = await settingsService.getInventorySettings();
      const threshold = inventorySettings.lowStockThreshold || 5;
      const lowStockProducts = allProducts.filter(p => (p.stockQuantity || 0) <= threshold);

      // Recent bills (last 5)
      const recentBills = await this.getBillsCollection()
        .query(Q.sortBy('created_at', Q.desc), Q.take(5))
        .fetch();

      return {
        todaySales,
        todayCount,
        averageBill,
        todayUpiSales: toRupees(todayUpiPaise),
        todayCashSales: toRupees(todayCashPaise),
        todayOtherSales: toRupees(todayOtherPaise),
        dueCount: pendingBills.length,
        totalProducts,
        lowStockCount: lowStockProducts.length,
        lowStockProducts,
        recentBills,
      };
    } catch (error) {
      console.error('Error calculating dashboard stats:', error);
      return {
        todaySales: 0,
        todayCount: 0,
        averageBill: 0,
        todayUpiSales: 0,
        todayCashSales: 0,
        todayOtherSales: 0,
        dueCount: 0,
        totalProducts: 0,
        lowStockCount: 0,
        lowStockProducts: [],
        recentBills: [],
      };
    }
  }
}

export const billingService = new BillingService();
