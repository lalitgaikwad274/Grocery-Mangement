import { database } from '../database';
import { Q } from '@nozbe/watermelondb';
import { sanitizeBarcode, barcodesMatch } from '../utils/barcode';

export const DEFAULT_PRODUCT_CATEGORIES = [
  'Grocery',
  'Snacks',
  'Beverages',
  'Personal Care',
  'Dairy',
  'Pharmacy',
  'General',
];

class ProductService {
  getCollection() {
    return database.get('products');
  }

  async getAllProducts() {
    return await this.getCollection().query().fetch();
  }

  async getProducts({ search = '', category = 'All', sortBy = 'name', sortOrder = 'asc' } = {}) {
    try {
      let conditions = [];

      if (category && category !== 'All') {
        conditions.push(Q.where('category', category));
      }

      let query = this.getCollection().query(...conditions);
      let products = await query.fetch();

      // Client-side filtering for case-insensitive search and barcode match
      if (search && search.trim().length > 0) {
        const queryTerm = search.trim().toLowerCase();
        products = products.filter(p => {
          const nameMatch = p.name && p.name.toLowerCase().includes(queryTerm);
          const barcodeMatch = p.barcode && p.barcode.toLowerCase().includes(queryTerm);
          const brandMatch = p.brand && p.brand.toLowerCase().includes(queryTerm);
          return nameMatch || barcodeMatch || brandMatch;
        });
      }

      // Sorting
      products.sort((a, b) => {
        let valA, valB;
        if (sortBy === 'price') {
          valA = a.sellingPrice || 0;
          valB = b.sellingPrice || 0;
        } else if (sortBy === 'stock') {
          valA = a.stockQuantity || 0;
          valB = b.stockQuantity || 0;
        } else if (sortBy === 'createdAt') {
          valA = a.createdAt ? a.createdAt.getTime() : 0;
          valB = b.createdAt ? b.createdAt.getTime() : 0;
        } else {
          // Default: name
          valA = (a.name || '').toLowerCase();
          valB = (b.name || '').toLowerCase();
        }

        if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
        if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
        return 0;
      });

      return products;
    } catch (error) {
      console.error('Error fetching products:', error);
      return [];
    }
  }

  async getProductById(id) {
    try {
      return await this.getCollection().find(id);
    } catch (error) {
      console.error(`Product with ID ${id} not found:`, error);
      return null;
    }
  }

  async getProductByBarcode(barcode) {
    const cleanBarcode = sanitizeBarcode(barcode);
    if (!cleanBarcode) return null;
    try {
      const exactRecords = await this.getCollection()
        .query(Q.where('barcode', cleanBarcode))
        .fetch();
      if (exactRecords.length > 0) {
        return exactRecords[0];
      }

      // Fallback: match normalized variants (leading zeros, spaces, dashes, GS1 GTIN prefixes, case)
      const candidates = await this.getCollection()
        .query(Q.where('barcode', Q.notEq('')))
        .fetch();
      const matched = candidates.find(p => barcodesMatch(p.barcode, cleanBarcode));
      return matched || null;
    } catch (error) {
      console.error(`Error finding product by barcode ${barcode}:`, error);
      return null;
    }
  }

  async getProductByName(name) {
    const cleanName = (name || '').trim().toLowerCase();
    if (!cleanName) return null;
    try {
      const products = await this.getAllProducts();
      const matched = products.find(
        p => (p.name || '').trim().toLowerCase() === cleanName
      );
      return matched || null;
    } catch (error) {
      console.error(`Error finding product by name ${name}:`, error);
      return null;
    }
  }

  async findExistingProduct({ barcode = '', name = '' } = {}) {
    const byBarcode = await this.getProductByBarcode(barcode);
    if (byBarcode) {
      return { product: byBarcode, matchedBy: 'barcode' };
    }
    const byName = await this.getProductByName(name);
    if (byName) {
      return { product: byName, matchedBy: 'name' };
    }
    return null;
  }

  async isBarcodeTaken(barcode, excludeId = null) {
    const cleanBarcode = sanitizeBarcode(barcode);
    if (!cleanBarcode) return false;
    const candidates = await this.getCollection()
      .query(Q.where('barcode', Q.notEq('')))
      .fetch();
    const matches = candidates.filter(p => barcodesMatch(p.barcode, cleanBarcode));
    if (matches.length === 0) return false;
    if (excludeId && matches.every(p => p.id === excludeId)) return false;
    return true;
  }

