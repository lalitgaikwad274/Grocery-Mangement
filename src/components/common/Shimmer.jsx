import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, radii, shadows, spacing } from '../../theme';

const ShimmerSyncContext = createContext(null);

export const ShimmerGroup = ({ children }) => {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);

  return (
    <ShimmerSyncContext.Provider value={progress}>
      {children}
    </ShimmerSyncContext.Provider>
  );
};

export const ShimmerBox = ({
  width = '100%',
  height = 16,
  borderRadius = radii.sm,
  style,
}) => {
  const syncedProgress = useContext(ShimmerSyncContext);
  const localProgress = useRef(new Animated.Value(0)).current;
  const [boxWidth, setBoxWidth] = useState(240);

  useEffect(() => {
    if (syncedProgress) {
      return undefined;
    }
    localProgress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(localProgress, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [syncedProgress, localProgress]);

  const activeProgress = syncedProgress || localProgress;
  const sweepWidth = Math.max(80, boxWidth * 0.65);
  const translateX = activeProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-sweepWidth, boxWidth + sweepWidth],
  });

  return (
    <View
      onLayout={e => {
        const measured = e.nativeEvent.layout.width;
        if (measured > 0 && Math.abs(measured - boxWidth) > 2) {
          setBoxWidth(measured);
        }
      }}
      style={[
        styles.shimmerBase,
        {
          width,
          height,
          borderRadius,
        },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.shimmerSweep,
          {
            width: sweepWidth,
            transform: [{ translateX }],
          },
        ]}
      >
        <View style={styles.shimmerCore} />
      </Animated.View>
    </View>
  );
};

export const ProductListShimmer = ({ count = 5 }) => (
  <ShimmerGroup>
    <View style={styles.listContainer}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={[styles.card, shadows.card]}>
          <View style={styles.rowStart}>
            <ShimmerBox width={48} height={48} borderRadius={radii.sm} style={styles.mrMd} />
            <View style={styles.flex1}>
              <ShimmerBox width="72%" height={16} borderRadius={6} />
              <View style={[styles.rowAlign, styles.mtSm]}>
                <ShimmerBox width={68} height={20} borderRadius={radii.full} style={styles.mrSm} />
                <ShimmerBox width={96} height={12} borderRadius={6} />
              </View>
            </View>
            <View style={styles.rowAlign}>
              <ShimmerBox width={34} height={34} borderRadius={radii.sm} style={styles.mlXs} />
              <ShimmerBox width={34} height={34} borderRadius={radii.sm} style={styles.mlXs} />
            </View>
          </View>

          <View style={[styles.cardFooter, styles.rowBetween]}>
            <View style={styles.rowAlign}>
              <ShimmerBox width={76} height={20} borderRadius={6} style={styles.mrSm} />
              <ShimmerBox width={44} height={13} borderRadius={6} />
            </View>
            <ShimmerBox width={88} height={24} borderRadius={radii.full} />
          </View>
        </View>
      ))}
    </View>
  </ShimmerGroup>
);

export const HistoryListShimmer = ({ count = 5 }) => (
  <ShimmerGroup>
    <View style={styles.listContainer}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={[styles.card, shadows.card]}>
          <View style={styles.rowBetween}>
            <View style={[styles.rowAlign, styles.flex1]}>
              <ShimmerBox width={42} height={42} borderRadius={21} style={styles.mrMd} />
              <View style={styles.flex1}>
                <ShimmerBox width="52%" height={16} borderRadius={6} />
                <ShimmerBox width="74%" height={12} borderRadius={6} style={styles.mtXs} />
              </View>
            </View>
            <View style={styles.alignEnd}>
              <ShimmerBox width={72} height={18} borderRadius={6} />
              <ShimmerBox width={54} height={20} borderRadius={radii.full} style={styles.mtXs} />
            </View>
          </View>
        </View>
      ))}
    </View>
  </ShimmerGroup>
);

export const HomeDashboardShimmer = () => (
  <ShimmerGroup>
    <View style={styles.homeWrap}>
      {/* Hero Sale Card Skeleton */}
      <View style={[styles.heroCard, shadows.card]}>
        <View style={styles.rowBetween}>
          <ShimmerBox width={104} height={24} borderRadius={radii.full} />
          <ShimmerBox width={76} height={24} borderRadius={radii.full} />
        </View>
        <ShimmerBox width="58%" height={36} borderRadius={10} style={styles.mtMd} />
        <View style={styles.divider} />
        <View style={styles.rowBetween}>
          <View style={styles.rowAlign}>
            <ShimmerBox width={82} height={18} borderRadius={6} style={styles.mrMd} />
            <ShimmerBox width={82} height={18} borderRadius={6} />
          </View>
          <ShimmerBox width={64} height={24} borderRadius={radii.full} />
        </View>
      </View>

      {/* Action Buttons Skeleton */}
      <View style={[styles.rowBetween, styles.mtMd, styles.mbLg]}>
        <ShimmerBox width="48%" height={52} borderRadius={radii.lg} />
        <ShimmerBox width="48%" height={52} borderRadius={radii.lg} />
      </View>

      {/* Recent Transactions Header */}
      <View style={[styles.rowBetween, styles.mbMd]}>
        <ShimmerBox width={150} height={18} borderRadius={6} />
        <ShimmerBox width={62} height={16} borderRadius={6} />
      </View>

      {/* Recent Bills Skeleton Cards */}
      {[0, 1, 2].map(idx => (
        <View key={idx} style={[styles.card, shadows.card]}>
          <View style={styles.rowBetween}>
            <View style={[styles.rowAlign, styles.flex1]}>
              <ShimmerBox width={46} height={42} borderRadius={radii.md} style={styles.mrMd} />
              <View style={styles.flex1}>
                <ShimmerBox width="58%" height={15} borderRadius={6} />
                <ShimmerBox width="70%" height={12} borderRadius={6} style={styles.mtXs} />
              </View>
            </View>
            <View style={styles.alignEnd}>
              <ShimmerBox width={68} height={16} borderRadius={6} />
              <ShimmerBox width={46} height={18} borderRadius={radii.full} style={styles.mtXs} />
            </View>
          </View>
        </View>
      ))}
    </View>
  </ShimmerGroup>
);

