/**
 * Normalizes scanned or stored barcodes across retail scanner quirks:
 * - Control chars / GS1 FNC1 / newlines / spaces / hyphens
 * - UPC-A (12 digits) <-> EAN-13 (13 digits with leading '0')
 * - GTIN-14 / GS1 Application Identifier (01) prefixes
 */

export const sanitizeBarcode = raw => {
  if (raw === null || raw === undefined) {
    return '';
  }
  return Array.from(String(raw))
    .filter(ch => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim();
};

export const getBarcodeVariants = raw => {
  const clean = sanitizeBarcode(raw);
  if (!clean) {
    return [];
  }

  const variants = new Set([clean]);
  const compact = clean.replace(/[\s-]+/g, '');
  if (compact) {
    variants.add(compact);
    variants.add(compact.toLowerCase());
    variants.add(compact.toUpperCase());
  }

  // Handle numeric retail barcode equivalences (EAN-8, UPC-A 12, EAN-13, GTIN-14, GS1 (01) GTIN)
  if (/^\d+$/.test(compact)) {
    const queue = [compact];
    if (compact.length === 16 && compact.startsWith('01')) {
      queue.push(compact.slice(2));
    }

    for (const num of [...queue]) {
      variants.add(num);
      if (num.length === 14 && num.startsWith('0')) {
        const ean13 = num.slice(1);
        variants.add(ean13);
        if (ean13.startsWith('0')) {
          variants.add(ean13.slice(1));
        }
      } else if (num.length === 13 && num.startsWith('0')) {
        variants.add(num.slice(1));
      } else if (num.length === 12) {
        variants.add(`0${num}`);
      }
    }
  }

  return Array.from(variants);
};

export const barcodesMatch = (a, b) => {
  const varsA = getBarcodeVariants(a);
  if (varsA.length === 0) {
    return false;
  }
  const setB = new Set(getBarcodeVariants(b));
  return varsA.some(v => setB.has(v));
};
