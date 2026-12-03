import * as XLSX from 'xlsx';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import { database } from '../database';
import { Q } from '@nozbe/watermelondb';
import { settingsService } from './settingsService';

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
        'Subtotal': b.subtotal || 0,
        'Discount': (b.itemDiscountTotal || 0) + (b.billDiscount || 0),
        'Tax': b.taxTotal || 0,
        'Total': b.finalAmount || 0,
        'Payment Method': b.paymentMethod || 'cash',
        'Status': b.paymentStatus || 'paid',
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
        'Unit Price': item.unitPrice || 0,
        'Quantity': item.quantity || 0,
        'Discount': item.discount || 0,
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

      // Existing products from DB for duplicate barcode check
      const existingProducts = await database.get('products').query().fetch();
      const existingBarcodeMap = new Map();
      existingProducts.forEach(p => {
        if (p.barcode && p.barcode.trim()) {
          existingBarcodeMap.set(p.barcode.trim(), p);
        }
      });

      const validRows = [];
      const invalidRows = [];
      const duplicateBarcodeRows = [];
      const seenBarcodesInFile = new Set();

      rawRows.forEach((row, index) => {
        const rowNumber = index + 2; // +1 for header, +1 for 1-based indexing
        const name = (row['Product Name'] || row['name'] || row['Name'] || '').toString().trim();
        const barcode = (row['Barcode'] || row['barcode'] || row['Barcode'] || '').toString().trim();
        const sellingPrice = Number(row['Selling Price'] || row['sellingPrice'] || row['Price'] || row['mrp'] || 0);

        const errors = [];
        if (!name) errors.push('Missing Product Name');
        if (isNaN(sellingPrice) || sellingPrice < 0) errors.push('Invalid Selling Price');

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
          brand: (row['Brand'] || row['brand'] || '').toString().trim(),
          category: (row['Category'] || row['category'] || 'General').toString().trim(),
          unit: (row['Unit'] || row['unit'] || 'pcs').toString().trim(),
          mrp: Number(row['MRP'] || row['mrp'] || sellingPrice) || 0,
          sellingPrice: sellingPrice,
          purchasePrice: Number(row['Purchase Price'] || row['purchasePrice'] || 0) || 0,
          stockQuantity: Number(row['Stock Quantity'] || row['stockQuantity'] || row['Stock'] || 0) || 0,
          taxPercentage: Number(row['Tax Percentage'] || row['taxPercentage'] || 0) || 0,
          description: (row['Description'] || row['description'] || '').toString().trim(),
        };

        // Check if barcode already exists in DB or repeated in same file
        if (barcode) {
          if (seenBarcodesInFile.has(barcode)) {
            duplicateBarcodeRows.push({
              ...normalizedRow,
              duplicateType: 'file_duplicate',
              reason: `Barcode "${barcode}" is repeated in the file at row ${rowNumber}`,
            });
            return;
          }
          seenBarcodesInFile.add(barcode);

          if (existingBarcodeMap.has(barcode)) {
            duplicateBarcodeRows.push({
              ...normalizedRow,
              duplicateType: 'db_duplicate',
              existingProduct: existingBarcodeMap.get(barcode),
              reason: `Barcode "${barcode}" already belongs to "${existingBarcodeMap.get(barcode).name}"`,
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
  async executeProductImport({ validRows, duplicateRows, duplicateHandling = 'skip' }) {
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    await database.write(async () => {
      const productsCollection = database.get('products');

      // 1. Process valid new rows
      for (const row of validRows) {
        try {
          await productsCollection.create(p => {
            p.barcode = row.barcode || '';
            p.name = row.name;
            p.brand = row.brand || '';
            p.category = row.category || 'General';
            p.unit = row.unit || 'pcs';
            p.mrp = row.mrp || 0;
            p.sellingPrice = row.sellingPrice || 0;
            p.purchasePrice = row.purchasePrice || 0;
            p.stockQuantity = row.stockQuantity || 0;
            p.taxPercentage = row.taxPercentage || 0;
            p.description = row.description || '';
          });
          imported++;
        } catch (e) {
          console.error(`Failed to import row ${row.rowNumber}:`, e);
          failed++;
        }
      }

      // 2. Process duplicate rows according to selected policy
      for (const row of duplicateRows) {
        if (duplicateHandling === 'skip') {
          skipped++;
        } else if (duplicateHandling === 'update' && row.existingProduct) {
          try {
            await row.existingProduct.update(p => {
              if (row.name) p.name = row.name;
              if (row.brand) p.brand = row.brand;
              if (row.category) p.category = row.category;
              if (row.unit) p.unit = row.unit;
              p.mrp = row.mrp || p.mrp;
              p.sellingPrice = row.sellingPrice || p.sellingPrice;
              p.purchasePrice = row.purchasePrice || p.purchasePrice;
              p.stockQuantity = row.stockQuantity !== undefined ? row.stockQuantity : p.stockQuantity;
              p.taxPercentage = row.taxPercentage !== undefined ? row.taxPercentage : p.taxPercentage;
              if (row.description) p.description = row.description;
            });
            updated++;
          } catch (e) {
            console.error(`Failed to update duplicate row ${row.rowNumber}:`, e);
            failed++;
          }
        } else if (duplicateHandling === 'new') {
          // Import as new product without barcode
          try {
            await productsCollection.create(p => {
              p.barcode = ''; // Cleared to prevent barcode collision
              p.name = `${row.name} (Imported)`;
              p.brand = row.brand || '';
              p.category = row.category || 'General';
              p.unit = row.unit || 'pcs';
              p.mrp = row.mrp || 0;
              p.sellingPrice = row.sellingPrice || 0;
              p.purchasePrice = row.purchasePrice || 0;
              p.stockQuantity = row.stockQuantity || 0;
              p.taxPercentage = row.taxPercentage || 0;
              p.description = row.description || '';
            });
            imported++;
          } catch (e) {
            console.error(`Failed to import duplicate as new:`, e);
            failed++;
          }
        }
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

  // 7. FULL RESTORE (Safety backup first, then destructive restore)
  async restoreFullBackup(filePath) {
    try {
      // Step 1: Create automatic safety backup before modifying
      const safetyBackup = await this.exportFullBackup();

      // Step 2: Read file
      const base64 = await RNFS.readFile(filePath, 'base64');
      const wb = XLSX.read(base64, { type: 'base64' });

      if (!wb.Sheets['Products'] || !wb.Sheets['Bills']) {
        throw new Error('Backup file must contain both "Products" and "Bills" sheets.');
      }

      const productsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Products'] || {});
      const billsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Bills'] || {});
      const billItemsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Bill_Items'] || {});
      const inventoryRaw = XLSX.utils.sheet_to_json(wb.Sheets['Inventory'] || {});
      const settingsRaw = XLSX.utils.sheet_to_json(wb.Sheets['Settings'] || {});

      // Step 3: Transactional restore
      await database.write(async () => {
        // Clear current data safely
        const oldProducts = await database.get('products').query().fetch();
        for (const p of oldProducts) await p.destroyPermanently();

        const oldBills = await database.get('bills').query().fetch();
        for (const b of oldBills) await b.destroyPermanently();

        const oldBillItems = await database.get('bill_items').query().fetch();
        for (const bi of oldBillItems) await bi.destroyPermanently();

        const oldMovements = await database.get('inventory_movements').query().fetch();
        for (const m of oldMovements) await m.destroyPermanently();

        // Restore Products
        const productsCol = database.get('products');
        for (const row of productsRaw) {
          await productsCol.create(p => {
            if (row['Product ID']) p._raw.id = row['Product ID'];
            p.barcode = (row['Barcode'] || '').toString();
            p.name = (row['Product Name'] || '').toString();
            p.brand = (row['Brand'] || '').toString();
            p.category = (row['Category'] || 'General').toString();
            p.unit = (row['Unit'] || 'pcs').toString();
            p.mrp = Number(row['MRP']) || 0;
            p.sellingPrice = Number(row['Selling Price']) || 0;
            p.purchasePrice = Number(row['Purchase Price']) || 0;
            p.stockQuantity = Number(row['Stock Quantity']) || 0;
            p.taxPercentage = Number(row['Tax Percentage']) || 0;
            p.description = (row['Description'] || '').toString();
          });
        }

        // Restore Bills
        const billsCol = database.get('bills');
        for (const row of billsRaw) {
          await billsCol.create(b => {
            if (row['Bill ID']) b._raw.id = row['Bill ID'];
            b.billNumber = (row['Bill Number'] || '').toString();
            b.customerName = (row['Customer'] || '').toString();
            b.subtotal = Number(row['Subtotal']) || 0;
            b.billDiscount = Number(row['Discount']) || 0;
            b.taxTotal = Number(row['Tax']) || 0;
            b.finalAmount = Number(row['Total']) || 0;
            b.paymentMethod = (row['Payment Method'] || 'cash').toString();
            b.paymentStatus = (row['Status'] || 'paid').toString();
            if (row['Date']) b._raw.created_at = new Date(row['Date']).getTime();
          });
        }

        // Restore Bill Items
        const billItemsCol = database.get('bill_items');
        for (const row of billItemsRaw) {
          await billItemsCol.create(bi => {
            if (row['Bill Item ID']) bi._raw.id = row['Bill Item ID'];
            bi.billId = (row['Bill ID'] || '').toString();
            bi.productId = (row['Product ID'] || '').toString();
            bi.barcode = (row['Barcode'] || '').toString();
            bi.productName = (row['Product Name'] || '').toString();
            bi.unitPrice = Number(row['Unit Price']) || 0;
            bi.quantity = Number(row['Quantity']) || 0;
            bi.discount = Number(row['Discount']) || 0;
            bi.taxAmount = Number(row['Tax']) || 0;
            bi.total = Number(row['Total']) || 0;
          });
        }

        // Restore Inventory Movements
        const movementsCol = database.get('inventory_movements');
        for (const row of inventoryRaw) {
          await movementsCol.create(m => {
            if (row['Movement ID']) m._raw.id = row['Movement ID'];
            m.productId = (row['Product ID'] || '').toString();
            m.barcode = (row['Barcode'] || '').toString();
            m.productName = (row['Product Name'] || '').toString();
            m.movementType = (row['Movement Type'] || '').toString();
            m.quantity = Number(row['Quantity']) || 0;
            m.remarks = (row['Remarks'] || '').toString();
            if (row['Date']) m._raw.created_at = new Date(row['Date']).getTime();
          });
        }

        // Restore Settings
        if (settingsRaw.length > 0) {
          for (const row of settingsRaw) {
            const key = row['Setting Key'];
            const val = row['Setting Value'];
            if (key && val) {
              try {
                await settingsService.setSetting(key, JSON.parse(val));
              } catch (_) {
                await settingsService.setSetting(key, val);
              }
            }
          }
        }
      });

      return {
        success: true,
        safetyBackupFilename: safetyBackup.filename,
        productsCount: productsRaw.length,
        billsCount: billsRaw.length,
      };
    } catch (error) {
      console.error('Restore error:', error);
      throw error;
    }
  }
}

export const excelService = new ExcelService();
