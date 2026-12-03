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
} from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';
import { X, Zap, ZapOff, Keyboard, Camera as CameraIcon } from 'lucide-react-native';
import { colors, spacing, radii, typography } from '../theme';
import { Button } from '../components/common';
import { useTranslation } from '../i18n';
import { sanitizeBarcode } from '../utils/barcode';

export const ScannerModal = ({
  visible,
  onClose,
  onBarcodeScanned,
  title,
}) => {
  const { t } = useTranslation();
  const [hasPermission, setHasPermission] = useState(false);
  const [torchMode, setTorchMode] = useState('off');
  const [zoom, setZoom] = useState(1.0);
  const [manualMode, setManualMode] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const lastScannedTime = useRef(0);
  const lastScannedCode = useRef('');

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
        setHasPermission(granted === PermissionsAndroid.RESULTS.GRANTED);
      } catch (err) {
        console.warn('Camera permission check error:', err);
        setHasPermission(false);
      }
    } else {
      setHasPermission(true);
    }
  }, [t]);

  useEffect(() => {
    if (visible) {
      lastScannedTime.current = 0;
      lastScannedCode.current = '';
      setManualMode(false);
      setZoom(1.0);
      checkCameraPermission();
    }
  }, [visible, checkCameraPermission]);

  const handleBarcodeRead = event => {
    const rawCode = event?.nativeEvent ? event.nativeEvent.codeStringValue : event?.codeStringValue;
    const trimmedCode = sanitizeBarcode(rawCode);
    if (!trimmedCode) return;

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
      onBarcodeScanned(trimmedCode);
    }
  };

  const handleManualSubmit = () => {
    const code = sanitizeBarcode(manualBarcode);
    if (!code) return;
    setManualBarcode('');
    setManualMode(false);
    if (onBarcodeScanned) {
      onBarcodeScanned(code);
    }
  };

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      {/* Top Header Controls */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.iconButton} onPress={onClose}>
          <X size={24} color="#FFFFFF" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>{title || t('scanner.defaultTitle')}</Text>

        <View style={styles.topRightActions}>
          {!manualMode && (
            <TouchableOpacity
              style={[styles.iconButton, zoom > 1.0 && styles.iconButtonActive]}
              onPress={() => setZoom(prev => (prev > 1.0 ? 1.0 : 2.0))}
            >
              <Text style={[styles.zoomText, zoom > 1.0 && styles.zoomTextActive]}>
                {zoom > 1.0 ? '2x' : '1x'}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.iconButton, torchMode === 'on' && styles.iconButtonActive, { marginLeft: spacing.sm }]}
            onPress={() => setTorchMode(prev => (prev === 'on' ? 'off' : 'on'))}
          >
            {torchMode === 'on' ? <Zap size={22} color={colors.primary} /> : <ZapOff size={22} color="#FFFFFF" />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.iconButton, manualMode && styles.iconButtonActive, { marginLeft: spacing.sm }]}
            onPress={() => setManualMode(!manualMode)}
          >
            {manualMode ? <CameraIcon size={22} color={colors.primary} /> : <Keyboard size={22} color="#FFFFFF" />}
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Scanner View or Manual Input */}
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
          />
        </View>
      ) : !hasPermission ? (
        <View style={styles.permissionContainer}>
          <CameraIcon size={54} color="#9CA3AF" />
          <Text style={styles.permissionTitle}>{t('scanner.cameraAccessTitle')}</Text>
          <Text style={styles.permissionDesc}>{t('scanner.cameraAccessDesc')}</Text>
          <Button
            title={t('scanner.grantCamera')}
            onPress={checkCameraPermission}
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
        <View style={styles.cameraWrapper}>
          <Camera
            style={StyleSheet.absoluteFill}
            cameraType={CameraType.Back}
            scanBarcode={true}
            scanThrottleDelay={400}
            focusMode="on"
            zoom={zoom}
            onReadCode={handleBarcodeRead}
            torchMode={torchMode}
          />

          {/* Viewfinder Overlay Frame */}
          <View style={styles.viewfinderOverlay}>
            <View style={styles.unfocusedContainer} />
            <View style={styles.middleRow}>
              <View style={styles.unfocusedContainer} />
              <View style={styles.scannerBox}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
                <View style={styles.scanLaser} />
              </View>
              <View style={styles.unfocusedContainer} />
            </View>
            <View style={styles.unfocusedContainer}>
              <Text style={styles.instructionText}>{t('scanner.alignInstruction')}</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0F172A',
    zIndex: 9999,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    paddingBottom: spacing.md,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    zIndex: 10,
  },
  headerTitle: {
    ...typography.bodyBold,
    color: '#FFFFFF',
    fontSize: 16,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonActive: {
    backgroundColor: '#FFFFFF',
  },
  zoomText: {
    ...typography.captionBold,
    color: '#FFFFFF',
    fontSize: 13,
  },
  zoomTextActive: {
    color: colors.primary,
  },
  cameraWrapper: {
    flex: 1,
    position: 'relative',
  },
  viewfinderOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'column',
  },
  unfocusedContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  middleRow: {
    flexDirection: 'row',
    height: 240,
  },
  scannerBox: {
    width: 280,
    height: 240,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: colors.primary,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: radii.sm,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: radii.sm,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: radii.sm,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: radii.sm,
  },
  scanLaser: {
    width: '90%',
    height: 2,
    backgroundColor: colors.primary,
    opacity: 0.8,
  },
  instructionText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontSize: 13,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  manualContainer: {
    flex: 1,
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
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
  permissionContainer: {
    flex: 1,
    backgroundColor: colors.surface,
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
