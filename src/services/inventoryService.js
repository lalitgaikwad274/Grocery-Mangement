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
    const product = await this.getProductsCollection().find(productId);
    if (!product) {
      throw new Error(`Product ${productId} not found`);
    }

    const prevStock = Number(product.stockQuantity) || 0;
    const change = Number(quantityChange) || 0;
    const newStock = Math.max(0, prevStock + change);

    await database.write(async () => {
      // 1. Update product stock
      await product.update(p => {
        p.stockQuantity = newStock;
      });

      // 2. Log movement record
      await this.getMovementsCollection().create(m => {
        m.productId = product.id;
        m.barcode = product.barcode || '';
        m.productName = product.name;
        m.movementType = movementType; // 'restock', 'adjustment', 'damage', 'sale', 'return'
        m.quantity = change;
        m.previousStock = prevStock;
        m.newStock = newStock;
        m.remarks = remarks || `Stock ${movementType}`;
      });
    });

    return {
      product,
      previousStock: prevStock,
      newStock: newStock,
    };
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
        const qty = Number(p.stockQuantity) || 0;
        const buyPrice = Number(p.purchasePrice) || 0;
        const sellPrice = Number(p.sellingPrice) || 0;

        totalStockValue += qty * buyPrice;
        totalSellingValue += qty * sellPrice;
        totalItems += qty;
      }

      return {
        totalUniqueProducts: products.length,
        totalItemsCount: totalItems,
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
