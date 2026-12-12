import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  Search,
  Plus,
  Package,
  Edit2,
  Trash2,
  AlertTriangle,
  ArrowUpDown,
  Filter,
  Sparkles,
} from 'lucide-react-native';
import { colors, spacing, radii, typography, shadows, scaleToPixel } from '../theme';
import { Card, Input, Button, Badge, EmptyState, ProductListShimmer } from '../components/common';
import { productService } from '../services/productService';
import { settingsService } from '../services/settingsService';
import { useTranslation } from '../i18n';

export const ProductsScreen = ({ route, navigation }) => {
  const { t, translateCategory, translateUnit } = useTranslation();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState(['All']);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('name');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [loading, setLoading] = useState(true);
  const [failedImageUris, setFailedImageUris] = useState({});
  const isMountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const prevSearchRef = useRef('');

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const params = route?.params;
    if (!params) {
      return;
    }
    if (params.filter === 'low_stock') {
      setShowLowStockOnly(true);
      navigation.setParams({ filter: undefined });
    }
    if (params.openAddModal) {
      navigation.setParams({ openAddModal: undefined });
      navigation.navigate('AddEditProduct');
    }
  }, [route?.params, navigation]);

  const loadData = useCallback(async () => {
    const requestId = ++loadSeqRef.current;
    try {
      setLoading(true);
      const [allProducts, allCategories, invSettings] = await Promise.all([
        productService.getProducts({
          search: searchQuery,
          category: selectedCategory,
          sortBy: sortBy,
        }),
        productService.getCategories(),
        settingsService.getInventorySettings(),
      ]);

      if (!isMountedRef.current || requestId !== loadSeqRef.current) {
        return;
      }

      const rawThreshold = invSettings?.lowStockThreshold;
      const parsedThreshold =
        rawThreshold !== undefined && rawThreshold !== null ? Number(rawThreshold) : 5;
      const threshold =
        Number.isFinite(parsedThreshold) && parsedThreshold >= 0 ? parsedThreshold : 5;

      let filtered = allProducts;
      if (showLowStockOnly) {
        filtered = filtered.filter(p => (p.stockQuantity || 0) <= threshold);
      }

      setLowStockThreshold(threshold);
      setProducts(filtered);
      setCategories(allCategories);
      setFailedImageUris({});
    } catch (error) {
      console.error('Failed to load products catalog:', error);
    } finally {
      if (isMountedRef.current && requestId === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [searchQuery, selectedCategory, sortBy, showLowStockOnly]);

  useFocusEffect(
    useCallback(() => {
      const searchChanged = prevSearchRef.current !== searchQuery;
      prevSearchRef.current = searchQuery;
      if (!searchChanged) {
        loadData();
        return undefined;
      }
      const timer = setTimeout(() => {
        loadData();
      }, 180);
      return () => clearTimeout(timer);
    }, [loadData, searchQuery])
  );

  const handleDeleteProduct = product => {
    Alert.alert(
      t('products.deleteTitle'),
      t('products.deleteMsg', { name: product.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await productService.deleteProduct(product.id);
              loadData();
            } catch (err) {
              Alert.alert(t('common.error'), err.message || t('products.deleteErr'));
            }
          },
        },
      ]
    );
  };

  const handleLoadDemo = async () => {
    try {
      setLoading(true);
      await productService.loadDemoProducts();
      await loadData();
    } catch (e) {
      console.error('Failed to load demo products:', e);
      Alert.alert(t('common.error'), e?.message || t('products.deleteErr'));
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  const renderProductItem = ({ item }) => {
    const isLowStock = (item.stockQuantity || 0) <= lowStockThreshold;
    const hasDiscount = item.mrp && item.mrp > item.sellingPrice;
    const displayUnit = translateUnit(item.unit || 'pcs');
    const productImageUri = item.imageUri || item._raw?.image_uri || '';
    const showProductImage = Boolean(productImageUri && !failedImageUris[productImageUri]);

    return (
      <Card style={styles.productCard}>
        <View style={styles.cardHeaderRow}>
          {showProductImage ? (
            <Image
              source={{ uri: productImageUri }}
              style={styles.productThumb}
              resizeMode="cover"
              onError={() =>
                setFailedImageUris(prev => ({ ...prev, [productImageUri]: true }))
              }
            />
          ) : null}
          <View style={{ flex: 1, marginRight: spacing.sm }}>
            <Text style={styles.productName}>{item.name}</Text>
            <View style={styles.tagsRow}>
              <Badge label={translateCategory(item.category || 'General')} variant="primary" size="sm" />
              {item.barcode ? (
                <Text style={styles.barcodeText}>{item.barcode}</Text>
              ) : null}
            </View>
          </View>

          {/* Action Icons */}
          <View style={styles.cardActionsRow}>
            <TouchableOpacity
              style={styles.actionIconBtn}
              onPress={() => navigation.navigate('AddEditProduct', { productId: item.id })}
            >
              <Edit2 size={16} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionIconBtn}
              onPress={() => handleDeleteProduct(item)}
            >
              <Trash2 size={16} color={colors.danger} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Pricing & Stock Details */}
        <View style={styles.cardBottomRow}>
          <View style={styles.priceContainer}>
            <Text style={styles.sellingPrice}>₹{(Number(item.sellingPrice) || 0).toFixed(2)}</Text>
            {hasDiscount && (
              <Text style={styles.mrpPrice}>
                {t('common.mrp')} ₹{(Number(item.mrp) || 0).toFixed(2)}
              </Text>
            )}
            <Text style={styles.unitText}>/ {displayUnit}</Text>
          </View>

          {/* Stock Status Badge */}
          <View style={styles.stockBadgeContainer}>
            <Badge
              label={`${t('common.stock')}: ${item.stockQuantity} ${displayUnit}`}
              variant={isLowStock ? 'warning' : 'success'}
              icon={isLowStock ? <AlertTriangle size={12} color="#92400E" /> : null}
            />
          </View>
        </View>
      </Card>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Header & Search Bar */}
        <View style={styles.topContainer}>
          <View style={styles.headerTitleRow}>
            <View>
              <Text style={styles.pageTitle}>{t('products.title')}</Text>
              <Text style={styles.pageSubtitle}>
                {t('products.listedCount', { count: products.length })}
              </Text>
            </View>

            <Button
              title={t('products.addProduct')}
              onPress={() => navigation.navigate('AddEditProduct')}
              variant="primary"
              size="sm"
              icon={<Plus size={16} color={colors.textInverse} />}
            />
          </View>

          {/* Search Input */}
          <Input
            placeholder={t('products.searchPlaceholder')}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onClear={() => setSearchQuery('')}
            prefix={<Search size={18} color={colors.textSecondary} />}
            containerStyle={{ marginBottom: spacing.sm }}
            style={{ minHeight: 44 }}
          />

          {/* Category Chips Scroll */}
          <FlatList
            horizontal
            data={categories}
            keyExtractor={item => item}
            showsHorizontalScrollIndicator={false}
            style={styles.categoryScroll}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.categoryChip, selectedCategory === item && styles.categoryChipActive]}
                onPress={() => setSelectedCategory(item)}
              >
                <Text style={[styles.categoryChipText, selectedCategory === item && styles.categoryChipTextActive]}>
                  {translateCategory(item)}
                </Text>
              </TouchableOpacity>
            )}
          />

          {/* Sort & Low Stock Filters */}
          <View style={styles.filterRow}>
            <TouchableOpacity
              style={[styles.filterToggle, showLowStockOnly && styles.filterToggleActive]}
              onPress={() => setShowLowStockOnly(!showLowStockOnly)}
            >
              <AlertTriangle size={14} color={showLowStockOnly ? '#92400E' : colors.textSecondary} />
              <Text style={[styles.filterToggleText, showLowStockOnly && styles.filterToggleTextActive]}>
                {t('products.lowStockOnly')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sortToggle}
              onPress={() => {
                const nextSort = sortBy === 'name' ? 'price' : sortBy === 'price' ? 'stock' : 'name';
                setSortBy(nextSort);
              }}
            >
              <ArrowUpDown size={14} color={colors.primary} />
              <Text style={styles.sortToggleText}>
                {sortBy === 'name'
                  ? t('products.sortName')
                  : sortBy === 'price'
                    ? t('products.sortPrice')
                    : t('products.sortStock')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Product List */}
        {loading && products.length === 0 ? (
          <ProductListShimmer />
        ) : (
          <FlatList
            data={products}
            keyExtractor={item => item.id}
            renderItem={renderProductItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              !loading && (
                <EmptyState
                  icon={<Package size={36} color={colors.primary} />}
                  title={searchQuery ? t('products.noProductsFound') : t('products.catalogEmpty')}
                  description={
                    searchQuery
                      ? t('products.noMatchDesc', { query: searchQuery })
                      : t('products.emptyDesc')
                  }
                  actionTitle={
                    searchQuery
                      ? t('products.createThisProduct')
                      : t('products.loadSampleProducts')
                  }
                  onAction={
                    searchQuery
                      ? () => {
                          const trimmed = searchQuery.trim();
                          const looksLikeBarcode = /^\d{4,}$/.test(trimmed);
                          navigation.navigate(
                            'AddEditProduct',
                            looksLikeBarcode
                              ? { initialBarcode: trimmed }
                              : { initialName: trimmed }
                          );
                        }
                      : handleLoadDemo
                  }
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
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  pageTitle: {
    ...typography.h2,
    color: colors.text,
  },
  pageSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  categoryScroll: {
    marginBottom: spacing.sm,
  },
  categoryChip: {
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginRight: spacing.sm,
    borderWidth: 1,
    borderColor: '#DDF0E6',
  },
  categoryChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryChipText: {
    ...typography.captionBold,
    color: colors.textSecondary,
  },
  categoryChipTextActive: {
    color: colors.textInverse,
  },
  filterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  filterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#DDF0E6',
  },
  filterToggleActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  filterToggleText: {
    ...typography.captionBold,
    color: colors.textSecondary,
    marginLeft: 4,
    fontSize: 11,
  },
  filterToggleTextActive: {
    color: '#92400E',
  },
  sortToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  sortToggleText: {
    ...typography.captionBold,
    color: colors.primary,
    marginLeft: 4,
    fontSize: 11,
  },
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  productCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  productThumb: {
    width: scaleToPixel(48),
    height: scaleToPixel(48),
    aspectRatio: 1,
    borderRadius: radii.sm,
    marginRight: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  productName: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  barcodeText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginLeft: spacing.sm,
    fontSize: 11,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionIconBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  sellingPrice: {
    ...typography.bodyBold,
    color: colors.primary,
    fontSize: 18,
  },
  mrpPrice: {
    ...typography.caption,
    color: colors.textMuted,
    textDecorationLine: 'line-through',
    marginLeft: spacing.sm,
  },
  unitText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginLeft: 4,
  },
  stockBadgeContainer: {
    alignItems: 'flex-end',
  },
});
