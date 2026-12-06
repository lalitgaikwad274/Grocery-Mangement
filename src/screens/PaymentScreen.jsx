import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  DeviceEventEmitter,
  BackHandler,
} from 'react-native';
import {
  ArrowLeft,
  User,
  CreditCard,
  IndianRupee,
  Smartphone,
  Layers,
  ReceiptIndianRupee,
  CheckCircle2,
  QrCode,
  CirclePause,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows, fonts } from '../theme';
import { Button, Input, Card, Badge, EmptyState } from '../components/common';
import { billingService } from '../services/billingService';
import { settingsService } from '../services/settingsService';
import { pausedBillsService } from '../services/pausedBillsService';
import { BillSuccessModal } from './BillSuccessModal';
import { isValidPhoneNumber, sanitizePositiveDecimalInput } from '../utils/validation';
import { useTranslation } from '../i18n';

const PAYMENT_METHODS = [
  { id: 'cash', icon: IndianRupee },
  { id: 'upi', icon: Smartphone },
  { id: 'card', icon: CreditCard },
  { id: 'other', icon: Layers },
];

export const PaymentScreen = ({ route, navigation }) => {
  const { t, translatePaymentMethod } = useTranslation();
  const {
    cart = [],
    initialBillDiscount = '0',
    initialPaymentMethod = '',
    initialCustomer = {},
  } = route?.params || {};

  const [billDiscount, setBillDiscount] = useState(String(initialBillDiscount || '0'));
  const [paymentMethod, setPaymentMethod] = useState(initialPaymentMethod || 'cash');
  const [customerName, setCustomerName] = useState(initialCustomer?.name || '');
  const [customerPhone, setCustomerPhone] = useState(initialCustomer?.phone || '');
  const [customerAddress, setCustomerAddress] = useState(initialCustomer?.address || '');

  const [billingSettings, setBillingSettings] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [paymentCompleted, setPaymentCompleted] = useState(false);

  const [successModalVisible, setSuccessModalVisible] = useState(false);
  const [lastCreatedBill, setLastCreatedBill] = useState(null);
  const [lastCreatedItems, setLastCreatedItems] = useState([]);

  const loadSettings = useCallback(async () => {
    try {
      const settings = await settingsService.getBillingSettings();
      setBillingSettings(settings || {});
      if (!initialPaymentMethod && settings?.defaultPaymentMethod) {
        setPaymentMethod(settings.defaultPaymentMethod);
      }
    } catch (err) {
      console.warn('Failed to load billing settings on payment screen:', err);
    }
  }, [initialPaymentMethod]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const billSummary = useMemo(() => {
    return billingService.calculateBillTotals(cart, billDiscount);
  }, [cart, billDiscount]);

  const selectedMethodLabel = useMemo(() => {
    return translatePaymentMethod(paymentMethod || 'cash');
  }, [paymentMethod, translatePaymentMethod]);

  const isCustomerInfoValid = Boolean(
    customerName.trim() && isValidPhoneNumber(customerPhone)
  );

  const handleGoBack = useCallback(() => {
    if (paymentCompleted) {
      navigation.navigate('MainTabs', { screen: 'Billing' });
      return;
    }

    navigation.navigate('MainTabs', {
      screen: 'Billing',
      params: {
        draftPayment: {
          billDiscount,
          paymentMethod,
          customer: {
            name: customerName,
            phone: customerPhone,
            address: customerAddress,
          },
        },
      },
    });
  }, [paymentCompleted, navigation, billDiscount, paymentMethod, customerName, customerPhone, customerAddress]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleGoBack();
      return true;
    });
    return () => sub.remove();
  }, [handleGoBack]);

  const handleCompletePayment = async () => {
    if (paymentCompleted) {
      setSuccessModalVisible(true);
      return;
    }

    if (!isCustomerInfoValid) {
      return;
    }

    if (!cart || cart.length === 0) {
      Alert.alert(t('payment.emptyCartAlertTitle'), t('payment.emptyCartAlertMsg'));
      return;
    }

    try {
      setSubmitting(true);
      const customer = {
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
      };

      const bill = await billingService.createBill({
        customer,
        items: cart,
        billDiscount: Number(billDiscount) || 0,
        paymentMethod,
      });

      setPaymentCompleted(true);
      DeviceEventEmitter.emit('BILL_COMPLETED');
      setLastCreatedBill(bill);
      setLastCreatedItems(billSummary.items);
      setSuccessModalVisible(true);
    } catch (err) {
      Alert.alert(t('payment.paymentFailedTitle'), err.message || t('payment.paymentFailedMsg'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePauseBill = async () => {
    if (!cart || cart.length === 0 || paymentCompleted) {
      return;
    }

    try {
      await pausedBillsService.pauseBill({
        cart,
        billDiscount,
        paymentMethod,
        customer: {
          name: customerName,
          phone: customerPhone,
          address: customerAddress,
        },
        totalAmount: billSummary.finalAmount,
      });

      navigation.navigate('MainTabs', {
        screen: 'Billing',
        params: { startNewBill: Date.now() },
      });
      Alert.alert(t('billing.billPausedNoticeTitle'), t('billing.billPausedNoticeMsg'));
    } catch (err) {
      Alert.alert(t('common.error'), err.message || 'Unable to pause bill');
    }
  };

  const handleCloseSuccessModal = useCallback(() => {
    setSuccessModalVisible(false);
    setLastCreatedBill(null);
    setLastCreatedItems([]);
    navigation.navigate('MainTabs', { screen: 'Billing' });
  }, [navigation]);

  const handleStartNewBill = useCallback(() => {
    setSuccessModalVisible(false);
    setLastCreatedBill(null);
    setLastCreatedItems([]);
    navigation.navigate('MainTabs', {
      screen: 'Billing',
      params: { startNewBill: Date.now() },
    });
  }, [navigation]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Top Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={handleGoBack}
            style={styles.backButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <ArrowLeft size={22} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle}>{t('payment.title')}</Text>
            <Text style={styles.headerSubtitle}>
              {t('payment.itemsInBillCount', {
                count: cart.length,
                unit: cart.length === 1 ? t('common.item') : t('common.items'),
              })}
            </Text>
          </View>

          {cart.length > 0 && !paymentCompleted && (
            <TouchableOpacity
              style={styles.pauseHeaderBtn}
              onPress={handlePauseBill}
              activeOpacity={0.8}
            >
              <CirclePause size={16} color="#B45309" />
              <Text style={styles.pauseHeaderBtnText}>{t('payment.pauseBill')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {cart.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyState
              icon={<ReceiptIndianRupee size={36} color={colors.primary} />}
              title={t('payment.emptyTitle')}
              description={t('payment.emptyDesc')}
              actionTitle={t('payment.backToBilling')}
              onAction={handleGoBack}
            />
          </View>
        ) : (
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Total of Bill Summary Card */}
              <Card style={styles.totalCard}>
                <View style={styles.totalHeroRow}>
                  <View>
                    <Text style={styles.totalHeroLabel}>{t('payment.totalOfBill')}</Text>
                    <Text style={styles.totalHeroAmount}>
                      ₹{billSummary.finalAmount.toFixed(2)}
                    </Text>
                  </View>
                  <Badge
                    label={`${cart.length} ${cart.length === 1 ? t('common.item') : t('common.items')}`}
                    variant="primary"
                    size="md"
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>{t('common.subtotal')}</Text>
                  <Text style={styles.summaryValue}>₹{billSummary.subtotal.toFixed(2)}</Text>
                </View>

                {billSummary.itemDiscountTotal > 0 && (
                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryLabel}>{t('common.itemDiscounts')}</Text>
                    <Text style={[styles.summaryValue, styles.discountText]}>
                      -₹{billSummary.itemDiscountTotal.toFixed(2)}
                    </Text>
                  </View>
                )}

                {billSummary.billDiscount > 0 && (
                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryLabel}>{t('common.billDiscount')}</Text>
                    <Text style={[styles.summaryValue, styles.discountText]}>
                      -₹{billSummary.billDiscount.toFixed(2)}
                    </Text>
                  </View>
                )}

                {billSummary.taxTotal > 0 && (
                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryLabel}>{t('common.gstTax')}</Text>
                    <Text style={styles.summaryValue}>+₹{billSummary.taxTotal.toFixed(2)}</Text>
                  </View>
                )}

                {billingSettings.allowBillDiscount !== false && (
                  <View style={styles.billDiscountRow}>
                    <Text style={styles.billDiscountLabel}>{t('payment.billDiscountInputLabel')}</Text>
                    <Input
                      placeholder="0"
                      value={billDiscount === '0' ? '' : billDiscount}
                      onChangeText={val => setBillDiscount(sanitizePositiveDecimalInput(val))}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      containerStyle={styles.billDiscountInputWrap}
                      style={styles.billDiscountInputBox}
                      inputStyle={styles.billDiscountInputText}
                    />
                  </View>
                )}
              </Card>

              {/* Payment Method Card */}
              <Card style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{t('payment.paymentMethodTitle')}</Text>
                <Text style={styles.sectionSubtitle}>{t('payment.paymentMethodSub')}</Text>

                <View style={styles.paymentMethodsGrid}>
                  {PAYMENT_METHODS.map(m => {
                    const Icon = m.icon;
                    const isSelected = paymentMethod === m.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        style={[
                          styles.paymentMethodCard,
                          isSelected && styles.paymentMethodCardActive,
                        ]}
                        onPress={() => setPaymentMethod(m.id)}
                        activeOpacity={0.8}
                      >
                        <View
                          style={[
                            styles.paymentIconWrap,
                            isSelected && styles.paymentIconWrapActive,
                          ]}
                        >
                          <Icon
                            size={20}
                            color={isSelected ? colors.primary : colors.textSecondary}
                          />
                        </View>
                        <Text
                          style={[
                            styles.paymentMethodText,
                            isSelected && styles.paymentMethodTextActive,
                          ]}
                        >
                          {translatePaymentMethod(m.id)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {paymentMethod === 'upi' && (
                  <View style={styles.upiNotice}>
                    <QrCode size={16} color={colors.primaryHover} />
                    <Text style={styles.upiNoticeText}>{t('payment.upiNotice')}</Text>
                  </View>
                )}
              </Card>

              {/* Customer Details Card */}
              <Card style={styles.sectionCard}>
                <View style={styles.customerHeaderRow}>
                  <View style={styles.customerIconBadge}>
                    <User size={16} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.sectionTitle}>{t('payment.customerDetailsTitle')}</Text>
                    <Text style={styles.sectionSubtitle}>{t('payment.customerDetailsSub')}</Text>
                  </View>
                </View>

                <Input
                  label={t('payment.customerNameLabel')}
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder={t('payment.customerNamePlaceholder')}
                />
                <Input
                  label={t('payment.mobilePhoneLabel')}
                  value={customerPhone}
                  onChangeText={setCustomerPhone}
                  placeholder={t('payment.mobilePhonePlaceholder')}
                  keyboardType="phone-pad"
                />
                <Input
                  label={t('payment.addressLabel')}
                  value={customerAddress}
                  onChangeText={setCustomerAddress}
                  placeholder={t('payment.addressPlaceholder')}
                  containerStyle={styles.lastInput}
                />
              </Card>
            </ScrollView>

            {/* Fixed Bottom Action Bar */}
            <View style={[styles.bottomBar, shadows.modal]}>
              <View style={styles.bottomTotalWrap}>
                <Text style={styles.bottomTotalSub}>
                  {t('payment.payVia', { method: selectedMethodLabel.toUpperCase() })}
                </Text>
                <Text style={styles.bottomTotalAmount}>
                  ₹{billSummary.finalAmount.toFixed(2)}
                </Text>
                {!isCustomerInfoValid && (
                  <Text style={styles.customerRequiredHint}>
                    {t('payment.customerRequiredHint')}
                  </Text>
                )}
              </View>

              <Button
                title={t('payment.completeBill')}
                onPress={handleCompletePayment}
                variant="primary"
                size="lg"
                loading={submitting}
                disabled={!isCustomerInfoValid}
                icon={
                  <CheckCircle2
                    size={18}
                    color={!isCustomerInfoValid ? colors.textMuted : colors.textInverse}
                  />
                }
                style={styles.completeButton}
              />
            </View>
          </KeyboardAvoidingView>
        )}

        {/* Bill Success Modal */}
        <BillSuccessModal
          visible={successModalVisible}
          bill={lastCreatedBill}
          items={lastCreatedItems}
          onClose={handleCloseSuccessModal}
          onStartNewBill={handleStartNewBill}
        />
      </View>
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
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: '#DDF0E6',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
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
    fontSize: 17,
  },
  headerSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  pauseHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF7E6',
    borderWidth: 1,
    borderColor: '#FDE6A8',
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginLeft: spacing.sm,
  },
  pauseHeaderBtnText: {
    ...typography.captionBold,
    color: '#B45309',
    fontSize: 12,
    marginLeft: 5,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  totalCard: {
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  totalHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalHeroLabel: {
    ...typography.captionBold,
    color: colors.textSecondary,
    letterSpacing: 0.6,
    fontSize: 11,
  },
  totalHeroAmount: {
    ...typography.priceLarge,
    color: colors.primary,
    fontSize: 30,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: spacing.md,
  },
  summaryLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 3,
  },
  summaryLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 14,
  },
  summaryValue: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 14,
  },
  discountText: {
    color: colors.danger,
  },
  billDiscountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  billDiscountLabel: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 13,
  },
  billDiscountInputWrap: {
    marginBottom: 0,
    width: 110,
  },
  billDiscountInputBox: {
    minHeight: 40,
  },
  billDiscountInputText: {
    fontFamily: fonts.semiBold,
    textAlign: 'right',
  },
  sectionCard: {
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text,
    fontSize: 16,
  },
  sectionSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  paymentMethodsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  paymentMethodCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  paymentMethodCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySubtle,
  },
  paymentIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  paymentIconWrapActive: {
    backgroundColor: '#FFFFFF',
  },
  paymentMethodText: {
    ...typography.bodyBold,
    color: colors.textSecondary,
    fontSize: 14,
  },
  paymentMethodTextActive: {
    color: colors.primary,
  },
  upiNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  upiNoticeText: {
    ...typography.caption,
    color: '#065F46',
    flex: 1,
    marginLeft: spacing.sm,
  },
  customerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  customerIconBadge: {
    width: 32,
    height: 32,
    borderRadius: radii.sm,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  lastInput: {
    marginBottom: 0,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bottomTotalWrap: {
    flex: 1,
    marginRight: spacing.md,
  },
  bottomTotalSub: {
    ...typography.captionBold,
    color: colors.textSecondary,
    fontSize: 10,
    letterSpacing: 0.5,
  },
  bottomTotalAmount: {
    ...typography.priceLarge,
    color: colors.primary,
    fontSize: 24,
  },
  customerRequiredHint: {
    ...typography.caption,
    color: colors.warning,
    fontSize: 11,
    marginTop: 2,
  },
  completeButton: {
    minWidth: 168,
  },
});
