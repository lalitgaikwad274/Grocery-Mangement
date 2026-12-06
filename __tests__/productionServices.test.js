jest.mock('../src/database', () => ({
  database: {
    get: jest.fn(() => ({
      query: jest.fn(() => ({ fetch: jest.fn(async () => []) })),
      find: jest.fn(),
    })),
    write: jest.fn(async fn => fn()),
    batch: jest.fn(async () => {}),
  },
}));

jest.mock('@nozbe/watermelondb', () => ({
  Q: {
    where: jest.fn(),
    sortBy: jest.fn(),
    desc: 'desc',
    asc: 'asc',
    take: jest.fn(),
  },
}));

jest.mock('react-native-fs', () => ({
  CachesDirectoryPath: '/tmp/cache',
  DocumentDirectoryPath: '/tmp/docs',
  ExternalCachesDirectoryPath: '/tmp/ext-cache',
  writeFile: jest.fn(async () => {}),
  exists: jest.fn(async () => true),
  mkdir: jest.fn(async () => {}),
}));

jest.mock('react-native-share', () => ({
  open: jest.fn(async () => {}),
}));

jest.mock('react-native', () => ({
  NativeModules: {},
  Platform: { OS: 'android' },
  DeviceEventEmitter: {
    emit: jest.fn(),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

import {
  isValidUpiId,
  isValidPhoneNumber,
  sanitizePositiveDecimalInput,
} from '../src/utils/validation';
import {
  sanitizeBarcode,
  getBarcodeVariants,
  barcodesMatch,
} from '../src/utils/barcode';
import { database } from '../src/database';
import { toPaise, toRupees, billingService } from '../src/services/billingService';
import { productService } from '../src/services/productService';
import { pdfService } from '../src/services/pdfService';

describe('Validation utilities', () => {
  test('isValidUpiId validates handle format strictly', () => {
    expect(isValidUpiId('merchant@okaxis')).toBe(true);
    expect(isValidUpiId('ram.kirana_01@ybl')).toBe(true);
    expect(isValidUpiId('invalid-upi')).toBe(false);
    expect(isValidUpiId('@okaxis')).toBe(false);
    expect(isValidUpiId('user@')).toBe(false);
    expect(isValidUpiId('bad id@ybl')).toBe(false);
    expect(isValidUpiId('')).toBe(true);
  });

  test('isValidPhoneNumber enforces 7 to 15 digits', () => {
    expect(isValidPhoneNumber('9876543210')).toBe(true);
    expect(isValidPhoneNumber('+91 98765-43210')).toBe(true);
    expect(isValidPhoneNumber('123456')).toBe(false);
    expect(isValidPhoneNumber('1234567890123456')).toBe(false);
    expect(isValidPhoneNumber('')).toBe(false);
  });

  test('sanitizePositiveDecimalInput strips signs and extra dots', () => {
    expect(sanitizePositiveDecimalInput('-12.50')).toBe('12.50');
    expect(sanitizePositiveDecimalInput('10.2.3abc')).toBe('10.23');
    expect(sanitizePositiveDecimalInput('')).toBe('');
  });
});

describe('Barcode normalization utilities', () => {
  test('sanitizeBarcode removes control characters and trims', () => {
    expect(sanitizeBarcode('\x1d 8901234567890 \r\n')).toBe('8901234567890');
    expect(sanitizeBarcode(null)).toBe('');
  });

  test('getBarcodeVariants and barcodesMatch handle UPC-A / EAN-13 / GTIN-14', () => {
    const variants = getBarcodeVariants('012345678905');
    expect(variants).toContain('012345678905');
    expect(variants).toContain('0012345678905');
    expect(barcodesMatch('012345678905', '0012345678905')).toBe(true);
    expect(barcodesMatch('8901491101837', '8901491101838')).toBe(false);
  });
});

describe('Billing currency and totals logic', () => {
  test('toPaise and toRupees handle floating point and non-finite inputs safely', () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise(NaN)).toBe(0);
    expect(toPaise(Infinity)).toBe(0);
    expect(toRupees(1999)).toBe(19.99);
    expect(toRupees(Infinity)).toBe(0);
  });

  test('calculateItemTotals and calculateBillTotals clamp invalid inputs and avoid negative totals', () => {
    const itemCalc = billingService.calculateItemTotals({
      unitPrice: 100,
      quantity: 2,
      discount: 50,
      taxPercentage: 18,
    });
    expect(itemCalc.discount).toBe(50);
    expect(itemCalc.taxAmount).toBe(27);
    expect(itemCalc.total).toBe(177);

    const clampedCalc = billingService.calculateItemTotals({
      unitPrice: -50,
      quantity: 1,
      discount: 999,
      taxPercentage: -5,
    });
    expect(clampedCalc.total).toBe(0);
    expect(clampedCalc.taxAmount).toBe(0);

    const billSummary = billingService.calculateBillTotals(
      [
        {
          unitPrice: 100,
          quantity: 1,
          discount: 0,
          taxPercentage: 0,
        },
      ],
      500
    );
    expect(billSummary.finalAmount).toBe(0);
  });
});

describe('PDF and UPI invoice logic', () => {
  test('generateUpiUri URI-encodes fields cleanly', () => {
    const uri = pdfService.generateUpiUri({
      merchantUpiId: 'shop@okaxis',
      shopName: 'Munim Ji Store & Co',
      amount: 250.5,
      billNumber: 'INV-101',
    });
    expect(uri).toContain('pa=shop%40okaxis');
    expect(uri).toContain('am=250.50');
    expect(uri).toContain('tn=');
  });

  test('generateInvoiceHtml escapes HTML and renders exact GST split without losing paise', () => {
    const html = pdfService.generateInvoiceHtml({
      bill: {
        billNumber: 'INV-<1>',
        createdAt: 1700000000000,
        paymentMethod: 'upi',
        customerName: '<script>alert(1)</script>',
        subtotal: 100,
        taxTotal: 1.01,
        discountAmount: 0,
        finalAmount: 101.01,
        status: 'paid',
      },
      items: [
        {
          productName: 'Basmati <b>Rice</b>',
          quantity: 1,
          unit: 'kg',
          unitPrice: 100,
          taxPercentage: 5,
          taxAmount: 1.01,
          totalPrice: 101.01,
        },
      ],
      shopDetails: {
        name: 'MunimJi & <Store>',
        merchantUpiId: 'shop@okaxis',
      },
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('MunimJi &amp; &lt;Store&gt;');
    expect(html).toContain('Basmati &lt;b&gt;Rice&lt;/b&gt;');
    expect(html).toContain('One Hundred One Rupees');
    expect(html).toContain('0.51');
    expect(html).toContain('0.50');
  });
});

describe('Bill return and delete flow', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('returnAndDeleteBill aggregates unit-converted stock back into inventory and deletes bill + items', async () => {
    const product = {
      id: 'prod-1',
      name: 'Sugar',
      barcode: '8901',
      unit: 'kg',
      stockQuantity: 2,
      prepareUpdate: jest.fn(fn => {
        fn(product);
        return { type: 'update_product', product };
      }),
    };

    const billItem1 = {
      id: 'bi-1',
      productId: 'prod-1',
      quantity: 1,
      unit: 'kg',
      prepareDestroyPermanently: jest.fn(() => ({ type: 'destroy_item', id: 'bi-1' })),
    };

    const billItem2 = {
      id: 'bi-2',
      productId: 'prod-1',
      quantity: 500,
      unit: 'gm',
      prepareDestroyPermanently: jest.fn(() => ({ type: 'destroy_item', id: 'bi-2' })),
    };

    const bill = {
      id: 'bill-1',
      billNumber: 'INV-1042',
      paymentStatus: 'paid',
      prepareDestroyPermanently: jest.fn(() => ({ type: 'destroy_bill', id: 'bill-1' })),
    };

    const createdMovements = [];
    jest.spyOn(billingService, 'getBillWithItems').mockResolvedValue({
      bill,
      items: [billItem1, billItem2],
    });
    jest.spyOn(billingService, 'getProductsCollection').mockReturnValue({
      find: jest.fn(async id => (id === 'prod-1' ? product : null)),
    });
    jest.spyOn(billingService, 'getInventoryCollection').mockReturnValue({
      prepareCreate: jest.fn(fn => {
        const movement = {};
        fn(movement);
        createdMovements.push(movement);
        return { type: 'create_movement', movement };
      }),
    });

    database.batch.mockClear();

    const result = await billingService.returnAndDeleteBill('bill-1');

    expect(result).toBe(true);
    expect(product.stockQuantity).toBe(3.5);
    expect(createdMovements).toHaveLength(1);
    expect(createdMovements[0].movementType).toBe('return');
    expect(createdMovements[0].quantity).toBe(1.5);
    expect(createdMovements[0].previousStock).toBe(2);
    expect(createdMovements[0].newStock).toBe(3.5);
    expect(billItem1.prepareDestroyPermanently).toHaveBeenCalledTimes(1);
    expect(billItem2.prepareDestroyPermanently).toHaveBeenCalledTimes(1);
    expect(bill.prepareDestroyPermanently).toHaveBeenCalledTimes(1);
    expect(database.batch).toHaveBeenCalledTimes(1);
    expect(database.batch.mock.calls[0]).toHaveLength(5);
  });
});

describe('Product categories', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('getCategories always includes All and General even when existing products use other categories', async () => {
    jest.spyOn(productService, 'getAllProducts').mockResolvedValue([
      { category: 'Grocery' },
      { category: 'Dairy' },
    ]);

    const cats = await productService.getCategories();
    expect(cats[0]).toBe('All');
    expect(cats).toContain('General');
    expect(cats).toContain('Grocery');
    expect(cats).toContain('Dairy');
  });
});

describe('Bill payment status updates', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('updatePaymentStatus switches paid <-> pending and blocks cancelled bills', async () => {
    const bill = {
      id: 'bill-99',
      paymentStatus: 'paid',
      update: jest.fn(async fn => {
        fn(bill);
        return bill;
      }),
    };

    jest.spyOn(billingService, 'getBillsCollection').mockReturnValue({
      find: jest.fn(async () => bill),
    });

    await billingService.updatePaymentStatus('bill-99', 'pending');
    expect(bill.paymentStatus).toBe('pending');

    await billingService.updatePaymentStatus('bill-99', 'paid');
    expect(bill.paymentStatus).toBe('paid');

    bill.paymentStatus = 'cancelled';
    await expect(billingService.updatePaymentStatus('bill-99', 'paid')).rejects.toThrow(
      'Cannot change payment status of a cancelled bill.'
    );
    await expect(billingService.updatePaymentStatus('bill-99', 'invalid')).rejects.toThrow(
      'Payment status must be either paid or pending.'
    );
  });
});
