import { NativeModules } from 'react-native';
import RNFS from 'react-native-fs';

export const PRODUCT_IMAGE_SIZE = 192; // 1:1 square (4x for 48x48 dp thumbnails)

/**
 * Converts a picked or captured image into a center-cropped 1:1 square JPEG
 * saved under DocumentDirectoryPath/product_images/.
 */
export const processAndSaveProductImage = async (asset, targetSize = PRODUCT_IMAGE_SIZE) => {
  const sourceUri = asset?.uri;
  if (!sourceUri) {
    return '';
  }

  const imagesDir = `${RNFS.DocumentDirectoryPath}/product_images`;
  try {
    const dirExists = await RNFS.exists(imagesDir);
    if (!dirExists) {
      await RNFS.mkdir(imagesDir);
    }

    const nativeModule = NativeModules.ProductImageModule;
    if (nativeModule && typeof nativeModule.processProductImage === 'function') {
      const destPath = `${imagesDir}/product_${Date.now()}.jpg`;
      const processedPath = await nativeModule.processProductImage(
        sourceUri,
        destPath,
        targetSize
      );
      if (processedPath) {
        return processedPath.startsWith('file://')
          ? processedPath
          : `file://${processedPath}`;
      }
    }

    const extFromName = asset.fileName?.split('.').pop()?.toLowerCase();
    const extFromMime = asset.type?.split('/').pop()?.toLowerCase();
    const rawExt = extFromName || extFromMime || 'jpg';
    const safeExt = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'jpg';
    const fallbackDest = `${imagesDir}/product_${Date.now()}.${safeExt}`;
    const cleanSource = sourceUri.startsWith('file://')
      ? sourceUri.replace('file://', '')
      : sourceUri;
    await RNFS.copyFile(cleanSource, fallbackDest);
    return `file://${fallbackDest}`;
  } catch (err) {
    console.warn('Could not process product image, using original URI:', err);
    return sourceUri;
  }
};