export const BillDetailsShimmer = () => (
  <ShimmerGroup>
    <View style={styles.listContainer}>
      <View style={[styles.rowBetween, styles.mbMd]}>
        <ShimmerBox width={90} height={26} borderRadius={radii.full} />
        <ShimmerBox width={84} height={26} borderRadius={radii.full} />
      </View>

      <View style={[styles.card, shadows.card]}>
        <ShimmerBox width="45%" height={14} borderRadius={6} />
        <ShimmerBox width="70%" height={20} borderRadius={6} style={styles.mtSm} />
        <ShimmerBox width="55%" height={13} borderRadius={6} style={styles.mtXs} />
      </View>

      <View style={[styles.card, shadows.card]}>
        <ShimmerBox width="40%" height={16} borderRadius={6} style={styles.mbMd} />
        {[0, 1, 2].map(idx => (
          <View key={idx} style={[styles.rowBetween, styles.mbSm]}>
            <View style={styles.flex1}>
              <ShimmerBox width="65%" height={15} borderRadius={6} />
              <ShimmerBox width="40%" height={12} borderRadius={6} style={styles.mtXs} />
            </View>
            <ShimmerBox width={64} height={16} borderRadius={6} />
          </View>
        ))}
      </View>

      <View style={[styles.card, shadows.card]}>
        <View style={[styles.rowBetween, styles.mbSm]}>
          <ShimmerBox width={80} height={14} borderRadius={6} />
          <ShimmerBox width={70} height={14} borderRadius={6} />
        </View>
        <View style={[styles.rowBetween, styles.mbSm]}>
          <ShimmerBox width={92} height={14} borderRadius={6} />
          <ShimmerBox width={60} height={14} borderRadius={6} />
        </View>
        <View style={styles.divider} />
        <View style={styles.rowBetween}>
          <ShimmerBox width={110} height={18} borderRadius={6} />
          <ShimmerBox width={96} height={24} borderRadius={8} />
        </View>
      </View>
    </View>
  </ShimmerGroup>
);

export const FormDetailsShimmer = () => (
  <ShimmerGroup>
    <View style={styles.listContainer}>
      <View style={[styles.card, shadows.card]}>
        <ShimmerBox width={140} height={18} borderRadius={6} style={styles.mbMd} />
        <ShimmerBox width="100%" height={92} borderRadius={radii.md} style={styles.mbMd} />
        <ShimmerBox width="100%" height={48} borderRadius={radii.md} style={styles.mbMd} />
        <ShimmerBox width="100%" height={48} borderRadius={radii.md} style={styles.mbMd} />
        <ShimmerBox width="100%" height={48} borderRadius={radii.md} />
      </View>

      <View style={[styles.card, shadows.card]}>
        <ShimmerBox width={160} height={18} borderRadius={6} style={styles.mbMd} />
        <View style={[styles.rowBetween, styles.mbMd]}>
          <ShimmerBox width="48%" height={48} borderRadius={radii.md} />
          <ShimmerBox width="48%" height={48} borderRadius={radii.md} />
        </View>
        <View style={styles.rowBetween}>
          <ShimmerBox width="48%" height={48} borderRadius={radii.md} />
          <ShimmerBox width="48%" height={48} borderRadius={radii.md} />
        </View>
      </View>
    </View>
  </ShimmerGroup>
);

const styles = StyleSheet.create({
  shimmerBase: {
    backgroundColor: '#DCEFE5',
    overflow: 'hidden',
  },
  shimmerSweep: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
  },
  shimmerCore: {
    width: '48%',
    height: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  listContainer: {
    padding: spacing.lg,
  },
  homeWrap: {
    paddingTop: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    padding: spacing.md,
    marginBottom: spacing.sm + 2,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    padding: spacing.lg,
  },
  cardFooter: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderLight,
    marginVertical: spacing.md,
  },
  rowStart: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  rowAlign: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  flex1: {
    flex: 1,
  },
  mrSm: {
    marginRight: spacing.sm,
  },
  mrMd: {
    marginRight: spacing.md,
  },
  mlXs: {
    marginLeft: spacing.xs,
  },
  mtXs: {
    marginTop: spacing.xs + 2,
  },
  mtSm: {
    marginTop: spacing.sm,
  },
  mtMd: {
    marginTop: spacing.md,
  },
  mbSm: {
    marginBottom: spacing.sm,
  },
  mbMd: {
    marginBottom: spacing.md,
  },
  mbLg: {
    marginBottom: spacing.lg,
  },
});

