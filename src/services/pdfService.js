import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import QRCode from 'qrcode';
import { NativeModules } from 'react-native';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

const { InvoicePrintModule } = NativeModules;

const escapeHtml = (value) => {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const formatCurrency = (value) => `₹${(Number(value) || 0).toFixed(2)}`;

const numberToWordsIndian = (amount) => {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount === 0) {
    return 'Zero Rupees Only';
  }

  const absAmount = Math.abs(numericAmount);
  const totalPaise = Math.round(absAmount * 100);
  const wholeRupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n) => {
    const safe = Math.floor(n);
    if (safe <= 0) return '';
    if (safe < 20) {
      return ones[safe];
    }
    return `${tens[Math.floor(safe / 10)]}${safe % 10 ? ` ${ones[safe % 10]}` : ''}`;
  };

  const threeDigits = (n) => {
    const safe = Math.floor(n);
    if (safe <= 0) {
      return '';
    }
    if (safe < 100) {
      return twoDigits(safe);
    }
    const rem = safe % 100;
    return `${ones[Math.floor(safe / 100)]} Hundred${rem ? ` ${twoDigits(rem)}` : ''}`;
  };

  const convertInteger = (val) => {
    if (val === 0) return 'Zero';
    let n = val;
    const parts = [];
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;

    if (crore > 0) {
      parts.push(`${crore >= 100 ? convertInteger(crore) : twoDigits(crore)} Crore`);
    }
    if (lakh > 0) {
      parts.push(`${twoDigits(lakh)} Lakh`);
    }
    if (thousand > 0) {
      parts.push(`${twoDigits(thousand)} Thousand`);
    }
    if (n > 0) {
      parts.push(threeDigits(n));
    }
    return parts.join(' ');
  };

  const prefix = numericAmount < 0 ? 'Minus ' : '';
  const rupeePart = `${convertInteger(wholeRupees)} ${wholeRupees === 1 ? 'Rupee' : 'Rupees'}`;
  const paisePart =
    paise > 0 ? ` and ${twoDigits(paise)} ${paise === 1 ? 'Paise' : 'Paise'}` : '';

  return `${prefix}Indian ${rupeePart}${paisePart} Only`;
};

