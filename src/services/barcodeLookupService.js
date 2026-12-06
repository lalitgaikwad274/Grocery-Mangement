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
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MunimJi-POS/1.0',
      },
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
  try {
    const url = `https://${host}/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_en,generic_name,brands,categories,quantity`;
    const data = await fetchWithTimeout(url);
    if (!data || data.status !== 1 || !data.product) {
      return null;
    }

    const p = data.product;
    const rawName = (p.product_name || p.product_name_en || p.generic_name || '').toString().trim();
    if (!rawName) {
      return null;
    }

    const qtySuffix = p.quantity ? String(p.quantity).trim() : '';
    const fullName =
      qtySuffix && !rawName.toLowerCase().includes(qtySuffix.toLowerCase())
        ? `${rawName} ${qtySuffix}`
        : rawName;

    const rawBrands = Array.isArray(p.brands) ? p.brands[0] : p.brands;
    const brand = String(rawBrands || '').split(',')[0].trim();
    const category = mapProductCategory(`${p.categories || ''} ${rawName}`);

    return {
      name: fullName,
      brand,
      category,
      unit: 'pcs',
      description: p.generic_name ? String(p.generic_name).trim() : '',
      source: host,
    };
  } catch (_) {
    return null;
  }
};

const queryUpcItemDb = async code => {
  try {
    const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;
    const data = await fetchWithTimeout(url);
    if (!data || data.code !== 'OK' || !Array.isArray(data.items) || data.items.length === 0) {
      return null;
    }

    const item = data.items[0];
    const rawName = (item.title || '').toString().trim();
    if (!rawName) {
      return null;
    }

    return {
      name: rawName,
      brand: String(item.brand || '').trim(),
      category: mapProductCategory(`${item.category || ''} ${rawName}`),
      unit: 'pcs',
      description: item.description ? String(item.description).trim().slice(0, 140) : '',
      source: 'upcitemdb.com',
    };
  } catch (_) {
    return null;
  }
};

const firstNonNull = promises => {
  if (!promises.length) {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    let remaining = promises.length;
    let settled = false;
    promises.forEach(p => {
      Promise.resolve(p)
        .then(res => {
          if (!settled && res) {
            settled = true;
            resolve(res);
          }
        })
        .catch(() => {})
        .finally(() => {
          remaining -= 1;
          if (!settled && remaining <= 0) {
            resolve(null);
          }
        });
    });
  });
};

class BarcodeLookupService {
  /**
   * Attempts a fast non-blocking lookup across open retail product databases
   * for barcodes not yet in the offline SQLite catalog.
   */
  async lookupBarcodeOnline(rawBarcode) {
    const clean = sanitizeBarcode(rawBarcode);
    if (!clean || clean.length < 4) {
      return null;
    }

    const candidates = getBarcodeVariants(clean).filter(v => /^\d{8,14}$/.test(v));
    if (candidates.length === 0) {
      return null;
    }

    const queryCodes = candidates.slice(0, 2);
    const lookups = queryCodes.flatMap(code => [
      queryOpenFacts('world.openproductsfacts.org', code),
      queryOpenFacts('world.openbeautyfacts.org', code),
      queryOpenFacts('world.openfoodfacts.org', code),
      queryUpcItemDb(code),
    ]);

    try {
      return await firstNonNull(lookups);
    } catch (_) {
      return null;
    }
  }
}

export const barcodeLookupService = new BarcodeLookupService();
