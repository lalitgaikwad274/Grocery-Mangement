import { database } from '../database';
import { Q } from '@nozbe/watermelondb';

class InventoryService {
  getMovementsCollection() {
    return database.get('inventory_movements');
  }

  getProductsCollection() {
    return database.get('products');
  }

  async adjustStock({ productId, quantityChange, movementType = 'adjustment', remarks = '' }) {
    const change = Number(quantityChange);
    if (!Number.isFinite(change)) {
      throw new Error('Invalid quantity change');
    }

    let result = null;
    await database.write(async () => {
      const product = await this.getProductsCollection().find(productId);
      if (!product) {
        throw new Error(`Product ${productId} not found`);
      }

      const rawPrev = Number(product.stockQuantity);
      const prevStock = Number.isFinite(rawPrev) && rawPrev >= 0 ? rawPrev : 0;
      const newStock = Math.max(0, Number((prevStock + change).toFixed(6)));
      const appliedDelta = Number((newStock - prevStock).toFixed(6));

      await database.batch(
        product.prepareUpdate(p => {
          p.stockQuantity = newStock;
        }),
        this.getMovementsCollection().prepareCreate(m => {
          m.productId = product.id;
          m.barcode = product.barcode || '';
          m.productName = product.name;
          m.movementType = movementType; // 'restock', 'adjustment', 'damage', 'sale', 'return'
          m.quantity = appliedDelta;
          m.previousStock = prevStock;
          m.newStock = newStock;
          m.remarks = remarks || `Stock ${movementType}`;
        })
      );

      result = {
        product,
        previousStock: prevStock,
        newStock,
      };
    });

    return result;
  }

  async getMovements({ productId = null, limit = 50 } = {}) {
    try {
      let conditions = [Q.sortBy('created_at', Q.desc), Q.take(limit)];
      if (productId) {
        conditions.unshift(Q.where('product_id', productId));
      }

      return await this.getMovementsCollection().query(...conditions).fetch();
    } catch (error) {
      console.error('Error fetching inventory movements:', error);
      return [];
    }
  }

  async getInventorySummary() {
    try {
      const products = await this.getProductsCollection().query().fetch();
      let totalStockValue = 0;
      let totalSellingValue = 0;
      let totalItems = 0;

      for (const p of products) {
        const rawQty = Number(p.stockQuantity);
        const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
        const rawBuy = Number(p.purchasePrice);
        const buyPrice = Number.isFinite(rawBuy) && rawBuy > 0 ? rawBuy : 0;
        const rawSell = Number(p.sellingPrice);
        const sellPrice = Number.isFinite(rawSell) && rawSell > 0 ? rawSell : 0;

        totalStockValue += qty * buyPrice;
        totalSellingValue += qty * sellPrice;
        totalItems += qty;
      }

      return {
        totalUniqueProducts: products.length,
        totalItemsCount: Number(totalItems.toFixed(3)),
        totalStockValue: Math.round(totalStockValue * 100) / 100,
        totalSellingValue: Math.round(totalSellingValue * 100) / 100,
      };
    } catch (error) {
      console.error('Error calculating inventory summary:', error);
      return {
        totalUniqueProducts: 0,
        totalItemsCount: 0,
        totalStockValue: 0,
        totalSellingValue: 0,
      };
    }
  }
}

export const inventoryService = new InventoryService();
