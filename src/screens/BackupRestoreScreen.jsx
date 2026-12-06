import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import DocumentPicker, { types } from 'react-native-document-picker';
import {
  HardDriveDownload,
  UploadCloud,
  FileSpreadsheet,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Package,
  TrendingUp,
  Boxes,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows } from '../theme';
import { Card, Button, Modal, Badge } from '../components/common';
import { excelService } from '../services/excelService';
import { settingsService } from '../services/settingsService';
import { useTranslation } from '../i18n';

export const BackupRestoreScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const [backupInfo, setBackupInfo] = useState({ date: null, filename: null, status: null });
  const [loadingAction, setLoadingAction] = useState(''); // 'export_full', 'export_products', etc.

  // Import / Preview Modal State
  const [previewModalVisible, setPreviewModalVisible] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [selectedFilePath, setSelectedFilePath] = useState('');
  const [duplicateHandling, setDuplicateHandling] = useState('skip'); // 'skip' | 'update' | 'new'
  const [importSummaryModal, setImportSummaryModalVisible] = useState(false);
  const [importResults, setImportResults] = useState(null);

  // Restore Modal State
  const [restoreConfirmModal, setRestoreConfirmModal] = useState(false);

  useEffect(() => {
    loadBackupInfo();
  }, []);

  const loadBackupInfo = async () => {
    try {
      const info = await settingsService.getLastBackupInfo();
      setBackupInfo(
        info && typeof info === 'object'
          ? info
          : { date: null, filename: null, status: null }
      );
    } catch (err) {
      console.warn('Failed to load backup info:', err);
    }
  };

  // Helper for Exporting and Sharing
  const handleExport = async (type) => {
    if (loadingAction) return;
    try {
      setLoadingAction(type);
      let result;
      let title = 'Export';

      if (type === 'full') {
        title = t('backup.fullBackupTitle');
        result = await excelService.exportFullBackup();
      } else if (type === 'products') {
        title = t('backup.productsExportTitle');
        result = await excelService.exportProductsOnly();
      } else if (type === 'sales') {
        title = t('backup.salesExportTitle');
        result = await excelService.exportSalesReport();
      } else if (type === 'inventory') {
        title = t('backup.inventoryExportTitle');
        result = await excelService.exportInventoryReport();
      }

      await loadBackupInfo();

      // Open native share sheet (User can save to Google Drive, WhatsApp, Files, Email)
      await excelService.shareExcelFile(result.filePath, title);
    } catch (err) {
      if (err.message && !err.message.includes('User did not share')) {
        Alert.alert(t('backup.exportFailedTitle'), err.message || t('backup.exportFailedMsg'));
      }
    } finally {
      setLoadingAction('');
    }
  };

  // Document Picker for Excel Import
  const handlePickExcelFile = async (isForFullRestore = false) => {
    if (loadingAction) return;
    try {
      const res = await DocumentPicker.pick({
        type: [types.xlsx, types.xls, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
        copyTo: 'cachesDirectory',
      });

      const file = Array.isArray(res) ? res[0] : res;
      const rawFilePath = file?.fileCopyUri || file?.uri;
      if (!rawFilePath) {
        Alert.alert(t('backup.pickerErrTitle'), t('backup.pickerErrMsg'));
        return;
      }

      const stripped = rawFilePath.startsWith('file://')
        ? rawFilePath.replace(/^file:\/\//, '')
        : rawFilePath;
      let cleanPath = stripped;
      try {
        cleanPath = decodeURIComponent(stripped);
      } catch (_) {}

      setSelectedFilePath(cleanPath);

      if (isForFullRestore) {
        setLoadingAction('validating_restore');
        await excelService.validateFullBackupWorkbook(cleanPath);
        setRestoreConfirmModal(true);
      } else {
        // Preview Product Import
        setLoadingAction('preview_import');
        const preview = await excelService.previewExcelImport(cleanPath);
        setPreviewData(preview);
        setPreviewModalVisible(true);
      }
    } catch (err) {
      if (!DocumentPicker.isCancel(err)) {
        Alert.alert(t('backup.pickerErrTitle'), err.message || t('backup.pickerErrMsg'));
      }
    } finally {
      setLoadingAction('');
    }
  };

  // Execute Product Import
  const handleExecuteImport = async () => {
    if (!previewData) return;
    try {
      setLoadingAction('executing_import');
      const results = await excelService.executeProductImport({
        validRows: previewData.validRows,
        duplicateRows: previewData.duplicateBarcodeRows,
        duplicateHandling,
      });

      setPreviewModalVisible(false);
      setImportResults(results);
      setImportSummaryModalVisible(true);
    } catch (err) {
      Alert.alert(t('backup.importFailedTitle'), err.message || t('backup.importFailedMsg'));
    } finally {
      setLoadingAction('');
    }
  };

  // Execute Full Restore
  const handleExecuteRestore = async () => {
    if (!selectedFilePath) return;
    try {
      setLoadingAction('executing_restore');
      setRestoreConfirmModal(false);

      const res = await excelService.restoreFullBackup(selectedFilePath);

      Alert.alert(
        t('backup.restoreCompleteTitle'),
        t('backup.restoreCompleteMsg', {
          productsCount: res.productsCount,
          billsCount: res.billsCount,
          safetyBackupFilename: res.safetyBackupFilename,
        }),
        [{ text: t('common.ok'), onPress: () => navigation.goBack() }]
      );
    } catch (err) {
      Alert.alert(t('backup.restoreFailedTitle'), err.message || t('backup.restoreFailedMsg'));
    } finally {
      setLoadingAction('');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Offline Storage Notice Banner */}
      <Card style={styles.warningCard}>
        <View style={styles.warningIconWrapper}>
          <AlertTriangle size={24} color="#B45309" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.warningTitle}>{t('backup.offlineTitle')}</Text>
          <Text style={styles.warningDesc}>{t('backup.offlineDesc')}</Text>
        </View>
      </Card>

      {/* Last Backup Status Card */}
      <Card style={styles.statusCard}>
        <View style={styles.statusHeaderRow}>
          <ShieldCheck size={22} color={colors.primary} />
          <Text style={styles.statusCardTitle}>{t('backup.statusTitle')}</Text>
        </View>

        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>{t('backup.lastExported')}</Text>
          <Text style={styles.metaValue}>
            {backupInfo?.date
              ? new Date(backupInfo.date).toLocaleString('en-IN')
              : t('backup.neverBackedUp')}
          </Text>
        </View>

        {backupInfo?.filename ? (
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>{t('backup.lastFile')}</Text>
            <Text style={styles.metaValue} numberOfLines={1}>
              {backupInfo.filename}
            </Text>
          </View>
        ) : null}
      </Card>

      {/* Backup Exports Section */}
      <Text style={styles.sectionTitle}>{t('backup.exportSectionTitle')}</Text>

      {/* Export Full Backup Button */}
      <Button
        title={t('backup.exportFullBtn')}
        onPress={() => handleExport('full')}
        variant="primary"
        size="lg"
        icon={<HardDriveDownload size={20} color={colors.textInverse} />}
        loading={loadingAction === 'full'}
        disabled={Boolean(loadingAction)}
        style={styles.actionBtn}
      />
      <Text style={styles.btnHint}>{t('backup.exportFullHint')}</Text>

      <View style={styles.quickExportGrid}>
        <TouchableOpacity
          style={styles.exportSmallCard}
          onPress={() => handleExport('products')}
          disabled={Boolean(loadingAction)}
        >
          <Package size={22} color={colors.primary} />
          <Text style={styles.exportSmallTitle}>{t('backup.productsOnly')}</Text>
          <Text style={styles.exportSmallSub}>{t('backup.exportCatalog')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.exportSmallCard}
          onPress={() => handleExport('sales')}
          disabled={Boolean(loadingAction)}
        >
          <TrendingUp size={22} color={colors.primary} />
          <Text style={styles.exportSmallTitle}>{t('backup.salesReport')}</Text>
          <Text style={styles.exportSmallSub}>{t('backup.invoicesHistory')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.exportSmallCard}
          onPress={() => handleExport('inventory')}
          disabled={Boolean(loadingAction)}
        >
          <Boxes size={22} color={colors.primary} />
          <Text style={styles.exportSmallTitle}>{t('backup.stockReport')}</Text>
          <Text style={styles.exportSmallSub}>{t('backup.inventoryValue')}</Text>
        </TouchableOpacity>
      </View>

      {/* Import & Restore Section */}
      <Text style={[styles.sectionTitle, { marginTop: spacing.xl }]}>
        {t('backup.importRestoreTitle')}
      </Text>

      {/* Import Products from Excel */}
      <Button
        title={t('backup.importProductsBtn')}
        onPress={() => handlePickExcelFile(false)}
        variant="secondary"
        size="lg"
        icon={<UploadCloud size={20} color={colors.primary} />}
        loading={loadingAction === 'preview_import'}
        disabled={Boolean(loadingAction)}
        style={styles.actionBtn}
      />
      <Text style={styles.btnHint}>{t('backup.importProductsHint')}</Text>

      {/* Full Restore Button */}
      <Button
        title={t('backup.restoreFullBtn')}
        onPress={() => handlePickExcelFile(true)}
        variant="outline"
        size="lg"
        loading={loadingAction === 'validating_restore' || loadingAction === 'executing_restore'}
        disabled={Boolean(loadingAction)}
        icon={<RotateCcw size={20} color={colors.danger} />}
        style={[styles.actionBtn, { borderColor: colors.danger }]}
        textStyle={{ color: colors.danger }}
      />
      <Text style={styles.btnHint}>{t('backup.restoreFullHint')}</Text>

      {/* Excel Import Preview Modal */}
      {previewData && (
        <Modal
          visible={previewModalVisible}
          onClose={() => setPreviewModalVisible(false)}
          title={t('backup.previewModalTitle')}
          subtitle={t('backup.previewModalSub', {
            sheetName: previewData.sheetName,
            totalRows: previewData.totalRows,
          })}
          footer={
            <View style={{ flexDirection: 'row' }}>
              <Button
                title={t('common.cancel')}
                onPress={() => setPreviewModalVisible(false)}
                variant="ghost"
                style={{ flex: 1, marginRight: spacing.sm }}
              />
              <Button
                title={t('backup.proceedImport')}
                onPress={handleExecuteImport}
                variant="primary"
                loading={loadingAction === 'executing_import'}
                style={{ flex: 2 }}
              />
            </View>
          }
        >
          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Stats Breakdown */}
            <View style={styles.previewStatsRow}>
              <View style={styles.previewStatCol}>
                <Text style={styles.previewStatValue}>{previewData.validCount}</Text>
                <Text style={styles.previewStatLabel}>{t('backup.validItems')}</Text>
              </View>
              <View style={styles.previewStatCol}>
                <Text style={[styles.previewStatValue, { color: colors.warning }]}>
                  {previewData.duplicateCount}
                </Text>
                <Text style={styles.previewStatLabel}>{t('backup.barcodeMatches')}</Text>
              </View>
              <View style={styles.previewStatCol}>
                <Text style={[styles.previewStatValue, { color: colors.danger }]}>
                  {previewData.invalidCount}
                </Text>
                <Text style={styles.previewStatLabel}>{t('backup.invalidRows')}</Text>
              </View>
            </View>

            {/* Duplicate Barcode Policy Selection */}
            {previewData.duplicateCount > 0 && (
              <View style={styles.policyBox}>
                <Text style={styles.policyTitle}>{t('backup.duplicatePolicyTitle')}</Text>
                <Text style={styles.policySub}>
                  {t('backup.duplicatePolicySub', { count: previewData.duplicateCount })}
                </Text>

                <TouchableOpacity
                  style={[styles.policyOption, duplicateHandling === 'skip' && styles.policyOptionActive]}
                  onPress={() => setDuplicateHandling('skip')}
                >
                  <Text style={[styles.policyOptionText, duplicateHandling === 'skip' && styles.policyOptionTextActive]}>
                    {t('backup.policySkip')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.policyOption, duplicateHandling === 'update' && styles.policyOptionActive]}
                  onPress={() => setDuplicateHandling('update')}
                >
                  <Text style={[styles.policyOptionText, duplicateHandling === 'update' && styles.policyOptionTextActive]}>
                    {t('backup.policyUpdate')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.policyOption, duplicateHandling === 'new' && styles.policyOptionActive]}
                  onPress={() => setDuplicateHandling('new')}
                >
                  <Text style={[styles.policyOptionText, duplicateHandling === 'new' && styles.policyOptionTextActive]}>
                    {t('backup.policyNew')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Sample Valid Rows Preview */}
            <Text style={styles.previewSectionHeader}>{t('backup.sampleRowsHeader')}</Text>
            {previewData.validRows.slice(0, 3).map((r, i) => (
              <View key={i} style={styles.sampleRow}>
                <Text style={styles.sampleName}>{r.name}</Text>
                <Text style={styles.sampleMeta}>
                  {t('backup.sampleRowMeta', {
                    barcodePrefix: r.barcode ? t('backup.barcodeInline', { barcode: r.barcode }) : '',
                    price: r.sellingPrice,
                    stock: r.stockQuantity,
                  })}
                </Text>
              </View>
            ))}

            {/* Invalid Rows Explanation */}
            {previewData.invalidRows.length > 0 && (
              <View style={styles.invalidBox}>
                <Text style={styles.invalidTitle}>{t('backup.invalidRowsTitle')}</Text>
                {previewData.invalidRows.slice(0, 3).map((inv, idx) => (
                  <Text key={idx} style={styles.invalidText}>
                    {t('backup.invalidRowText', { rowNumber: inv.rowNumber, reason: inv.reason })}
                  </Text>
                ))}
              </View>
            )}
          </ScrollView>
        </Modal>
      )}

      {/* Import Results Modal */}
      {importResults && (
        <Modal
          visible={importSummaryModal}
          onClose={() => setImportSummaryModalVisible(false)}
          title={t('backup.importSummaryTitle')}
          subtitle={t('backup.importSummarySub')}
          footer={
            <Button
              title={t('common.close')}
              onPress={() => {
                setImportSummaryModalVisible(false);
                navigation.navigate('Products');
              }}
              variant="primary"
            />
          }
        >
          <View style={{ alignItems: 'center', paddingVertical: spacing.md }}>
            <CheckCircle2 size={48} color={colors.primary} style={{ marginBottom: spacing.md }} />
            <Text style={styles.importSuccessCount}>
              {t('backup.importedCount', { count: importResults.imported })}
            </Text>
            {importResults.updated > 0 && (
              <Text style={styles.importSubCount}>
                {t('backup.updatedCount', { count: importResults.updated })}
              </Text>
            )}
            {importResults.skipped > 0 && (
              <Text style={styles.importSubCount}>
                {t('backup.skippedCount', { count: importResults.skipped })}
              </Text>
            )}
            {importResults.failed > 0 && (
              <Text style={[styles.importSubCount, { color: colors.danger }]}>
                {t('backup.failedCount', { count: importResults.failed })}
              </Text>
            )}
          </View>
        </Modal>
      )}

      {/* Full Restore Confirmation Dialog */}
      <Modal
        visible={restoreConfirmModal}
        onClose={() => setRestoreConfirmModal(false)}
        title={t('backup.restoreModalTitle')}
        subtitle={t('backup.restoreModalSub')}
        footer={
          <View style={{ flexDirection: 'row' }}>
            <Button
              title={t('common.cancel')}
              onPress={() => setRestoreConfirmModal(false)}
              variant="ghost"
              style={{ flex: 1, marginRight: spacing.sm }}
            />
            <Button
              title={t('backup.yesRestore')}
              onPress={handleExecuteRestore}
              variant="danger"
              loading={loadingAction === 'executing_restore'}
              style={{ flex: 2 }}
            />
          </View>
        }
      >
        <View style={styles.restoreWarningBox}>
          <AlertTriangle size={32} color={colors.danger} style={{ marginBottom: spacing.sm }} />
          <Text style={styles.restoreWarningTitle}>{t('backup.restoreWarnTitle')}</Text>
          <Text style={styles.restoreWarningText}>{t('backup.restoreWarnText')}</Text>
          <Text style={styles.restoreSafetyNote}>{t('backup.restoreSafetyNote')}</Text>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  warningCard: {
    flexDirection: 'row',
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
    marginBottom: spacing.lg,
  },
  warningIconWrapper: {
    marginRight: spacing.md,
  },
  warningTitle: {
    ...typography.captionBold,
    color: '#92400E',
    fontSize: 14,
  },
  warningDesc: {
    ...typography.caption,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 18,
  },
  statusCard: {
    marginBottom: spacing.lg,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  statusCardTitle: {
    ...typography.h3,
    color: colors.text,
    marginLeft: spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  metaLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  metaValue: {
    ...typography.captionBold,
    color: colors.text,
    maxWidth: 220,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  actionBtn: {
    marginBottom: spacing.xs,
  },
  btnHint: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
    lineHeight: 16,
  },
  quickExportGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  exportSmallCard: {
    width: '31%',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    ...shadows.card,
  },
  exportSmallTitle: {
    ...typography.captionBold,
    color: colors.text,
    marginTop: 6,
    textAlign: 'center',
  },
  exportSmallSub: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textSecondary,
    marginTop: 1,
  },
  previewStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  previewStatCol: {
    alignItems: 'center',
    flex: 1,
  },
  previewStatValue: {
    ...typography.h2,
    color: colors.primary,
  },
  previewStatLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  policyBox: {
    backgroundColor: '#FEF3C7',
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  policyTitle: {
    ...typography.captionBold,
    color: '#92400E',
    fontSize: 13,
  },
  policySub: {
    ...typography.caption,
    color: '#B45309',
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  policyOption: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: radii.sm,
    backgroundColor: '#FFFFFF',
    marginBottom: 4,
  },
  policyOptionActive: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  policyOptionText: {
    ...typography.caption,
    color: colors.text,
  },
  policyOptionTextActive: {
    ...typography.captionBold,
    color: colors.primaryHover,
  },
  previewSectionHeader: {
    ...typography.bodyBold,
    color: colors.text,
    marginVertical: spacing.xs,
  },
  sampleRow: {
    backgroundColor: colors.surfaceMuted,
    padding: spacing.sm,
    borderRadius: radii.sm,
    marginBottom: 4,
  },
  sampleName: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 13,
  },
  sampleMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  invalidBox: {
    backgroundColor: '#FEE2E2',
    padding: spacing.md,
    borderRadius: radii.md,
    marginTop: spacing.md,
  },
  invalidTitle: {
    ...typography.captionBold,
    color: colors.danger,
    marginBottom: 4,
  },
  invalidText: {
    ...typography.caption,
    color: '#991B1B',
  },
  importSuccessCount: {
    ...typography.h2,
    color: colors.primary,
    marginBottom: 4,
  },
  importSubCount: {
    ...typography.body,
    color: colors.textSecondary,
    marginVertical: 2,
  },
  restoreWarningBox: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  restoreWarningTitle: {
    ...typography.h3,
    color: colors.danger,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  restoreWarningText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  restoreSafetyNote: {
    ...typography.captionBold,
    color: colors.primaryHover,
    textAlign: 'center',
  },
});
