import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Printer,
  Share2,
  XCircle,
  ReceiptIndianRupee,
  Check,
  RotateCcw,
  Clock,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows, fonts, scaleToPixel } from '../theme';
import { EmptyState, BillDetailsShimmer, Modal } from '../components/common';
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
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // 'return' | 'unpaid' | null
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
  const isPending = bill?.paymentStatus === 'pending';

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

  const handleUpdatePaymentStatus = async nextStatus => {
    if (!bill || updatingStatus || isCancelled) {
      return;
    }
    const performUpdate = async () => {
      try {
        setUpdatingStatus(true);
        await billingService.updatePaymentStatus(bill.id, nextStatus);
        await loadBillDetails();
      } catch (err) {
        if (isMountedRef.current) {
          Alert.alert(t('common.error'), err?.message || t('billDetails.statusUpdateErr'));
        }
      } finally {
        if (isMountedRef.current) {
          setUpdatingStatus(false);
        }
      }
    };

    if (nextStatus === 'pending') {
      setConfirmAction('unpaid');
      return;
    }

    await performUpdate();
  };

  const handleConfirmUnpaid = async () => {
    if (!bill || updatingStatus || isCancelled) {
      return;
    }
    try {
      setUpdatingStatus(true);
      await billingService.updatePaymentStatus(bill.id, 'pending');
      await loadBillDetails();
      if (isMountedRef.current) {
        setConfirmAction(null);
      }
    } catch (err) {
      if (isMountedRef.current) {
        Alert.alert(t('common.error'), err?.message || t('billDetails.statusUpdateErr'));
      }
    } finally {
      if (isMountedRef.current) {
        setUpdatingStatus(false);
      }
    }
  };

  const handleCancelBill = () => {
    if (!bill || cancelling) {
      return;
    }
    setConfirmAction('return');
  };

  const handleConfirmReturn = async () => {
    if (!bill || cancelling) {
      return;
    }
    try {
      setCancelling(true);
      await billingService.returnAndDeleteBill(bill.id);
      if (isMountedRef.current) {
        setConfirmAction(null);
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
          <View
            style={[
              styles.statusPill,
              isCancelled
                ? styles.statusPillCancelled
                : isPending
                  ? styles.statusPillPending
                  : styles.statusPillPaid,
            ]}
          >
            {isCancelled ? (
              <XCircle size={13} color={colors.danger} />
            ) : isPending ? (
              <Clock size={13} color="#B45309" />
            ) : (
              <Check size={14} color={colors.primary} strokeWidth={2.6} />
            )}
            <Text
              style={[
                styles.statusPillText,
                isCancelled
                  ? styles.statusPillTextCancelled
                  : isPending
                    ? styles.statusPillTextPending
                    : styles.statusPillTextPaid,
              ]}
            >
              {isCancelled
                ? t('billDetails.cancelledShort')
                : isPending
                  ? t('billDetails.unpaidShort')
                  : t('billDetails.paidShort')}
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
                  {isCancelled
                    ? t('common.grandTotal')
                    : isPending
                      ? t('billDetails.totalDue')
                      : t('billDetails.totalPaid')}
                </Text>
                <Text style={[styles.grandTotalValue, isPending && styles.grandTotalValuePending]}>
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
              <View style={styles.secondaryActionsRow}>
                <TouchableOpacity
                  style={[
                    isPending ? styles.markPaidHalfBtn : styles.markUnpaidBtn,
                    updatingStatus && styles.btnDisabled,
                  ]}
                  onPress={() => handleUpdatePaymentStatus(isPending ? 'paid' : 'pending')}
                  disabled={updatingStatus || cancelling}
                  activeOpacity={0.8}
                >
                  {updatingStatus ? (
                    <ActivityIndicator
                      size="small"
                      color={isPending ? colors.textInverse : '#B45309'}
                    />
                  ) : isPending ? (
                    <Check size={15} color={colors.textInverse} strokeWidth={2.5} />
                  ) : (
                    <Clock size={15} color="#B45309" />
                  )}
                  <Text
                    style={isPending ? styles.markPaidHalfBtnText : styles.markUnpaidBtnText}
                    numberOfLines={1}
                  >
                    {isPending ? t('billDetails.markAsPaid') : t('billDetails.markAsUnpaid')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.returnBtn, cancelling && styles.btnDisabled]}
                  onPress={handleCancelBill}
                  disabled={cancelling || updatingStatus}
                  activeOpacity={0.8}
                >
                  {cancelling ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <RotateCcw size={16} color={colors.primary} />
                  )}
                  <Text style={styles.returnBtnText} numberOfLines={1}>
                    {t('billDetails.returnItems')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Custom Confirmation Popup for Return Items / Mark Unpaid */}
      <Modal
        visible={Boolean(confirmAction)}
        hideHeader
        maxWidth={360}
        onClose={() => {
          if (!cancelling && !updatingStatus) {
            setConfirmAction(null);
          }
        }}
      >
        <View style={styles.confirmModalContent}>
          <View
            style={[
              styles.confirmIconCircle,
              confirmAction === 'return'
                ? styles.confirmIconCircleDanger
                : styles.confirmIconCircleAmber,
            ]}
          >
            {confirmAction === 'return' ? (
              <RotateCcw size={26} color={colors.danger} />
            ) : (
              <Clock size={26} color="#D97706" />
            )}
          </View>

          <Text style={styles.confirmTitle}>
            {confirmAction === 'return'
              ? t('billDetails.returnTitle')
              : t('billDetails.markUnpaidTitle')}
          </Text>

          {bill ? (
            <View style={styles.confirmBillPill}>
              <Text style={styles.confirmBillPillText} numberOfLines={1}>
                {bill.billNumber} • {itemCountLabel} • ₹{(Number(bill.finalAmount) || 0).toFixed(2)}
              </Text>
            </View>
          ) : null}

          <Text style={styles.confirmDesc}>
            {confirmAction === 'return'
              ? t('billDetails.returnMsg', { billNumber: bill?.billNumber || '' })
              : t('billDetails.markUnpaidMsg', { billNumber: bill?.billNumber || '' })}
          </Text>

          <View style={styles.confirmActionsRow}>
            <TouchableOpacity
              style={[
                styles.confirmCancelBtn,
                (cancelling || updatingStatus) && styles.btnDisabled,
              ]}
              onPress={() => setConfirmAction(null)}
              disabled={cancelling || updatingStatus}
              activeOpacity={0.8}
            >
              <Text style={styles.confirmCancelBtnText}>{t('common.back')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.confirmPrimaryBtn,
                confirmAction === 'return'
                  ? styles.confirmPrimaryBtnDanger
                  : styles.confirmPrimaryBtnAmber,
                (cancelling || updatingStatus) && styles.btnDisabled,
              ]}
              onPress={confirmAction === 'return' ? handleConfirmReturn : handleConfirmUnpaid}
              disabled={cancelling || updatingStatus}
              activeOpacity={0.85}
            >
              {cancelling || updatingStatus ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : confirmAction === 'return' ? (
                <RotateCcw size={15} color={colors.textInverse} />
              ) : (
                <Clock size={15} color={colors.textInverse} />
              )}
              <Text style={styles.confirmPrimaryBtnText} numberOfLines={1}>
                {confirmAction === 'return'
                  ? t('billDetails.confirmReturn')
                  : t('billDetails.markAsUnpaid')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  statusPillPending: {
    backgroundColor: '#FEF3D6',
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
  statusPillTextPending: {
    color: '#B45309',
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
  grandTotalValuePending: {
    color: '#D97706',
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
  secondaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm + 2,
  },
  markPaidHalfBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    marginRight: spacing.sm,
  },
  markPaidHalfBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.textInverse,
    marginLeft: 6,
  },
  markUnpaidBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    marginRight: spacing.sm,
  },
  markUnpaidBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: '#B45309',
    marginLeft: 6,
  },
  returnBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: '#E8F7EF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  returnBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.primary,
    marginLeft: 6,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  confirmModalContent: {
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  confirmIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    borderWidth: 1.5,
  },
  confirmIconCircleDanger: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  confirmIconCircleAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  confirmTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs + 2,
  },
  confirmBillPill: {
    backgroundColor: '#F3F7F5',
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#E1ECE6',
    marginBottom: spacing.sm + 2,
    maxWidth: '100%',
  },
  confirmBillPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textSecondary,
  },
  confirmDesc: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  confirmActionsRow: {
    flexDirection: 'row',
    width: '100%',
    alignItems: 'center',
  },
  confirmCancelBtn: {
    flex: 0.85,
    height: 46,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#DDE7E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  confirmCancelBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  confirmPrimaryBtn: {
    flex: 1.25,
    height: 46,
    borderRadius: radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  confirmPrimaryBtnDanger: {
    backgroundColor: colors.danger,
  },
  confirmPrimaryBtnAmber: {
    backgroundColor: '#D97706',
  },
  confirmPrimaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textInverse,
    marginLeft: 6,
  },
});
