import { getBarcodeVariants, sanitizeBarcode } from '../utils/barcode';

const LOOKUP_TIMEOUT_MS = 3500;

const mapProductCategory = rawCategory => {
  const text = (rawCategory || '').toLowerCase();
  if (!text) {
    return 'General';
  }

  if (/(pharma|medicine|pain|spray|balm|tablet|capsule|syrup|first aid|antiseptic|health)/.test(text)) {
    return 'Pharmacy';
  }
  if (/(soap|shampoo|toothpaste|brush|cream|lotion|deo|beauty|personal care|skin|hair|hygiene)/.test(text)) {
    return 'Personal Care';
  }
  if (/(milk|butter|cheese|paneer|curd|yogurt|ghee|dairy)/.test(text)) {
    return 'Dairy';
  }
  if (/(tea|coffee|juice|soda|cola|drink|water|beverage)/.test(text)) {
    return 'Beverages';
  }
  if (/(noodle|biscuit|cookie|chips|snack|chocolate|candy|namkeen|cracker)/.test(text)) {
    return 'Snacks';
  }
  if (/(oil|flour|atta|rice|sugar|salt|dal|pulse|spice|grocery|food)/.test(text)) {
    return 'Grocery';
  }
  return 'General';
};

const fetchWithTimeout = async (url, timeoutMs = LOOKUP_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const queryOpenFacts = async (host, code) => {
  const url = `https://${host}/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_en,generic_name,brands,categories,quantity`;
  const data = await fetchWithTimeout(url);
  if (!data || data.status !== 1 || !data.product) {
    return null;
  }

  const p = data.product;
  const rawName = (p.product_name || p.product_name_en || p.generic_name || '').trim();
  if (!rawName) {
    return null;
  }

  const qtySuffix = p.quantity ? String(p.quantity).trim() : '';
  const fullName =
    qtySuffix && !rawName.toLowerCase().includes(qtySuffix.toLowerCase())
      ? `${rawName} ${qtySuffix}`
      : rawName;

  const brand = (p.brands || '').split(',')[0].trim();
  const category = mapProductCategory(`${p.categories || ''} ${rawName}`);

  return {
    name: fullName,
    brand,
    category,
    unit: 'pcs',
    description: p.generic_name ? String(p.generic_name).trim() : '',
    source: host,
  };
};

const queryUpcItemDb = async code => {
  const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;
  const data = await fetchWithTimeout(url);
  if (!data || data.code !== 'OK' || !Array.isArray(data.items) || data.items.length === 0) {
    return null;
  }

  const item = data.items[0];
  const rawName = (item.title || '').trim();
  if (!rawName) {
    return null;
  }

  return {
    name: rawName,
    brand: (item.brand || '').trim(),
    category: mapProductCategory(`${item.category || ''} ${rawName}`),
    unit: 'pcs',
    description: item.description ? String(item.description).trim().slice(0, 140) : '',
    source: 'upcitemdb.com',
  };
};

class BarcodeLookupService {
  /**
   * Attempts a fast non-blocking lookup across open retail product databases
   * for barcodes not yet in the offline SQLite catalog.
   */
  async lookupBarcodeOnline(rawBarcode) {
    const clean = sanitizeBarcode(rawBarcode);
    if (!clean) {
      return null;
    }

    const candidates = getBarcodeVariants(clean).filter(v => /^\d{8,14}$/.test(v));
    const primaryCode = candidates[0] || clean;

    const lookups = [
      queryOpenFacts('world.openproductsfacts.org', primaryCode),
      queryOpenFacts('world.openbeautyfacts.org', primaryCode),
      queryOpenFacts('world.openfoodfacts.org', primaryCode),
      queryUpcItemDb(primaryCode),
    ];

    try {
      const results = await Promise.all(lookups);
      return results.find(Boolean) || null;
    } catch (_) {
      return null;
    }
  }
}

export const barcodeLookupService = new BarcodeLookupService();