const generateQrSvgMarkup = (uri, size = 128) => {
  if (!uri) {
    return '';
  }
  const safeSize = Math.max(40, Math.min(512, Math.round(Number(size) || 128)));
  try {
    const qr = QRCode.create(uri, { errorCorrectionLevel: 'M' });
    const modules = qr?.modules;
    const count = modules?.size || 0;
    const data = modules?.data;
    if (!count || !data) {
      return '';
    }

    const rects = [];
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (data[r * count + c]) {
          rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="#111827" />`);
        }
      }
    }

    return `
      <svg xmlns="http://www.w3.org/2000/svg" width="${safeSize}" height="${safeSize}" viewBox="0 0 ${count} ${count}" shape-rendering="crispEdges" style="display:block; margin: 0 auto; background: #FFFFFF; padding: 6px; border: 1px solid #D1FAE5; border-radius: 6px;">
        <rect x="0" y="0" width="${count}" height="${count}" fill="#FFFFFF" />
        ${rects.join('')}
      </svg>
    `;
  } catch (err) {
    console.warn('QR SVG generation failed:', err);
    return '';
  }
};

class PdfService {
  getReceiptDirectory() {
    return RNFS.CachesDirectoryPath || RNFS.DocumentDirectoryPath;
  }

  // Generate UPI QR Deep link (offline protocol)
  generateUpiUri({ merchantUpiId, shopName, amount, billNumber }) {
    if (!merchantUpiId || !merchantUpiId.trim()) {
      return null;
    }
    const cleanUpi = encodeURIComponent(merchantUpiId.trim());
    const cleanName = encodeURIComponent((shopName || 'Retail Store').trim());
    const rawAmount = Number(amount);
    const cleanAmount = (Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0).toFixed(2);
    const cleanNote = encodeURIComponent(`Bill ${billNumber || ''}`.trim());
    return `upi://pay?pa=${cleanUpi}&pn=${cleanName}&am=${cleanAmount}&cu=INR&tn=${cleanNote}`;
  }

  // Look up matching product metadata (brand, category, mrp, description) for each billed item
  async enrichItemsWithProductDetails(items = []) {
    if (!Array.isArray(items) || items.length === 0) {
      return [];
    }

    const idsToFetch = [
      ...new Set(
        items
          .map(item => item.productId || (item.sellingPrice !== undefined ? item.id : null))
          .filter(Boolean)
      ),
    ];

    const productMap = {};
    if (idsToFetch.length > 0) {
      try {
        const products = await database
          .get('products')
          .query(Q.where('id', Q.oneOf(idsToFetch)))
          .fetch();
        products.forEach(p => {
          productMap[p.id] = p;
        });
      } catch (err) {
        console.warn('Could not enrich product details for invoice:', err);
      }
    }

    return items.map(item => {
      const pid = item.productId || (item.sellingPrice !== undefined ? item.id : null);
      const product = pid ? productMap[pid] : null;
      return {
        productName: item.productName || item.name || product?.name || 'Item',
        barcode: item.barcode || product?.barcode || '',
        brand: item.brand || product?.brand || '',
        category: item.category || product?.category || '',
        mrp: Number(item.mrp ?? product?.mrp ?? 0),
        description: item.description || product?.description || '',
        unit: item.unit || product?.unit || 'pcs',
        unitPrice: Number(item.unitPrice ?? item.sellingPrice ?? 0),
        quantity: Number.isFinite(Number(item.quantity)) ? Math.max(0, Number(item.quantity)) : 1,
        discount: Number(item.discount) || 0,
        taxPercentage: Number(item.taxPercentage ?? product?.taxPercentage ?? 0),
        taxAmount: Number(item.taxAmount) || 0,
        total: Number(item.total) || 0,
      };
    });
  }

  // Generate HTML for professional retail invoice PDF & print
  generateInvoiceHtml({ bill, items, shopDetails = {}, upiUri }) {
    const safeShop = shopDetails || {};
    const safeBill = bill || {};
    const billDate = safeBill.createdAt ? new Date(safeBill.createdAt) : new Date();

    const formattedDate = billDate.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    const formattedTime = billDate.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const normalizedItems = (items || []).map(item => {
      const qty = Number.isFinite(Number(item.quantity)) ? Math.max(0, Number(item.quantity)) : 1;
      const unitPrice = Number(item.unitPrice ?? item.sellingPrice ?? 0);
      const discount = Number(item.discount) || 0;
      const taxPercentage = Number(item.taxPercentage) || 0;
      const taxableAmount = Math.max(0, qty * unitPrice - discount);
      const taxAmount =
        item.taxAmount !== undefined && item.taxAmount !== null && Number.isFinite(Number(item.taxAmount))
          ? Number(item.taxAmount)
          : Number(((taxableAmount * taxPercentage) / 100).toFixed(2));
      const total =
        item.total !== undefined && item.total !== null && Number.isFinite(Number(item.total))
          ? Number(item.total)
          : Number((taxableAmount + taxAmount).toFixed(2));

      return {
        ...item,
        productName: item.productName || item.name || 'Item',
        unit: item.unit || 'pcs',
        qty,
        unitPrice,
        discount,
        taxableAmount,
        taxPercentage,
        taxAmount,
        total,
      };
    });

    const totalUnits = normalizedItems.reduce((acc, item) => acc + item.qty, 0);
    const isCancelled = safeBill.paymentStatus === 'cancelled';
    const isPending = safeBill.paymentStatus === 'pending';
    const statusLabel = isCancelled ? 'CANCELLED' : isPending ? 'UNPAID' : 'PAID';
    const statusClass = isCancelled
      ? 'status-cancelled'
      : isPending
        ? 'status-pending'
        : 'status-paid';
    const hasTax = Number(safeBill.taxTotal) > 0 || Boolean(safeShop.gstin);

    const itemRowsHtml = normalizedItems
      .map((item, index) => {
        const metaParts = [];
        if (item.brand) {
          metaParts.push(`Brand: ${escapeHtml(item.brand)}`);
        }
        if (item.category) {
          metaParts.push(`Cat: ${escapeHtml(item.category)}`);
        }
        if (item.mrp > 0) {
          metaParts.push(`MRP: ${formatCurrency(item.mrp)}`);
        }
        if (item.barcode) {
          metaParts.push(`SKU: ${escapeHtml(item.barcode)}`);
        }

        return `
        <tr>
          <td class="cell-center">${index + 1}</td>
          <td class="cell-left">
            <div class="item-name">${escapeHtml(item.productName)}</div>
            ${metaParts.length > 0 ? `<div class="item-meta">${metaParts.join(' &bull; ')}</div>` : ''}
            ${item.description ? `<div class="item-desc">${escapeHtml(item.description)}</div>` : ''}
          </td>
          <td class="cell-center">${item.qty} ${escapeHtml(item.unit)}</td>
          <td class="cell-right">${formatCurrency(item.unitPrice)}</td>
          <td class="cell-right">${item.discount > 0 ? `-${formatCurrency(item.discount)}` : '-'}</td>
          <td class="cell-right">
            ${
              item.taxPercentage > 0 || item.taxAmount > 0
                ? `<div>${item.taxPercentage}%</div><div class="sub-val">${formatCurrency(item.taxAmount)}</div>`
                : '-'
            }
          </td>
          <td class="cell-right item-total">${formatCurrency(item.total)}</td>
        </tr>
      `;
      })
      .join('');

    const subtotal = Number(safeBill.subtotal) || 0;
    const itemDiscountTotal = Number(safeBill.itemDiscountTotal) || 0;
    const billDiscount = Number(safeBill.billDiscount) || 0;
    const taxTotal = Number(safeBill.taxTotal) || 0;
    const finalAmount = Number(safeBill.finalAmount) || 0;
    const taxableValue = Math.max(0, subtotal - itemDiscountTotal);
    const taxTotalPaise = Math.round(taxTotal * 100);
    const cgstPaise = Math.floor(taxTotalPaise / 2);
    const sgstPaise = taxTotalPaise - cgstPaise;
    const cgstAmount = cgstPaise / 100;
    const sgstAmount = sgstPaise / 100;

    const qrSvg = upiUri ? generateQrSvgMarkup(upiUri, 120) : '';
    const upiQrSectionHtml =
      upiUri && !isCancelled
        ? `
        <div class="upi-box">
          <div class="upi-title">SCAN &amp; PAY VIA ANY UPI APP</div>
          <div class="upi-apps">GPay &bull; PhonePe &bull; Paytm &bull; BHIM</div>
          ${qrSvg}
          <div class="upi-id">UPI ID: ${escapeHtml(safeShop.merchantUpiId)}</div>
          <div class="upi-amt">Payable Amount: ${formatCurrency(finalAmount)}</div>
        </div>
      `
        : '';

    const notesSectionHtml = safeBill.notes
      ? `
        <div class="notes-box">
          <strong>Invoice Notes:</strong> ${escapeHtml(safeBill.notes)}
        </div>
      `
      : '';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>Invoice ${escapeHtml(safeBill.billNumber || '')}</title>
          <style>
            @page { size: A4; margin: 10mm; }
            * { box-sizing: border-box; }
            body {
              font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
              color: #1F2937;
              background: #FFFFFF;
              margin: 0;
              padding: 16px;
              font-size: 12px;
              line-height: 1.45;
            }
            .header {
              text-align: center;
              border-bottom: 2px solid #059669;
              padding-bottom: 12px;
              margin-bottom: 14px;
            }
            .shop-name {
              font-size: 22px;
              font-weight: 800;
              color: #059669;
              text-transform: uppercase;
              letter-spacing: 0.6px;
            }
            .shop-meta {
              font-size: 11px;
              color: #4B5563;
              margin-top: 3px;
            }
            .badge-row {
              margin-top: 8px;
            }
            .bill-badge {
              display: inline-block;
              background: #059669;
              color: #FFFFFF;
              font-size: 10px;
              font-weight: 700;
              padding: 3px 10px;
              border-radius: 4px;
              letter-spacing: 0.5px;
            }
            .status-badge {
              display: inline-block;
              font-size: 10px;
              font-weight: 700;
              padding: 3px 10px;
              border-radius: 4px;
              margin-left: 6px;
            }
            .status-paid {
              background: #D1FAE5;
              color: #065F46;
            }
            .status-pending {
              background: #FEF3C7;
              color: #92400E;
            }
            .status-cancelled {
              background: #FEE2E2;
              color: #991B1B;
            }
            .info-grid {
              display: flex;
              justify-content: space-between;
              gap: 16px;
              background: #F9FAFB;
              border: 1px solid #E5E7EB;
              border-radius: 8px;
              padding: 10px 12px;
              margin-bottom: 14px;
              font-size: 11px;
            }
            .info-col {
              flex: 1;
            }
            .info-col-right {
              flex: 1;
              text-align: right;
            }
            .info-heading {
              font-size: 10px;
              font-weight: 700;
              color: #6B7280;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              margin-bottom: 4px;
            }
            table.items-table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 14px;
            }
            table.items-table th {
              background: #F3F4F6;
              color: #374151;
              font-weight: 700;
              padding: 8px 6px;
              border-top: 1px solid #D1D5DB;
              border-bottom: 2px solid #D1D5DB;
              font-size: 11px;
            }
            table.items-table td {
              padding: 8px 6px;
              border-bottom: 1px solid #E5E7EB;
              vertical-align: top;
              font-size: 11px;
            }
            .cell-center { text-align: center; }
            .cell-left { text-align: left; }
            .cell-right { text-align: right; }
            .item-name {
              font-weight: 700;
              color: #111827;
              font-size: 12px;
            }
            .item-meta {
              font-size: 10px;
              color: #4B5563;
              margin-top: 2px;
            }
            .item-desc {
              font-size: 10px;
              color: #6B7280;
              font-style: italic;
              margin-top: 2px;
            }
            .sub-val {
              font-size: 10px;
              color: #6B7280;
            }
            .item-total {
              font-weight: 700;
              color: #059669;
            }
            .bottom-grid {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              gap: 16px;
              margin-top: 6px;
            }
            .words-box {
              flex: 1;
              background: #F9FAFB;
              border: 1px solid #E5E7EB;
              border-radius: 6px;
              padding: 10px;
              font-size: 11px;
            }
            .summary-table {
              width: 260px;
              border-collapse: collapse;
            }
            .summary-table td {
              padding: 4px 0;
              font-size: 11px;
            }
            .summary-divider td {
              border-top: 1px dashed #D1D5DB;
              padding-top: 6px;
            }
            .grand-total td {
              font-size: 15px;
              font-weight: 800;
              color: #059669;
              border-top: 2px solid #059669;
              border-bottom: 2px solid #059669;
              padding: 7px 0 !important;
            }
            .notes-box {
              margin-top: 12px;
              padding: 8px 10px;
              background: #FFFBEB;
              border: 1px solid #FDE68A;
              border-radius: 6px;
              font-size: 11px;
              color: #78350F;
            }
            .upi-box {
              margin-top: 14px;
              padding: 12px;
              background: #ECFDF5;
              border: 1px dashed #059669;
              border-radius: 8px;
              text-align: center;
            }
            .upi-title {
              font-size: 12px;
              font-weight: 700;
              color: #047857;
              margin-bottom: 2px;
            }
            .upi-apps {
              font-size: 10px;
              color: #065F46;
              margin-bottom: 8px;
            }
            .upi-id {
              font-size: 11px;
              font-weight: 600;
              color: #111827;
              margin-top: 8px;
            }
            .upi-amt {
              font-size: 13px;
              font-weight: 700;
              color: #059669;
              margin-top: 2px;
            }
            .footer {
              text-align: center;
              margin-top: 18px;
              padding-top: 10px;
              border-top: 1px dashed #D1D5DB;
              font-size: 11px;
              color: #4B5563;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="shop-name">${escapeHtml(safeShop.name || 'SMART RETAIL')}</div>
            ${safeShop.address ? `<div class="shop-meta">${escapeHtml(safeShop.address)}</div>` : ''}
            <div class="shop-meta">
              ${safeShop.phone ? `Phone: ${escapeHtml(safeShop.phone)}` : ''}
              ${safeShop.phone && safeShop.gstin ? ' | ' : ''}
              ${safeShop.gstin ? `GSTIN: ${escapeHtml(safeShop.gstin)}` : ''}
            </div>
            <div class="badge-row">
              <span class="bill-badge">${hasTax ? 'TAX INVOICE' : 'RETAIL INVOICE'}</span>
              <span class="status-badge ${statusClass}">
                ${statusLabel}
              </span>
            </div>
          </div>

          <div class="info-grid">
            <div class="info-col">
              <div class="info-heading">Invoice Details</div>
              <div><strong>Invoice No:</strong> ${escapeHtml(safeBill.billNumber || '-')}</div>
              <div><strong>Date &amp; Time:</strong> ${escapeHtml(formattedDate)}, ${escapeHtml(formattedTime)}</div>
              <div><strong>Payment Mode:</strong> ${escapeHtml((safeBill.paymentMethod || 'CASH').toUpperCase())}</div>
              <div><strong>Total Items:</strong> ${normalizedItems.length} (${totalUnits} units)</div>
            </div>
            <div class="info-col-right">
              <div class="info-heading">Billed To</div>
              <div><strong>Customer:</strong> ${escapeHtml(safeBill.customerName || 'Walk-in Customer')}</div>
              ${safeBill.customerPhone ? `<div><strong>Phone:</strong> ${escapeHtml(safeBill.customerPhone)}</div>` : ''}
              ${safeBill.customerAddress ? `<div>${escapeHtml(safeBill.customerAddress)}</div>` : ''}
            </div>
          </div>

          <table class="items-table">
            <thead>
              <tr>
                <th class="cell-center" style="width: 28px;">#</th>
                <th class="cell-left">Product Details</th>
                <th class="cell-center" style="width: 68px;">Qty</th>
                <th class="cell-right" style="width: 72px;">Rate</th>
                <th class="cell-right" style="width: 64px;">Disc</th>
                <th class="cell-right" style="width: 64px;">Tax / GST</th>
                <th class="cell-right" style="width: 82px;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${itemRowsHtml}
            </tbody>
          </table>

          <div class="bottom-grid">
            <div class="words-box">
              <div class="info-heading">Amount in Words</div>
              <div style="font-weight: 600; color: #111827;">${escapeHtml(numberToWordsIndian(finalAmount))}</div>
              <div style="margin-top: 6px; font-size: 10px; color: #6B7280;">
                Payment Status: <strong>${statusLabel}</strong> (${escapeHtml((safeBill.paymentMethod || 'CASH').toUpperCase())})
              </div>
            </div>

            <table class="summary-table">
              <tr>
                <td style="color: #4B5563;">Gross Subtotal:</td>
                <td class="cell-right" style="font-weight: 600;">${formatCurrency(subtotal)}</td>
              </tr>
              ${
                itemDiscountTotal > 0
                  ? `
              <tr>
                <td style="color: #4B5563;">Item Discounts:</td>
                <td class="cell-right" style="color: #EF4444;">-${formatCurrency(itemDiscountTotal)}</td>
              </tr>`
                  : ''
              }
              <tr>
                <td style="color: #4B5563;">Taxable Amount:</td>
                <td class="cell-right" style="font-weight: 600;">${formatCurrency(taxableValue)}</td>
              </tr>
              ${
                taxTotal > 0
                  ? `
              <tr>
                <td style="color: #4B5563;">CGST + SGST (${formatCurrency(cgstAmount)} + ${formatCurrency(sgstAmount)}):</td>
                <td class="cell-right" style="font-weight: 600;">+${formatCurrency(taxTotal)}</td>
              </tr>`
                  : ''
              }
              ${
                billDiscount > 0
                  ? `
              <tr>
                <td style="color: #4B5563;">Bill Discount:</td>
                <td class="cell-right" style="color: #EF4444;">-${formatCurrency(billDiscount)}</td>
              </tr>`
                  : ''
              }
              <tr class="grand-total">
                <td>Grand Total:</td>
                <td class="cell-right">${formatCurrency(finalAmount)}</td>
              </tr>
            </table>
          </div>

          ${notesSectionHtml}
          ${upiQrSectionHtml}

          <div class="footer">
            <div style="font-weight: 600; color: #374151;">${escapeHtml(safeShop.invoiceFooter || 'Thank you for your visit!')}</div>
            <div style="font-size: 9px; margin-top: 4px; color: #9CA3AF;">Generated by Smart Billing POS (Offline-First)</div>
          </div>
        </body>
      </html>
    `;
  }

  async buildInvoiceHtml({ bill, items, shopDetails, upiUri }) {
    const enrichedItems = await this.enrichItemsWithProductDetails(items);
    return this.generateInvoiceHtml({
      bill,
      items: enrichedItems,
      shopDetails,
      upiUri,
    });
  }

  // Generate invoice PDF file in app cache directory using native Print/PDF module
  async saveInvoicePdfFile({ bill, items, shopDetails, upiUri }) {
    const html = await this.buildInvoiceHtml({ bill, items, shopDetails, upiUri });
    const safeBillNum = String(bill?.billNumber || 'Invoice').replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = `${safeBillNum}.pdf`;

    if (InvoicePrintModule && InvoicePrintModule.generatePdfFromHtml) {
      const filePath = await InvoicePrintModule.generatePdfFromHtml(html, filename);
      return { filePath, filename, html, isPdf: true };
    }

    throw new Error('PDF generation is unavailable on this platform');
  }

  // Save invoice HTML to device storage (legacy helper)
  async saveInvoiceHtmlFile({ bill, items, shopDetails, upiUri }) {
    const html = await this.buildInvoiceHtml({ bill, items, shopDetails, upiUri });
    const safeBillNum = String(bill?.billNumber || 'Invoice').replace(/[^a-zA-Z0-9._-]/g, '_') || 'Invoice';
    const filename = `${safeBillNum}.html`;
    const filePath = `${this.getReceiptDirectory()}/${filename}`;
    await RNFS.writeFile(filePath, html, 'utf8');
    return { filePath, filename, html };
  }

  // Print invoice using native Android PrintManager
  async printInvoice({ bill, items, shopDetails, upiUri }) {
    const html = await this.buildInvoiceHtml({ bill, items, shopDetails, upiUri });
    const jobName = `Invoice_${bill?.billNumber || 'Receipt'}`;

    if (InvoicePrintModule && InvoicePrintModule.printHtml) {
      try {
        await InvoicePrintModule.printHtml(html, jobName);
        return true;
      } catch (err) {
        console.warn('Native print module error, falling back:', err);
      }
    }

    const { filePath } = await this.saveInvoicePdfFile({ bill, items, shopDetails, upiUri });
    await this.shareInvoice({ filePath, billNumber: bill?.billNumber });
    return true;
  }

  // Share invoice PDF through native Android share sheet
  async shareInvoice({ filePath, billNumber }) {
    const exists = await RNFS.exists(filePath);
    if (!exists) {
      throw new Error(`Invoice file does not exist at ${filePath}`);
    }

    const isPdf = String(filePath).toLowerCase().endsWith('.pdf');
    const safeName = String(billNumber || 'Invoice').replace(/[^a-zA-Z0-9._-]/g, '_');
    const shareOptions = {
      title: `Share Invoice ${billNumber || ''}`.trim(),
      url: filePath.startsWith('file://') ? filePath : `file://${filePath}`,
      type: isPdf ? 'application/pdf' : 'text/html',
      filename: isPdf ? `${safeName}.pdf` : `${safeName}.html`,
      message: `Tax Invoice ${billNumber || ''} from Smart Billing POS`.trim(),
      failOnCancel: false,
    };

    return await Share.open(shareOptions);
  }
}

export const pdfService = new PdfService();
