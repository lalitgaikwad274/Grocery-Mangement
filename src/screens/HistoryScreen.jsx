import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  DeviceEventEmitter,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  Search,
  Calendar,
  ReceiptIndianRupee,
  FileSpreadsheet,
  ChevronRight,
  TrendingUp,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { Card, Input, Button, Badge, EmptyState, HistoryListShimmer } from '../components/common';
import { billingService, BILLS_CHANGED_EVENT } from '../services/billingService';
import { useTranslation } from '../i18n';

const DATE_FILTERS = [
  { id: 'all', key: 'history.filterAll' },
  { id: 'today', key: 'history.filterToday' },
  { id: 'yesterday', key: 'history.filterYesterday' },
  { id: 'this_week', key: 'history.filterThisWeek' },
  { id: 'this_month', key: 'history.filterThisMonth' },
];

const STATUS_FILTERS = [
  { id: 'all', key: 'history.statusAll' },
  { id: 'paid', key: 'history.statusPaid' },
  { id: 'pending', key: 'history.statusUnpaid' },
  { id: 'cancelled', key: 'history.statusCancelled' },
];

export const HistoryScreen = ({ route, navigation }) => {
  const { t, translatePaymentMethod } = useTranslation();
  const [bills, setBills] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'cancelled'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (route.params?.selectedBillId) {
      const billId = route.params.selectedBillId;
      navigation.setParams({ selectedBillId: undefined });
      navigation.navigate('BillDetails', { billId });
    }
  }, [route.params?.selectedBillId, navigation]);

  useEffect(() => {
    if (route.params?.filterStatus) {
      setStatusFilter(route.params.filterStatus);
      navigation.setParams({ filterStatus: undefined });
    }
  }, [route.params?.filterStatus, navigation]);

  const loadBills = useCallback(async () => {
    try {
      const records = await billingService.getBills({
        search: searchQuery,
        dateFilter: dateFilter,
        paymentStatus: statusFilter,
      });
      setBills(records);
    } catch (err) {
      console.error('Failed to load bills history:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchQuery, dateFilter, statusFilter]);

  useFocusEffect(
    useCallback(() => {
      loadBills();
    }, [loadBills])
  );

  useEffect(() => {
    const billsSub = DeviceEventEmitter.addListener(BILLS_CHANGED_EVENT, loadBills);
    return () => billsSub.remove();
  }, [loadBills]);

  const onRefresh = () => {
    setRefreshing(true);
    loadBills();
  };

  // Filtered Summary Stats
  const validBills = bills.filter(b => b.paymentStatus !== 'cancelled');
  const totalRevenue = validBills.reduce((acc, b) => acc + (Number(b.finalAmount) || 0), 0);

  const renderBillItem = ({ item }) => {
    const isCancelled = item.paymentStatus === 'cancelled';
    const isPending = item.paymentStatus === 'pending';
    const formattedDate = item.createdAt
      ? new Date(item.createdAt).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
        })
      : '';
    const formattedTime = item.createdAt
      ? new Date(item.createdAt).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

    return (
      <Card
        style={[
          styles.billCard,
          isCancelled && styles.billCardCancelled,
          isPending && styles.billCardPending,
        ]}
        onPress={() => navigation.navigate('BillDetails', { billId: item.id })}
      >
        <View style={styles.billCardLeft}>
          <View
            style={[
              styles.billIconCircle,
              isCancelled && styles.billIconCircleCancelled,
              isPending && styles.billIconCirclePending,
            ]}
          >
            <ReceiptIndianRupee
              size={20}
              color={isCancelled ? colors.danger : isPending ? '#D97706' : colors.primary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.billNumberText}>{item.billNumber}</Text>
            <Text style={styles.billCustomerText}>
              {item.customerName ? `${item.customerName} • ` : ''}
              {formattedDate} {formattedTime}
            </Text>
          </View>
        </View>

        <View style={styles.billCardRight}>
          <Text
            style={[
              styles.billAmountText,
              isCancelled && styles.billAmountCancelled,
              isPending && styles.billAmountPending,
            ]}
          >
            ₹{(Number(item.finalAmount) || 0).toFixed(2)}
          </Text>
          <View style={styles.badgeRow}>
            {isPending ? (
              <Badge
                label={`${translatePaymentMethod(item.paymentMethod || 'cash')} • ${t('home.statusPending')}`}
                variant="warning"
                size="sm"
              />
            ) : (
              <Badge
                label={
                  isCancelled
                    ? t('paymentMethods.cancelled')
                    : translatePaymentMethod(item.paymentMethod || 'cash')
                }
                variant={isCancelled ? 'danger' : 'success'}
                size="sm"
              />
            )}
          </View>
        </View>
      </Card>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Header & Search */}
        <View style={styles.topContainer}>
          <Text style={styles.screenTitle}>{t('history.title')}</Text>

          {/* Search Input */}
          <Input
            placeholder={t('history.searchPlaceholder')}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onClear={() => setSearchQuery('')}
            prefix={<Search size={18} color={colors.textSecondary} />}
            containerStyle={{ marginBottom: spacing.sm }}
            style={{ minHeight: 44 }}
          />

          {/* Date Filter Tabs */}
          <FlatList
            horizontal
            data={DATE_FILTERS}
            keyExtractor={item => item.id}
            showsHorizontalScrollIndicator={false}
            style={styles.filtersScroll}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.filterChip, dateFilter === item.id && styles.filterChipActive]}
                onPress={() => setDateFilter(item.id)}
              >
                <Text style={[styles.filterChipText, dateFilter === item.id && styles.filterChipTextActive]}>
                  {t(item.key)}
                </Text>
              </TouchableOpacity>
            )}
          />

          {/* Status Filter Tabs */}
          <FlatList
            horizontal
            data={STATUS_FILTERS}
            keyExtractor={item => item.id}
            showsHorizontalScrollIndicator={false}
            style={styles.filtersScroll}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.filterChip, statusFilter === item.id && styles.filterChipActive]}
                onPress={() => setStatusFilter(item.id)}
              >
                <Text style={[styles.filterChipText, statusFilter === item.id && styles.filterChipTextActive]}>
                  {t(item.key)}
                </Text>
              </TouchableOpacity>
            )}
          />

          {/* Filtered Period Revenue Summary Banner */}
          <View style={styles.summaryBanner}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryBannerSub}>{t('history.totalRevenue')}</Text>
              <Text style={styles.summaryBannerAmount}>₹{totalRevenue.toLocaleString('en-IN')}</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryCol}>
              <Text style={styles.summaryBannerSub}>{t('history.totalInvoices')}</Text>
              <Text style={styles.summaryBannerCount}>
                {validBills.length} {validBills.length === 1 ? t('common.bill') : t('common.bills')}
              </Text>
            </View>
          </View>
        </View>

        {/* Bills List */}
        {loading && bills.length === 0 ? (
          <HistoryListShimmer />
        ) : (
          <FlatList
            data={bills}
            keyExtractor={item => item.id}
            renderItem={renderBillItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
            ListEmptyComponent={
              !loading && (
                <EmptyState
                  icon={<ReceiptIndianRupee size={36} color={colors.primary} />}
                  title={t('history.noInvoicesTitle')}
                  description={
                    searchQuery
                      ? t('history.noMatchDesc', { query: searchQuery })
                      : t('history.emptyDesc')
                  }
                  actionTitle={t('history.createBill')}
                  onAction={() => navigation.navigate('Billing', { startNewBill: Date.now() })}
                />
              )
            }
          />
        )}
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
  topContainer: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#DDF0E6',
  },
  screenTitle: {
    ...typography.h2,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  filtersScroll: {
    marginBottom: spacing.sm,
  },
  filterChip: {
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: '#DDF0E6',
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    ...typography.captionBold,
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.textInverse,
  },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primarySubtle,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    marginTop: 2,
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
  },
  summaryBannerSub: {
    ...typography.captionBold,
    fontSize: 10,
    color: colors.primaryHover,
    letterSpacing: 0.5,
  },
  summaryBannerAmount: {
    ...typography.h3,
    color: colors.primary,
    marginTop: 2,
  },
  summaryBannerCount: {
    ...typography.h3,
    color: colors.text,
    marginTop: 2,
  },
  summaryDivider: {
    width: 1,
    height: 24,
    backgroundColor: colors.primaryBorder,
  },
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  billCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  billCardCancelled: {
    opacity: 0.7,
    backgroundColor: '#FFF5F5',
  },
  billCardPending: {
    backgroundColor: '#FFFDF5',
    borderColor: '#FDE68A',
  },
  billCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  billIconCircle: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  billIconCircleCancelled: {
    backgroundColor: '#FEE2E2',
  },
  billIconCirclePending: {
    backgroundColor: '#FEF3C7',
  },
  billNumberText: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
  },
  billCustomerText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  billCardRight: {
    alignItems: 'flex-end',
  },
  billAmountText: {
    ...typography.bodyBold,
    color: colors.primary,
    fontSize: 16,
    marginBottom: 4,
  },
  billAmountCancelled: {
    color: colors.danger,
    textDecorationLine: 'line-through',
  },
  billAmountPending: {
    color: '#D97706',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