  async createProduct(data) {
    const {
      barcode = '',
      name,
      brand = '',
      category = 'General',
      unit = 'pcs',
      mrp = 0,
      sellingPrice = 0,
      purchasePrice = 0,
      stockQuantity = 0,
      taxPercentage = 0,
      description = '',
      imageUri = '',
    } = data;

    if (!name || !name.trim()) {
      throw new Error('Product name is required');
    }

    const cleanBarcode = sanitizeBarcode(barcode);
    if (cleanBarcode) {
      const exists = await this.isBarcodeTaken(cleanBarcode);
      if (exists) {
        throw new Error(`A product with barcode "${cleanBarcode}" already exists.`);
      }
    }

    let createdProduct = null;
    await database.write(async () => {
      createdProduct = await this.getCollection().create(product => {
        product.barcode = cleanBarcode;
        product.name = name.trim();
        product.brand = (brand || '').trim();
        product.category = (category || 'General').trim();
        product.unit = (unit || 'pcs').trim();
        product.mrp = Number(mrp) || 0;
        product.sellingPrice = Number(sellingPrice) || 0;
        product.purchasePrice = Number(purchasePrice) || 0;
        product.stockQuantity = Number(stockQuantity) || 0;
        product.taxPercentage = Number(taxPercentage) || 0;
        product.description = (description || '').trim();
        product.imageUri = (imageUri || '').trim();
      });
    });

    return createdProduct;
  }

  async updateProduct(id, data) {
    const product = await this.getProductById(id);
    if (!product) {
      throw new Error(`Product not found with ID ${id}`);
    }

    const {
      barcode,
      name,
      brand,
      category,
      unit,
      mrp,
      sellingPrice,
      purchasePrice,
      stockQuantity,
      taxPercentage,
      description,
      imageUri,
    } = data;

    const cleanBarcode = barcode !== undefined ? sanitizeBarcode(barcode) : undefined;
    if (cleanBarcode) {
      const exists = await this.isBarcodeTaken(cleanBarcode, id);
      if (exists) {
        throw new Error(`A product with barcode "${cleanBarcode}" already exists.`);
      }
    }

    await database.write(async () => {
      await product.update(p => {
        if (cleanBarcode !== undefined) p.barcode = cleanBarcode;
        if (name !== undefined) p.name = name.trim();
        if (brand !== undefined) p.brand = brand ? brand.trim() : '';
        if (category !== undefined) p.category = category ? category.trim() : 'General';
        if (unit !== undefined) p.unit = unit ? unit.trim() : 'pcs';
        if (mrp !== undefined) p.mrp = Number(mrp) || 0;
        if (sellingPrice !== undefined) p.sellingPrice = Number(sellingPrice) || 0;
        if (purchasePrice !== undefined) p.purchasePrice = Number(purchasePrice) || 0;
        if (stockQuantity !== undefined) p.stockQuantity = Number(stockQuantity) || 0;
        if (taxPercentage !== undefined) p.taxPercentage = Number(taxPercentage) || 0;
        if (description !== undefined) p.description = description ? description.trim() : '';
        if (imageUri !== undefined) p.imageUri = imageUri ? imageUri.trim() : '';
      });
    });

    return product;
  }

  async deleteProduct(id) {
    const product = await this.getProductById(id);
    if (!product) return false;

    await database.write(async () => {
      // Mark as deleted in WatermelonDB
      await product.markAsDeleted();
    });
    return true;
  }

  async getCategories() {
    try {
      const products = await this.getAllProducts();
      const set = new Set(['General']);
      products.forEach(p => {
        if (p.category && p.category.trim()) {
          set.add(p.category.trim());
        }
      });
      return ['All', ...Array.from(set).sort()];
    } catch (error) {
      console.error('Error getting categories:', error);
      return ['All', ...DEFAULT_PRODUCT_CATEGORIES];
    }
  }

  async getLowStockProducts(threshold = 5) {
    try {
      const records = await this.getCollection()
        .query(Q.where('stock_quantity', Q.lte(threshold)))
        .fetch();
      return records;
    } catch (error) {
      console.error('Error fetching low stock products:', error);
      return [];
    }
  }

