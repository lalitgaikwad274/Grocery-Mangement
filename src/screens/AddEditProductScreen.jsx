import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Alert,
  PermissionsAndroid,
} from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { processAndSaveProductImage } from '../utils/productImage';
import { playBeepSound } from '../utils/sound';
import {
  ArrowLeft,
  QrCode,
  Package,
  Tag,
  AlertCircle,
  ImagePlus,
  Camera,
  Trash2,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { Card, Input, Button, FormDetailsShimmer } from '../components/common';
import { productService } from '../services/productService';
import { barcodeLookupService } from '../services/barcodeLookupService';
import { ScannerModal } from './ScannerModal';
import { useTranslation } from '../i18n';

const COMMON_UNITS = ['pcs', 'kg', 'gm', 'ltr', 'ml', 'box', 'strip', 'bag'];
const COMMON_TAX_RATES = [0, 5, 12, 18, 28];
const DEFAULT_CATEGORIES = [
  'Grocery',
  'Snacks',
  'Beverages',
  'Personal Care',
  'Dairy',
  'Pharmacy',
  'General',
];

export const AddEditProductScreen = ({ route, navigation }) => {
  const { t, translateCategory, translateUnit } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const params = route?.params || {};
  const {
    productId,
    initialProduct = null,
    initialBarcode = '',
    initialName = '',
    returnToBilling = false,
  } = params;

  const [loadedExistingProduct, setLoadedExistingProduct] = useState(null);
  const [matchedExisting, setMatchedExisting] = useState(null);
  const [allowDuplicateNameSave, setAllowDuplicateNameSave] = useState(false);

  const editingId = productId || initialProduct?.id || loadedExistingProduct?.id || null;
  const isEditing = Boolean(editingId);

  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Grocery');
  const [unit, setUnit] = useState('pcs');
  const [mrp, setMrp] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('10');
  const [taxPercentage, setTaxPercentage] = useState(0);
  const [description, setDescription] = useState('');
  const [imageUri, setImageUri] = useState('');

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [initializing, setInitializing] = useState(Boolean(productId && !initialProduct));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lookupStatus, setLookupStatus] = useState(null);
  const [scannerVisible, setScannerVisible] = useState(false);
  const scrollRef = useRef(null);
  const nameRef = useRef(name);
  nameRef.current = name;
  const brandRef = useRef(brand);
  brandRef.current = brand;
  const descRef = useRef(description);
  descRef.current = description;
  const sellingPriceRef = useRef(sellingPrice);
  sellingPriceRef.current = sellingPrice;
  const lookupSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const populateFields = product => {
    setBarcode(product.barcode || '');
    setName(product.name || '');
    setBrand(product.brand || '');
    setCategory(product.category || 'Grocery');
    setUnit(product.unit || 'pcs');
    setMrp(product.mrp ? String(product.mrp) : '');
    setSellingPrice(
      product.sellingPrice !== undefined && product.sellingPrice !== null
        ? String(product.sellingPrice)
        : ''
    );
    setPurchasePrice(product.purchasePrice ? String(product.purchasePrice) : '');
    setStockQuantity(
      product.stockQuantity !== undefined && product.stockQuantity !== null
        ? String(product.stockQuantity)
        : '0'
    );
    setTaxPercentage(product.taxPercentage || 0);
    setDescription(product.description || '');
    setImageUri(product.imageUri || '');
  };

  const loadExistingIntoForm = existingProduct => {
    populateFields(existingProduct);
    if (existingProduct.category) {
      setCategories(prev =>
        prev.includes(existingProduct.category) ? prev : [existingProduct.category, ...prev]
      );
    }
    setLoadedExistingProduct(existingProduct);
    setMatchedExisting(null);
    setAllowDuplicateNameSave(false);
    setError('');
    setLookupStatus({
      type: 'found',
      text: tRef.current('addEditProduct.loadedExistingBanner', {
        name: existingProduct.name,
      }),
    });
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const resetToNewProduct = () => {
    setLoadedExistingProduct(null);
    setMatchedExisting(null);
    setAllowDuplicateNameSave(false);
    setError('');
    setLookupStatus(null);
    setBarcode('');
    setName('');
    setBrand('');
    setCategory('Grocery');
    setUnit('pcs');
    setMrp('');
    setSellingPrice('');
    setPurchasePrice('');
    setStockQuantity('10');
    setTaxPercentage(0);
    setDescription('');
    setImageUri('');
  };

  const handleImageResponse = async response => {
    if (!response || response.didCancel) {
      return;
    }
    if (response.errorCode) {
      setError(response.errorMessage || t('addEditProduct.imagePickFailed'));
      return;
    }
    const asset = response.assets?.[0];
    if (!asset?.uri) {
      return;
    }
    const savedUri = await processAndSaveProductImage(asset);
    if (savedUri) {
      setImageUri(savedUri);
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const response = await launchImageLibrary({
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 1024,
        maxHeight: 1024,
        selectionLimit: 1,
      });
      await handleImageResponse(response);
    } catch (err) {
      setError(err.message || t('addEditProduct.imagePickFailed'));
    }
  };

  const handleTakePhoto = async () => {
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setError(t('addEditProduct.cameraPermissionDenied'));
          return;
        }
      }
      const response = await launchCamera({
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 1024,
        maxHeight: 1024,
        saveToPhotos: false,
      });
      await handleImageResponse(response);
    } catch (err) {
      setError(err.message || t('addEditProduct.imagePickFailed'));
    }
  };

  const handleSelectImageSource = () => {
    Alert.alert(
      t('addEditProduct.chooseImageSourceTitle'),
      t('addEditProduct.chooseImageSourceMsg'),
      [
        {
          text: t('addEditProduct.chooseFromGallery'),
          onPress: handlePickFromGallery,
        },
        {
          text: t('addEditProduct.takePhoto'),
          onPress: handleTakePhoto,
        },
        {
          text: t('common.cancel'),
          style: 'cancel',
        },
      ]
    );
  };

  const runOnlineBarcodeLookup = async rawCode => {
    const code = (rawCode || '').trim();
    if (!code) {
      return;
    }
    const seq = ++lookupSeqRef.current;
    setLookupStatus({
      type: 'loading',
      text: tRef.current('addEditProduct.lookingUpBarcode', { code }),
    });

    try {
      const match = await barcodeLookupService.lookupBarcodeOnline(code);
      if (!isMountedRef.current || seq !== lookupSeqRef.current) {
        return;
      }
      if (match) {
        if (!nameRef.current.trim() && match.name) {
          setName(match.name);
        }
        if (!brandRef.current.trim() && match.brand) {
          setBrand(match.brand);
        }
        if (match.category) {
          setCategory(match.category);
        }
        if (!descRef.current.trim() && match.description) {
          setDescription(match.description);
        }
        setLookupStatus({
          type: 'found',
          text: tRef.current('addEditProduct.lookupFound', { name: match.name }),
        });
      } else {
        setLookupStatus({
          type: 'info',
          text: tRef.current('addEditProduct.lookupNotFound', { code }),
        });
      }
    } catch (err) {
      console.error('Online barcode lookup failed:', err);
      if (isMountedRef.current && seq === lookupSeqRef.current) {
        setLookupStatus({
          type: 'info',
          text: tRef.current('addEditProduct.lookupNotFound', { code }),
        });
      }
    }
  };

  useEffect(() => {
    let active = true;

    const init = async () => {
      setError('');
      setLookupStatus(null);

      try {
        const cats = await productService.getCategories();
        const filtered = cats.filter(c => c !== 'All');
        if (active && filtered.length > 0) {
          setCategories(filtered);
        }
      } catch (err) {
        console.error('Failed to load categories:', err);
      }

      setLoadedExistingProduct(null);
      setMatchedExisting(null);
      setAllowDuplicateNameSave(false);

      if (initialProduct) {
        if (active) {
          populateFields(initialProduct);
          setInitializing(false);
        }
        return;
      }

      if (productId) {
        try {
          setInitializing(true);
          const fetched = await productService.getProductById(productId);
          if (active) {
            if (fetched) {
              populateFields(fetched);
              if (fetched.category) {
                setCategories(prev =>
                  prev.includes(fetched.category) ? prev : [fetched.category, ...prev]
                );
              }
            } else {
              setError(tRef.current('addEditProduct.notFound'));
            }
          }
        } catch (err) {
          if (active) {
            setError(err.message || tRef.current('addEditProduct.loadFailed'));
          }
        } finally {
          if (active) {
            setInitializing(false);
          }
        }
        return;
      }

      if (active) {
        setBarcode(initialBarcode || '');
        setName(initialName || '');
        setBrand('');
        setCategory('Grocery');
        setUnit('pcs');
        setMrp('');
        setSellingPrice('');
        setPurchasePrice('');
        setStockQuantity('10');
        setTaxPercentage(0);
        setDescription('');
        setImageUri('');
        setInitializing(false);
        if (initialBarcode && initialBarcode.trim()) {
          const existing = await productService.getProductByBarcode(initialBarcode);
          if (!active) {
            return;
          }
          if (existing) {
            loadExistingIntoForm(existing);
            return;
          }
          nameRef.current = '';
          brandRef.current = '';
          descRef.current = '';
          runOnlineBarcodeLookup(initialBarcode);
        }
      }
    };

    init();
    return () => {
      active = false;
    };
  }, [productId, initialProduct, initialBarcode, initialName]);

  useEffect(() => {
    if (isEditing || initializing) {
      setMatchedExisting(null);
      return;
    }

    const trimmedBarcode = barcode.trim();
    const trimmedName = name.trim();
    if (!trimmedBarcode && !trimmedName) {
      setMatchedExisting(null);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      const match = await productService.findExistingProduct({
        barcode: trimmedBarcode,
        name: allowDuplicateNameSave ? '' : trimmedName,
      });
      if (active) {
        setMatchedExisting(match);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [barcode, name, isEditing, initializing, allowDuplicateNameSave]);

  const handleSave = async () => {
    try {
      setError('');
      if (!name.trim()) {
        setError(t('addEditProduct.errName'));
        return;
      }

      const sPrice = Number(sellingPrice);
      if (sellingPrice.trim() === '' || !Number.isFinite(sPrice) || sPrice < 0) {
        setError(t('addEditProduct.errSellingPrice'));
        return;
      }

      const parsedMrp = mrp.trim() ? Number(mrp) : sPrice;
      if (!Number.isFinite(parsedMrp) || parsedMrp < 0) {
        setError(t('addEditProduct.errMrp'));
        return;
      }

      const parsedPurchasePrice = purchasePrice.trim() ? Number(purchasePrice) : 0;
      if (!Number.isFinite(parsedPurchasePrice) || parsedPurchasePrice < 0) {
        setError(t('addEditProduct.errPurchasePrice'));
        return;
      }

      const parsedStock = stockQuantity.trim() ? Number(stockQuantity) : 0;
      if (!Number.isFinite(parsedStock) || parsedStock < 0) {
        setError(t('addEditProduct.errStock'));
        return;
      }

      setLoading(true);

      if (!isEditing) {
        const existingMatch = await productService.findExistingProduct({
          barcode: barcode.trim(),
          name: allowDuplicateNameSave ? '' : name.trim(),
        });
        if (existingMatch) {
          setMatchedExisting(existingMatch);
          setError(
            existingMatch.matchedBy === 'barcode'
              ? t('addEditProduct.alreadyExistsByBarcode', {
                  code: existingMatch.product.barcode || barcode.trim(),
                })
              : t('addEditProduct.alreadyExistsByName', {
                  name: existingMatch.product.name,
                })
          );
          scrollRef.current?.scrollTo({ y: 0, animated: true });
          return;
        }
      }

      const productPayload = {
        barcode: barcode.trim(),
        name: name.trim(),
        brand: brand.trim(),
        category: category.trim(),
        unit: unit.trim(),
        mrp: parsedMrp,
        sellingPrice: sPrice,
        purchasePrice: parsedPurchasePrice,
        stockQuantity: parsedStock,
        taxPercentage: Number(taxPercentage) || 0,
        description: description.trim(),
        imageUri: imageUri.trim(),
      };

      let savedProduct;
      if (isEditing) {
        savedProduct = await productService.updateProduct(editingId, productPayload);
      } else {
        savedProduct = await productService.createProduct(productPayload);
      }

      if (returnToBilling && savedProduct) {
        navigation.navigate('MainTabs', {
          screen: 'Billing',
          params: { addedProductId: savedProduct.id },
        });
      } else {
        navigation.goBack();
      }
    } catch (err) {
      setError(err.message || t('addEditProduct.saveFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        {/* Top Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <ArrowLeft size={22} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle}>
              {isEditing ? t('addEditProduct.editTitle') : t('addEditProduct.addTitle')}
            </Text>
            <Text style={styles.headerSubtitle}>
              {isEditing
                ? t('addEditProduct.editSubtitle')
                : returnToBilling
                  ? t('addEditProduct.addToCartSubtitle')
                  : t('addEditProduct.addSubtitle')}
            </Text>
          </View>
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {initializing ? (
            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              <FormDetailsShimmer />
            </ScrollView>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {error ? <Text style={styles.errorBanner}>{error}</Text> : null}

              {!isEditing && matchedExisting?.product ? (
                <View style={styles.existingCard}>
                  <View style={styles.existingHeader}>
                    <AlertCircle size={18} color="#92400E" />
                    <Text style={styles.existingTitle}>
                      {t('addEditProduct.alreadyExistsTitle')}
                    </Text>
                  </View>
                  <Text style={styles.existingSubtitle}>
                    {matchedExisting.matchedBy === 'barcode'
                      ? t('addEditProduct.alreadyExistsByBarcode', {
                          code: matchedExisting.product.barcode || barcode.trim(),
                        })
                      : t('addEditProduct.alreadyExistsByName', {
                          name: matchedExisting.product.name,
                        })}
                  </Text>

                  <View style={styles.existingDetailsBox}>
                    <View style={styles.existingTopRow}>
                      {matchedExisting.product.imageUri ? (
                        <Image
                          source={{ uri: matchedExisting.product.imageUri }}
                          style={styles.existingThumb}
                          resizeMode="cover"
                        />
                      ) : null}
                      <View style={styles.flex}>
                        <Text style={styles.existingProductName}>
                          {matchedExisting.product.name}
                        </Text>
                        {matchedExisting.product.brand ? (
                          <Text style={styles.existingMetaText}>
                            {t('addEditProduct.existingBrand')}: {matchedExisting.product.brand}
                          </Text>
                        ) : null}
                        {matchedExisting.product.barcode ? (
                          <Text style={styles.existingMetaText}>
                            {t('addEditProduct.existingBarcode')}: {matchedExisting.product.barcode}
                          </Text>
                        ) : null}
                        <Text style={styles.existingMetaText}>
                          {t('addEditProduct.existingCategory')}:{' '}
                          {translateCategory(matchedExisting.product.category || 'General')}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.existingStatsRow}>
                      <View style={styles.existingStatItem}>
                        <Text style={styles.existingStatLabel}>
                          {t('addEditProduct.existingSellingPrice')}
                        </Text>
                        <Text style={styles.existingStatValue}>
                          ₹{Number(matchedExisting.product.sellingPrice || 0).toFixed(2)} /{' '}
                          {translateUnit(matchedExisting.product.unit || 'pcs')}
                        </Text>
                      </View>
                      <View style={styles.existingStatItem}>
                        <Text style={styles.existingStatLabel}>{t('common.mrp')}</Text>
                        <Text style={styles.existingStatValue}>
                          ₹{Number(matchedExisting.product.mrp || 0).toFixed(2)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.existingStatsRow}>
                      <View style={styles.existingStatItem}>
                        <Text style={styles.existingStatLabel}>
                          {t('addEditProduct.existingPurchasePrice')}
                        </Text>
                        <Text style={styles.existingStatValue}>
                          ₹{Number(matchedExisting.product.purchasePrice || 0).toFixed(2)}
                        </Text>
                      </View>
                      <View style={styles.existingStatItem}>
                        <Text style={styles.existingStatLabel}>
                          {t('addEditProduct.existingStock')}
                        </Text>
                        <Text style={styles.existingStatValue}>
                          {matchedExisting.product.stockQuantity ?? 0}{' '}
                          {translateUnit(matchedExisting.product.unit || 'pcs')}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.existingMetaText}>
                      {t('addEditProduct.existingTax')}:{' '}
                      {matchedExisting.product.taxPercentage || 0}%
                    </Text>
                    {matchedExisting.product.description ? (
                      <Text style={styles.existingDescText}>
                        {matchedExisting.product.description}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.existingActionsRow}>
                    <Button
                      title={t('addEditProduct.editExistingBtn')}
                      onPress={() => loadExistingIntoForm(matchedExisting.product)}
                      variant="primary"
                      size="sm"
                      style={styles.existingActionBtn}
                    />
                    {matchedExisting.matchedBy === 'name' ? (
                      <Button
                        title={t('addEditProduct.saveAsNewBtn')}
                        onPress={() => {
                          setAllowDuplicateNameSave(true);
                          setMatchedExisting(null);
                          setError('');
                        }}
                        variant="outline"
                        size="sm"
                        style={styles.existingActionBtnSecondary}
                      />
                    ) : null}
                  </View>
                </View>
              ) : null}

              {lookupStatus ? (
                <View
                  style={[
                    styles.lookupBanner,
                    lookupStatus.type === 'found' && styles.lookupBannerFound,
                  ]}
                >
                  {lookupStatus.type === 'loading' ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                      style={styles.lookupSpinner}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.lookupBannerText,
                      lookupStatus.type === 'found' && styles.lookupBannerTextFound,
                    ]}
                  >
                    {lookupStatus.text}
                  </Text>
                  {loadedExistingProduct ? (
                    <TouchableOpacity
                      onPress={resetToNewProduct}
                      style={styles.resetNewBtn}
                    >
                      <Text style={styles.resetNewBtnText}>
                        {t('addEditProduct.addDifferentBtn')}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              {/* Basic Product Information */}
              <Card style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Package size={18} color={colors.primary} />
                  <Text style={styles.sectionTitle}>{t('addEditProduct.productDetails')}</Text>
                </View>

                <Text style={styles.fieldLabel}>{t('addEditProduct.productImageLabel')}</Text>
                {imageUri ? (
                  <View style={styles.imagePreviewCard}>
                    <Image
                      source={{ uri: imageUri }}
                      style={styles.imagePreview}
                      resizeMode="cover"
                    />
                    <View style={styles.imageActionsCol}>
                      <TouchableOpacity
                        onPress={handleSelectImageSource}
                        style={styles.imageActionBtn}
                      >
                        <Camera size={16} color={colors.primary} />
                        <Text style={styles.imageActionText}>
                          {t('addEditProduct.changeImage')}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setImageUri('')}
                        style={[styles.imageActionBtn, styles.imageRemoveBtn]}
                      >
                        <Trash2 size={16} color={colors.danger} />
                        <Text style={styles.imageRemoveText}>
                          {t('addEditProduct.removeImage')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={handleSelectImageSource}
                    style={styles.imageUploadBox}
                    activeOpacity={0.75}
                  >
                    <View style={styles.imageUploadIconWrap}>
                      <ImagePlus size={24} color={colors.primary} />
                    </View>
                    <Text style={styles.imageUploadTitle}>
                      {t('addEditProduct.uploadImageTitle')}
                    </Text>
                    <Text style={styles.imageUploadHint}>
                      {t('addEditProduct.uploadImageHint')}
                    </Text>
                  </TouchableOpacity>
                )}

                <Input
                  label={t('addEditProduct.barcodeOptional')}
                  value={barcode}
                  onChangeText={setBarcode}
                  placeholder={t('addEditProduct.barcodePlaceholder')}
                  keyboardType="default"
                  suffix={
                    <TouchableOpacity
                      onPress={() => setScannerVisible(true)}
                      style={styles.scanButton}
                    >
                      <QrCode size={18} color={colors.primary} />
                      <Text style={styles.scanButtonText}>{t('common.scan')}</Text>
                    </TouchableOpacity>
                  }
                />

                <Input
                  label={t('addEditProduct.productNameLabel')}
                  value={name}
                  onChangeText={val => {
                    setName(val);
                    if (allowDuplicateNameSave) {
                      setAllowDuplicateNameSave(false);
                    }
                  }}
                  placeholder={t('addEditProduct.productNamePlaceholder')}
                />

                <Input
                  label={t('addEditProduct.brandLabel')}
                  value={brand}
                  onChangeText={setBrand}
                  placeholder={t('addEditProduct.brandPlaceholder')}
                />

                <Text style={styles.fieldLabel}>{t('addEditProduct.categoryLabel')}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.chipsScroll}
                >
                  {categories.map(cat => (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.chip, category === cat && styles.chipActive]}
                      onPress={() => setCategory(cat)}
                    >
                      <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>
                        {translateCategory(cat)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.fieldLabel}>{t('addEditProduct.unitLabel')}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.chipsScrollLast}
                >
                  {COMMON_UNITS.map(u => (
                    <TouchableOpacity
                      key={u}
                      style={[styles.chip, unit === u && styles.chipActive]}
                      onPress={() => setUnit(u)}
                    >
                      <Text style={[styles.chipText, unit === u && styles.chipTextActive]}>
                        {translateUnit(u)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </Card>

              {/* Pricing, Tax & Stock */}
              <Card style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Tag size={18} color={colors.primary} />
                  <Text style={styles.sectionTitle}>{t('addEditProduct.pricingSectionTitle')}</Text>
                </View>

                <View style={styles.row}>
                  <Input
                    label={t('addEditProduct.sellingPriceLabel')}
                    value={sellingPrice}
                    onChangeText={setSellingPrice}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    containerStyle={styles.halfInputLeft}
                  />
                  <Input
                    label={`${t('common.mrp')} (₹)`}
                    value={mrp}
                    onChangeText={setMrp}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    containerStyle={styles.halfInputRight}
                  />
                </View>

                <View style={styles.row}>
                  <Input
                    label={t('addEditProduct.purchasePriceLabel')}
                    value={purchasePrice}
                    onChangeText={setPurchasePrice}
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    containerStyle={styles.halfInputLeft}
                  />
                  <Input
                    label={t('addEditProduct.stockQuantityLabel')}
                    value={stockQuantity}
                    onChangeText={setStockQuantity}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    containerStyle={styles.halfInputRight}
                  />
                </View>

                <Text style={styles.fieldLabel}>{t('addEditProduct.taxRateLabel')}</Text>
                <View style={styles.taxRow}>
                  {COMMON_TAX_RATES.map(rate => (
                    <TouchableOpacity
                      key={rate}
                      style={[styles.taxChip, taxPercentage === rate && styles.taxChipActive]}
                      onPress={() => setTaxPercentage(rate)}
                    >
                      <Text
                        style={[
                          styles.taxChipText,
                          taxPercentage === rate && styles.taxChipTextActive,
                        ]}
                      >
                        {rate}%
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Input
                  label={t('addEditProduct.descriptionLabel')}
                  value={description}
                  onChangeText={setDescription}
                  placeholder={t('addEditProduct.descriptionPlaceholder')}
                  multiline
                  numberOfLines={2}
                  containerStyle={styles.lastInput}
                />
              </Card>
            </ScrollView>
          )}

          {/* Bottom Action Footer */}
          <View style={[styles.footer, shadows.modal]}>
            <Button
              title={t('common.cancel')}
              onPress={() => navigation.goBack()}
              variant="outline"
              style={styles.cancelButton}
            />
            <Button
              title={isEditing ? t('addEditProduct.updateProduct') : t('addEditProduct.saveProduct')}
              onPress={handleSave}
              variant="primary"
              loading={loading}
              disabled={initializing}
              style={styles.saveButton}
            />
          </View>
        </KeyboardAvoidingView>
      {/* Barcode Scanner Overlay */}
      <ScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onBarcodeScanned={async code => {
          playBeepSound();
          setScannerVisible(false);
          try {
            if (!isEditing) {
              const existing = await productService.getProductByBarcode(code);
              if (!isMountedRef.current) {
                return;
              }
              if (existing) {
                if (!nameRef.current.trim() && !sellingPriceRef.current.trim()) {
                  loadExistingIntoForm(existing);
                } else {
                  setBarcode(code);
                  setLookupStatus(null);
                  setMatchedExisting({ product: existing, matchedBy: 'barcode' });
                  scrollRef.current?.scrollTo({ y: 0, animated: true });
                }
                return;
              }
            }
            if (!isMountedRef.current) {
              return;
            }
            setBarcode(code);
            if (!isEditing && !nameRef.current.trim()) {
              runOnlineBarcodeLookup(code);
            }
          } catch (err) {
            console.error('Failed to process scanned barcode:', err);
            if (isMountedRef.current) {
              setBarcode(code);
            }
          }
        }}
        title={t('addEditProduct.scannerTitle')}
      />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#DDF0E6',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#DDF0E6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    ...typography.h3,
    color: colors.text,
  },
  headerSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: spacing.md,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  errorBanner: {
    ...typography.captionBold,
    color: colors.danger,
    backgroundColor: colors.dangerLight,
    padding: spacing.md,
    borderRadius: radii.sm,
    marginBottom: spacing.md,
  },
  lookupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    borderRadius: radii.sm,
    marginBottom: spacing.md,
  },
  lookupBannerFound: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  lookupSpinner: {
    marginRight: spacing.sm,
  },
  lookupBannerText: {
    ...typography.captionBold,
    color: colors.textSecondary,
    flex: 1,
  },
  lookupBannerTextFound: {
    color: colors.primaryHover,
  },
  resetNewBtn: {
    marginLeft: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  resetNewBtnText: {
    ...typography.captionBold,
    color: colors.primary,
    fontSize: 11,
  },
  existingCard: {
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  existingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  existingTitle: {
    ...typography.bodyBold,
    color: '#92400E',
    marginLeft: spacing.xs,
  },
  existingSubtitle: {
    ...typography.caption,
    color: '#78350F',
    marginBottom: spacing.sm,
  },
  existingDetailsBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: spacing.sm,
  },
  existingProductName: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
    marginBottom: 4,
  },
  existingMetaText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  existingStatsRow: {
    flexDirection: 'row',
    marginTop: spacing.sm,
  },
  existingStatItem: {
    flex: 1,
  },
  existingStatLabel: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
  },
  existingStatValue: {
    ...typography.captionBold,
    color: colors.text,
    marginTop: 1,
  },
  existingDescText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    fontStyle: 'italic',
  },
  existingActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  existingActionBtn: {
    flex: 1,
  },
  existingActionBtnSecondary: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  existingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  existingThumb: {
    width: 48,
    height: 48,
    aspectRatio: 1,
    borderRadius: radii.sm,
    marginRight: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  imageUploadBox: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySubtle,
    borderRadius: radii.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  imageUploadIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  imageUploadTitle: {
    ...typography.bodyBold,
    color: colors.primaryHover,
    fontSize: 14,
  },
  imageUploadHint: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  imagePreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  imagePreview: {
    width: 84,
    height: 84,
    aspectRatio: 1,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  imageActionsCol: {
    flex: 1,
    marginLeft: spacing.md,
    gap: spacing.xs,
  },
  imageActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  imageActionText: {
    ...typography.captionBold,
    color: colors.primary,
    marginLeft: 6,
  },
  imageRemoveBtn: {
    backgroundColor: colors.dangerLight,
    borderColor: '#FECACA',
  },
  imageRemoveText: {
    ...typography.captionBold,
    color: colors.danger,
    marginLeft: 6,
  },
  sectionCard: {
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  sectionTitle: {
    ...typography.bodyBold,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  scanButtonText: {
    ...typography.captionBold,
    color: colors.primary,
    marginLeft: 4,
  },
  fieldLabel: {
    ...typography.captionBold,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    fontSize: 13,
  },
  chipsScroll: {
    marginBottom: spacing.md,
  },
  chipsScrollLast: {
    marginBottom: 0,
  },
  chip: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primary,
  },
  chipText: {
    ...typography.captionBold,
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.primary,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  halfInputLeft: {
    flex: 1,
    marginRight: spacing.sm,
  },
  halfInputRight: {
    flex: 1,
  },
  lastInput: {
    marginBottom: 0,
  },
  taxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  taxChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: 2,
  },
  taxChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  taxChipText: {
    ...typography.captionBold,
    color: colors.textSecondary,
  },
  taxChipTextActive: {
    color: colors.textInverse,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  cancelButton: {
    flex: 1,
    marginRight: spacing.sm,
  },
  saveButton: {
    flex: 2,
  },
});
