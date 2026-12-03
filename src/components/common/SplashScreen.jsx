import React, { useEffect, useRef, useCallback } from 'react';
import {
  View,
  Image,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  UIManager,
  requireNativeComponent,
} from 'react-native';

const NATIVE_VIEW_NAME = 'LottieSplashView';
const hasNativeLottieSplash =
  Platform.OS === 'android' && Boolean(UIManager.getViewManagerConfig(NATIVE_VIEW_NAME));

const NativeLottieSplashView = hasNativeLottieSplash
  ? requireNativeComponent(NATIVE_VIEW_NAME)
  : null;

const FallbackSplashContent = ({ onFinish }) => {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.75)).current;
  const spinValue = useRef(new Animated.Value(0)).current;

  const splashData = require('../../assets/munimji_splash.json');
  const logoUri = splashData?.assets?.[0]?.p;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(logoScale, {
          toValue: 1.05,
          duration: 500,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 280,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const spinLoop = Animated.loop(
      Animated.timing(spinValue, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    spinLoop.start();

    const timer = setTimeout(() => {
      onFinish?.();
    }, 2400);

    return () => {
      clearTimeout(timer);
      spinLoop.stop();
    };
  }, [logoOpacity, logoScale, spinValue, onFinish]);

  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.fallbackContainer}>
      <Animated.View
        style={[
          styles.logoWrapper,
          {
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
          },
        ]}
      >
        {logoUri ? (
          <Image
            source={{ uri: logoUri }}
            style={styles.logoImage}
            resizeMode="contain"
          />
        ) : null}
      </Animated.View>

      <View style={styles.loaderContainer}>
        <View style={styles.loaderTrack}>
          <Animated.View
            style={[
              styles.loaderArc,
              { transform: [{ rotate: spin }] },
            ]}
          />
        </View>
      </View>
    </View>
  );
};

export const SplashScreen = ({ onFinish }) => {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const completedRef = useRef(false);

  const triggerExit = useCallback(() => {
    if (completedRef.current) {
      return;
    }
    completedRef.current = true;

    Animated.timing(containerOpacity, {
      toValue: 0,
      duration: 280,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start(() => {
      onFinish?.();
    });
  }, [containerOpacity, onFinish]);

  useEffect(() => {
    // Safety timer aligned with MunimJi Splash (180 frames @ 60fps = 3000ms)
    const maxWaitTimer = setTimeout(triggerExit, 3400);
    return () => clearTimeout(maxWaitTimer);
  }, [triggerExit]);

  return (
    <Animated.View
      style={[styles.overlay, { opacity: containerOpacity }]}
      pointerEvents="auto"
    >
      {NativeLottieSplashView ? (
        <NativeLottieSplashView
          style={styles.nativeView}
          onAnimationFinish={triggerExit}
        />
      ) : (
        <FallbackSplashContent onFinish={triggerExit} />
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
    zIndex: 9999,
    elevation: 9999,
  },
  nativeView: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  fallbackContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 48,
  },
  logoImage: {
    width: 240,
    height: 240,
  },
  loaderContainer: {
    position: 'absolute',
    bottom: '22%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderTrack: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 4,
    borderColor: '#D9F3E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderArc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 4,
    borderColor: 'transparent',
    borderTopColor: '#0B9A5B',
    borderRightColor: '#0B9A5B',
  },
});
