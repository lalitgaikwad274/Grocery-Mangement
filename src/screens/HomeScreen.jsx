import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  DeviceEventEmitter,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  ScanLine,
  Bell,
  Package,
  BarChart3,
  ReceiptIndianRupee,
  ChevronRight,
  Sparkles,
  CirclePause,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, spacing, typography, radii, shadows, fonts } from '../theme';
import {
  Card,
  Button,
  EmptyState,
  HomeDashboardShimmer,
  RecentTransactionCard,
} from '../components/common';
import { billingService, BILLS_CHANGED_EVENT } from '../services/billingService';
import { productService } from '../services/productService';
import { settingsService } from '../services/settingsService';
import { pausedBillsService } from '../services/pausedBillsService';
import { useTranslation } from '../i18n';
import { formatRupeeAmount } from '../utils/formatters';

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

  useEffect(() => {
    const billsSub = DeviceEventEmitter.addListener(BILLS_CHANGED_EVENT, loadDashboardData);
    return () => billsSub.remove();
  }, [loadDashboardData]);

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
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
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
            <TouchableOpacity
              style={[styles.heroCard, shadows.card]}
              onPress={() => navigation.navigate('SalesAnalytics')}
              activeOpacity={0.92}
            >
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

          <View style={styles.heroAmountRow}>
            <Text style={styles.heroAmount}>₹{formatRupeeAmount(stats.todaySales)}</Text>

            {stats.dueCount > 0 ? (
              <TouchableOpacity
                style={styles.duePill}
                onPress={() => navigation.navigate('History', { filterStatus: 'pending' })}
                activeOpacity={0.75}
              >
                <Text style={styles.duePillText}>
                  {t('home.dueCount', { count: stats.dueCount })}
                </Text>
                <ChevronRight size={13} color="#B45309" />
              </TouchableOpacity>
            ) : null}
          </View>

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

              <View style={styles.breakdownItem}>
                <View style={[styles.breakdownDot, styles.dotBlue]} />
                <Text style={styles.breakdownLabel}>{translatePaymentMethod('other')}</Text>
                <Text style={styles.breakdownValue}>
                  ₹{formatRupeeAmount(stats.todayOtherSales)}
                </Text>
              </View>
            </View>
          </View>
        </TouchableOpacity>

        {/* Quick Action Tiles */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.quickTile, styles.quickTilePrimary, shadows.button]}
            onPress={() => navigation.navigate('Billing', { startNewBill: Date.now() })}
            activeOpacity={0.85}
          >
            <View style={styles.quickTileIconWrap}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3z"
                  stroke={colors.textInverse}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
                <Path
                  d="M12 8.5v5M9.5 11h5"
                  stroke={colors.textInverse}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
            </View>
            <Text style={styles.quickTileTextPrimary} numberOfLines={2}>
              {t('home.newBill')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickTile, styles.quickTileLight, shadows.card]}
            onPress={() => navigation.navigate('Billing', { openScanner: true })}
            activeOpacity={0.85}
          >
            <View style={styles.quickTileIconWrap}>
              <ScanLine size={22} color={colors.text} strokeWidth={2} />
            </View>
            <Text style={styles.quickTileText} numberOfLines={2}>
              {t('common.scan')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickTile, styles.quickTileLight, shadows.card]}
            onPress={() => navigation.navigate('AddEditProduct')}
            activeOpacity={0.85}
          >
            <View style={styles.quickTileIconWrap}>
              <Package size={22} color={colors.text} strokeWidth={2} />
            </View>
            <Text style={styles.quickTileText} numberOfLines={2}>
              {t('home.addProduct')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickTile, styles.quickTileLight, styles.quickTileLast, shadows.card]}
            onPress={() => navigation.navigate('SalesAnalytics')}
            activeOpacity={0.85}
          >
            <View style={styles.quickTileIconWrap}>
              <BarChart3 size={22} color={colors.text} strokeWidth={2} />
            </View>
            <Text style={styles.quickTileText} numberOfLines={2}>
              {t('home.analyticsLabel')}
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
          stats.recentBills.map(bill => (
            <RecentTransactionCard
              key={bill.id}
              bill={bill}
              onPress={() => navigation.navigate('BillDetails', { billId: bill.id })}
            />
          ))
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
    fontFamily: fonts.extraBold,
    color: colors.primary,
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.5,
  },
  brandDot: {
    fontFamily: fonts.medium,
    color: colors.textMuted,
    fontSize: 13,
  },
  storeName: {
    fontFamily: fonts.semiBold,
    color: colors.text,
    fontSize: 13,
    flexShrink: 1,
  },
  greeting: {
    fontFamily: fonts.medium,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 17,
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
  heroAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: spacing.md,
  },
  heroAmount: {
    ...typography.priceLarge,
    color: colors.text,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -0.5,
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
    justifyContent: 'space-between',
  },
  duePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginLeft: spacing.sm,
  },
  duePillText: {
    ...typography.captionBold,
    color: '#B45309',
    fontSize: 12,
    marginRight: 2,
  },
  breakdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: spacing.md + 2,
    marginVertical: 2,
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
  dotBlue: {
    backgroundColor: '#2563EB',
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
  actionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: spacing.md,
  },
  quickTile: {
    flex: 1,
    minHeight: 82,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xs,
    marginRight: spacing.sm,
  },
  quickTileLast: {
    marginRight: 0,
  },
  quickTilePrimary: {
    backgroundColor: colors.primary,
  },
  quickTileLight: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#E4EFE9',
  },
  quickTileIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  dueTileDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  quickTileTextPrimary: {
    fontFamily: fonts.bold,
    color: colors.textInverse,
    fontSize: 12.5,
    lineHeight: 15,
    textAlign: 'center',
  },
  quickTileText: {
    fontFamily: fonts.semiBold,
    color: colors.text,
    fontSize: 12.5,
    lineHeight: 15,
    textAlign: 'center',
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
});
