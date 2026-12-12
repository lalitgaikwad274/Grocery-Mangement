import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  Store,
  ReceiptIndianRupee,
  Boxes,
  HardDriveDownload,
  Info,
  Sparkles,
  Save,
  ChevronRight,
  ShieldCheck,
  Languages,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { Card, Input, Button, Badge } from '../components/common';
import { settingsService } from '../services/settingsService';
import { productService } from '../services/productService';
import { useTranslation } from '../i18n';
import { isValidUpiId } from '../utils/validation';

const PAYMENT_OPTION_IDS = ['cash', 'upi', 'card', 'other'];

export const SettingsScreen = ({ navigation }) => {
  const { language, setLanguage, t } = useTranslation();
  // Shop Details State
  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopGstin, setShopGstin] = useState('');
  const [merchantUpiId, setMerchantUpiId] = useState('');
  const [invoiceFooter, setInvoiceFooter] = useState('');

  // Billing Settings State
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState('cash');
  const [billPrefix, setBillPrefix] = useState('INV');
  const [allowItemDiscount, setAllowItemDiscount] = useState(true);
  const [allowBillDiscount, setAllowBillDiscount] = useState(true);
  const [defaultTaxRate, setDefaultTaxRate] = useState(0);

  // Inventory Settings State
  const [enableStockTracking, setEnableStockTracking] = useState(true);
  const [lowStockThreshold, setLowStockThreshold] = useState('5');

  // Loading & Feedback
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const saveTimerRef = useRef(null);
  const hasLoadedOnceRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const [shop, billing, inventory] = await Promise.all([
        settingsService.getShopDetails(),
        settingsService.getBillingSettings(),
        settingsService.getInventorySettings(),
      ]);

      setShopName(shop.name || '');
      setShopAddress(shop.address || '');
      setShopPhone(shop.phone || '');
      setShopGstin(shop.gstin || '');
      setMerchantUpiId(shop.merchantUpiId || '');
      setInvoiceFooter(shop.invoiceFooter || '');

      setDefaultPaymentMethod(billing.defaultPaymentMethod || 'cash');
      setBillPrefix(billing.billPrefix || 'INV');
      setAllowItemDiscount(billing.allowItemDiscount !== false);
      setAllowBillDiscount(billing.allowBillDiscount !== false);
      setDefaultTaxRate(billing.defaultTaxRate || 0);

      setEnableStockTracking(inventory.enableStockTracking !== false);
      setLowStockThreshold(
        inventory.lowStockThreshold !== undefined && inventory.lowStockThreshold !== null
          ? String(inventory.lowStockThreshold)
          : '5'
      );
    } catch (e) {
      console.error('Error loading settings:', e);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedOnceRef.current) {
        hasLoadedOnceRef.current = true;
        loadSettings();
      }
    }, [loadSettings])
  );

  const handleSaveAll = async () => {
    const trimmedUpi = merchantUpiId.trim();
    if (trimmedUpi && !isValidUpiId(trimmedUpi)) {
      Alert.alert(t('common.error'), 'Please enter a valid UPI ID (e.g., merchant@okaxis).');
      return;
    }

    const cleanPrefix =
      billPrefix
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '') || 'INV';
    const parsedTax = Number(defaultTaxRate);
    const safeTaxRate = Number.isFinite(parsedTax) && parsedTax >= 0 ? parsedTax : 0;
    const parsedThreshold =
      lowStockThreshold.trim() === '' ? 5 : Number(lowStockThreshold.trim());
    const safeThreshold =
      Number.isFinite(parsedThreshold) && parsedThreshold >= 0
        ? Math.floor(parsedThreshold)
        : 5;

    try {
      setLoading(true);
      setBillPrefix(cleanPrefix);
      setLowStockThreshold(String(safeThreshold));

      await Promise.all([
        settingsService.saveShopDetails({
          name: shopName.trim(),
          address: shopAddress.trim(),
          phone: shopPhone.trim(),
          gstin: shopGstin.trim().toUpperCase(),
          merchantUpiId: trimmedUpi,
          invoiceFooter: invoiceFooter.trim(),
        }),
        settingsService.saveBillingSettings({
          defaultPaymentMethod,
          currency: '₹',
          billPrefix: cleanPrefix,
          allowItemDiscount,
          allowBillDiscount,
          defaultTaxRate: safeTaxRate,
        }),
        settingsService.saveInventorySettings({
          enableStockTracking,
          lowStockThreshold: safeThreshold,
        }),
      ]);

      if (!isMountedRef.current) {
        return;
      }
      setSaveSuccess(true);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setSaveSuccess(false);
        }
      }, 2500);
      Alert.alert(t('settings.savedAlertTitle'), t('settings.savedAlertMsg'));
    } catch (err) {
      if (isMountedRef.current) {
        Alert.alert(t('common.error'), err.message || t('settings.saveFailedMsg'));
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  const handleLoadDemoProducts = async () => {
    try {
      setDemoLoading(true);
      const count = await productService.loadDemoProducts();
      if (!isMountedRef.current) {
        return;
      }
      Alert.alert(
        t('settings.sampleLoadedTitle'),
        count > 0
          ? t('settings.sampleLoadedCount', { count })
          : t('settings.sampleAlreadyExists')
      );
    } catch (e) {
      if (isMountedRef.current) {
        Alert.alert(t('common.error'), t('settings.demoLoadFailed'));
      }
    } finally {
      if (isMountedRef.current) {
        setDemoLoading(false);
      }
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.screenTitle}>{t('settings.screenTitle')}</Text>

        {/* 0. APP LANGUAGE */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Languages size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>{t('settings.languageSectionTitle')}</Text>
          </View>

          <Text style={styles.subLabel}>{t('settings.languageSubLabel')}</Text>
          <View style={styles.chipsRow}>
            {[
              { id: 'en', label: t('settings.englishLabel') },
              { id: 'hi', label: t('settings.hindiLabel') },
            ].map(langOption => {
              const active = language === langOption.id;
              return (
                <TouchableOpacity
                  key={langOption.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setLanguage(langOption.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {langOption.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.languageHelper}>{t('settings.languageHelper')}</Text>
        </Card>

        {/* 1. SHOP DETAILS */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Store size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>{t('settings.shopSectionTitle')}</Text>
          </View>

          <Input
            label={t('settings.shopNameLabel')}
            value={shopName}
            onChangeText={setShopName}
            placeholder={t('settings.shopNamePlaceholder')}
          />

          <Input
            label={t('settings.shopAddressLabel')}
            value={shopAddress}
            onChangeText={setShopAddress}
            placeholder={t('settings.shopAddressPlaceholder')}
          />

          <Input
            label={t('settings.shopPhoneLabel')}
            value={shopPhone}
            onChangeText={setShopPhone}
            placeholder={t('settings.shopPhonePlaceholder')}
            keyboardType="phone-pad"
          />

          <Input
            label={t('settings.gstinLabel')}
            value={shopGstin}
            onChangeText={setShopGstin}
            placeholder={t('settings.gstinPlaceholder')}
            autoCapitalize="characters"
          />

          <Input
            label={t('settings.upiLabel')}
            value={merchantUpiId}
            onChangeText={setMerchantUpiId}
            placeholder={t('settings.upiPlaceholder')}
            helperText={t('settings.upiHelper')}
          />

          <Input
            label={t('settings.invoiceFooterLabel')}
            value={invoiceFooter}
            onChangeText={setInvoiceFooter}
            placeholder={t('settings.invoiceFooterPlaceholder')}
          />
        </Card>

        {/* 2. BILLING SETTINGS */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <ReceiptIndianRupee size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>{t('settings.billingSectionTitle')}</Text>
          </View>

          {/* Default Payment Method */}
          <Text style={styles.subLabel}>{t('settings.defaultPaymentMode')}</Text>
          <View style={styles.chipsRow}>
            {PAYMENT_OPTION_IDS.map(methodId => (
              <TouchableOpacity
                key={methodId}
                style={[styles.chip, defaultPaymentMethod === methodId && styles.chipActive]}
                onPress={() => setDefaultPaymentMethod(methodId)}
              >
                <Text
                  style={[styles.chipText, defaultPaymentMethod === methodId && styles.chipTextActive]}
                >
                  {t(`paymentMethods.${methodId}`)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Input
            label={t('settings.billPrefixLabel')}
            value={billPrefix}
            onChangeText={setBillPrefix}
            placeholder="INV"
            autoCapitalize="characters"
            containerStyle={{ marginTop: spacing.md }}
          />

          {/* Toggle Item Discount */}
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>{t('settings.enableItemDiscountTitle')}</Text>
              <Text style={styles.switchDesc}>{t('settings.enableItemDiscountDesc')}</Text>
            </View>
            <Switch
              value={allowItemDiscount}
              onValueChange={setAllowItemDiscount}
              trackColor={{ false: colors.border, true: colors.primarySubtle }}
              thumbColor={allowItemDiscount ? colors.primary : '#9CA3AF'}
            />
          </View>

          {/* Toggle Bill Discount */}
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>{t('settings.enableBillDiscountTitle')}</Text>
              <Text style={styles.switchDesc}>{t('settings.enableBillDiscountDesc')}</Text>
            </View>
            <Switch
              value={allowBillDiscount}
              onValueChange={setAllowBillDiscount}
              trackColor={{ false: colors.border, true: colors.primarySubtle }}
              thumbColor={allowBillDiscount ? colors.primary : '#9CA3AF'}
            />
          </View>
        </Card>

        {/* 3. INVENTORY SETTINGS */}
        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Boxes size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>{t('settings.inventorySectionTitle')}</Text>
          </View>

          {/* Toggle Stock Tracking */}
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>{t('settings.trackStockTitle')}</Text>
              <Text style={styles.switchDesc}>{t('settings.trackStockDesc')}</Text>
            </View>
            <Switch
              value={enableStockTracking}
              onValueChange={setEnableStockTracking}
              trackColor={{ false: colors.border, true: colors.primarySubtle }}
              thumbColor={enableStockTracking ? colors.primary : '#9CA3AF'}
            />
          </View>

          {enableStockTracking && (
            <Input
              label={t('settings.lowStockThresholdLabel')}
              value={lowStockThreshold}
              onChangeText={setLowStockThreshold}
              placeholder="5"
              keyboardType="number-pad"
              helperText={t('settings.lowStockThresholdHelper')}
              containerStyle={{ marginTop: spacing.sm }}
            />
          )}
        </Card>

        {/* 4. BACKUP & RESTORE LINK */}
        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.backupNavCard}
          onPress={() => navigation.navigate('BackupRestore')}
        >
          <View style={styles.backupNavLeft}>
            <View style={styles.backupIconCircle}>
              <HardDriveDownload size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.backupNavTitle}>{t('settings.backupTitle')}</Text>
              <Text style={styles.backupNavSub}>{t('settings.backupSub')}</Text>
            </View>
          </View>
          <ChevronRight size={20} color={colors.textSecondary} />
        </TouchableOpacity>

        {/* 5. DEMO DATA LOADER */}
        <Card style={styles.demoCard}>
          <View style={styles.demoTopRow}>
            <Sparkles size={20} color={colors.primary} />
            <Text style={styles.demoTitle}>{t('settings.sampleCatalogTitle')}</Text>
          </View>
          <Text style={styles.demoDesc}>{t('settings.sampleCatalogDesc')}</Text>
          <Button
            title={t('settings.loadSampleBtn')}
            onPress={handleLoadDemoProducts}
            variant="secondary"
            size="md"
            loading={demoLoading}
            disabled={loading}
          />
        </Card>

        {/* 6. APP INFO & SAFETY */}
        <Card style={styles.infoCard}>
          <View style={styles.infoHeaderRow}>
            <ShieldCheck size={20} color={colors.primary} />
            <Text style={styles.infoTitle}>{t('settings.appName')}</Text>
            <Badge label={t('settings.versionBadge')} variant="primary" size="sm" style={{ marginLeft: 8 }} />
          </View>
          <Text style={styles.infoText}>{t('settings.infoArch')}</Text>
          <Text style={styles.infoText}>{t('settings.infoDb')}</Text>
          <Text style={styles.infoText}>{t('settings.infoPrivacy')}</Text>
        </Card>

        {/* Save All Button */}
        <Button
          title={saveSuccess ? t('settings.savedButton') : t('settings.saveButton')}
          onPress={handleSaveAll}
          variant="primary"
          size="lg"
          icon={<Save size={20} color={colors.textInverse} />}
          loading={loading}
          disabled={demoLoading}
          style={styles.saveButton}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  screenTitle: {
    ...typography.h2,
    color: colors.text,
    marginBottom: spacing.md,
  },
  sectionCard: {
    marginBottom: spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  subLabel: {
    ...typography.captionBold,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    marginBottom: spacing.xs,
  },
  chip: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.sm,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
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
  languageHelper: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 4,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  switchTitle: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 14,
  },
  switchDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
    maxWidth: 240,
  },
  backupNavCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    ...shadows.card,
  },
  backupNavLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  backupIconCircle: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  backupNavTitle: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
  },
  backupNavSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  demoCard: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
    marginBottom: spacing.lg,
  },
  demoTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  demoTitle: {
    ...typography.captionBold,
    color: colors.primaryHover,
    fontSize: 14,
    marginLeft: spacing.xs,
  },
  demoDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  infoCard: {
    marginBottom: spacing.xl,
  },
  infoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  infoTitle: {
    ...typography.bodyBold,
    color: colors.text,
    marginLeft: spacing.xs,
  },
  infoText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginVertical: 2,
    lineHeight: 18,
  },
  saveButton: {
    marginBottom: spacing.xxl,
  },
});
