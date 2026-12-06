import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  Printer,
  Share2,
  XCircle,
  User,
  Receipt,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { Card, Button, Badge, EmptyState, BillDetailsShimmer } from '../components/common';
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

  const loadBillDetails = useCallback(async () => {
    if (!billId) {
      setBillData(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const [details, shop] = await Promise.all([
        billingService.getBillWithItems(billId),
        settingsService.getShopDetails(),
      ]);
      setBillData(details);
      setShopDetails(shop || {});
    } catch (err) {
      console.error('Error loading bill details:', err);
    } finally {
      setLoading(false);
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
      Alert.alert(t('billDetails.printFailedTitle'), e.message || t('billDetails.printFailedMsg'));
    } finally {
      setPrinting(false);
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
      Alert.alert(t('billDetails.shareFailedTitle'), e.message || t('billDetails.shareFailedMsg'));
    } finally {
      setSharing(false);
    }
  };

  const handleCancelBill = () => {
    if (!bill) {
      return;
    }
    Alert.alert(
      t('billDetails.cancelTitle'),
      t('billDetails.cancelMsg', { billNumber: bill.billNumber }),
      [
        { text: t('common.back'), style: 'cancel' },
        {
          text: t('billDetails.confirmCancel'),
          style: 'destructive',
          onPress: async () => {
            try {
              await billingService.cancelBill(bill.id, t('billDetails.cancelReasonDefault'));
              await loadBillDetails();
            } catch (err) {
              Alert.alert(t('common.error'), err.message || t('billDetails.cancelErr'));
            }
          },
        },
      ]
    );
  };

  return (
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
            {bill ? bill.billNumber : t('billDetails.invoiceDetails')}
          </Text>
          {formattedTimestamp ? (
            <Text style={styles.headerSubtitle}>{formattedTimestamp}</Text>
          ) : null}
        </View>
      </View>

      {loading ? (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <BillDetailsShimmer />
        </ScrollView>
      ) : !bill ? (
        <View style={styles.centerContainer}>
          <EmptyState
            icon={<Receipt size={36} color={colors.primary} />}
            title={t('billDetails.notFoundTitle')}
            description={t('billDetails.notFoundDesc')}
            actionTitle={t('billDetails.goBack')}
            onAction={() => navigation.goBack()}
          />
        </View>
      ) : (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Status Banner */}
            <View style={styles.statusRow}>
              <Badge
                label={isCancelled ? t('billDetails.billCancelled') : t('billDetails.paidInvoice')}
                variant={isCancelled ? 'danger' : 'success'}
                size="md"
              />
              <Badge
                label={translatePaymentMethod(bill.paymentMethod || 'cash')}
                variant="neutral"
                size="md"
              />
            </View>

            {/* Customer Information (if present) */}
            {bill.customerName ? (
              <Card style={styles.customerBox}>
                <View style={styles.customerHeader}>
                  <User size={14} color={colors.textSecondary} />
                  <Text style={styles.customerHeaderTitle}>{t('billDetails.customer')}</Text>
                </View>
                <Text style={styles.customerNameText}>{bill.customerName}</Text>
                {bill.customerPhone ? (
                  <Text style={styles.customerSubText}>
                    {t('billDetails.phoneLabel', { phone: bill.customerPhone })}
                  </Text>
                ) : null}
                {bill.customerAddress ? (
                  <Text style={styles.customerSubText}>{bill.customerAddress}</Text>
                ) : null}
              </Card>
            ) : null}

            {/* Billed Items Table */}
            <Text style={styles.sectionHeader}>
              {t('billDetails.itemsCount', { count: items.length })}
            </Text>
            <View style={[styles.itemsTable, shadows.card]}>
              {items.map((item, idx) => (
                <View
                  key={item.id || idx}
                  style={[styles.itemRow, idx === items.length - 1 && styles.itemRowLast]}
                >
                  <View style={styles.itemInfoWrap}>
                    <Text style={styles.itemRowName}>{item.productName}</Text>
                    <Text style={styles.itemRowMeta}>
                      {item.quantity} {translateUnit(item.unit || 'pcs')} × ₹{Number(item.unitPrice).toFixed(2)}
                      {item.discount > 0
                        ? t('billDetails.discInline', { amount: Number(item.discount).toFixed(2) })
                        : ''}
                    </Text>
                  </View>
                  <Text style={styles.itemRowTotal}>₹{Number(item.total).toFixed(2)}</Text>
                </View>
              ))}
            </View>

            {bill.notes ? (
              <View style={styles.notesBox}>
                <Text style={styles.notesLabel}>{t('billDetails.notesLabel')}</Text>
                <Text style={styles.notesText}>{bill.notes}</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Fixed Bottom Total Summary & Actions */}
          <View style={[styles.bottomBar, shadows.modal]}>
            <View style={styles.summaryBreakdown}>
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>{t('common.subtotal')}</Text>
                <Text style={styles.summaryValue}>₹{Number(bill.subtotal).toFixed(2)}</Text>
              </View>

              {bill.itemDiscountTotal > 0 && (
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>{t('common.itemDiscounts')}</Text>
                  <Text style={[styles.summaryValue, styles.discountValue]}>
                    -₹{Number(bill.itemDiscountTotal).toFixed(2)}
                  </Text>
                </View>
              )}

              {bill.billDiscount > 0 && (
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>{t('common.billDiscount')}</Text>
                  <Text style={[styles.summaryValue, styles.discountValue]}>
                    -₹{Number(bill.billDiscount).toFixed(2)}
                  </Text>
                </View>
              )}

              {bill.taxTotal > 0 && (
                <View style={styles.summaryLine}>
                  <Text style={styles.summaryLabel}>{t('common.gstTax')}</Text>
                  <Text style={styles.summaryValue}>+₹{Number(bill.taxTotal).toFixed(2)}</Text>
                </View>
              )}

              <View style={styles.grandTotalDivider} />

              <View style={styles.grandTotalRow}>
                <Text style={styles.grandTotalLabel}>{t('common.grandTotal')}</Text>
                <Text style={styles.grandTotalValue}>₹{Number(bill.finalAmount).toFixed(2)}</Text>
              </View>
            </View>

            <View style={styles.primaryActionsRow}>
              <Button
                title={t('billDetails.printInvoice')}
                onPress={handlePrint}
                variant="secondary"
                size="md"
                icon={<Printer size={18} color={colors.primary} />}
                loading={printing}
                style={styles.primaryActionLeft}
              />
              <Button
                title={t('billDetails.shareReceipt')}
                onPress={handleShare}
                variant="outline"
                size="md"
                icon={<Share2 size={18} color={colors.text} />}
                loading={sharing}
                style={styles.primaryActionRight}
              />
            </View>

            {!isCancelled && (
              <Button
                title={t('billDetails.cancelBill')}
                onPress={handleCancelBill}
                variant="outline"
                size="sm"
                icon={<XCircle size={16} color={colors.danger} />}
                style={styles.cancelBillBtn}
                textStyle={styles.cancelBillBtnText}
              />
            )}
          </View>
        </>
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
  centerContainer: {
    flex: 1,
    backgroundColor: colors.background,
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
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  customerBox: {
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radii.md,
    marginBottom: spacing.lg,
  },
  customerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  customerHeaderTitle: {
    ...typography.captionBold,
    color: colors.textSecondary,
    marginLeft: 4,
  },
  customerNameText: {
    ...typography.bodyBold,
    color: colors.text,
  },
  customerSubText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  sectionHeader: {
    ...typography.bodyBold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  itemsTable: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  itemRowLast: {
    borderBottomWidth: 0,
  },
  itemInfoWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  itemRowName: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 14,
  },
  itemRowMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  itemRowTotal: {
    ...typography.bodyBold,
    color: colors.primary,
    fontSize: 14,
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
  bottomBar: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  summaryBreakdown: {
    marginBottom: spacing.md,
  },
  summaryLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 2,
  },
  summaryLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 13,
  },
  summaryValue: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 13,
  },
  discountValue: {
    color: colors.danger,
  },
  grandTotalDivider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: spacing.sm,
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  grandTotalLabel: {
    ...typography.h3,
    color: colors.text,
  },
  grandTotalValue: {
    ...typography.h2,
    color: colors.primary,
  },
  primaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  primaryActionLeft: {
    flex: 1,
    marginRight: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  primaryActionRight: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
  cancelBillBtn: {
    marginTop: spacing.sm,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  cancelBillBtnText: {
    color: colors.danger,
  },
});
