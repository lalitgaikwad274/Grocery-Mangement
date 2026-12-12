import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  RefreshControl,
  ActivityIndicator,
  Alert,
  DeviceEventEmitter,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  TrendingUp,
  TrendingDown,
  Package,
} from 'lucide-react-native';
import { colors, spacing, radii, shadows, fonts } from '../theme';
import { billingService, BILLS_CHANGED_EVENT } from '../services/billingService';
import { excelService } from '../services/excelService';
import { formatRupeeAmount } from '../utils/formatters';

const RANGE_OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'month', label: 'Month' },
  { id: 'years', label: 'Years' },
];

const COMPARISON_LABELS = {
  yesterday: 'vs yesterday',
  prev7d: 'vs prev 7d',
  prev30d: 'vs prev 30d',
  prev6m: 'vs prev 6m',
  prev6y: 'vs prev 6y',
};

const EMPTY_ANALYTICS = {
  range: 'today',
  totalSales: 0,
  totalBills: 0,
  avgBill: 0,
  unitsSold: 0,
  estimatedProfit: 0,
  comparisonPercent: null,
  comparisonPeriodKey: null,
  collectedAmount: 0,
  collectedCount: 0,
  dueAmount: 0,
  dueCount: 0,
  chartBuckets: [],
  topProducts: [],
};

const formatBillCount = count => `${count} ${count === 1 ? 'bill' : 'bills'}`;
const formatUnitCount = count => `${count} ${count === 1 ? 'unit' : 'units'}`;

