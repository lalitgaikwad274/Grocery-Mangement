import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors, spacing, radii, typography, shadows } from '../../theme';
import { useTranslation } from '../../i18n';
import {
  formatRupeeAmount,
  formatBillTimestamp,
  getPaymentMethodVariant,
  getBillStatusMeta,
} from '../../utils/formatters';

export const RecentTransactionCard = ({ bill, onPress }) => {
  const { t, translatePaymentMethod } = useTranslation();

  if (!bill) {
    return null;
  }

  const methodVariant = getPaymentMethodVariant(bill.paymentMethod);
  const statusMeta = getBillStatusMeta(bill.paymentStatus);
  const timeText = formatBillTimestamp(bill.createdAt, {
    todayLabel: t('home.today'),
    yesterdayLabel: t('home.yesterday'),
  });
  const metaText = timeText ? `${bill.billNumber} • ${timeText}` : bill.billNumber;

  const methodBoxStyle =
    methodVariant === 'blue'
      ? styles.methodBoxBlue
      : methodVariant === 'amber'
        ? styles.methodBoxAmber
        : styles.methodBoxGreen;
  const methodTextStyle =
    methodVariant === 'blue'
      ? styles.methodTextBlue
      : methodVariant === 'amber'
        ? styles.methodTextAmber
        : styles.methodTextGreen;

  const statusPillStyle =
    statusMeta.variant === 'danger'
      ? styles.statusPillDanger
      : statusMeta.variant === 'amber'
        ? styles.statusPillAmber
        : styles.statusPillGreen;
  const statusTextStyle =
    statusMeta.variant === 'danger'
      ? styles.statusTextDanger
      : statusMeta.variant === 'amber'
        ? styles.statusTextAmber
        : styles.statusTextGreen;

  return (
    <TouchableOpacity
      style={[styles.transactionCard, shadows.card]}
      activeOpacity={0.8}
      onPress={onPress}
    >
      <View style={styles.transLeft}>
        <View style={[styles.methodBox, methodBoxStyle]}>
          <Text style={[styles.methodBoxText, methodTextStyle]} numberOfLines={1}>
            {translatePaymentMethod(bill.paymentMethod || 'cash')}
          </Text>
        </View>

        <View style={styles.transInfoWrap}>
          <Text style={styles.transCustomer} numberOfLines={1}>
            {bill.customerName ? bill.customerName : t('home.walkInCustomer')}
          </Text>
          <Text style={styles.transMeta} numberOfLines={1}>
            {metaText}
          </Text>
        </View>
      </View>

      <View style={styles.transRight}>
        <Text style={styles.transAmount}>₹{formatRupeeAmount(bill.finalAmount)}</Text>
        <View style={[styles.statusPill, statusPillStyle]}>
          <Text style={[styles.statusPillText, statusTextStyle]}>{t(statusMeta.labelKey)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  transactionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDF2EF',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md - 2,
    marginBottom: spacing.sm + 2,
  },
  transLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  methodBox: {
    width: 48,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    paddingHorizontal: 4,
  },
  methodBoxGreen: {
    backgroundColor: '#E8F7F0',
  },
  methodBoxBlue: {
    backgroundColor: '#EFF6FF',
  },
  methodBoxAmber: {
    backgroundColor: '#FEF6E6',
  },
  methodBoxText: {
    ...typography.captionBold,
    fontSize: 12,
  },
  methodTextGreen: {
    color: colors.primaryHover,
  },
  methodTextBlue: {
    color: '#2563EB',
  },
  methodTextAmber: {
    color: '#B45309',
  },
  transInfoWrap: {
    flex: 1,
  },
  transCustomer: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
  },
  transMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  transRight: {
    alignItems: 'flex-end',
  },
  transAmount: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 16,
    marginBottom: 4,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  statusPillGreen: {
    backgroundColor: '#E2F8ED',
  },
  statusPillAmber: {
    backgroundColor: '#FEF3D6',
  },
  statusPillDanger: {
    backgroundColor: '#FEE2E2',
  },
  statusPillText: {
    ...typography.captionBold,
    fontSize: 11,
  },
  statusTextGreen: {
    color: colors.primaryHover,
  },
  statusTextAmber: {
    color: '#B45309',
  },
  statusTextDanger: {
    color: colors.danger,
  },
});