  async loadDemoProducts() {
    const demoItems = [
      {
        barcode: '8901030865412',
        name: 'Tata Tea Gold 500g',
        brand: 'Tata Tea',
        category: 'Beverages',
        unit: 'box',
        mrp: 320,
        sellingPrice: 299,
        purchasePrice: 260,
        stockQuantity: 24,
        taxPercentage: 5,
        description: 'Rich taste & aroma blend with gently rolled 15% long leaves',
      },
      {
        barcode: '8901058852357',
        name: 'Maggi 2-Minute Noodles 70g',
        brand: 'Nestle',
        category: 'Snacks',
        unit: 'pcs',
        mrp: 14,
        sellingPrice: 14,
        purchasePrice: 11.5,
        stockQuantity: 72,
        taxPercentage: 12,
        description: 'Instant noodles with tastemaker masala',
      },
      {
        barcode: '8901725181222',
        name: 'Aashirvaad Shudh Chakki Atta 5kg',
        brand: 'Aashirvaad',
        category: 'Grocery',
        unit: 'bag',
        mrp: 275,
        sellingPrice: 255,
        purchasePrice: 230,
        stockQuantity: 15,
        taxPercentage: 0,
        description: '100% pure whole wheat flour with natural dietary fibres',
      },
      {
        barcode: '8901491101838',
        name: 'Fortune Sunlite Refined Sunflower Oil 1L',
        brand: 'Fortune',
        category: 'Grocery',
        unit: 'ltr',
        mrp: 155,
        sellingPrice: 142,
        purchasePrice: 128,
        stockQuantity: 30,
        taxPercentage: 5,
        description: 'Light and healthy edible cooking oil',
      },
      {
        barcode: '8901030383848',
        name: 'Dettol Original Soap 125g',
        brand: 'Dettol',
        category: 'Personal Care',
        unit: 'pcs',
        mrp: 45,
        sellingPrice: 42,
        purchasePrice: 34,
        stockQuantity: 40,
        taxPercentage: 18,
        description: 'Antibacterial germ protection bath soap',
      },
      {
        barcode: '8901314010522',
        name: 'Colgate Strong Teeth Toothpaste 200g',
        brand: 'Colgate',
        category: 'Personal Care',
        unit: 'pcs',
        mrp: 130,
        sellingPrice: 118,
        purchasePrice: 98,
        stockQuantity: 28,
        taxPercentage: 18,
        description: 'Amino Shakti calcium boost cavity protection',
      },
      {
        barcode: '8901262010054',
        name: 'Amul Butter 100g',
        brand: 'Amul',
        category: 'Dairy',
        unit: 'pcs',
        mrp: 58,
        sellingPrice: 56,
        purchasePrice: 50,
        stockQuantity: 18,
        taxPercentage: 12,
        description: 'Pasteurized salted table butter',
      },
      {
        barcode: '8901719104039',
        name: 'Parle-G Gold Biscuits 1kg',
        brand: 'Parle',
        category: 'Snacks',
        unit: 'box',
        mrp: 120,
        sellingPrice: 110,
        purchasePrice: 95,
        stockQuantity: 4, // Low stock demo!
        taxPercentage: 5,
        description: 'Crispy glucose milk biscuits',
      },
      {
        barcode: '8904004400125',
        name: 'Dolo 650mg Paracetamol (15 Tabs)',
        brand: 'Micro Labs',
        category: 'Pharmacy',
        unit: 'strip',
        mrp: 34,
        sellingPrice: 32,
        purchasePrice: 24,
        stockQuantity: 50,
        taxPercentage: 12,
        description: 'Fast relief from fever and mild-to-moderate pain',
      },
      {
        barcode: '8901063142017',
        name: 'Madhur Pure & Hygienic Sugar 1kg',
        brand: 'Madhur',
        category: 'Grocery',
        unit: 'kg',
        mrp: 55,
        sellingPrice: 50,
        purchasePrice: 44,
        stockQuantity: 3, // Low stock demo!
        taxPercentage: 5,
        description: 'Sulfur-free crystal refined sugar',
      },
    ];

    let count = 0;
    for (const item of demoItems) {
      const existing = await this.getProductByBarcode(item.barcode);
      if (!existing) {
        await this.createProduct(item);
        count++;
      }
    }
    return count;
  }
}

export const productService = new ProductService();
