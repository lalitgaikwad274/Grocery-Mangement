import React, { useEffect, useRef, useCallback } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import LottieView from 'lottie-react-native';

const splashMascotAnimation = require('../../assets/splash-fullscreen.json');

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
    // Safety timer aligned with splash-mascot.json (140 frames @ 30fps = 4667ms)
    const maxWaitTimer = setTimeout(triggerExit, 5000);
    return () => clearTimeout(maxWaitTimer);
  }, [triggerExit]);

  return (
    <Animated.View
      style={[styles.overlay, { opacity: containerOpacity }]}
      pointerEvents="auto"
    >
      <LottieView
        source={splashMascotAnimation}
        autoPlay
        loop={false}
        resizeMode="contain"
        style={styles.lottieView}
        onAnimationFinish={triggerExit}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
    zIndex: 9999,
    elevation: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lottieView: {
    width: '100%',
    height: '100%',
  },
});
