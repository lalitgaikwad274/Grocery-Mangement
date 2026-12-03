export const ALL_UNITS = ['pcs', 'kg', 'gm', 'ltr', 'ml', 'box', 'strip', 'bag'];

const PIECE_ALIASES = new Set(['pcs', 'pc', 'pic', 'pics', 'piece', 'pieces']);

const WEIGHT_FACTORS = {
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  gm: 1,
  g: 1,
  gram: 1,
  grams: 1,
};

const VOLUME_FACTORS = {
  ltr: 1000,
  l: 1000,
  liter: 1000,
  liters: 1000,
  litre: 1000,
  litres: 1000,
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  millilitre: 1,
  millilitres: 1,
};

const UNIT_DISPLAY_LABELS = {
  kg: 'kg',
  gm: 'gm',
  ltr: 'ltr',
  ml: 'ml',
};

export const normalizeUnit = unit => (typeof unit === 'string' ? unit.trim() : '');

export const isPieceUnit = unit => PIECE_ALIASES.has(normalizeUnit(unit).toLowerCase());

const getUnitGroupAndFactor = unit => {
  const lower = normalizeUnit(unit).toLowerCase();
  if (!lower) return null;
  if (WEIGHT_FACTORS[lower]) {
    return { group: 'weight', factor: WEIGHT_FACTORS[lower] };
  }
  if (VOLUME_FACTORS[lower]) {
    return { group: 'volume', factor: VOLUME_FACTORS[lower] };
  }
  return null;
};

/**
 * Returns the canonical display unit for the cart item header:
 * - Any weight unit (kg, gm) -> 'kg'
 * - Any volume unit (ltr, ml) -> 'ltr'
 * - Otherwise preserves the item's unit
 */
export const getCanonicalDisplayUnit = unit => {
  const clean = normalizeUnit(unit);
  if (!clean) return 'pcs';
  const info = getUnitGroupAndFactor(clean);
  if (info?.group === 'weight') return 'kg';
  if (info?.group === 'volume') return 'ltr';
  return clean;
};

export const formatQuantity = qty => {
  const numeric = Number(qty) || 0;
  return String(Number(numeric.toFixed(6)));
};

/**
 * Returns selectable units for a catalog product based on its defined unit:
 * - No unit defined / no product -> all units
 * - Piece units (pcs/pic) -> only that piece unit
 * - kg -> kg, gm (and gm -> gm; ltr -> ltr, ml)
 * - Any other defined unit -> only that unit
 */
export const getSelectableUnitsForProduct = product => {
  const rawUnit = normalizeUnit(product?.unit);
  if (!rawUnit) {
    return ALL_UNITS;
  }

  const lower = rawUnit.toLowerCase();
  if (isPieceUnit(lower)) {
    return [rawUnit];
  }
  if (WEIGHT_FACTORS[lower] === 1000) {
    return ['kg', 'gm'];
  }
  if (WEIGHT_FACTORS[lower] === 1) {
    return ['gm'];
  }
  if (VOLUME_FACTORS[lower] === 1000) {
    return ['ltr', 'ml'];
  }
  if (VOLUME_FACTORS[lower] === 1) {
    return ['ml'];
  }

  return [rawUnit];
};

export const getUnitChipLabel = unit => {
  const clean = normalizeUnit(unit);
  return UNIT_DISPLAY_LABELS[clean.toLowerCase()] || clean;
};

/**
 * Converts a quantity from `fromUnit` into `toUnit` when both belong to the same measurement family.
 */
export const convertQuantity = (qty, fromUnit, toUnit) => {
  const numericQty = Number(qty) || 0;
  const fromInfo = getUnitGroupAndFactor(fromUnit);
  const toInfo = getUnitGroupAndFactor(toUnit);

  if (!fromInfo || !toInfo || fromInfo.group !== toInfo.group) {
    return numericQty;
  }

  const converted = (numericQty * fromInfo.factor) / toInfo.factor;
  return Number(converted.toFixed(6));
};

/**
 * Converts a per-unit price from `fromUnit` into `toUnit` when both belong to the same measurement family.
 */
export const convertUnitPrice = (pricePerFromUnit, fromUnit, toUnit) => {
  const numericPrice = Number(pricePerFromUnit) || 0;
  const fromInfo = getUnitGroupAndFactor(fromUnit);
  const toInfo = getUnitGroupAndFactor(toUnit);

  if (!fromInfo || !toInfo || fromInfo.group !== toInfo.group) {
    return numericPrice;
  }

  const converted = (numericPrice * toInfo.factor) / fromInfo.factor;
  return Number(converted.toFixed(6));
};

/**
 * Formats small converted prices (e.g. ₹0.0001 / mg) without rounding them to ₹0.00.
 */
export const formatUnitPrice = price => {
  const numeric = Number(price) || 0;
  if (numeric > 0 && numeric < 0.01) {
    return numeric.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }
  return numeric.toFixed(2);
};
