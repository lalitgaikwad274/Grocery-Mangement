import { DeviceEventEmitter } from 'react-native';
import { database } from '../database';
import { Q } from '@nozbe/watermelondb';
import { settingsService } from './settingsService';
import { convertQuantity } from '../utils/units';

export const BILLS_CHANGED_EVENT = 'BILLS_CHANGED';

// Money utility: calculations in paise (cents) to eliminate floating-point rounding errors
export const toPaise = (rupees) => {
  const num = Number(rupees);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.round(num * 100);
};
export const toRupees = (paise) => {
  const num = Number(paise);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Number((num / 100).toFixed(2));
};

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
    const rawQty = Number(item?.quantity);
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
    const rawPrice = Number(item?.unitPrice);
    const unitPrice = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0;
    const rawDiscount = Number(item?.discount);
    const discountAmount = Number.isFinite(rawDiscount) && rawDiscount > 0 ? rawDiscount : 0;
    const rawTax = Number(item?.taxPercentage);
    const taxRate = Number.isFinite(rawTax) && rawTax > 0 ? rawTax : 0;

    const baseLinePaise = toPaise(qty * unitPrice);
    const lineDiscountPaise = Math.min(toPaise(discountAmount), baseLinePaise);
    const taxablePaise = Math.max(0, baseLinePaise - lineDiscountPaise);

    const taxPaise = Math.round((taxablePaise * taxRate) / 100);
    const totalPaise = taxablePaise + taxPaise;

    return {
      quantity: qty,
      unitPrice,
      discount: toRupees(lineDiscountPaise),
      taxPercentage: taxRate,
      taxAmount: toRupees(taxPaise),
      total: toRupees(totalPaise),
    };
  }

  // Calculate full bill summary
  calculateBillTotals(cartItems = [], billDiscount = 0) {
    let subtotalPaise = 0;
    let itemDiscountPaise = 0;
    let taxTotalPaise = 0;
    let itemsTotalPaise = 0;

    const safeItems = Array.isArray(cartItems) ? cartItems : [];
    const calculatedItems = safeItems.map(item => {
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

    const rawBillDiscount = Number(billDiscount);
    const parsedBillDiscount =
      Number.isFinite(rawBillDiscount) && rawBillDiscount > 0 ? rawBillDiscount : 0;
    const billDiscountPaise = Math.min(toPaise(parsedBillDiscount), itemsTotalPaise);
    const finalAmountPaise = Math.max(0, itemsTotalPaise - billDiscountPaise);

    const totalQty = calculatedItems.reduce((acc, i) => {
      const q = Number(i.quantity);
      return acc + (Number.isFinite(q) && q > 0 ? q : 0);
    }, 0);

    return {
      items: calculatedItems,
      totalItemCount: Number(totalQty.toFixed(3)),
      subtotal: toRupees(subtotalPaise),
      itemDiscountTotal: toRupees(itemDiscountPaise),
      billDiscount: toRupees(billDiscountPaise),
      taxTotal: toRupees(taxTotalPaise),
      finalAmount: toRupees(finalAmountPaise),
    };
  }

  async generateNextBillNumber(prefixOverride = null) {
    let prefix = prefixOverride;
    if (!prefix) {
      const billingSettings = await settingsService.getBillingSettings();
      prefix = billingSettings.billPrefix || 'INV';
    }

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const dateStr = `${year}${month}${day}`;

    const startOfDay = new Date(year, now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const endOfDay = new Date(year, now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

    const billsToday = await this.getBillsCollection()
      .query(Q.where('created_at', Q.between(startOfDay, endOfDay)))
      .fetch();

    let maxSeq = billsToday.length;
    const seqRegex = /-(\d+)$/;
    for (const b of billsToday) {
      const match = String(b.billNumber || '').match(seqRegex);
      if (match) {
        const parsedSeq = parseInt(match[1], 10);
        if (Number.isFinite(parsedSeq) && parsedSeq > maxSeq) {
          maxSeq = parsedSeq;
        }
      }
    }

    const sequence = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}-${dateStr}-${sequence}`;
  }

  // Save bill atomically inside database transaction
  async createBill({
    customer = {},
    items = [],
    billDiscount = 0,
    paymentMethod = 'cash',
    paymentStatus = 'paid',
    notes = '',
  }) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Cannot create an empty bill. Add items first.');
    }

    const hasInvalidQty = items.some(item => {
      const q = Number(item?.quantity);
      return !Number.isFinite(q) || q <= 0;
    });
    if (hasInvalidQty) {
      throw new Error('All items must have a valid quantity greater than 0.');
    }

    const [inventorySettings, billingSettings] = await Promise.all([
      settingsService.getInventorySettings(),
      settingsService.getBillingSettings(),
    ]);
    const trackInventory = inventorySettings.enableStockTracking;
    const billPrefix = billingSettings.billPrefix || 'INV';

    const summary = this.calculateBillTotals(items, billDiscount);

    let createdBill = null;

    await database.write(async () => {
      // Generate bill number inside writer so concurrent calls serialize cleanly
      const billNumber = await this.generateNextBillNumber(billPrefix);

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
        bill.paymentStatus = paymentStatus === 'pending' ? 'pending' : 'paid';
        bill.notes = (notes || '').trim();
      });

      const batchOps = [];

      // 2. Prepare BillItems records (snapshots) & stock updates
      for (const item of summary.items) {
        const rawPid = item.productId || item.id || '';
        const resolvedProductId = String(rawPid).startsWith('manual-') ? '' : rawPid;
        const itemQty = Number(item.quantity) || 0;

        batchOps.push(
          this.getBillItemsCollection().prepareCreate(billItem => {
            billItem.billId = createdBill.id;
            billItem.productId = resolvedProductId;
            billItem.barcode = item.barcode || '';
            billItem.productName = item.name || item.productName || 'Item';
            billItem.unit = item.unit || 'pcs';
            billItem.unitPrice = Number(item.unitPrice) || 0;
            billItem.purchasePrice = Number(item.purchasePrice) || 0;
            billItem.quantity = itemQty;
            billItem.discount = Number(item.discount) || 0;
            billItem.taxPercentage = Number(item.taxPercentage) || 0;
            billItem.taxAmount = Number(item.taxAmount) || 0;
            billItem.total = Number(item.total) || 0;
          })
        );

        // 3. Deduct inventory if enabled
        if (trackInventory && resolvedProductId) {
          let product = null;
          try {
            product = await this.getProductsCollection().find(resolvedProductId);
          } catch (_) {
            product = null;
          }
          if (product) {
            const prevStock = Number(product.stockQuantity) || 0;
            const soldQty = convertQuantity(
              itemQty,
              item.unit || product.unit,
              product.unit
            );
            const newStock = Math.max(0, Number((prevStock - soldQty).toFixed(6)));
            const appliedDelta = Number((newStock - prevStock).toFixed(6));

            batchOps.push(
              product.prepareUpdate(p => {
                p.stockQuantity = newStock;
              }),
              this.getInventoryCollection().prepareCreate(movement => {
                movement.productId = product.id;
                movement.barcode = product.barcode || '';
                movement.productName = product.name;
                movement.movementType = 'sale';
                movement.quantity = appliedDelta;
                movement.previousStock = prevStock;
                movement.newStock = newStock;
                movement.referenceId = createdBill.id;
                movement.remarks = `Sold on ${createdBill.billNumber}`;
              })
            );
          }
        }
      }

      if (batchOps.length > 0) {
        await database.batch(...batchOps);
      }
    });

    DeviceEventEmitter.emit(BILLS_CHANGED_EVENT);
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

  async _prepareStockReturnOps(bill, items, remarksPrefix) {
    const ops = [];
    const qtyByProductId = new Map();

    for (const item of items) {
      if (!item?.productId) {
        continue;
      }
      const rawItemQty = Number(item.quantity);
      const itemQty = Number.isFinite(rawItemQty) && rawItemQty > 0 ? rawItemQty : 0;
      if (itemQty <= 0) {
        continue;
      }
      if (!qtyByProductId.has(item.productId)) {
        qtyByProductId.set(item.productId, []);
      }
      qtyByProductId.get(item.productId).push({
        quantity: itemQty,
        unit: item.unit,
      });
    }

    for (const [productId, entries] of qtyByProductId.entries()) {
      let product = null;
      try {
        product = await this.getProductsCollection().find(productId);
      } catch (_) {
        product = null;
      }
      if (!product) {
        continue;
      }

      const prevStock = Number(product.stockQuantity) || 0;
      let totalReturnQty = 0;
      for (const entry of entries) {
        const converted = convertQuantity(
          entry.quantity,
          entry.unit || product.unit,
          product.unit
        );
        if (Number.isFinite(converted) && converted > 0) {
          totalReturnQty += converted;
        }
      }
      totalReturnQty = Number(totalReturnQty.toFixed(6));
      if (totalReturnQty <= 0) {
        continue;
      }

      const newStock = Number((prevStock + totalReturnQty).toFixed(6));
      ops.push(
        product.prepareUpdate(p => {
          p.stockQuantity = newStock;
        }),
        this.getInventoryCollection().prepareCreate(movement => {
          movement.productId = product.id;
          movement.barcode = product.barcode || '';
          movement.productName = product.name;
          movement.movementType = 'return';
          movement.quantity = totalReturnQty;
          movement.previousStock = prevStock;
          movement.newStock = newStock;
          movement.referenceId = bill.id;
          movement.remarks = `${remarksPrefix} ${bill.billNumber}`;
        })
      );
    }

    return ops;
  }

  // Cancel bill & restore stock
  async cancelBill(billId, reason = '') {
    const inventorySettings = await settingsService.getInventorySettings();
    const trackInventory = inventorySettings.enableStockTracking;

    await database.write(async () => {
      const billDetails = await this.getBillWithItems(billId);
      if (!billDetails || !billDetails.bill) {
        throw new Error(`Bill ${billId} not found`);
      }

      const { bill, items } = billDetails;
      if (bill.paymentStatus === 'cancelled') {
        throw new Error('Bill is already cancelled');
      }

      const batchOps = [
        bill.prepareUpdate(b => {
          b.paymentStatus = 'cancelled';
          b.notes = [b.notes, `Cancelled: ${reason || 'Customer request'}`]
            .filter(Boolean)
            .join(' | ');
        }),
      ];

      // Restore stock if inventory tracking is enabled
      if (trackInventory) {
        const stockOps = await this._prepareStockReturnOps(
          bill,
          items,
          'Restocked from cancelled bill'
        );
        batchOps.push(...stockOps);
      }

      await database.batch(...batchOps);
    });

    DeviceEventEmitter.emit(BILLS_CHANGED_EVENT);
    return true;
  }

  // Update bill payment status between 'paid' and 'pending' (unpaid)
  async updatePaymentStatus(billId, nextStatus) {
    if (nextStatus !== 'paid' && nextStatus !== 'pending') {
      throw new Error('Payment status must be either paid or pending.');
    }

    let updatedBill = null;

    await database.write(async () => {
      const bill = await this.getBillsCollection().find(billId);
      if (!bill) {
        throw new Error(`Bill ${billId} not found`);
      }
      if (bill.paymentStatus === 'cancelled') {
        throw new Error('Cannot change payment status of a cancelled bill.');
      }
      if (bill.paymentStatus === nextStatus) {
        updatedBill = bill;
        return;
      }

      updatedBill = await bill.update(b => {
        b.paymentStatus = nextStatus;
      });
    });

    DeviceEventEmitter.emit(BILLS_CHANGED_EVENT);
    return updatedBill;
  }

  // Return items: restore sold quantities to inventory and delete bill + bill items
  async returnAndDeleteBill(billId) {
    const inventorySettings = await settingsService.getInventorySettings();
    const trackInventory = inventorySettings.enableStockTracking;

    await database.write(async () => {
      const billDetails = await this.getBillWithItems(billId);
      if (!billDetails || !billDetails.bill) {
        throw new Error(`Bill ${billId} not found`);
      }

      const { bill, items } = billDetails;
      const batchOps = [];

      if (trackInventory && bill.paymentStatus !== 'cancelled') {
        const stockOps = await this._prepareStockReturnOps(
          bill,
          items,
          'Returned & restocked from deleted bill'
        );
        batchOps.push(...stockOps);
      }

      for (const item of items) {
        batchOps.push(item.prepareDestroyPermanently());
      }
      batchOps.push(bill.prepareDestroyPermanently());

      await database.batch(...batchOps);
    });

    DeviceEventEmitter.emit(BILLS_CHANGED_EVENT);
    return true;
  }

  // Update bill payment status between 'paid' and 'pending' (unpaid)
  async updatePaymentStatus(billId, nextStatus) {
    if (nextStatus !== 'paid' && nextStatus !== 'pending') {
      throw new Error('Payment status must be either paid or pending.');
    }

    let updatedBill = null;

    await database.write(async () => {
      const bill = await this.getBillsCollection().find(billId);
      if (!bill) {
        throw new Error(`Bill ${billId} not found`);
      }
      if (bill.paymentStatus === 'cancelled') {
        throw new Error('Cannot change payment status of a cancelled bill.');
      }
      if (bill.paymentStatus === nextStatus) {
        updatedBill = bill;
        return;
      }

      updatedBill = await bill.update(b => {
        b.paymentStatus = nextStatus;
      });
    });

    DeviceEventEmitter.emit(BILLS_CHANGED_EVENT);
    return updatedBill;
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
      const rawThreshold = Number(inventorySettings.lowStockThreshold);
      const threshold = Number.isFinite(rawThreshold) && rawThreshold >= 0 ? rawThreshold : 5;
      const lowStockProducts = allProducts.filter(p => (p.stockQuantity || 0) <= threshold);

      // Recent bills (last 5)
      const fetchedRecentBills = await this.getBillsCollection()
        .query(Q.sortBy('created_at', Q.desc), Q.take(5))
        .fetch();
      const recentBills = fetchedRecentBills.filter(b => b && b._raw?._status !== 'deleted');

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

  /**
   * Compute sales analytics (revenue, comparison vs previous period, chart buckets,
   * payments breakdown, units sold, estimated profit, and top products) for a range.
   * @param {'today'|'7d'|'30d'|'month'|'all'} range
   */
  async getSalesAnalytics(range = 'today') {
    const emptyResult = {
      range,
      totalSales: 0,
      totalBills: 0,
      avgBill: 0,
      unitsSold: 0,
      estimatedProfit: 0,
      comparisonPercent: null,
      comparisonPeriodKey: null,
      collectedAmount: 0,
      collectedCount: 0,
      dueAmount: 0,
      dueCount: 0,
      chartBuckets: [],
      topProducts: [],
    };

    try {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
      const DAY_MS = 24 * 60 * 60 * 1000;

      let startMs = null;
      let endMs = endOfToday;
      let prevStartMs = null;
      let prevEndMs = null;
      let comparisonPeriodKey = null;

      if (range === 'today') {
        startMs = startOfToday;
        prevStartMs = startOfToday - DAY_MS;
        prevEndMs = startOfToday - 1;
        comparisonPeriodKey = 'yesterday';
      } else if (range === '7d') {
        startMs = startOfToday - 6 * DAY_MS;
        prevStartMs = startMs - 7 * DAY_MS;
        prevEndMs = startMs - 1;
        comparisonPeriodKey = 'prev7d';
      } else if (range === '30d') {
        startMs = startOfToday - 29 * DAY_MS;
        prevStartMs = startMs - 30 * DAY_MS;
        prevEndMs = startMs - 1;
        comparisonPeriodKey = 'prev30d';
      } else if (range === 'month') {
        startMs = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0).getTime();
        prevStartMs = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0).getTime();
        prevEndMs = startMs - 1;
        comparisonPeriodKey = 'prev6m';
      } else if (range === 'years') {
        startMs = new Date(now.getFullYear() - 5, 0, 1, 0, 0, 0, 0).getTime();
        prevStartMs = new Date(now.getFullYear() - 11, 0, 1, 0, 0, 0, 0).getTime();
        prevEndMs = startMs - 1;
        comparisonPeriodKey = 'prev6y';
      }

      const currentConditions = [Q.where('payment_status', Q.notEq('cancelled'))];
      if (startMs !== null) {
        currentConditions.push(Q.where('created_at', Q.between(startMs, endMs)));
      }

      const bills = await this.getBillsCollection()
        .query(...currentConditions, Q.sortBy('created_at', Q.desc))
        .fetch();

      let comparisonPercent = null;
      if (prevStartMs !== null && prevEndMs !== null) {
        const prevBills = await this.getBillsCollection()
          .query(
            Q.where('payment_status', Q.notEq('cancelled')),
            Q.where('created_at', Q.between(prevStartMs, prevEndMs))
          )
          .fetch();
        const prevSalesPaise = prevBills.reduce((acc, b) => acc + toPaise(b.finalAmount), 0);
        const curSalesPaise = bills.reduce((acc, b) => acc + toPaise(b.finalAmount), 0);
        if (prevSalesPaise > 0) {
          comparisonPercent = Math.round(((curSalesPaise - prevSalesPaise) / prevSalesPaise) * 100);
        }
      }

      let totalSalesPaise = 0;
      let collectedPaise = 0;
      let collectedCount = 0;
      let duePaise = 0;
      let dueCount = 0;

      bills.forEach(bill => {
        const amtPaise = toPaise(bill.finalAmount);
        totalSalesPaise += amtPaise;
        if ((bill.paymentStatus || '').toLowerCase() === 'pending') {
          duePaise += amtPaise;
          dueCount += 1;
        } else {
          collectedPaise += amtPaise;
          collectedCount += 1;
        }
      });

      const totalBills = bills.length;
      const avgBill = totalBills > 0 ? toRupees(Math.round(totalSalesPaise / totalBills)) : 0;

      // Build chart buckets
      let buckets = [];
      if (range === 'today') {
        const defs = [
          { label: '9a', match: h => h < 11 },
          { label: '11a', match: h => h >= 11 && h < 13 },
          { label: '1p', match: h => h >= 13 && h < 15 },
          { label: '3p', match: h => h >= 15 && h < 17 },
          { label: '5p', match: h => h >= 17 && h < 19 },
          { label: '7p', match: h => h >= 19 },
        ];
        buckets = defs.map(d => ({ label: d.label, paise: 0, match: d.match }));
        bills.forEach(bill => {
          const ts = bill.createdAt instanceof Date ? bill.createdAt.getTime() : Number(bill.createdAt);
          const hour = new Date(ts).getHours();
          const bucket = buckets.find(b => b.match(hour));
          if (bucket) {
            bucket.paise += toPaise(bill.finalAmount);
          }
        });
      } else if (range === '7d') {
        const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        buckets = Array.from({ length: 7 }, (_, i) => {
          const dStart = startOfToday - (6 - i) * DAY_MS;
          const d = new Date(dStart);
          return { label: dayNames[d.getDay()], start: dStart, end: dStart + DAY_MS - 1, paise: 0 };
        });
        bills.forEach(bill => {
          const ts = bill.createdAt instanceof Date ? bill.createdAt.getTime() : Number(bill.createdAt);
          const bucket = buckets.find(b => ts >= b.start && ts <= b.end);
          if (bucket) {
            bucket.paise += toPaise(bill.finalAmount);
          }
        });
      } else if (range === '30d') {
        buckets = Array.from({ length: 6 }, (_, i) => {
          const bStart = startOfToday - (29 - i * 5) * DAY_MS;
          const bEnd = i === 5 ? endOfToday : bStart + 5 * DAY_MS - 1;
          const d = new Date(bStart);
          const label = `${d.getDate()}/${d.getMonth() + 1}`;
          return { label, start: bStart, end: bEnd, paise: 0 };
        });
        bills.forEach(bill => {
          const ts = bill.createdAt instanceof Date ? bill.createdAt.getTime() : Number(bill.createdAt);
          const bucket = buckets.find(b => ts >= b.start && ts <= b.end);
          if (bucket) {
            bucket.paise += toPaise(bill.finalAmount);
          }
        });
      } else if (range === 'month') {
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        buckets = Array.from({ length: 6 }, (_, i) => {
          const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
          const mStart = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
          const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
          return { label: monthNames[d.getMonth()], start: mStart, end: mEnd, paise: 0 };
        });
        bills.forEach(bill => {
          const ts = bill.createdAt instanceof Date ? bill.createdAt.getTime() : Number(bill.createdAt);
          const bucket = buckets.find(b => ts >= b.start && ts <= b.end);
          if (bucket) {
            bucket.paise += toPaise(bill.finalAmount);
          }
        });
      } else {
        buckets = Array.from({ length: 6 }, (_, i) => {
          const year = now.getFullYear() - (5 - i);
          const yStart = new Date(year, 0, 1, 0, 0, 0, 0).getTime();
          const yEnd = new Date(year, 11, 31, 23, 59, 59, 999).getTime();
          return { label: String(year), start: yStart, end: yEnd, paise: 0 };
        });
        bills.forEach(bill => {
          const ts = bill.createdAt instanceof Date ? bill.createdAt.getTime() : Number(bill.createdAt);
          const bucket = buckets.find(b => ts >= b.start && ts <= b.end);
          if (bucket) {
            bucket.paise += toPaise(bill.finalAmount);
          }
        });
      }

      const maxBucketPaise = buckets.reduce((m, b) => Math.max(m, b.paise), 0);
      const chartBuckets = buckets.map(b => ({
        label: b.label,
        value: toRupees(b.paise),
        ratio: maxBucketPaise > 0 ? b.paise / maxBucketPaise : 0,
        isPeak: maxBucketPaise > 0 && b.paise === maxBucketPaise,
      }));

      // Aggregate bill items for units sold, estimated profit, and top products
      const billIds = bills.map(b => b.id);
      const billItems = [];
      for (let i = 0; i < billIds.length; i += 400) {
        const chunk = billIds.slice(i, i + 400);
        if (chunk.length > 0) {
          const rows = await this.getBillItemsCollection()
            .query(Q.where('bill_id', Q.oneOf(chunk)))
            .fetch();
          billItems.push(...rows);
        }
      }

      let unitsSold = 0;
      let estimatedProfitPaise = 0;
      const productMap = new Map();

      billItems.forEach(item => {
        const qty = Number(item.quantity) || 0;
        const lineTotalPaise = toPaise(item.total);
        const lineTaxPaise = toPaise(item.taxAmount);
        const purchasePrice = Number(item.purchasePrice) || 0;

        unitsSold += qty;

        if (purchasePrice > 0 && qty > 0) {
          const costPaise = Math.round(toPaise(purchasePrice) * qty);
          const netRevenuePaise = Math.max(0, lineTotalPaise - lineTaxPaise);
          estimatedProfitPaise += netRevenuePaise - costPaise;
        }

        const key = item.productId || item.productName || 'unknown';
        const existing = productMap.get(key) || {
          id: key,
          name: item.productName || 'Unnamed product',
          revenuePaise: 0,
          units: 0,
        };
        existing.revenuePaise += lineTotalPaise;
        existing.units += qty;
        productMap.set(key, existing);
      });

      const sortedProducts = Array.from(productMap.values()).sort(
        (a, b) => b.revenuePaise - a.revenuePaise
      );
      const maxProductRevenuePaise =
        sortedProducts.length > 0 ? sortedProducts[0].revenuePaise : 0;

      const topProducts = sortedProducts.map(p => ({
        id: p.id,
        name: p.name,
        revenue: toRupees(p.revenuePaise),
        units: Math.round(p.units * 1000) / 1000,
        shareRatio:
          maxProductRevenuePaise > 0 ? p.revenuePaise / maxProductRevenuePaise : 0,
      }));

      return {
        range,
        totalSales: toRupees(totalSalesPaise),
        totalBills,
        avgBill,
        unitsSold: Math.round(unitsSold * 1000) / 1000,
        estimatedProfit: toRupees(estimatedProfitPaise),
        comparisonPercent,
        comparisonPeriodKey,
        collectedAmount: toRupees(collectedPaise),
        collectedCount,
        dueAmount: toRupees(duePaise),
        dueCount,
        chartBuckets,
        topProducts,
      };
    } catch (error) {
      console.error('Error calculating sales analytics:', error);
      return emptyResult;
    }
  }
}

export const billingService = new BillingService();
