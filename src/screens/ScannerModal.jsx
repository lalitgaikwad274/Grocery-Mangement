import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  PermissionsAndroid,
  Vibration,
  TextInput,
  Animated,
  StatusBar,
  BackHandler,
  Linking,
} from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';
import {
  X,
  Zap,
  ZapOff,
  Keyboard,
  Search,
  ArrowRight,
  Camera as CameraIcon,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, fonts } from '../theme';
import { Button } from '../components/common';
import { useTranslation } from '../i18n';
import { sanitizeBarcode } from '../utils/barcode';

const ZOOM_LEVELS = [1.0, 2.0, 3.0];

export const ScannerModal = ({
  visible,
  onClose,
  onBarcodeScanned,
  title,
  onSearchCatalog = null,
  billItemCount = 0,
  billTotalAmount = 0,
  lastAddedName = '',
  onViewBill = null,
}) => {
  const { t } = useTranslation();
  const [hasPermission, setHasPermission] = useState(false);
  const [neverAskAgain, setNeverAskAgain] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchMode, setTorchMode] = useState('off');
  const [zoom, setZoom] = useState(1.0);
  const [manualMode, setManualMode] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const lastScannedTime = useRef(0);
  const lastScannedCode = useRef('');
  const processingRef = useRef(false);
  const isMountedRef = useRef(true);
  const laserAnim = useRef(new Animated.Value(0)).current;

  const isBillingScanner = Boolean(onSearchCatalog || onViewBill);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const checkCameraPermission = useCallback(async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
          {
            title: t('scanner.permTitle'),
            message: t('scanner.permMessage'),
            buttonPositive: t('scanner.allow'),
            buttonNegative: t('common.cancel'),
          }
        );
        if (!isMountedRef.current) {
          return;
        }
        setHasPermission(granted === PermissionsAndroid.RESULTS.GRANTED);
        setNeverAskAgain(granted === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
      } catch (err) {
        console.warn('Camera permission check error:', err);
        if (isMountedRef.current) {
          setHasPermission(false);
        }
      }
    } else if (isMountedRef.current) {
      setHasPermission(true);
      setNeverAskAgain(false);
    }
  }, [t]);

  const handlePermissionAction = () => {
    if (neverAskAgain) {
      Linking.openSettings().catch(() => {});
    } else {
      checkCameraPermission();
    }
  };

  useEffect(() => {
    if (visible) {
      lastScannedTime.current = 0;
      lastScannedCode.current = '';
      processingRef.current = false;
      setManualMode(false);
      setManualBarcode('');
      setCameraError('');
      setTorchMode('off');
      setZoom(1.0);
      checkCameraPermission();
    } else {
      setManualBarcode('');
    }
  }, [visible, checkCameraPermission]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    return () => {
      StatusBar.setBarStyle('dark-content');
      if (Platform.OS === 'android') {
        StatusBar.setBackgroundColor(colors.background);
      }
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') {
      return undefined;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (manualMode) {
        setManualMode(false);
        return true;
      }
      if (onClose) {
        onClose();
      }
      return true;
    });
    return () => subscription.remove();
  }, [visible, manualMode, onClose]);

  useEffect(() => {
    if (!visible || manualMode || !hasPermission) {
      return undefined;
    }

    laserAnim.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(laserAnim, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.timing(laserAnim, {
          toValue: 0,
          duration: 1800,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, manualMode, hasPermission, laserAnim]);

  const handleBarcodeRead = async event => {
    const rawCode = event?.nativeEvent ? event.nativeEvent.codeStringValue : event?.codeStringValue;
    const trimmedCode = sanitizeBarcode(rawCode);
    if (!trimmedCode || processingRef.current) return;

    const now = Date.now();

    // Duplicate scan protection / debounce (1.2 seconds)
    if (trimmedCode === lastScannedCode.current && now - lastScannedTime.current < 1200) {
      return;
    }

    lastScannedTime.current = now;
    lastScannedCode.current = trimmedCode;

    // Haptic feedback
    try {
      Vibration.vibrate(80);
    } catch (_) {}

    if (onBarcodeScanned) {
      processingRef.current = true;
      try {
        await onBarcodeScanned(trimmedCode);
      } finally {
        processingRef.current = false;
      }
    }
  };

  const handleManualSubmit = async () => {
    const code = sanitizeBarcode(manualBarcode);
    if (!code || processingRef.current) return;
    setManualBarcode('');
    setManualMode(false);
    if (onBarcodeScanned) {
      processingRef.current = true;
      try {
        await onBarcodeScanned(code);
      } finally {
        processingRef.current = false;
      }
    }
  };

  if (!visible) return null;

  const laserTranslateY = laserAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [28, 200],
  });

  return (
    <View style={styles.overlay}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#090F0C"
        translucent={false}
      />
      {/* Camera Background */}
      {!manualMode && hasPermission && !cameraError ? (
        <Camera
          style={StyleSheet.absoluteFill}
          cameraType={CameraType.Back}
          scanBarcode={true}
          scanThrottleDelay={400}
          focusMode="on"
          zoom={zoom}
          onReadCode={handleBarcodeRead}
          onError={e =>
            setCameraError(
              e?.nativeEvent?.errorMessage || t('scanner.cameraAccessDesc')
            )
          }
          torchMode={torchMode}
        />
      ) : null}

      {/* Top Overlay Header */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.circleActionBtn}
          onPress={onClose}
          activeOpacity={0.8}
        >
          <X size={20} color="#FFFFFF" />
        </TouchableOpacity>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {title || t('scanner.scanProductTitle')}
        </Text>

        {!manualMode && hasPermission ? (
          <TouchableOpacity
            style={[
              styles.circleActionBtn,
              torchMode === 'on' && styles.circleActionBtnActive,
            ]}
            onPress={() => setTorchMode(prev => (prev === 'on' ? 'off' : 'on'))}
            activeOpacity={0.8}
          >
            {torchMode === 'on' ? (
              <Zap size={20} color={colors.primary} />
            ) : (
              <ZapOff size={20} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        ) : (
          <View style={styles.topBarSpacer} />
        )}
      </View>

      {/* Main Content */}
      {manualMode ? (
        <View style={styles.manualContainer}>
          <Text style={styles.manualTitle}>{t('scanner.manualTitle')}</Text>
          <Text style={styles.manualSubtitle}>{t('scanner.manualSubtitle')}</Text>

          <View style={styles.manualInputRow}>
            <TextInput
              style={styles.manualInput}
              value={manualBarcode}
              onChangeText={setManualBarcode}
              placeholder={t('scanner.manualPlaceholder')}
              placeholderTextColor="#9CA3AF"
              keyboardType="default"
              autoCapitalize="none"
              autoFocus
              onSubmitEditing={handleManualSubmit}
            />
          </View>

          <Button
            title={t('scanner.searchAddBarcode')}
            onPress={handleManualSubmit}
            variant="primary"
            size="lg"
            disabled={!manualBarcode.trim()}
            style={styles.manualSubmitBtn}
          />

          <Button
            title={t('scanner.backToScanner')}
            onPress={() => setManualMode(false)}
            variant="outline"
            size="md"
          />
        </View>
      ) : !hasPermission ? (
        <View style={styles.permissionContainer}>
          <CameraIcon size={54} color="#9CA3AF" />
          <Text style={styles.permissionTitle}>{t('scanner.cameraAccessTitle')}</Text>
          <Text style={styles.permissionDesc}>{t('scanner.cameraAccessDesc')}</Text>
          <Button
            title={neverAskAgain ? 'Open Settings' : t('scanner.grantCamera')}
            onPress={handlePermissionAction}
            variant="primary"
            style={{ marginBottom: spacing.md }}
          />
          <Button
            title={t('scanner.enterManually')}
            onPress={() => setManualMode(true)}
            variant="secondary"
          />
        </View>
      ) : cameraError ? (
        <View style={styles.permissionContainer}>
          <CameraIcon size={54} color="#9CA3AF" />
          <Text style={styles.permissionTitle}>{t('scanner.cameraAccessTitle')}</Text>
          <Text style={styles.permissionDesc}>{cameraError}</Text>
          <Button
            title="Retry Camera"
            onPress={() => setCameraError('')}
            variant="primary"
            style={{ marginBottom: spacing.md }}
          />
          <Button
            title={t('scanner.enterManually')}
            onPress={() => setManualMode(true)}
            variant="secondary"
          />
        </View>
      ) : (
        <View style={styles.scannerBody}>
          {/* Dimmed Viewfinder Surround + Frame */}
          <View style={styles.viewfinderArea}>
            <View style={styles.topDimMask} />

            <View style={styles.middleRow}>
              <View style={styles.sideDimMask} />
              <View style={styles.scannerBox}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
                <Animated.View
                  style={[
                    styles.scanLaser,
                    { transform: [{ translateY: laserTranslateY }] },
                  ]}
                />
              </View>
              <View style={styles.sideDimMask} />
            </View>

            <View style={styles.bottomDimMask}>
              {/* 1x / 2x / 3x Zoom Selector */}
              <View style={styles.zoomPill}>
                {ZOOM_LEVELS.map(level => {
                  const isActive = zoom === level;
                  return (
                    <TouchableOpacity
                      key={level}
                      style={[styles.zoomOption, isActive && styles.zoomOptionActive]}
                      onPress={() => setZoom(level)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.zoomOptionText,
                          isActive && styles.zoomOptionTextActive,
                        ]}
                      >
                        {`${level}x`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Bottom Sheet Card */}
          <View style={styles.bottomSheet}>
            <Text style={styles.sheetTitle}>{t('scanner.alignTitle')}</Text>
            <Text style={styles.sheetSubtitle}>
              {isBillingScanner
                ? t('scanner.alignSubtitle')
                : t('scanner.alignLookupSubtitle')}
            </Text>

            <View style={styles.sheetActionRow}>
              <TouchableOpacity
                style={styles.sheetOutlineBtn}
                onPress={() => setManualMode(true)}
                activeOpacity={0.8}
              >
                <Keyboard size={17} color={colors.text} />
                <Text style={styles.sheetOutlineBtnText} numberOfLines={1}>
                  {t('scanner.enterCode')}
                </Text>
              </TouchableOpacity>

              {onSearchCatalog ? (
                <TouchableOpacity
                  style={[styles.sheetOutlineBtn, styles.sheetOutlineBtnRight]}
                  onPress={onSearchCatalog}
                  activeOpacity={0.8}
                >
                  <Search size={17} color={colors.text} />
                  <Text style={styles.sheetOutlineBtnText} numberOfLines={1}>
                    {t('scanner.searchCatalog')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {billItemCount > 0 ? (
              <View style={styles.billSummaryBanner}>
                <View style={styles.billSummaryInfo}>
                  <Text style={styles.billSummaryMain} numberOfLines={1}>
                    {`${billItemCount} ${
                      billItemCount === 1 ? t('common.item') : t('common.items')
                    } · ₹${Number(billTotalAmount || 0).toFixed(2)}`}
                  </Text>
                  {lastAddedName ? (
                    <Text style={styles.billSummaryLast} numberOfLines={1}>
                      {t('scanner.lastAdded', { name: lastAddedName })}
                    </Text>
                  ) : null}
                </View>

                <TouchableOpacity
                  style={styles.viewBillBtn}
                  onPress={onViewBill || onClose}
                  activeOpacity={0.85}
                >
                  <Text style={styles.viewBillBtnText}>{t('scanner.viewBill')}</Text>
                  <ArrowRight size={15} color={colors.textInverse} />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#090F0C',
    zIndex: 9999,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(9, 15, 12, 0.72)',
    zIndex: 20,
  },
  circleActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActionBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  topBarSpacer: {
    width: 42,
    height: 42,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    fontSize: 17,
    textAlign: 'center',
    flex: 1,
    marginHorizontal: spacing.sm,
  },
  scannerBody: {
    flex: 1,
    justifyContent: 'space-between',
  },
  viewfinderArea: {
    flex: 1,
  },
  topDimMask: {
    flex: 1,
    backgroundColor: 'rgba(9, 15, 12, 0.72)',
  },
  middleRow: {
    flexDirection: 'row',
    height: 232,
  },
  sideDimMask: {
    flex: 1,
    backgroundColor: 'rgba(9, 15, 12, 0.72)',
  },
  scannerBox: {
    width: 232,
    height: 232,
    position: 'relative',
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderColor: '#34D399',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 16,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 16,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 16,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 16,
  },
  scanLaser: {
    width: '86%',
    height: 3,
    borderRadius: 2,
    backgroundColor: '#34D399',
    shadowColor: '#34D399',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 4,
  },
  bottomDimMask: {
    flex: 1.15,
    backgroundColor: 'rgba(9, 15, 12, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: spacing.sm,
  },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: radii.full,
    padding: 4,
  },
  zoomOption: {
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  zoomOptionActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  zoomOptionText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  zoomOptionTextActive: {
    color: '#0F172A',
    fontFamily: fonts.bold,
  },
  bottomSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  sheetTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
    lineHeight: 24,
  },
  sheetSubtitle: {
    ...typography.body,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.md + 2,
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sheetOutlineBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDE7E2',
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  sheetOutlineBtnRight: {
    marginLeft: spacing.sm + 2,
  },
  sheetOutlineBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text,
    marginLeft: 7,
  },
  billSummaryBanner: {
    marginTop: spacing.md,
    backgroundColor: colors.primarySubtle,
    borderRadius: 18,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  billSummaryInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  billSummaryMain: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  billSummaryLast: {
    ...typography.caption,
    fontSize: 12.5,
    color: colors.textSecondary,
    marginTop: 2,
  },
  viewBillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 14,
    height: 40,
    paddingHorizontal: spacing.md + 2,
  },
  viewBillBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.textInverse,
    marginRight: 5,
  },
  manualContainer: {
    flex: 1,
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    justifyContent: 'center',
  },
  manualTitle: {
    ...typography.h2,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  manualSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  manualInputRow: {
    marginBottom: spacing.xl,
  },
  manualInput: {
    ...typography.h2,
    fontSize: 22,
    color: colors.text,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    textAlign: 'center',
    backgroundColor: '#FFFFFF',
  },
  manualSubmitBtn: {
    marginBottom: spacing.md,
  },
  permissionContainer: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    ...typography.h3,
    color: colors.text,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  permissionDesc: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
});
