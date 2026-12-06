import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  SafeAreaView,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  ScanLine,
  Bell,
  Plus,
  BadgePlus,
  ReceiptIndianRupee,
  ChevronRight,
  Sparkles,
  CirclePause,
} from 'lucide-react-native';
import { colors, spacing, typography, radii, shadows } from '../theme';
import { Card, Button, EmptyState, HomeDashboardShimmer } from '../components/common';
import { billingService } from '../services/billingService';
import { productService } from '../services/productService';
import { settingsService } from '../services/settingsService';
import { pausedBillsService } from '../services/pausedBillsService';
import { useTranslation } from '../i18n';

const formatRupeeAmount = value => {
  const num = Number(value) || 0;
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
};

export const HomeScreen = ({ navigation }) => {
  const { t, translatePaymentMethod } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [demoLoading, setDemoLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [shopName, setShopName] = useState('');
  const [pausedBillsCount, setPausedBillsCount] = useState(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const [stats, setStats] = useState({
    todaySales: 0,
    todayCount: 0,
    averageBill: 0,
    todayUpiSales: 0,
    todayCashSales: 0,
    todayOtherSales: 0,
    dueCount: 0,
    totalProducts: 0,
    lowStockCount: 0,
    lowStockProducts: [],
    recentBills: [],
  });

  const loadDashboardData = useCallback(async () => {
    try {
      const [dashStats, shopDetails, pausedList] = await Promise.all([
        billingService.getDashboardStats(),
        settingsService.getShopDetails(),
        pausedBillsService.getPausedBills(),
      ]);
      if (!isMountedRef.current) {
        return;
      }
      setStats(dashStats);
      setPausedBillsCount(pausedList.length);
      setShopName(shopDetails?.name ? shopDetails.name : '');
    } catch (error) {
      console.error('Failed to load dashboard:', error);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboardData();
    }, [loadDashboardData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadDashboardData();
  };

  const handleLoadDemoData = async () => {
    try {
      setDemoLoading(true);
      await productService.loadDemoProducts();
      await loadDashboardData();
    } catch (e) {
      console.error('Failed to load demo data:', e);
      Alert.alert(t('common.error'), e?.message || t('settings.demoLoadFailed'));
    } finally {
      if (isMountedRef.current) {
        setDemoLoading(false);
      }
    }
  };

  const handleBellPress = () => {
    if (stats.lowStockCount > 0) {
      navigation.navigate('Products', { filter: 'low_stock' });
    } else {
      Alert.alert(t('home.stockAlertTitle'), t('home.allStockHealthyMsg'));
    }
  };

  const formatBillTimestamp = timestamp => {
    if (!timestamp) {
      return '';
    }
    const billDate = new Date(timestamp);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const startOfBillDay = new Date(
      billDate.getFullYear(),
      billDate.getMonth(),
      billDate.getDate()
    ).getTime();

    let dayLabel;
    if (startOfBillDay === startOfToday) {
      dayLabel = t('home.today');
    } else if (startOfBillDay === startOfYesterday) {
      dayLabel = t('home.yesterday');
    } else {
      dayLabel = billDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      });
    }

    const timeLabel = billDate.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    return `${dayLabel}, ${timeLabel}`;
  };

  const getMethodPillStyle = method => {
    const clean = (method || 'cash').toLowerCase();
    if (clean === 'card') {
      return {
        box: styles.methodBoxBlue,
        text: styles.methodTextBlue,
      };
    }
    if (clean === 'other' || clean === 'credit') {
      return {
        box: styles.methodBoxAmber,
        text: styles.methodTextAmber,
      };
    }
    return {
      box: styles.methodBoxGreen,
      text: styles.methodTextGreen,
    };
  };

  const getStatusBadgeConfig = status => {
    const clean = (status || 'paid').toLowerCase();
    if (clean === 'cancelled') {
      return {
        label: t('home.statusCancelled'),
        pill: styles.statusPillDanger,
        text: styles.statusTextDanger,
      };
    }
    if (clean === 'pending') {
      return {
        label: t('home.statusPending'),
        pill: styles.statusPillAmber,
        text: styles.statusTextAmber,
      };
    }
    return {
      label: t('home.statusPaid'),
      pill: styles.statusPillGreen,
      text: styles.statusTextGreen,
    };
  };

  const firstLowStockName = stats.lowStockProducts?.[0]?.name || '';
  const lowStockBannerLabel = firstLowStockName
    ? stats.lowStockCount === 1
      ? t('home.lowStockBannerWithItemSingle', { item: firstLowStockName })
      : t('home.lowStockBannerWithItemPlural', {
          count: stats.lowStockCount,
          item: firstLowStockName,
        })
    : stats.lowStockCount === 1
      ? t('home.lowStockBannerSingle')
      : t('home.lowStockBannerPlural', { count: stats.lowStockCount });

  const billsPillLabel =
    stats.todayCount === 1
      ? t('home.billsPillSingle')
      : t('home.billsPillPlural', { count: stats.todayCount });

  const shopInitials = shopName.trim()
    ? shopName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(w => w[0])
        .join('')
        .toUpperCase()
    : 'MJ';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{shopInitials}</Text>
            </View>
            <View style={styles.headerTextWrap}>
              <View style={styles.brandRow}>
                <Text style={styles.brandTitle}>{t('home.brandName')}</Text>
                <Text style={styles.brandDot}> • </Text>
                <Text style={styles.storeName} numberOfLines={1}>
                  {shopName || t('home.defaultShopName')}
                </Text>
              </View>
              <Text style={styles.greeting}>{t('home.greeting')}</Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => navigation.navigate('Billing', { openScanner: true })}
              activeOpacity={0.8}
            >
              <ScanLine size={20} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.headerIconBtn, styles.headerBellBtn]}
              onPress={handleBellPress}
              activeOpacity={0.8}
            >
              <Bell size={20} color={colors.textSecondary} />
              {stats.lowStockCount > 0 && <View style={styles.bellDot} />}
            </TouchableOpacity>
          </View>
        </View>

        {loading ? (
          <HomeDashboardShimmer />
        ) : (
          <>
            {/* Today's Sale Hero Card */}
            <View style={[styles.heroCard, shadows.card]}>
          <View style={styles.heroTopRow}>
            <View style={styles.todayPill}>
              <View style={styles.todayDot} />
              <Text style={styles.todayPillText}>{t('home.todaysSale')}</Text>
            </View>

            <TouchableOpacity
              style={styles.billsPill}
              onPress={() => navigation.navigate('History')}
              activeOpacity={0.75}
            >
              <Text style={styles.billsPillText}>{billsPillLabel}</Text>
              <ChevronRight size={14} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.heroAmount}>₹{formatRupeeAmount(stats.todaySales)}</Text>

          <View style={styles.heroDivider} />

          <View style={styles.breakdownRow}>
            <View style={styles.breakdownLeft}>
              <View style={styles.breakdownItem}>
                <View style={[styles.breakdownDot, styles.dotGreen]} />
                <Text style={styles.breakdownLabel}>{translatePaymentMethod('upi')}</Text>
                <Text style={styles.breakdownValue}>₹{formatRupeeAmount(stats.todayUpiSales)}</Text>
              </View>

              <View style={styles.breakdownItem}>
                <View style={[styles.breakdownDot, styles.dotDark]} />
                <Text style={styles.breakdownLabel}>{translatePaymentMethod('cash')}</Text>
                <Text style={styles.breakdownValue}>
                  ₹{formatRupeeAmount(stats.todayCashSales)}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.duePill}
              onPress={() => navigation.navigate('History')}
              activeOpacity={0.75}
            >
              <Text style={styles.duePillText}>
                {t('home.dueCount', { count: stats.dueCount })}
              </Text>
              <ChevronRight size={13} color="#B45309" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Primary Action Buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.newBillBtn, shadows.button]}
            onPress={() => navigation.navigate('Billing', { startNewBill: Date.now() })}
            activeOpacity={0.85}
          >
            <View style={styles.newBillPlusCircle}>
              <Plus size={18} color={colors.textInverse} strokeWidth={2.5} />
            </View>
            <Text style={styles.newBillText}>{t('home.newBill')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.addProductBtn, shadows.card]}
            onPress={() => navigation.navigate('AddEditProduct')}
            activeOpacity={0.85}
          >
            <BadgePlus size={20} color={colors.primary} />
            <Text style={styles.addProductText} numberOfLines={1}>
              {t('home.addProduct')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Paused Bills Banner */}
        {pausedBillsCount > 0 ? (
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.lowStockBanner}
            onPress={() => navigation.navigate('Billing', { openPausedBills: Date.now() })}
          >
            <View style={styles.lowStockLeft}>
              <CirclePause size={16} color="#B45309" style={styles.pausedBannerIcon} />
              <Text style={styles.lowStockText} numberOfLines={1}>
                {pausedBillsCount === 1
                  ? t('billing.pausedBannerSingle')
                  : t('billing.pausedBannerPlural', { count: pausedBillsCount })}
              </Text>
            </View>
            <View style={styles.restockAction}>
              <Text style={styles.restockText}>{t('billing.resumeAction')}</Text>
              <ChevronRight size={14} color="#B45309" />
            </View>
          </TouchableOpacity>
        ) : null}

        {/* Low Stock Banner */}
        {stats.lowStockCount > 0 ? (
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.lowStockBanner}
            onPress={() => navigation.navigate('Products', { filter: 'low_stock' })}
          >
            <View style={styles.lowStockLeft}>
              <View style={styles.lowStockDot} />
              <Text style={styles.lowStockText} numberOfLines={1}>
                {lowStockBannerLabel}
              </Text>
            </View>
            <View style={styles.restockAction}>
              <Text style={styles.restockText}>{t('home.restock')}</Text>
              <ChevronRight size={14} color="#B45309" />
            </View>
          </TouchableOpacity>
        ) : null}

        {/* Demo Data Quick Action (if catalog is empty) */}
        {stats.totalProducts === 0 && (
          <Card style={styles.demoCard}>
            <View style={styles.demoHeader}>
              <Sparkles size={20} color={colors.primary} />
              <Text style={styles.demoTitle}>{t('home.demoTitle')}</Text>
            </View>
            <Text style={styles.demoDesc}>{t('home.demoDesc')}</Text>
            <Button
              title={t('home.loadSampleProducts')}
              onPress={handleLoadDemoData}
              variant="secondary"
              size="sm"
              loading={demoLoading}
            />
          </Card>
        )}

        {/* Recent Transactions Section */}
        <View style={styles.recentHeaderRow}>
          <Text style={styles.sectionTitle}>{t('home.recentTransactions')}</Text>
          <TouchableOpacity
            style={styles.viewAllRow}
            onPress={() => navigation.navigate('History')}
          >
            <Text style={styles.seeAllText}>{t('home.viewAll')}</Text>
            <ChevronRight size={16} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {stats.recentBills.length === 0 ? (
          <EmptyState
            icon={<ReceiptIndianRupee size={32} color={colors.primary} />}
            title={t('home.noSalesTitle')}
            description={t('home.noSalesDesc')}
            actionTitle={t('home.startNewBill')}
            onAction={() => navigation.navigate('Billing', { startNewBill: Date.now() })}
          />
        ) : (
          stats.recentBills.map(bill => {
            const methodStyle = getMethodPillStyle(bill.paymentMethod);
            const statusCfg = getStatusBadgeConfig(bill.paymentStatus);
            const timeText = formatBillTimestamp(bill.createdAt);
            const metaText = timeText ? `${bill.billNumber} • ${timeText}` : bill.billNumber;

            return (
              <TouchableOpacity
                key={bill.id}
                style={[styles.transactionCard, shadows.card]}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('BillDetails', { billId: bill.id })}
              >
                <View style={styles.transLeft}>
                  <View style={[styles.methodBox, methodStyle.box]}>
                    <Text style={[styles.methodBoxText, methodStyle.text]} numberOfLines={1}>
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
                  <View style={[styles.statusPill, statusCfg.pill]}>
                    <Text style={[styles.statusPillText, statusCfg.text]}>{statusCfg.label}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
          </>
        )}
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  avatarText: {
    ...typography.bodyBold,
    color: colors.textInverse,
    fontSize: 16,
    letterSpacing: 0.5,
  },
  headerTextWrap: {
    flex: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandTitle: {
    ...typography.captionBold,
    color: colors.primary,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  brandDot: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 12,
  },
  storeName: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12,
    flexShrink: 1,
  },
  greeting: {
    ...typography.h2,
    color: colors.text,
    fontSize: 20,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#E8ECEA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBellBtn: {
    marginLeft: spacing.sm,
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.surface,
  },
  heroCard: {
    backgroundColor: '#FAFDFB',
    borderRadius: 20,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#E4EFEA',
    marginBottom: spacing.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  todayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F7F0',
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  todayDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.primary,
    marginRight: 6,
  },
  todayPillText: {
    ...typography.captionBold,
    color: colors.primaryHover,
    fontSize: 11,
    letterSpacing: 0.5,
  },
  billsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: '#E5ECE9',
  },
  billsPillText: {
    ...typography.captionBold,
    color: colors.primary,
    fontSize: 12,
    marginRight: 2,
  },
  heroAmount: {
    ...typography.priceLarge,
    color: colors.text,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -0.5,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  heroDivider: {
    height: 1,
    backgroundColor: '#E6EEEA',
    marginBottom: spacing.md,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    flexWrap: 'wrap',
  },
  breakdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: spacing.lg,
  },
  breakdownDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6,
  },
  dotGreen: {
    backgroundColor: colors.primary,
  },
  dotDark: {
    backgroundColor: '#1F2937',
  },
  breakdownLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12,
    marginRight: 4,
  },
  breakdownValue: {
    ...typography.captionBold,
    color: colors.text,
    fontSize: 13,
  },
  duePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF7E6',
    borderWidth: 1,
    borderColor: '#FDE6B0',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  duePillText: {
    ...typography.captionBold,
    color: '#B45309',
    fontSize: 12,
    marginRight: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  newBillBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 16,
    height: 56,
    paddingHorizontal: spacing.md,
    marginRight: spacing.sm + 2,
  },
  newBillPlusCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  newBillText: {
    ...typography.bodyBold,
    color: colors.textInverse,
    fontSize: 16,
  },
  addProductBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    height: 56,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: '#E5ECE9',
  },
  addProductText: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 14,
    marginLeft: spacing.xs + 2,
  },
  lowStockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF9E7',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FDE6A8',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    marginBottom: spacing.lg,
  },
  lowStockLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  lowStockDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
    marginRight: spacing.sm,
  },
  pausedBannerIcon: {
    marginRight: spacing.sm,
  },
  lowStockText: {
    ...typography.captionBold,
    color: '#374151',
    fontSize: 13,
    flex: 1,
  },
  restockAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  restockText: {
    ...typography.captionBold,
    color: '#B45309',
    fontSize: 13,
    marginRight: 2,
  },
  demoCard: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
    marginBottom: spacing.lg,
  },
  demoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  demoTitle: {
    ...typography.bodyBold,
    color: colors.primaryHover,
    marginLeft: spacing.xs,
  },
  demoDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm + 2,
    marginTop: spacing.xs,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text,
    fontSize: 17,
  },
  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seeAllText: {
    ...typography.captionBold,
    color: colors.primary,
    fontSize: 13,
    marginRight: 2,
  },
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
