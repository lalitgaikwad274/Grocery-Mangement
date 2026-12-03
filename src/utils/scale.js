import { Dimensions, PixelRatio } from 'react-native';

const GUIDELINE_BASE_WIDTH = 375;
const GUIDELINE_BASE_HEIGHT = 812;

const toValidNumber = value => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

/**
 * Scales a design dp/point value to the current device's screen width
 * and snaps the result to the device's physical pixel grid.
 * Safe for direct use in React Native StyleSheet properties (width, height, padding, fontSize, etc.).
 *
 * @param {number} size Numeric design size value
 * @returns {number} Device-scaled pixel-aligned dp value
 */
export const scaleToPixel = size => {
  const numericSize = toValidNumber(size);
  if (numericSize === 0) {
    return 0;
  }

  const { width, height } = Dimensions.get('window');
  const shortDimension = Math.min(width, height) || GUIDELINE_BASE_WIDTH;
  const scaled = (shortDimension / GUIDELINE_BASE_WIDTH) * numericSize;
  return PixelRatio.roundToNearestPixel(scaled);
};


/**
 * Alias for `scaleToPixel` — scales a numeric dp value to match the active device screen.
 *
 * @param {number} size Numeric dp value
 * @returns {number} Device-scaled dp value aligned to physical pixels
 */
export const dp = scaleToPixel;

/**
 * Scales a numeric value based on the device's vertical screen dimension.
 *
 * @param {number} size Numeric design height/vertical spacing
 * @returns {number} Device-scaled vertical dp value
 */
export const verticalScale = size => {
  const numericSize = toValidNumber(size);
  if (numericSize === 0) {
    return 0;
  }

  const { width, height } = Dimensions.get('window');
  const longDimension = Math.max(width, height) || GUIDELINE_BASE_HEIGHT;
  const scaled = (longDimension / GUIDELINE_BASE_HEIGHT) * numericSize;
  return PixelRatio.roundToNearestPixel(scaled);
};

/**
 * Moderately scales a numeric value (useful for fonts, icons, and paddings)
 * so UI elements do not grow too aggressively on larger devices/tablets.
 *
 * @param {number} size Numeric design value
 * @param {number} [factor=0.5] Damping factor between 0 and 1
 * @returns {number} Moderately scaled value aligned to physical pixels
 */
export const moderateScale = (size, factor = 0.5) => {
  const numericSize = toValidNumber(size);
  if (numericSize === 0) {
    return 0;
  }

  const scaled = scaleToPixel(numericSize);
  return PixelRatio.roundToNearestPixel(numericSize + (scaled - numericSize) * factor);
};

/**
 * Converts a layout dp value into exact physical device pixels (`px`)
 * using the current device's `PixelRatio`.
 * Use for native pixel APIs (canvas/bitmap/image sizes), not RN StyleSheet props.
 *
 * @param {number} dpValue Numeric dp value
 * @returns {number} Physical pixel count on this device
 */
export const dpToPx = dpValue => {
  const numericDp = toValidNumber(dpValue);
  return PixelRatio.getPixelSizeForLayoutSize(numericDp);
};

/**
 * Converts physical device pixels (`px`) back to layout dp.
 *
 * @param {number} pxValue Numeric physical pixel value
 * @returns {number} Equivalent layout dp value
 */
export const pxToDp = pxValue => {
  const numericPx = toValidNumber(pxValue);
  const density = PixelRatio.get() || 1;
  return numericPx / density;
};

