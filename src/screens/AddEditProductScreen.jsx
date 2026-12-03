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
} from 'react-native';
import { ArrowLeft, QrCode, Package, Tag } from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { Card, Input, Button } from '../components/common';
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
  const { productId, initialProduct = null, initialBarcode = '', returnToBilling = false } = params;

  const editingId = productId || initialProduct?.id || null;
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

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [initializing, setInitializing] = useState(Boolean(productId && !initialProduct));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lookupStatus, setLookupStatus] = useState(null);
  const [scannerVisible, setScannerVisible] = useState(false);
  const nameRef = useRef(name);
  nameRef.current = name;
  const brandRef = useRef(brand);
  brandRef.current = brand;
  const descRef = useRef(description);
  descRef.current = description;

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
  };

  const runOnlineBarcodeLookup = async rawCode => {
    const code = (rawCode || '').trim();
    if (!code) {
      return;
    }

    setLookupStatus({
      type: 'loading',
      text: tRef.current('addEditProduct.lookingUpBarcode', { code }),
    });

    const match = await barcodeLookupService.lookupBarcodeOnline(code);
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
        setInitializing(false);
        if (initialBarcode && initialBarcode.trim()) {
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
  }, [productId, initialProduct, initialBarcode]);

  const handleSave = async () => {
    try {
      setError('');
      if (!name.trim()) {
        setError(t('addEditProduct.errName'));
        return;
      }

      const sPrice = Number(sellingPrice);
      if (sellingPrice.trim() === '' || isNaN(sPrice) || sPrice < 0) {
        setError(t('addEditProduct.errSellingPrice'));
        return;
      }

      const parsedMrp = mrp.trim() ? Number(mrp) : sPrice;
      if (isNaN(parsedMrp) || parsedMrp < 0) {
        setError(t('addEditProduct.errMrp'));
        return;
      }

      const parsedPurchasePrice = purchasePrice.trim() ? Number(purchasePrice) : 0;
      if (isNaN(parsedPurchasePrice) || parsedPurchasePrice < 0) {
        setError(t('addEditProduct.errPurchasePrice'));
        return;
      }

      const parsedStock = stockQuantity.trim() ? Number(stockQuantity) : 0;
      if (isNaN(parsedStock) || parsedStock < 0) {
        setError(t('addEditProduct.errStock'));
        return;
      }

      setLoading(true);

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
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>{t('addEditProduct.loadingDetails')}</Text>
            </View>
          ) : (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {error ? <Text style={styles.errorBanner}>{error}</Text> : null}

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
                </View>
              ) : null}

              {/* Basic Product Information */}
              <Card style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Package size={18} color={colors.primary} />
                  <Text style={styles.sectionTitle}>{t('addEditProduct.productDetails')}</Text>
                </View>

                <Input
                  label={t('addEditProduct.barcodeOptional')}
                  value={barcode}
                  onChangeText={setBarcode}
                  placeholder={t('addEditProduct.barcodePlaceholder')}
                  keyboardType="number-pad"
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
                  onChangeText={setName}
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
                    keyboardType="number-pad"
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
      </SafeAreaView>

      {/* Barcode Scanner Overlay */}
      <ScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onBarcodeScanned={code => {
          setBarcode(code);
          setScannerVisible(false);
          if (!isEditing && !nameRef.current.trim()) {
            runOnlineBarcodeLookup(code);
          }
        }}
        title={t('addEditProduct.scannerTitle')}
      />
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
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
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
