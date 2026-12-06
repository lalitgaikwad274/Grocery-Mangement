import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import {
  ArrowLeft,
  Printer,
  Share2,
  XCircle,
  ReceiptIndianRupee,
  Check,
  RotateCcw,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows, fonts, scaleToPixel } from '../theme';
import { EmptyState, BillDetailsShimmer } from '../components/common';
import { billingService } from '../services/billingService';
import { pdfService } from '../services/pdfService';
import { settingsService } from '../services/settingsService';
import { useTranslation } from '../i18n';

export const BillDetailsScreen = ({ route, navigation }) => {
  const { t, translateUnit, translatePaymentMethod } = useTranslation();
  const { billId } = route?.params || {};

  const [billData, setBillData] = useState(null);
  const [shopDetails, setShopDetails] = useState({});
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadBillDetails = useCallback(async () => {
    if (!billId) {
      if (isMountedRef.current) {
        setBillData(null);
        setLoading(false);
      }
      return;
    }

    try {
      setLoading(true);
      const [details, shop] = await Promise.all([
        billingService.getBillWithItems(billId),
        settingsService.getShopDetails(),
      ]);
      if (!isMountedRef.current) {
        return;
      }
      setBillData(details);
      setShopDetails(shop || {});
    } catch (err) {
      console.error('Error loading bill details:', err);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [billId]);

  useEffect(() => {
    loadBillDetails();
  }, [loadBillDetails]);

  const bill = billData?.bill || null;
  const items = billData?.items || [];
  const isCancelled = bill?.paymentStatus === 'cancelled';

  const formattedTimestamp = bill?.createdAt
    ? new Date(bill.createdAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const handlePrint = async () => {
    if (!bill) {
      return;
    }
    const invoiceUpiUri =
      bill.paymentMethod === 'upi' && !isCancelled && shopDetails?.merchantUpiId
        ? pdfService.generateUpiUri({
            merchantUpiId: shopDetails.merchantUpiId,
            shopName: shopDetails.name,
            amount: bill.finalAmount,
            billNumber: bill.billNumber,
          })
        : null;
    try {
      setPrinting(true);
      await pdfService.printInvoice({
        bill,
        items,
        shopDetails,
        upiUri: invoiceUpiUri,
      });
    } catch (e) {
      console.error('Print error:', e);
      if (isMountedRef.current) {
        Alert.alert(t('billDetails.printFailedTitle'), e.message || t('billDetails.printFailedMsg'));
      }
    } finally {
      if (isMountedRef.current) {
        setPrinting(false);
      }
    }
  };

  const handleShare = async () => {
    if (!bill) {
      return;
    }
    const invoiceUpiUri =
      bill.paymentMethod === 'upi' && !isCancelled && shopDetails?.merchantUpiId
        ? pdfService.generateUpiUri({
            merchantUpiId: shopDetails.merchantUpiId,
            shopName: shopDetails.name,
            amount: bill.finalAmount,
            billNumber: bill.billNumber,
          })
        : null;
    try {
      setSharing(true);
      const { filePath } = await pdfService.saveInvoicePdfFile({
        bill,
        items,
        shopDetails,
        upiUri: invoiceUpiUri,
      });
      await pdfService.shareInvoice({
        filePath,
        billNumber: bill.billNumber,
      });
    } catch (e) {
      console.error('Share error:', e);
      if (isMountedRef.current) {
        Alert.alert(t('billDetails.shareFailedTitle'), e.message || t('billDetails.shareFailedMsg'));
      }
    } finally {
      if (isMountedRef.current) {
        setSharing(false);
      }
    }
  };

  const handleCancelBill = () => {
    if (!bill || cancelling) {
      return;
    }
    Alert.alert(
      t('billDetails.returnTitle'),
      t('billDetails.returnMsg', { billNumber: bill.billNumber }),
      [
        { text: t('common.back'), style: 'cancel' },
        {
          text: t('billDetails.confirmReturn'),
          style: 'destructive',
          onPress: async () => {
            try {
              setCancelling(true);
              await billingService.returnAndDeleteBill(bill.id);
              if (isMountedRef.current) {
                navigation.goBack();
              }
            } catch (err) {
              if (isMountedRef.current) {
                Alert.alert(t('common.error'), err.message || t('billDetails.returnErr'));
              }
            } finally {
              if (isMountedRef.current) {
                setCancelling(false);
              }
            }
          },
        },
      ]
    );
  };

  const totalDiscount =
    (Number(bill?.itemDiscountTotal) || 0) + (Number(bill?.billDiscount) || 0);
  const taxTotalAmount = Number(bill?.taxTotal) || 0;
  const itemCountLabel = `${items.length} ${items.length === 1 ? t('common.item') : t('common.items')}`;

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Bar */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ArrowLeft size={20} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          {bill ? (
            bill.customerName ? (
              <>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {bill.customerName
                    ? bill.customerName.charAt(0).toUpperCase() + bill.customerName.slice(1).toLowerCase()
                    : ''}
                </Text>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {bill.billNumber}
                </Text>
              </>
            ) : (
              <Text style={styles.headerTitle} numberOfLines={1}>
                {bill.billNumber}
              </Text>
            )
          ) : (
            <Text style={styles.headerTitle} numberOfLines={1}>
              {t('billDetails.invoiceDetails')}
            </Text>
          )}
        </View>

        {bill ? (
          <View style={[styles.statusPill, isCancelled ? styles.statusPillCancelled : styles.statusPillPaid]}>
            {isCancelled ? (
              <XCircle size={13} color={colors.danger} />
            ) : (
              <Check size={14} color={colors.primary} strokeWidth={2.6} />
            )}
            <Text
              style={[
                styles.statusPillText,
                isCancelled ? styles.statusPillTextCancelled : styles.statusPillTextPaid,
              ]}
            >
              {isCancelled ? t('billDetails.cancelledShort') : t('billDetails.paidShort')}
            </Text>
          </View>
        ) : (
          <View style={styles.headerRightSpacer} />
        )}
      </View>

      {loading ? (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <BillDetailsShimmer />
        </ScrollView>
      ) : !bill ? (
        <View style={styles.centerContainer}>
          <EmptyState
            icon={<ReceiptIndianRupee size={36} color={colors.primary} />}
            title={t('billDetails.notFoundTitle')}
            description={t('billDetails.notFoundDesc')}
            actionTitle={t('billDetails.goBack')}
            onAction={() => navigation.goBack()}
          />
        </View>
      ) : (
        <View style={styles.contentWrap}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Top Date / Payment Metadata Card */}
            <View style={[styles.metaCard, shadows.card]}>
              <View style={styles.metaGridRow}>
                <View style={styles.metaCol}>
                  <Text style={styles.metaLabel}>{t('billDetails.dateLabel')}</Text>
                  <Text style={styles.metaValue}>{formattedTimestamp || '-'}</Text>
                </View>
                <View style={styles.metaCol}>
                  <Text style={styles.metaLabel}>{t('billDetails.paymentLabel')}</Text>
                  <Text style={styles.metaValue}>
                    {translatePaymentMethod(bill.paymentMethod || 'cash')}
                  </Text>
                </View>
              </View>
            </View>

            {/* Unified Receipt Card: Items + Totals + Total Paid */}
            <View style={[styles.receiptCard, shadows.card]}>
              <View style={styles.receiptCardHeader}>
                <Text style={styles.receiptCardTitle}>{t('billDetails.itemsTitle')}</Text>
                <Text style={styles.receiptItemsCount}>{itemCountLabel}</Text>
              </View>

              {items.map((item, idx) => (
                <View
                  key={item.id || idx}
                  style={[styles.itemRow, idx === items.length - 1 && styles.itemRowLast]}
                >
                  <View style={styles.itemInfoWrap}>
                    <Text style={styles.itemRowName}>{item.productName}</Text>
                    <Text style={styles.itemRowMeta}>
                      {(Number(item.quantity) || 0)} {translateUnit(item.unit || 'pcs')} × ₹
                      {(Number(item.unitPrice) || 0).toFixed(2)}
                      {item.discount > 0
                        ? t('billDetails.discInline', {
                            amount: (Number(item.discount) || 0).toFixed(2),
                          })
                        : ''}
                    </Text>
                  </View>
                  <Text style={styles.itemRowTotal}>₹{(Number(item.total) || 0).toFixed(2)}</Text>
                </View>
              ))}

              <View style={styles.dashedDivider} />

              <View style={styles.summaryBreakdown}>
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>{t('common.subtotal')}</Text>
                  <Text style={styles.summaryValue}>
                    ₹{(Number(bill.subtotal) || 0).toFixed(2)}
                  </Text>
                </View>

                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>{t('common.discount')}</Text>
                  <Text
                    style={[styles.summaryValue, totalDiscount > 0 && styles.discountValue]}
                  >
                    {totalDiscount > 0 ? `-₹${totalDiscount.toFixed(2)}` : '₹0.00'}
                  </Text>
                </View>

                {taxTotalAmount > 0 && (
                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryLabel}>{t('common.gstTax')}</Text>
                    <Text style={styles.summaryValue}>+₹{taxTotalAmount.toFixed(2)}</Text>
                  </View>
                )}
              </View>

              <View style={styles.grandTotalRow}>
                <Text style={styles.grandTotalLabel}>
                  {isCancelled ? t('common.grandTotal') : t('billDetails.totalPaid')}
                </Text>
                <Text style={styles.grandTotalValue}>
                  ₹{(Number(bill.finalAmount) || 0).toFixed(2)}
                </Text>
              </View>
            </View>

            {bill.notes ? (
              <View style={styles.notesBox}>
                <Text style={styles.notesLabel}>{t('billDetails.notesLabel')}</Text>
                <Text style={styles.notesText}>{bill.notes}</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Floating Bottom Actions Card */}
          <View style={[styles.bottomActionCard, shadows.modal]}>
            <View style={styles.primaryActionsRow}>
              <TouchableOpacity
                style={[styles.shareBtn, (sharing || printing) && styles.btnDisabled]}
                onPress={handleShare}
                disabled={sharing || printing}
                activeOpacity={0.85}
              >
                {sharing ? (
                  <ActivityIndicator size="small" color={colors.textInverse} />
                ) : (
                  <Share2 size={17} color={colors.textInverse} />
                )}
                <Text style={styles.shareBtnText} numberOfLines={1}>
                  {t('billDetails.shareReceipt')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.printBtn, (printing || sharing) && styles.btnDisabled]}
                onPress={handlePrint}
                disabled={printing || sharing}
                activeOpacity={0.8}
              >
                {printing ? (
                  <ActivityIndicator size="small" color={colors.text} />
                ) : (
                  <Printer size={17} color={colors.text} />
                )}
                <Text style={styles.printBtnText} numberOfLines={1}>
                  {t('billDetails.printShort')}
                </Text>
              </TouchableOpacity>
            </View>

            {!isCancelled && (
              <TouchableOpacity
                style={[styles.returnBtn, cancelling && styles.btnDisabled]}
                onPress={handleCancelBill}
                disabled={cancelling}
                activeOpacity={0.8}
              >
                {cancelling ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <RotateCcw size={16} color={colors.primary} />
                )}
                <Text style={styles.returnBtnText}>{t('billDetails.returnItems')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#E1ECE6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  headerTitleWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  headerSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  headerRightSpacer: {
    width: 72,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  statusPillPaid: {
    backgroundColor: '#E3F5EB',
  },
  statusPillCancelled: {
    backgroundColor: '#FEE2E2',
  },
  statusPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    marginLeft: 5,
  },
  statusPillTextPaid: {
    color: colors.primary,
  },
  statusPillTextCancelled: {
    color: colors.danger,
  },
  centerContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  contentWrap: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
  metaCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E4EFE9',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    marginBottom: spacing.md,
  },
  metaGridRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: scaleToPixel(40)
  },
  metaCol: {
    // flex: 1,
    paddingRight: spacing.sm,
  },
  metaLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  metaValue: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  receiptCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E4EFE9',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg + 2,
    marginBottom: spacing.md,
  },
  receiptCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  receiptCardTitle: {
    fontFamily: fonts.bold,
    fontSize: 16.5,
    color: colors.text,
  },
  receiptItemsCount: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#EFF5F2',
  },
  itemRowLast: {
    borderBottomWidth: 0,
  },
  itemInfoWrap: {
    flex: 1,
    marginRight: spacing.md,
  },
  itemRowName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  itemRowMeta: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: colors.textSecondary,
    marginTop: 3,
  },
  itemRowTotal: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.text,
  },
  dashedDivider: {
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#DCE5E0',
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  summaryBreakdown: {
    marginBottom: spacing.md,
  },
  summaryLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 4,
  },
  summaryLabel: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.textSecondary,
  },
  summaryValue: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
  },
  discountValue: {
    color: colors.danger,
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  grandTotalLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  grandTotalValue: {
    fontFamily: fonts.extraBold,
    fontSize: 23,
    color: colors.primary,
  },
  notesBox: {
    padding: spacing.md,
    backgroundColor: '#FEF3C7',
    borderRadius: radii.md,
    marginBottom: spacing.sm,
  },
  notesLabel: {
    ...typography.captionBold,
    color: '#92400E',
  },
  notesText: {
    ...typography.caption,
    color: '#B45309',
    marginTop: 2,
  },
  bottomActionCard: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    marginTop: spacing.xs,
    padding: spacing.md,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E4EFE9',
  },
  primaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  shareBtn: {
    flex: 1.25,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    marginRight: spacing.sm + 2,
  },
  shareBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.textInverse,
    marginLeft: spacing.sm,
  },
  printBtn: {
    flex: 1,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#DDE7E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  printBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  returnBtn: {
    height: 44,
    borderRadius: radii.full,
    backgroundColor: '#E8F7EF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  returnBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primary,
    marginLeft: spacing.sm,
  },
  btnDisabled: {
    opacity: 0.65,
  },
});