export const SalesAnalyticsScreen = ({ navigation }) => {
  const [range, setRange] = useState('today');
  const [analytics, setAnalytics] = useState(EMPTY_ANALYTICS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showAllProducts, setShowAllProducts] = useState(false);
  const [selectedBucketIndex, setSelectedBucketIndex] = useState(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadAnalytics = useCallback(async targetRange => {
    try {
      const result = await billingService.getSalesAnalytics(targetRange);
      if (!isMountedRef.current) {
        return;
      }
      setAnalytics(result);
    } catch (error) {
      console.error('Failed to load sales analytics:', error);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAnalytics(range);
    }, [loadAnalytics, range])
  );

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(BILLS_CHANGED_EVENT, () => {
      loadAnalytics(range);
    });
    return () => sub.remove();
  }, [loadAnalytics, range]);

  const handleSelectRange = nextRange => {
    if (nextRange === range) {
      return;
    }
    setSelectedBucketIndex(null);
    setShowAllProducts(false);
    setRange(nextRange);
    setLoading(true);
    loadAnalytics(nextRange);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    loadAnalytics(range);
  };

  const handleExportReport = async () => {
    if (exporting) {
      return;
    }
    try {
      setExporting(true);
      const res = await excelService.exportSalesReport();
      await excelService.shareExcelFile(res.filePath, 'Sales Analytics Report');
    } catch (error) {
      Alert.alert('Export failed', error?.message || 'Could not export sales report.');
    } finally {
      if (isMountedRef.current) {
        setExporting(false);
      }
    }
  };

  const handleOpenDueBills = () => {
    navigation.navigate('MainTabs', {
      screen: 'History',
      params: { filterStatus: 'pending' },
    });
  };

  const handleSeeAllProducts = () => {
    if (analytics.topProducts.length > 5) {
      setShowAllProducts(prev => !prev);
    } else {
      navigation.navigate('MainTabs', { screen: 'Products' });
    }
  };

  const collectedTotal = analytics.collectedAmount + analytics.dueAmount;
  const collectedFlex = collectedTotal > 0 ? analytics.collectedAmount / collectedTotal : 0;
  const dueFlex = collectedTotal > 0 ? analytics.dueAmount / collectedTotal : 0;

  const visibleProducts = showAllProducts
    ? analytics.topProducts
    : analytics.topProducts.slice(0, 5);

  const hasComparison =
    analytics.comparisonPercent !== null &&
    analytics.comparisonPeriodKey &&
    COMPARISON_LABELS[analytics.comparisonPeriodKey];
  const isPositiveTrend = (analytics.comparisonPercent || 0) >= 0;

  const selectedBucket =
    selectedBucketIndex !== null ? analytics.chartBuckets[selectedBucketIndex] : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
          />
        }
      >
        {/* Top Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={[styles.circleBtn, shadows.card]}
            onPress={() => navigation.goBack()}
            activeOpacity={0.75}
            accessibilityLabel="Go back"
          >
            <ChevronLeft size={20} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Sales analytics</Text>
            <Text style={styles.headerSubtitle}>Revenue, profit and products</Text>
          </View>

          <TouchableOpacity
            style={[styles.circleBtn, shadows.card]}
            onPress={handleExportReport}
            activeOpacity={0.75}
            disabled={exporting}
            accessibilityLabel="Export sales report"
          >
            {exporting ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Download size={19} color={colors.primary} />
            )}
          </TouchableOpacity>
        </View>

        {/* Segmented Date Range Selector */}
        <View style={[styles.segmentContainer, shadows.card]}>
          {RANGE_OPTIONS.map(option => {
            const active = range === option.id;
            return (
              <TouchableOpacity
                key={option.id}
                style={[styles.segmentPill, active && styles.segmentPillActive]}
                onPress={() => handleSelectRange(option.id)}
                activeOpacity={0.8}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Dark Emerald Hero Card */}
        <View style={[styles.heroCard, shadows.card]}>
          <View style={styles.heroTopRow}>
            <View>
              <Text style={styles.heroEyebrow}>TOTAL SALES</Text>
              <Text style={styles.heroAmount}>₹{formatRupeeAmount(analytics.totalSales)}</Text>
            </View>

            {hasComparison ? (
              <View style={styles.trendPill}>
                {isPositiveTrend ? (
                  <TrendingUp size={13} color="#6EE7B7" />
                ) : (
                  <TrendingDown size={13} color="#FCA5A5" />
                )}
                <Text style={[styles.trendText, !isPositiveTrend && styles.trendTextDown]}>
                  {Math.abs(analytics.comparisonPercent)}%{' '}
                  {COMPARISON_LABELS[analytics.comparisonPeriodKey]}
                </Text>
              </View>
            ) : null}
          </View>

          {selectedBucket ? (
            <View style={styles.selectedBucketPill}>
              <Text style={styles.selectedBucketText}>
                {selectedBucket.label}: ₹{formatRupeeAmount(selectedBucket.value)}
              </Text>
            </View>
          ) : null}

          {/* Bar Chart */}
          <View style={styles.chartWrap}>
            {loading && analytics.chartBuckets.length === 0 ? (
              <View style={styles.chartLoader}>
                <ActivityIndicator size="small" color="#6EE7B7" />
              </View>
            ) : (
              <View style={styles.chartBarsRow}>
                {analytics.chartBuckets.map((bucket, idx) => {
                  const hasValue = bucket.value > 0;
                  const barHeight = hasValue ? Math.max(20, Math.round(bucket.ratio * 92)) : 3;
                  const isSelected = selectedBucketIndex === idx;
                  return (
                    <TouchableOpacity
                      key={`${bucket.label}-${idx}`}
                      style={styles.chartCol}
                      activeOpacity={0.8}
                      onPress={() =>
                        setSelectedBucketIndex(prev => (prev === idx ? null : idx))
                      }
                    >
                      <View style={styles.barSlot}>
                        <View
                          style={[
                            styles.barShape,
                            { height: barHeight },
                            hasValue
                              ? bucket.isPeak || isSelected
                                ? styles.barPeak
                                : styles.barFilled
                              : styles.barEmpty,
                          ]}
                        />
                      </View>
                      <Text
                        style={[styles.barLabel, isSelected && styles.barLabelSelected]}
                        numberOfLines={1}
                      >
                        {bucket.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* Bottom 3-Column Metrics Strip */}
          <View style={styles.metricsStrip}>
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>Avg. bill</Text>
              <Text style={styles.metricValue}>₹{formatRupeeAmount(analytics.avgBill)}</Text>
            </View>

            <View style={styles.metricDivider} />

            <View style={[styles.metricCell, styles.metricCellMiddle]}>
              <Text style={styles.metricLabel}>Units sold</Text>
              <Text style={styles.metricValue}>{analytics.unitsSold}</Text>
            </View>

            <View style={styles.metricDivider} />

            <View style={[styles.metricCell, styles.metricCellEnd]}>
              <Text style={styles.metricLabel}>Est. profit</Text>
              <Text style={[styles.metricValue, styles.metricProfitValue]}>
                ₹{formatRupeeAmount(analytics.estimatedProfit)}
              </Text>
            </View>
          </View>
        </View>

        {/* Payments Card */}
        <View style={[styles.paymentsCard, shadows.card]}>
          <View style={styles.paymentsHeader}>
            <Text style={styles.sectionTitle}>Payments</Text>
            <Text style={styles.billsCountText}>{formatBillCount(analytics.totalBills)}</Text>
          </View>

          <View style={styles.stackedBarTrack}>
            {collectedTotal > 0 ? (
              <>
                {collectedFlex > 0 ? (
                  <View style={[styles.stackedBarCollected, { flex: collectedFlex }]} />
                ) : null}
                {dueFlex > 0 ? (
                  <View style={[styles.stackedBarDue, { flex: dueFlex }]} />
                ) : null}
              </>
            ) : (
              <View style={styles.stackedBarEmpty} />
            )}
          </View>

          <View style={styles.paymentsSplitRow}>
            <View style={styles.collectedCol}>
              <View style={styles.statusLabelRow}>
                <View style={[styles.statusDot, styles.dotCollected]} />
                <Text style={styles.statusLabel}>Collected</Text>
              </View>
              <Text style={styles.collectedAmount}>
                ₹{formatRupeeAmount(analytics.collectedAmount)}
              </Text>
              <Text style={styles.statusBillSub}>
                {formatBillCount(analytics.collectedCount)}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.dueCard}
              onPress={handleOpenDueBills}
              activeOpacity={0.78}
            >
              <View style={styles.dueCardContent}>
                <View style={styles.statusLabelRow}>
                  <View style={[styles.statusDot, styles.dotDue]} />
                  <Text style={styles.statusLabel}>Due</Text>
                </View>
                <Text style={styles.dueAmount}>
                  ₹{formatRupeeAmount(analytics.dueAmount)}
                </Text>
                <Text style={styles.statusBillSub}>
                  {formatBillCount(analytics.dueCount)}
                </Text>
              </View>
              <ChevronRight size={18} color="#92400E" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Top Products Section */}
        <View style={styles.topProductsHeader}>
          <Text style={styles.sectionTitle}>Top products</Text>
          {analytics.topProducts.length > 0 ? (
            <TouchableOpacity
              style={styles.seeAllBtn}
              onPress={handleSeeAllProducts}
              activeOpacity={0.75}
            >
              <Text style={styles.seeAllText}>
                {showAllProducts ? 'Show less' : 'See all'}
              </Text>
              <ChevronRight size={15} color={colors.primary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {visibleProducts.length === 0 ? (
          <View style={[styles.emptyProductsCard, shadows.card]}>
            <View style={styles.emptyIconWrap}>
              <Package size={22} color={colors.primary} />
            </View>
            <Text style={styles.emptyProductsTitle}>No product sales yet</Text>
            <Text style={styles.emptyProductsSub}>
              Top-selling items for this period will appear here once bills are created.
            </Text>
          </View>
        ) : (
          visibleProducts.map((item, idx) => {
            const fillPct = Math.max(4, Math.min(100, Math.round(item.shareRatio * 100)));
            return (
              <View key={item.id} style={[styles.productRowCard, shadows.card]}>
                <View style={styles.rankBadge}>
                  <Text style={styles.rankText}>{idx + 1}</Text>
                </View>

                <View style={styles.productInfoCol}>
                  <View style={styles.productTopLine}>
                    <Text style={styles.productName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.productRevenue}>
                      ₹{formatRupeeAmount(item.revenue)}
                    </Text>
                  </View>

                  <View style={styles.productBottomLine}>
                    <View style={styles.productBarTrack}>
                      <View style={[styles.productBarFill, { width: `${fillPct}%` }]} />
                    </View>
                    <Text style={styles.productUnits}>{formatUnitCount(item.units)}</Text>
                  </View>
                </View>
              </View>
            );
          })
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
    backgroundColor: colors.background,
  },
  contentContainer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5EFEA',
  },
  headerCenter: {
    flex: 1,
    marginHorizontal: spacing.md,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24,
    color: colors.text,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 17,
    color: colors.textSecondary,
    marginTop: 2,
  },
  segmentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    marginBottom: spacing.lg,
  },
  segmentPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentPillActive: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.text,
  },
  segmentTextActive: {
    fontFamily: fonts.bold,
    color: colors.textInverse,
  },
  heroCard: {
    backgroundColor: '#026e4aff',
    borderRadius: radii.xxl,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroEyebrow: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    letterSpacing: 0.9,
    color: 'rgba(255, 255, 255, 0.76)',
  },
  heroAmount: {
    fontFamily: fonts.extraBold,
    fontSize: 36,
    lineHeight: 42,
    color: colors.textInverse,
    marginTop: 4,
  },
  trendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.13)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  trendText: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: '#D1FAE5',
  },
  trendTextDown: {
    color: '#FEE2E2',
  },
  selectedBucketPill: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    backgroundColor: 'rgba(110, 231, 183, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  selectedBucketText: {
    fontFamily: fonts.semiBold,
    fontSize: 11.5,
    color: '#A7F3D0',
  },
  chartWrap: {
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  chartLoader: {
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
  },
  barSlot: {
    height: 94,
    width: '100%',
    justifyContent: 'flex-end',
  },
  barShape: {
    width: '100%',
    borderRadius: radii.sm,
  },
  barPeak: {
    backgroundColor: '#76F3BE',
  },
  barFilled: {
    backgroundColor: 'rgba(110, 231, 183, 0.34)',
  },
  barEmpty: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 2,
  },
  barLabel: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.74)',
    marginTop: 7,
  },
  barLabelSelected: {
    fontFamily: fonts.bold,
    color: '#76F3BE',
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  metricCell: {
    flex: 1,
  },
  metricCellMiddle: {
    paddingHorizontal: spacing.md,
  },
  metricCellEnd: {
    paddingLeft: spacing.md,
  },
  metricDivider: {
    width: 1,
    height: 34,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  metricLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  metricValue: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.textInverse,
    marginTop: 3,
  },
  metricProfitValue: {
    color: '#76F3BE',
  },
  paymentsCard: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    marginBottom: spacing.xl,
  },
  paymentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16.5,
    color: colors.text,
  },
  billsCountText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  stackedBarTrack: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.borderLight,
    overflow: 'hidden',
    flexDirection: 'row',
    marginBottom: spacing.lg,
  },
  stackedBarCollected: {
    backgroundColor: colors.primary,
  },
  stackedBarDue: {
    backgroundColor: '#FDE68A',
  },
  stackedBarEmpty: {
    flex: 1,
    backgroundColor: colors.border,
  },
  paymentsSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  collectedCol: {
    flex: 1,
    paddingVertical: spacing.xs,
  },
  statusLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  dotCollected: {
    backgroundColor: colors.primary,
  },
  dotDue: {
    backgroundColor: colors.warning,
  },
  statusLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  collectedAmount: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.primary,
    lineHeight: 27,
  },
  statusBillSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  dueCard: {
    flex: 1.05,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF7EA',
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.md,
  },
  dueCardContent: {
    flex: 1,
  },
  dueAmount: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.text,
    lineHeight: 27,
  },
  topProductsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.primary,
  },
  productRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: spacing.md + 2,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    marginBottom: spacing.sm + 2,
  },
  rankBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  rankText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primary,
  },
  productInfoCol: {
    flex: 1,
  },
  productTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: spacing.sm,
  },
  productName: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text,
  },
  productRevenue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  productBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  productBarTrack: {
    flex: 1,
    height: 5,
    borderRadius: radii.full,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  productBarFill: {
    height: '100%',
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  productUnits: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    minWidth: 44,
    textAlign: 'right',
  },
  emptyProductsCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5EFEA',
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyProductsTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text,
  },
  emptyProductsSub: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
});

