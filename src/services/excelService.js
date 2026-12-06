import { DeviceEventEmitter } from 'react-native';
import * as XLSX from 'xlsx';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import { database } from '../database';
import { Q } from '@nozbe/watermelondb';
import { settingsService } from './settingsService';
import { BILLS_CHANGED_EVENT } from './billingService';
import { sanitizeBarcode, getBarcodeVariants } from '../utils/barcode';

const parseFiniteNumber = (val, fallback = 0) => {
  if (val === undefined || val === null || val === '') {
    return fallback;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : NaN;
};

const parseTimestamp = (val, fallback = Date.now()) => {
  if (!val) return fallback;
  const ts = new Date(val).getTime();
  return Number.isFinite(ts) ? ts : fallback;
};

const getTimestampString = () => {
  const now = new Date();
  const pad = num => String(num).padStart(2, '0');
  const yyyy = now.getFullYear();
  const MM = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  return `${yyyy}-${MM}-${dd}_${hh}-${mm}-${ss}`;
};

class ExcelService {
  getBackupDir() {
    return RNFS.DocumentDirectoryPath;
  }

  // Helper to share exported file using Android system share sheet
  async shareExcelFile(filePath, title = 'Export File') {
    const fileExists = await RNFS.exists(filePath);
    if (!fileExists) {
      throw new Error(`File not found at ${filePath}`);
    }

    const shareOptions = {
      title,
      url: `file://${filePath}`,
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      failOnCancel: false,
    };

    return await Share.open(shareOptions);
  }

  // 1. FULL BACKUP EXPORT
  async exportFullBackup() {
    try {
      const wb = XLSX.utils.book_new();

      // Sheet 1: Products
      const products = await database.get('products').query().fetch();
      const productRows = products.map(p => ({
        'Product ID': p.id,
        'Barcode': p.barcode || '',
        'Product Name': p.name || '',
        'Brand': p.brand || '',
        'Category': p.category || '',
        'Unit': p.unit || 'pcs',
        'MRP': p.mrp || 0,
        'Selling Price': p.sellingPrice || 0,
        'Purchase Price': p.purchasePrice || 0,
        'Stock Quantity': p.stockQuantity || 0,
        'Tax Percentage': p.taxPercentage || 0,
        'Description': p.description || '',
        'Image URI': p.imageUri || '',
        'Created At': p.createdAt ? p.createdAt.toISOString() : '',
        'Updated At': p.updatedAt ? p.updatedAt.toISOString() : '',
      }));
      const wsProducts = XLSX.utils.json_to_sheet(productRows);
      XLSX.utils.book_append_sheet(wb, wsProducts, 'Products');

      // Sheet 2: Bills
      const bills = await database.get('bills').query().fetch();
      const billRows = bills.map(b => ({
        'Bill ID': b.id,
        'Bill Number': b.billNumber || '',
        'Date': b.createdAt ? b.createdAt.toISOString() : '',
        'Customer': [b.customerName, b.customerPhone].filter(Boolean).join(' - '),
        'Customer Name': b.customerName || '',
        'Customer Phone': b.customerPhone || '',
        'Customer Address': b.customerAddress || '',
        'Subtotal': b.subtotal || 0,
        'Item Discount': b.itemDiscountTotal || 0,
        'Bill Discount': b.billDiscount || 0,
        'Discount': (b.itemDiscountTotal || 0) + (b.billDiscount || 0),
        'Tax': b.taxTotal || 0,
        'Total': b.finalAmount || 0,
        'Payment Method': b.paymentMethod || 'cash',
        'Status': b.paymentStatus || 'paid',
        'Notes': b.notes || '',
      }));
      const wsBills = XLSX.utils.json_to_sheet(billRows);
      XLSX.utils.book_append_sheet(wb, wsBills, 'Bills');

      // Sheet 3: Bill_Items
      const billItems = await database.get('bill_items').query().fetch();
      const billItemRows = billItems.map(item => ({
        'Bill Item ID': item.id,
        'Bill ID': item.billId || '',
        'Product ID': item.productId || '',
        'Barcode': item.barcode || '',
        'Product Name': item.productName || '',
        'Unit': item.unit || 'pcs',
        'Unit Price': item.unitPrice || 0,
        'Purchase Price': item.purchasePrice || 0,
        'Quantity': item.quantity || 0,
        'Discount': item.discount || 0,
        'Tax Percentage': item.taxPercentage || 0,
        'Tax': item.taxAmount || 0,
        'Total': item.total || 0,
      }));
      const wsBillItems = XLSX.utils.json_to_sheet(billItemRows);
      XLSX.utils.book_append_sheet(wb, wsBillItems, 'Bill_Items');

      // Sheet 4: Inventory
      const movements = await database.get('inventory_movements').query().fetch();
      const movementRows = movements.map(m => ({
        'Movement ID': m.id,
        'Product ID': m.productId || '',
        'Barcode': m.barcode || '',
        'Product Name': m.productName || '',
        'Movement Type': m.movementType || '',
        'Quantity': m.quantity || 0,
        'Previous Stock': m.previousStock || 0,
        'New Stock': m.newStock || 0,
        'Reference ID': m.referenceId || '',
        'Date': m.createdAt ? m.createdAt.toISOString() : '',
        'Remarks': m.remarks || '',
      }));
      const wsInventory = XLSX.utils.json_to_sheet(movementRows);
      XLSX.utils.book_append_sheet(wb, wsInventory, 'Inventory');

      // Sheet 5: Customers
      // Extracted distinctly from bills
      const customerMap = new Map();
      bills.forEach(b => {
        if (b.customerPhone || b.customerName) {
          const key = b.customerPhone || b.customerName;
          if (!customerMap.has(key)) {
            customerMap.set(key, {
              'Customer ID': `CUST-${customerMap.size + 1}`,
              'Name': b.customerName || '',
              'Phone': b.customerPhone || '',
              'Address': b.customerAddress || '',
            });
          }
        }
      });
      const wsCustomers = XLSX.utils.json_to_sheet(Array.from(customerMap.values()));
      XLSX.utils.book_append_sheet(wb, wsCustomers, 'Customers');

      // Sheet 6: Settings
      const settings = await settingsService.getAllSettingsExport();
      const settingRows = settings.map(s => ({
        'Setting Key': s.key,
        'Setting Value': s.value,
      }));
      const wsSettings = XLSX.utils.json_to_sheet(settingRows);
      XLSX.utils.book_append_sheet(wb, wsSettings, 'Settings');

      // Write file
      const filename = `SmartBilling_Backup_${getTimestampString()}.xlsx`;
      const filePath = `${this.getBackupDir()}/${filename}`;
      const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
      await RNFS.writeFile(filePath, wbout, 'base64');

      // Save last backup info
      await settingsService.setLastBackupInfo({
        date: new Date().toISOString(),
        filename,
        status: 'Success',
      });

      return { filename, filePath };
    } catch (error) {
      console.error('Full backup export error:', error);
      throw error;
    }
  }

  // 2. EXPORT PRODUCTS ONLY
  async exportProductsOnly() {
    try {
      const wb = XLSX.utils.book_new();
      const products = await database.get('products').query().fetch();
      const rows = products.map(p => ({
        'Product ID': p.id,
        'Barcode': p.barcode || '',
        'Product Name': p.name || '',
        'Brand': p.brand || '',
        'Category': p.category || '',
        'Unit': p.unit || 'pcs',
        'MRP': p.mrp || 0,
        'Selling Price': p.sellingPrice || 0,
        'Purchase Price': p.purchasePrice || 0,
        'Stock Quantity': p.stockQuantity || 0,
        'Tax Percentage': p.taxPercentage || 0,
        'Description': p.description || '',
        'Image URI': p.imageUri || '',
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');

      const filename = `SmartBilling_Products_${getTimestampString()}.xlsx`;
      const filePath = `${this.getBackupDir()}/${filename}`;
      const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
      await RNFS.writeFile(filePath, wbout, 'base64');

      return { filename, filePath };
    } catch (error) {
      console.error('Products export error:', error);
      throw error;
    }
  }

  // 3. EXPORT SALES REPORT
  async exportSalesReport() {
    try {
      const wb = XLSX.utils.book_new();
      const bills = await database.get('bills').query(Q.sortBy('created_at', Q.desc)).fetch();
      const rows = bills.map(b => ({
        'Bill Number': b.billNumber || '',
        'Date': b.createdAt ? b.createdAt.toLocaleDateString() : '',
        'Time': b.createdAt ? b.createdAt.toLocaleTimeString() : '',
        'Customer Name': b.customerName || '',
        'Customer Phone': b.customerPhone || '',
        'Subtotal (₹)': b.subtotal || 0,
        'Item Discount (₹)': b.itemDiscountTotal || 0,
        'Bill Discount (₹)': b.billDiscount || 0,
        'GST / Tax (₹)': b.taxTotal || 0,
        'Grand Total (₹)': b.finalAmount || 0,
        'Payment Mode': (b.paymentMethod || 'cash').toUpperCase(),
        'Status': (b.paymentStatus || 'paid').toUpperCase(),
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Sales_Report');

      const filename = `SmartBilling_Sales_Report_${getTimestampString()}.xlsx`;
      const filePath = `${this.getBackupDir()}/${filename}`;
      const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
      await RNFS.writeFile(filePath, wbout, 'base64');

      return { filename, filePath };
    } catch (error) {
      console.error('Sales report export error:', error);
      throw error;
    }
  }

  // 4. EXPORT INVENTORY REPORT
  async exportInventoryReport() {
    try {
      const wb = XLSX.utils.book_new();
      const products = await database.get('products').query().fetch();
      const rows = products.map(p => {
        const qty = Number(p.stockQuantity) || 0;
        const buyPrice = Number(p.purchasePrice) || 0;
        const sellPrice = Number(p.sellingPrice) || 0;
        return {
          'Barcode': p.barcode || '',
          'Product Name': p.name || '',
          'Category': p.category || '',
          'Unit': p.unit || 'pcs',
          'In-Stock Qty': qty,
          'Purchase Rate (₹)': buyPrice,
          'Selling Rate (₹)': sellPrice,
          'Total Stock Value (₹)': Math.round(qty * buyPrice * 100) / 100,
          'Potential Revenue (₹)': Math.round(qty * sellPrice * 100) / 100,
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Inventory_Report');

      const filename = `SmartBilling_Inventory_Report_${getTimestampString()}.xlsx`;
      const filePath = `${this.getBackupDir()}/${filename}`;
      const wbout = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
      await RNFS.writeFile(filePath, wbout, 'base64');

      return { filename, filePath };
    } catch (error) {
      console.error('Inventory report export error:', error);
      throw error;
    }
  }

  // 5. PARSE & PREVIEW EXCEL FILE (Validation & duplicate detection)
  async previewExcelImport(filePath) {
    try {
      const base64 = await RNFS.readFile(filePath, 'base64');
      const wb = XLSX.read(base64, { type: 'base64' });

      const sheetNames = wb.SheetNames;
      if (!sheetNames || sheetNames.length === 0) {
        throw new Error('Invalid Excel file: No sheets found.');
      }

      // Check for Products sheet
      const hasProductsSheet = sheetNames.includes('Products');
      const targetSheetName = hasProductsSheet ? 'Products' : sheetNames[0];
      const sheet = wb.Sheets[targetSheetName];
      const rawRows = XLSX.utils.sheet_to_json(sheet);

      if (!rawRows || rawRows.length === 0) {
        throw new Error(`Sheet "${targetSheetName}" is empty.`);
      }

      // Existing products from DB for duplicate barcode check (normalized across variants)
      const existingProducts = await database.get('products').query().fetch();
      const existingBarcodeMap = new Map();
      existingProducts.forEach(p => {
        const clean = sanitizeBarcode(p.barcode);
        if (clean) {
          getBarcodeVariants(clean).forEach(variant => {
            if (!existingBarcodeMap.has(variant)) {
              existingBarcodeMap.set(variant, p);
            }
          });
        }
      });

      const validRows = [];
      const invalidRows = [];
      const duplicateBarcodeRows = [];
      const seenBarcodesInFile = new Set();

      rawRows.forEach((row, index) => {
        const rowNumber = index + 2; // +1 for header, +1 for 1-based indexing
        const name = (row['Product Name'] ?? row['name'] ?? row['Name'] ?? '').toString().trim();
        const barcode = sanitizeBarcode(row['Barcode'] ?? row['barcode'] ?? '');

        const rawSelling = row['Selling Price'] ?? row['sellingPrice'] ?? row['Price'] ?? row['MRP'] ?? row['mrp'];
        const sellingPrice = parseFiniteNumber(rawSelling, 0);

        const rawMrp = row['MRP'] ?? row['mrp'];
        const hasMrp = rawMrp !== undefined && rawMrp !== null && rawMrp !== '';
        const mrp = hasMrp ? parseFiniteNumber(rawMrp, sellingPrice) : sellingPrice;

        const rawPurchase = row['Purchase Price'] ?? row['purchasePrice'];
        const hasPurchasePrice = rawPurchase !== undefined && rawPurchase !== null && rawPurchase !== '';
        const purchasePrice = hasPurchasePrice ? parseFiniteNumber(rawPurchase, 0) : 0;

        const rawStock = row['Stock Quantity'] ?? row['stockQuantity'] ?? row['Stock'];
        const hasStock = rawStock !== undefined && rawStock !== null && rawStock !== '';
        const stockQuantity = hasStock ? parseFiniteNumber(rawStock, 0) : 0;

        const rawTax = row['Tax Percentage'] ?? row['taxPercentage'];
        const hasTax = rawTax !== undefined && rawTax !== null && rawTax !== '';
        const taxPercentage = hasTax ? parseFiniteNumber(rawTax, 0) : 0;

        const errors = [];
        if (!name) errors.push('Missing Product Name');
        if (!Number.isFinite(sellingPrice) || sellingPrice < 0) errors.push('Invalid Selling Price');
        if (!Number.isFinite(mrp) || mrp < 0) errors.push('Invalid MRP');
        if (!Number.isFinite(purchasePrice) || purchasePrice < 0) errors.push('Invalid Purchase Price');
        if (!Number.isFinite(stockQuantity) || stockQuantity < 0) errors.push('Invalid Stock Quantity');
        if (!Number.isFinite(taxPercentage) || taxPercentage < 0) errors.push('Invalid Tax Percentage');

        if (errors.length > 0) {
          invalidRows.push({
            rowNumber,
            data: row,
            reason: errors.join(', '),
          });
          return;
        }

        const normalizedRow = {
          rowNumber,
          barcode,
          name,
          brand: (row['Brand'] ?? row['brand'] ?? '').toString().trim(),
          category: (row['Category'] ?? row['category'] ?? 'General').toString().trim() || 'General',
          unit: (row['Unit'] ?? row['unit'] ?? 'pcs').toString().trim() || 'pcs',
          mrp,
          sellingPrice,
          purchasePrice,
          stockQuantity,
          taxPercentage,
          hasMrp,
          hasPurchasePrice,
          hasStock,
          hasTax,
          description: (row['Description'] ?? row['description'] ?? '').toString().trim(),
          imageUri: (row['Image URI'] ?? row['imageUri'] ?? '').toString().trim(),
        };

        // Check if barcode already exists in DB or repeated in same file
        if (barcode) {
          const variants = getBarcodeVariants(barcode);
          if (variants.some(v => seenBarcodesInFile.has(v))) {
            duplicateBarcodeRows.push({
              ...normalizedRow,
              duplicateType: 'file_duplicate',
              reason: `Barcode "${barcode}" is repeated in the file at row ${rowNumber}`,
            });
            return;
          }
          variants.forEach(v => seenBarcodesInFile.add(v));

          const existingMatch = variants.map(v => existingBarcodeMap.get(v)).find(Boolean);
          if (existingMatch) {
            duplicateBarcodeRows.push({
              ...normalizedRow,
              duplicateType: 'db_duplicate',
              existingProduct: existingMatch,
              reason: `Barcode "${barcode}" already belongs to "${existingMatch.name}"`,
            });
            return;
          }
        }

        validRows.push(normalizedRow);
      });

      return {
        sheetName: targetSheetName,
        totalRows: rawRows.length,
        validCount: validRows.length,
        invalidCount: invalidRows.length,
        duplicateCount: duplicateBarcodeRows.length,
        validRows,
        invalidRows,
        duplicateBarcodeRows,
        isFullBackupWorkbook: sheetNames.includes('Products') && sheetNames.includes('Bills'),
      };
    } catch (error) {
      console.error('Error previewing Excel file:', error);
      throw error;
    }
  }

  // 6. EXECUTE PRODUCT IMPORT (with duplicate handling strategy: 'skip' | 'update' | 'new')
  async executeProductImport({ validRows = [], duplicateRows = [], duplicateHandling = 'skip' }) {
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    await database.write(async () => {
      const productsCollection = database.get('products');
      const batchOps = [];

      // 1. Process valid new rows
      for (const row of validRows) {
        batchOps.push(
          productsCollection.prepareCreate(p => {
            p.barcode = row.barcode || '';
            p.name = row.name;
            p.brand = row.brand || '';
            p.category = row.category || 'General';
            p.unit = row.unit || 'pcs';
            p.mrp = row.mrp ?? 0;
            p.sellingPrice = row.sellingPrice ?? 0;
            p.purchasePrice = row.purchasePrice ?? 0;
            p.stockQuantity = row.stockQuantity ?? 0;
            p.taxPercentage = row.taxPercentage ?? 0;
            p.description = row.description || '';
            p.imageUri = row.imageUri || '';
          })
        );
        imported++;
      }

      // 2. Process duplicate rows according to selected policy
      for (const row of duplicateRows) {
        if (duplicateHandling === 'skip') {
          skipped++;
        } else if (duplicateHandling === 'update') {
          if (row.existingProduct) {
            batchOps.push(
              row.existingProduct.prepareUpdate(p => {
                if (row.name) p.name = row.name;
                if (row.brand) p.brand = row.brand;
                if (row.category) p.category = row.category;
                if (row.unit) p.unit = row.unit;
                if (row.hasMrp) p.mrp = row.mrp;
                p.sellingPrice = row.sellingPrice;
                if (row.hasPurchasePrice) p.purchasePrice = row.purchasePrice;
                if (row.hasStock) p.stockQuantity = row.stockQuantity;
                if (row.hasTax) p.taxPercentage = row.taxPercentage;
                if (row.description) p.description = row.description;
                if (row.imageUri) p.imageUri = row.imageUri;
              })
            );
            updated++;
          } else {
            skipped++;
          }
        } else if (duplicateHandling === 'new') {
          batchOps.push(
            productsCollection.prepareCreate(p => {
              p.barcode = '';
              p.name = `${row.name} (Imported)`;
              p.brand = row.brand || '';
              p.category = row.category || 'General';
              p.unit = row.unit || 'pcs';
              p.mrp = row.mrp ?? 0;
              p.sellingPrice = row.sellingPrice ?? 0;
              p.purchasePrice = row.purchasePrice ?? 0;
              p.stockQuantity = row.stockQuantity ?? 0;
              p.taxPercentage = row.taxPercentage ?? 0;
              p.description = row.description || '';
              p.imageUri = row.imageUri || '';
            })
          );
          imported++;
        }
      }

      if (batchOps.length > 0) {
        await database.batch(...batchOps);
      }
    });

    return {
      imported,
      updated,
      skipped,
      failed,
      totalProcessed: validRows.length + duplicateRows.length,
    };
  }

  // Validate workbook structure before destructive restore
  async validateFullBackupWorkbook(filePath) {
    const fileExists = await RNFS.exists(filePath);
    if (!fileExists) {
      throw new Error('Selected backup file could not be found.');
    }
    const base64 = await RNFS.readFile(filePath, 'base64');
    const wb = XLSX.read(base64, { type: 'base64' });
    if (!wb.Sheets['Products'] || !wb.Sheets['Bills']) {
      throw new Error('Backup file must contain both "Products" and "Bills" sheets.');
    }
    return wb;
  }

  // 7. FULL RESTORE (Validate first, safety backup next, then atomic reset & batch restore)
  async restoreFullBackup(filePath) {
    try {
      // Step 1: Validate input workbook BEFORE creating safety backup or mutating DB
      const wb = await this.validateFullBackupWorkbook(filePath);

      const productsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Products'] || {});
      const billsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Bills'] || {});
      const billItemsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Bill_Items'] || {});
      const inventoryRaw = XLSX.utils.sheet_to_json(wb.Sheets['Inventory'] || {});
      const settingsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Settings'] || {});

      // Step 2: Create automatic safety backup before modifying
      const safetyBackup = await this.exportFullBackup();

      // Deduplicate IDs & setting keys in memory before resetting DB
      const seenProductIds = new Set();
      const seenBillIds = new Set();
      const seenBillItemIds = new Set();
      const seenMovementIds = new Set();
      const settingsMap = new Map();

      for (const row of settingsRaw) {
        const key = row['Setting Key'];
        const val = row['Setting Value'];
        if (key !== undefined && key !== null && String(key).trim() !== '' && val !== undefined) {
          settingsMap.set(String(key).trim(), val);
        }
      }

      // Step 3: Atomic reset + batch restore inside a single writer (no nested database.write)
      await database.write(async () => {
        await database.unsafeResetDatabase();

        const productsCol = database.get('products');
        const billsCol = database.get('bills');
        const billItemsCol = database.get('bill_items');
        const movementsCol = database.get('inventory_movements');
        const settingsCol = database.get('settings');

        const batchOps = [];

        for (const row of productsRaw) {
          const rawId = row['Product ID'] ? String(row['Product ID']).trim() : '';
          if (rawId && seenProductIds.has(rawId)) continue;
          if (rawId) seenProductIds.add(rawId);

          batchOps.push(
            productsCol.prepareCreate(p => {
              if (rawId) p._raw.id = rawId;
              p.barcode = sanitizeBarcode(row['Barcode'] ?? '');
              p.name = (row['Product Name'] ?? '').toString().trim() || 'Unnamed Product';
              p.brand = (row['Brand'] ?? '').toString().trim();
              p.category = (row['Category'] ?? 'General').toString().trim() || 'General';
              p.unit = (row['Unit'] ?? 'pcs').toString().trim() || 'pcs';
              p.mrp = parseFiniteNumber(row['MRP'], 0) || 0;
              p.sellingPrice = parseFiniteNumber(row['Selling Price'], 0) || 0;
              p.purchasePrice = parseFiniteNumber(row['Purchase Price'], 0) || 0;
              p.stockQuantity = parseFiniteNumber(row['Stock Quantity'], 0) || 0;
              p.taxPercentage = parseFiniteNumber(row['Tax Percentage'], 0) || 0;
              p.description = (row['Description'] ?? '').toString();
              p.imageUri = (row['Image URI'] ?? row['imageUri'] ?? '').toString().trim();
              if (row['Created At']) p._raw.created_at = parseTimestamp(row['Created At']);
              if (row['Updated At']) p._raw.updated_at = parseTimestamp(row['Updated At']);
            })
          );
        }

        for (const row of billsRaw) {
          const rawId = row['Bill ID'] ? String(row['Bill ID']).trim() : '';
          if (rawId && seenBillIds.has(rawId)) continue;
          if (rawId) seenBillIds.add(rawId);

          const legacyCustomer = (row['Customer'] ?? '').toString();
          const hasExplicitCustomerName =
            row['Customer Name'] !== undefined || row['Customer Phone'] !== undefined;
          const customerName = hasExplicitCustomerName
            ? (row['Customer Name'] ?? '').toString()
            : legacyCustomer;
          const hasSplitDiscounts =
            row['Item Discount'] !== undefined || row['Bill Discount'] !== undefined;

          batchOps.push(
            billsCol.prepareCreate(b => {
              if (rawId) b._raw.id = rawId;
              b.billNumber = (row['Bill Number'] ?? '').toString();
              b.customerName = customerName;
              b.customerPhone = (row['Customer Phone'] ?? '').toString();
              b.customerAddress = (row['Customer Address'] ?? '').toString();
              b.subtotal = parseFiniteNumber(row['Subtotal'], 0) || 0;
              b.itemDiscountTotal = hasSplitDiscounts
                ? parseFiniteNumber(row['Item Discount'], 0) || 0
                : 0;
              b.billDiscount = hasSplitDiscounts
                ? parseFiniteNumber(row['Bill Discount'], 0) || 0
                : parseFiniteNumber(row['Discount'], 0) || 0;
              b.taxTotal = parseFiniteNumber(row['Tax'], 0) || 0;
              b.finalAmount = parseFiniteNumber(row['Total'], 0) || 0;
              b.paymentMethod = (row['Payment Method'] ?? 'cash').toString();
              b.paymentStatus = (row['Status'] ?? 'paid').toString();
              b.notes = (row['Notes'] ?? '').toString();
              if (row['Date']) b._raw.created_at = parseTimestamp(row['Date']);
            })
          );
        }

        for (const row of billItemsRaw) {
          const rawId = row['Bill Item ID'] ? String(row['Bill Item ID']).trim() : '';
          if (rawId && seenBillItemIds.has(rawId)) continue;
          if (rawId) seenBillItemIds.add(rawId);

          batchOps.push(
            billItemsCol.prepareCreate(bi => {
              if (rawId) bi._raw.id = rawId;
              bi.billId = (row['Bill ID'] ?? '').toString();
              bi.productId = (row['Product ID'] ?? '').toString();
              bi.barcode = (row['Barcode'] ?? '').toString();
              bi.productName = (row['Product Name'] ?? '').toString();
              bi.unit = (row['Unit'] ?? 'pcs').toString() || 'pcs';
              bi.unitPrice = parseFiniteNumber(row['Unit Price'], 0) || 0;
              bi.purchasePrice = parseFiniteNumber(row['Purchase Price'], 0) || 0;
              bi.quantity = parseFiniteNumber(row['Quantity'], 0) || 0;
              bi.discount = parseFiniteNumber(row['Discount'], 0) || 0;
              bi.taxPercentage = parseFiniteNumber(row['Tax Percentage'], 0) || 0;
              bi.taxAmount = parseFiniteNumber(row['Tax'], 0) || 0;
              bi.total = parseFiniteNumber(row['Total'], 0) || 0;
            })
          );
        }

        for (const row of inventoryRaw) {
          const rawId = row['Movement ID'] ? String(row['Movement ID']).trim() : '';
          if (rawId && seenMovementIds.has(rawId)) continue;
          if (rawId) seenMovementIds.add(rawId);

          batchOps.push(
            movementsCol.prepareCreate(m => {
              if (rawId) m._raw.id = rawId;
              m.productId = (row['Product ID'] ?? '').toString();
              m.barcode = (row['Barcode'] ?? '').toString();
              m.productName = (row['Product Name'] ?? '').toString();
              m.movementType = (row['Movement Type'] ?? '').toString();
              m.quantity = parseFiniteNumber(row['Quantity'], 0) || 0;
              m.previousStock = parseFiniteNumber(row['Previous Stock'], 0) || 0;
              m.newStock = parseFiniteNumber(row['New Stock'], 0) || 0;
              m.referenceId = (row['Reference ID'] ?? '').toString();
              m.remarks = (row['Remarks'] ?? '').toString();
              if (row['Date']) m._raw.created_at = parseTimestamp(row['Date']);
            })
          );
        }

        for (const [key, val] of settingsMap.entries()) {
          let serializedValue;
          try {
            if (typeof val === 'string') {
              JSON.parse(val);
              serializedValue = val;
            } else {
              serializedValue = JSON.stringify(val);
            }
          } catch (_) {
            serializedValue = JSON.stringify(val);
          }

          batchOps.push(
            settingsCol.prepareCreate(record => {
              record.key = key;
              record.value = serializedValue;
            })
          );
        }

        if (batchOps.length > 0) {
          await database.batch(...batchOps);
        }
      });

      DeviceEventEmitter.emit(BILLS_CHANGED_EVENT);
      return {
        success: true,
        safetyBackupFilename: safetyBackup.filename,
        productsCount: seenProductIds.size || productsRaw.length,
        billsCount: seenBillIds.size || billsRaw.length,
      };
    } catch (error) {
      console.error('Restore error:', error);
      throw error;
    }
  }
}

export const excelService = new ExcelService();
