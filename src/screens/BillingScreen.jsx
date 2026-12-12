import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  FlatList,
  DeviceEventEmitter,
  Image,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Tag,
  ArrowRight,
  CirclePause,
  Pause,
  Play,
  Clock,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ReceiptText,
  ReceiptIndianRupee,
  SlidersHorizontal,
  ShoppingCart,
  Package,
  Lock,
  ScanLine,
  Pencil,
} from 'lucide-react-native';
import Svg, { Path, Circle, Line } from 'react-native-svg';
import { useFocusEffect } from '@react-navigation/native';
import { colors, spacing, radii, typography, shadows, fonts, scaleToPixel } from '../theme';
import { Button, Input, Card, Modal, RecentTransactionCard } from '../components/common';
import { productService } from '../services/productService';
import { billingService, BILLS_CHANGED_EVENT } from '../services/billingService';
import { settingsService } from '../services/settingsService';
import { pausedBillsService, PAUSED_BILLS_CHANGED_EVENT } from '../services/pausedBillsService';
import {
  normalizeUnit,
  isPieceUnit,
  getSelectableUnitsForProduct,
  getCanonicalDisplayUnit,
  getUnitChipLabel,
  convertQuantity,
  convertUnitPrice,
  formatQuantity,
  formatUnitPrice,
} from '../utils/units';
import { ScannerModal } from './ScannerModal';
import { playBeepSound } from '../utils/sound';
import { sanitizePositiveDecimalInput } from '../utils/validation';
import { useTranslation } from '../i18n';

export const BillingScreen = ({ route, navigation }) => {
  const { t, translateCategory, translateUnit } = useTranslation();
  // Cart state
  const [cart, setCart] = useState([]);
  const [billDiscount, setBillDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');

  // Draft Customer state (synced if navigating back from Payment screen)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');

  // Scanner Modal
  const [scannerVisible, setScannerVisible] = useState(false);

  // Search Catalog State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);

  // Manual Item Addition State
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualUnit, setManualUnit] = useState('pcs');
  const [manualError, setManualError] = useState('');
  const [manualCatalog, setManualCatalog] = useState([]);
  const [selectedManualProduct, setSelectedManualProduct] = useState(null);

  // Paused Bills State
  const [pausedBills, setPausedBills] = useState([]);
  const [pausedModalVisible, setPausedModalVisible] = useState(false);
  const [recentBills, setRecentBills] = useState([]);

  // Settings
  const [billingSettings, setBillingSettings] = useState({});
  const [failedImageUris, setFailedImageUris] = useState({});
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [lastScannedName, setLastScannedName] = useState('');
  const searchInputRef = useRef(null);
  const searchFocusTimerRef = useRef(null);
  const discountInputRefs = useRef({});
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (searchFocusTimerRef.current) {
        clearTimeout(searchFocusTimerRef.current);
      }
    };
  }, []);

  const loadPausedBills = useCallback(async () => {
    try {
      const list = await pausedBillsService.getPausedBills();
      setPausedBills(list);
    } catch (err) {
      console.warn('Failed to load paused bills:', err);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const settings = await settingsService.getBillingSettings();
      if (!isMountedRef.current) return;
      setBillingSettings(settings || {});
      if (settings?.defaultPaymentMethod) {
        setPaymentMethod(settings.defaultPaymentMethod);
      }
    } catch (err) {
      console.warn('Failed to load billing settings:', err);
    }
  }, []);

  const loadRecentBills = useCallback(async () => {
    try {
      const stats = await billingService.getDashboardStats();
      if (isMountedRef.current) {
        setRecentBills(
          Array.isArray(stats?.recentBills)
            ? stats.recentBills.filter(b => b && b._raw?._status !== 'deleted')
            : []
        );
      }
    } catch (err) {
      console.warn('Failed to load recent bills:', err);
    }
  }, []);

  const handleRecentBillPress = useCallback(
    async bill => {
      if (!bill?.id) return;
      const details = await billingService.getBillWithItems(bill.id);
      if (!details?.bill) {
        if (isMountedRef.current) {
          setRecentBills(prev => prev.filter(item => item.id !== bill.id));
        }
        loadRecentBills();
        return;
      }
      navigation.navigate('BillDetails', { billId: bill.id });
    },
    [navigation, loadRecentBills]
  );

  useFocusEffect(
    useCallback(() => {
      loadSettings();
      loadRecentBills();
    }, [loadSettings, loadRecentBills])
  );

  useEffect(() => {
    const billsSub = DeviceEventEmitter.addListener(BILLS_CHANGED_EVENT, loadRecentBills);
    return () => billsSub.remove();
  }, [loadRecentBills]);

  useEffect(() => {
    loadSettings();
    loadPausedBills();
    const sub = DeviceEventEmitter.addListener(PAUSED_BILLS_CHANGED_EVENT, list => {
      if (!isMountedRef.current) return;
      if (Array.isArray(list)) {
        setPausedBills(
          [...list].sort((a, b) => (Number(b.pausedAt) || 0) - (Number(a.pausedAt) || 0))
        );
      } else {
        loadPausedBills();
      }
    });
    return () => sub.remove();
  }, [loadSettings, loadPausedBills]);

  useEffect(() => {
    if (route?.params?.openScanner) {
      setScannerVisible(true);
      navigation.setParams({ openScanner: undefined });
    }
  }, [route?.params?.openScanner, navigation]);

  useEffect(() => {
    if (route?.params?.openPausedBills) {
      loadPausedBills();
      setPausedModalVisible(true);
      navigation.setParams({ openPausedBills: undefined });
    }
  }, [route?.params?.openPausedBills, loadPausedBills, navigation]);

  // Product Search autocomplete
  useEffect(() => {
    if (searchQuery.trim().length > 0) {
      let active = true;
      const timer = setTimeout(async () => {
        try {
          const results = await productService.getProducts({ search: searchQuery });
          if (active && isMountedRef.current) {
            setSearchResults(results.slice(0, 6));
          }
        } catch (err) {
          console.warn('Catalog search failed:', err);
        }
      }, 150);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    } else {
      setSearchResults([]);
    }
  }, [searchQuery]);

  // Load catalog snapshot when Manual Item modal opens for instant 0ms autocomplete
  useEffect(() => {
    if (!showManualForm) {
      return undefined;
    }
    let active = true;
    productService
      .getProducts({ sortBy: 'name' })
      .then(list => {
        if (active && isMountedRef.current) {
          setManualCatalog(Array.isArray(list) ? list : []);
        }
      })
      .catch(err => {
        console.warn('Failed to preload catalog for manual modal:', err);
      });
    return () => {
      active = false;
    };
  }, [showManualForm]);

  const manualSuggestions = useMemo(() => {
    const query = manualName.trim().toLowerCase();
    if (!showManualForm || !query) {
      return [];
    }
    if (selectedManualProduct && selectedManualProduct.name === manualName) {
      return [];
    }
    const tokens = query.split(/\s+/).filter(Boolean);
    const matches = manualCatalog.filter(p => {
      const haystack = `${p.name || ''} ${p.barcode || ''} ${p.brand || ''} ${p.category || ''}`.toLowerCase();
      return tokens.every(tok => haystack.includes(tok));
    });
    matches.sort((a, b) => {
      const aName = (a.name || '').toLowerCase();
      const bName = (b.name || '').toLowerCase();
      const aStarts = aName.startsWith(query) ? 0 : 1;
      const bStarts = bName.startsWith(query) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return aName.localeCompare(bName);
    });
    return matches.slice(0, 5);
  }, [showManualForm, manualName, manualCatalog, selectedManualProduct]);

  // Cart Calculations
  const billSummary = useMemo(() => {
    return billingService.calculateBillTotals(cart, billDiscount);
  }, [cart, billDiscount]);

  const availableManualUnits = useMemo(() => {
    return getSelectableUnitsForProduct(selectedManualProduct);
  }, [selectedManualProduct]);

  // Add product to cart
  const addProductToCart = useCallback(
    product => {
      const rawProductUnit = normalizeUnit(product.unit);
      const productUnit = rawProductUnit || 'pcs';
      const productPrice = Number(product.sellingPrice) || 0;
      setCart(prevCart => {
        const existingIndex = prevCart.findIndex(
          item =>
            item.id === product.id &&
            Number(item.unitPrice) === productPrice &&
            (item.unit || 'pcs') === productUnit
        );
        if (existingIndex > -1) {
          // Increment quantity
          const updated = [...prevCart];
          const current = updated[existingIndex];
          const nextQty = Number(((Number(current.quantity) || 1) + 1).toFixed(3));
          updated[existingIndex] = {
            ...current,
            quantity: nextQty,
            quantityText: String(nextQty),
          };
          return updated;
        } else {
          // Add new item snapshot
          const newItem = {
            cartItemId: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            id: product.id,
            productId: product.id,
            barcode: product.barcode || '',
            name: product.name,
            productName: product.name,
            unit: productUnit,
            baseUnit: rawProductUnit,
            unitPrice: productPrice,
            baseUnitPrice: productPrice,
            purchasePrice: Number(product.purchasePrice) || 0,
            quantity: 1,
            quantityText: '1',
            discount: 0,
            taxPercentage: Number(product.taxPercentage) || 0,
            imageUri: product.imageUri || product._raw?.image_uri || '',
          };
          return [...prevCart, newItem];
        }
      });
      playBeepSound();
      setLastScannedName(product.name || '');
      setSearchQuery('');
      setSearchResults([]);
    },
    []
  );

  useEffect(() => {
    const addedProductId = route.params?.addedProductId;
    if (!addedProductId) {
      return;
    }

    let isActive = true;
    const addSavedProduct = async () => {
      try {
        const product = await productService.getProductById(addedProductId);
        if (isActive && product) {
          addProductToCart(product);
        }
      } catch (err) {
        console.error('Failed to add newly created product to cart:', err);
      } finally {
        navigation.setParams({ addedProductId: undefined });
      }
    };

    addSavedProduct();
    return () => {
      isActive = false;
    };
  }, [route.params?.addedProductId, addProductToCart, navigation]);

  const handleSelectManualProduct = product => {
    const nextUnit = normalizeUnit(product.unit) || 'pcs';
    setSelectedManualProduct(product);
    setManualName(product.name || '');
    setManualPrice(
      product.sellingPrice !== undefined && product.sellingPrice !== null
        ? String(product.sellingPrice)
        : ''
    );
    setManualUnit(nextUnit);
    if (isPieceUnit(nextUnit)) {
      const intQty = Math.max(1, Math.round(Number(manualQty) || 1));
      setManualQty(String(intQty));
    }
    if (manualError) {
      setManualError('');
    }
  };

  const handleSelectManualUnit = nextUnit => {
    setManualUnit(nextUnit);
    if (isPieceUnit(nextUnit)) {
      const intQty = Math.max(1, Math.round(Number(manualQty) || 1));
      setManualQty(String(intQty));
    }
    if (
      selectedManualProduct &&
      selectedManualProduct.sellingPrice !== undefined &&
      selectedManualProduct.sellingPrice !== null
    ) {
      const baseUnit = normalizeUnit(selectedManualProduct.unit);
      if (baseUnit) {
        const converted = convertUnitPrice(
          Number(selectedManualProduct.sellingPrice) || 0,
          baseUnit,
          nextUnit
        );
        setManualPrice(String(converted));
      }
    }
  };

  const handleManualQtyChange = val => {
    const cleaned = isPieceUnit(manualUnit) ? val.replace(/[^0-9]/g, '') : val;
    setManualQty(cleaned);
    if (manualError) {
      setManualError('');
    }
  };

  const handleManualNameChange = val => {
    setManualName(val);
    if (selectedManualProduct && selectedManualProduct.name !== val) {
      setSelectedManualProduct(null);
      if (val === '') {
        setManualPrice('');
      }
    }
    if (manualError) {
      setManualError('');
    }
  };

  // Add manual item directly to cart
  const handleAddManualItem = () => {
    const trimmedName = manualName.trim();
    if (!trimmedName) {
      setManualError(t('billing.errItemName'));
      return;
    }

    const matchedProduct =
      selectedManualProduct ||
      (manualPrice.trim() === ''
        ? manualCatalog.find(
            p =>
              (p.name || '').trim().toLowerCase() === trimmedName.toLowerCase() ||
              (p.barcode && p.barcode.trim() === trimmedName)
          ) || null
        : null);
    const baseProductUnit = normalizeUnit(matchedProduct?.unit);
    const resolvedUnit = matchedProduct
      ? selectedManualProduct
        ? normalizeUnit(manualUnit) || baseProductUnit || 'pcs'
        : baseProductUnit || normalizeUnit(manualUnit) || 'pcs'
      : normalizeUnit(manualUnit) || 'pcs';
    const baseProductPrice = matchedProduct
      ? Number(matchedProduct.sellingPrice) || 0
      : Number(manualPrice);
    const parsedPrice = matchedProduct
      ? baseProductUnit
        ? convertUnitPrice(baseProductPrice, baseProductUnit, resolvedUnit)
        : baseProductPrice
      : Number(manualPrice);

    if (
      !matchedProduct &&
      (manualPrice.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0)
    ) {
      setManualError(t('billing.errValidPrice'));
      return;
    }

    const parsedQty = Number(manualQty);
    if (manualQty.trim() === '' || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      setManualError(t('billing.errQtyGreaterZero'));
      return;
    }

    const finalQty = isPieceUnit(resolvedUnit) ? Math.max(1, Math.round(parsedQty)) : parsedQty;

    if (matchedProduct) {
      setCart(prevCart => {
        const existingIndex = prevCart.findIndex(
          item =>
            item.productId === matchedProduct.id &&
            Number(item.unitPrice) === parsedPrice &&
            (item.unit || 'pcs') === resolvedUnit
        );
        if (existingIndex > -1) {
          const updated = [...prevCart];
          const current = updated[existingIndex];
          const nextQty = Number(((Number(current.quantity) || 1) + finalQty).toFixed(3));
          updated[existingIndex] = {
            ...current,
            quantity: nextQty,
            quantityText: String(nextQty),
          };
          return updated;
        }
        return [
          ...prevCart,
          {
            cartItemId: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            id: matchedProduct.id,
            productId: matchedProduct.id,
            barcode: matchedProduct.barcode || '',
            name: trimmedName,
            productName: trimmedName,
            unit: resolvedUnit,
            baseUnit: baseProductUnit,
            unitPrice: parsedPrice,
            baseUnitPrice: baseProductPrice,
            purchasePrice: Number(matchedProduct.purchasePrice) || 0,
            quantity: finalQty,
            quantityText: String(finalQty),
            discount: 0,
            taxPercentage: Number(matchedProduct.taxPercentage) || 0,
            imageUri: matchedProduct.imageUri || matchedProduct._raw?.image_uri || '',
          },
        ];
      });
    } else {
      const defaultTax = Number(billingSettings.defaultTaxRate) || 0;
      const manualItem = {
        cartItemId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: '',
        barcode: '',
        name: trimmedName,
        productName: trimmedName,
        unit: resolvedUnit,
        baseUnit: '',
        unitPrice: parsedPrice,
        baseUnitPrice: parsedPrice,
        purchasePrice: 0,
        quantity: finalQty,
        quantityText: String(finalQty),
        discount: 0,
        taxPercentage: defaultTax,
      };
      setCart(prevCart => [...prevCart, manualItem]);
    }

    playBeepSound();
    setLastScannedName(trimmedName);
    setManualName('');
    setManualPrice('');
    setManualQty('1');
    setManualUnit('pcs');
    setManualError('');
    setSelectedManualProduct(null);
    setShowManualForm(false);
  };

  // Barcode scanned handler
  const handleBarcodeScanned = async scannedCode => {
    try {
      const product = await productService.getProductByBarcode(scannedCode);
      if (product) {
        addProductToCart(product);
      } else {
        // Unknown barcode: navigate to Add Product screen
        playBeepSound();
        setScannerVisible(false);
        navigation.navigate('AddEditProduct', {
          initialBarcode: scannedCode,
          returnToBilling: true,
        });
      }
    } catch (error) {
      console.error('Barcode handle error:', error);
    }
  };

  // Update item quantity
  const updateQuantity = (index, delta) => {
    setCart(prevCart => {
      const updated = [...prevCart];
      const item = updated[index];
      if (!item) return prevCart;
      const newQty = Number(((Number(item.quantity) || 1) + delta).toFixed(3));
      if (newQty <= 0) {
        return prevCart.filter((_, i) => i !== index);
      }
      updated[index] = {
        ...item,
        quantity: newQty,
        quantityText: String(newQty),
      };
      return updated;
    });
  };

  const setItemQuantityText = (index, rawText) => {
    setCart(prevCart => {
      const updated = [...prevCart];
      const item = updated[index];
      if (!item) return prevCart;
      const unitStr = item.unit || 'pcs';
      const cleaned = isPieceUnit(unitStr)
        ? rawText.replace(/[^0-9]/g, '')
        : rawText.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
      const parsed = Number(cleaned);
      updated[index] = {
        ...item,
        quantityText: cleaned,
        quantity: !Number.isNaN(parsed) && parsed > 0 ? parsed : item.quantity,
      };
      return updated;
    });
  };

  const finalizeItemQuantity = index => {
    setCart(prevCart => {
      const updated = [...prevCart];
      const item = updated[index];
      if (!item) return prevCart;
      const parsed = Number(item.quantityText);
      const validQty = !Number.isNaN(parsed) && parsed > 0 ? parsed : Number(item.quantity) || 1;
      const normalizedQty = isPieceUnit(item.unit || 'pcs')
        ? Math.max(1, Math.round(validQty))
        : validQty;
      updated[index] = {
        ...item,
        quantity: normalizedQty,
        quantityText: String(normalizedQty),
      };
      return updated;
    });
  };

  const updateItemUnit = (index, nextUnit) => {
    setCart(prevCart => {
      const updated = [...prevCart];
      const item = updated[index];
      if (!item || item.unit === nextUnit) return prevCart;

      const prevUnit = item.unit || 'pcs';
      const baseUnit = normalizeUnit(item.baseUnit);
      const nextPrice = baseUnit
        ? convertUnitPrice(item.baseUnitPrice ?? item.unitPrice, baseUnit, nextUnit)
        : convertUnitPrice(item.unitPrice, prevUnit, nextUnit);
      const convertedQty = convertQuantity(Number(item.quantity) || 1, prevUnit, nextUnit);
      const nextQty = isPieceUnit(nextUnit)
        ? Math.max(1, Math.round(convertedQty))
        : convertedQty > 0
          ? convertedQty
          : 1;

      updated[index] = {
        ...item,
        unit: nextUnit,
        unitPrice: nextPrice,
        quantity: nextQty,
        quantityText: String(nextQty),
      };
      return updated;
    });
  };

  // Update item discount
  const updateItemDiscount = (index, discountVal) => {
    const cleaned = sanitizePositiveDecimalInput(discountVal);
    const parsed = Number(cleaned);
    setCart(prevCart => {
      const updated = [...prevCart];
      if (!updated[index]) return prevCart;
      updated[index] = {
        ...updated[index],
        discountText: cleaned,
        discount: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
      };
      return updated;
    });
  };

  const finalizeItemDiscount = index => {
    setCart(prevCart => {
      const updated = [...prevCart];
      const item = updated[index];
      if (!item) return prevCart;
      const calc = billingService.calculateItemTotals(item);
      const cappedDiscount = calc.discount;
      const rawDiscount = Number(item.discount) || 0;
      const nextText =
        cappedDiscount <= 0
          ? ''
          : cappedDiscount < rawDiscount
            ? String(cappedDiscount)
            : String(item.discountText ?? cappedDiscount).replace(/\.$/, '');
      updated[index] = {
        ...item,
        discount: cappedDiscount,
        discountText: nextText,
      };
      return updated;
    });
  };

  // Remove item from cart
  const removeItem = index => {
    setCart(prevCart => prevCart.filter((_, i) => i !== index));
  };

  const updateManualField = setter => val => {
    setter(val);
    if (manualError) {
      setManualError('');
    }
  };

  const resetBillState = useCallback(() => {
    setCart([]);
    setBillDiscount('0');
    setPaymentMethod(billingSettings.defaultPaymentMethod || 'cash');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setSearchQuery('');
    setSearchResults([]);
    setShowManualForm(false);
    setManualName('');
    setManualPrice('');
    setManualQty('1');
    setManualUnit('pcs');
    setManualError('');
    setSelectedManualProduct(null);
  }, [billingSettings.defaultPaymentMethod]);

  useEffect(() => {
    const draft = route?.params?.draftPayment;
    if (!draft) {
      return;
    }
    if (draft.billDiscount !== undefined) {
      setBillDiscount(String(draft.billDiscount));
    }
    if (draft.paymentMethod) {
      setPaymentMethod(draft.paymentMethod);
    }
    if (draft.customer) {
      setCustomerName(draft.customer.name || '');
      setCustomerPhone(draft.customer.phone || '');
      setCustomerAddress(draft.customer.address || '');
    }
    navigation.setParams({ draftPayment: undefined });
  }, [route?.params?.draftPayment, navigation]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('BILL_COMPLETED', () => {
      resetBillState();
      loadRecentBills();
    });
    return () => subscription.remove();
  }, [resetBillState, loadRecentBills]);

  useEffect(() => {
    if (route?.params?.startNewBill) {
      resetBillState();
      setScannerVisible(false);
      loadSettings();
      navigation.setParams({ startNewBill: undefined });
    }
  }, [route?.params?.startNewBill, resetBillState, loadSettings, navigation]);

  // Clear entire cart with confirmation
  const handleClearCart = () => {
    if (cart.length === 0) return;
    Alert.alert(t('billing.clearCartTitle'), t('billing.clearCartMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('billing.clearAll'),
        style: 'destructive',
        onPress: resetBillState,
      },
    ]);
  };

  const normalizeCartItems = useCallback(items => {
    return items.map(item => {
      const parsed = Number(item.quantityText);
      const validQty = !Number.isNaN(parsed) && parsed > 0 ? parsed : Number(item.quantity) || 1;
      const finalQty = isPieceUnit(item.unit || 'pcs')
        ? Math.max(1, Math.round(validQty))
        : validQty;
      return {
        ...item,
        quantity: finalQty,
        quantityText: String(finalQty),
      };
    });
  }, []);

  const handlePauseCurrentBill = async () => {
    if (cart.length === 0) {
      return;
    }

    try {
      const normalizedCart = normalizeCartItems(cart);
      await pausedBillsService.pauseBill({
        cart: normalizedCart,
        billDiscount,
        paymentMethod,
        customer: {
          name: customerName,
          phone: customerPhone,
          address: customerAddress,
        },
        totalAmount: billSummary.finalAmount,
      });
      resetBillState();
      Alert.alert(t('billing.billPausedNoticeTitle'), t('billing.billPausedNoticeMsg'));
    } catch (err) {
      Alert.alert(t('common.error'), err.message || 'Unable to pause bill');
    }
  };

  const applyResumedBill = pausedBill => {
    if (!pausedBill) {
      return;
    }
    setCart(
      normalizeCartItems(pausedBill.cart || []).map((c, idx) => ({
        ...c,
        cartItemId: c.cartItemId || `${c.id}-${idx}-${Date.now()}`,
      }))
    );
    setBillDiscount(String(pausedBill.billDiscount || '0'));
    setPaymentMethod(pausedBill.paymentMethod || billingSettings.defaultPaymentMethod || 'cash');
    setCustomerName(pausedBill.customer?.name || '');
    setCustomerPhone(pausedBill.customer?.phone || '');
    setCustomerAddress(pausedBill.customer?.address || '');
    setShowManualForm(false);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleResumePausedBill = async pausedBill => {
    if (!pausedBill) {
      return;
    }

    const performResume = async pauseActiveFirst => {
      try {
        if (pauseActiveFirst && cart.length > 0) {
          await pausedBillsService.pauseBill({
            cart: normalizeCartItems(cart),
            billDiscount,
            paymentMethod,
            customer: {
              name: customerName,
              phone: customerPhone,
              address: customerAddress,
            },
            totalAmount: billSummary.finalAmount,
          });
        }
        const resumed = await pausedBillsService.resumePausedBill(pausedBill.id);
        if (resumed) {
          applyResumedBill(resumed);
        }
        setPausedModalVisible(false);
      } catch (err) {
        Alert.alert(t('common.error'), err.message || 'Unable to resume bill');
      }
    };

    if (cart.length > 0) {
      Alert.alert(t('billing.pauseCurrentTitle'), t('billing.pauseCurrentMsg'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('billing.pauseCurrentAndResume'),
          onPress: () => performResume(true),
        },
      ]);
      return;
    }

    await performResume(false);
  };

  const handleDiscardPausedBill = pausedBill => {
    if (!pausedBill) return;
    Alert.alert(t('billing.discardPausedTitle'), t('billing.discardPausedMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('billing.discardBtn'),
        style: 'destructive',
        onPress: async () => {
          try {
            await pausedBillsService.removePausedBill(pausedBill.id);
          } catch (err) {
            Alert.alert(t('common.error'), err.message || 'Unable to discard paused bill');
          }
        },
      },
    ]);
  };

  const handleCloseManualModal = useCallback(() => {
    setShowManualForm(false);
    setManualError('');
    setManualName('');
    setManualPrice('');
    setManualQty('1');
    setManualUnit('pcs');
    setSelectedManualProduct(null);
  }, []);

  // Navigate to dedicated payment screen
  const handleProceedToPayment = () => {
    if (cart.length === 0) {
      Alert.alert(t('billing.emptyCartTitle'), t('billing.emptyCartMsg'));
      return;
    }

    const normalizedCart = normalizeCartItems(cart);

    navigation.navigate('Payment', {
      cart: normalizedCart,
      initialBillDiscount: billDiscount,
      initialPaymentMethod: paymentMethod,
      initialCustomer: {
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
      },
    });
  };

  const visibleRecentBills = recentBills.filter(b => b && b._raw?._status !== 'deleted');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Header & Search Section */}
        <View style={styles.topHeaderContainer}>
          {/* Brand + Pause + Scan Row */}
          <View style={styles.brandHeaderRow}>
            <View style={styles.brandLeft}>
              <View style={styles.brandLogoBadge}>
                <ReceiptText size={20} color={colors.textInverse} />
              </View>
              <Text style={styles.brandTitle} numberOfLines={1}>
                {t('home.brandName')}
              </Text>
            </View>

            {cart.length > 0 && (
              <View style={styles.headerActionGroup}>
                <TouchableOpacity
                  style={styles.headerPauseButton}
                  onPress={handlePauseCurrentBill}
                  activeOpacity={0.8}
                >
                  <Pause size={17} color={colors.text} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.scannerButton, shadows.button]}
                  onPress={() => setScannerVisible(true)}
                  activeOpacity={0.85}
                >
                  <ScanLine size={17} color={colors.textInverse} />
                  <Text style={styles.scannerButtonText}>{t('billing.scanShort')}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Search Pill + Quick Toggle Row */}
          <View style={styles.searchBarRow}>
            <View style={styles.searchContainer}>
              <Input
                inputRef={searchInputRef}
                placeholder={t('billing.searchPlaceholder')}
                value={searchQuery}
                onChangeText={setSearchQuery}
                onClear={() => setSearchQuery('')}
                prefix={<Search size={18} color={colors.textSecondary} />}
                containerStyle={styles.searchInputContainer}
                style={styles.searchInput}
              />

              {/* Autocomplete Search Dropdown */}
              {searchResults.length > 0 && (
                <View style={[styles.searchDropdown, shadows.modal]}>
                  <FlatList
                    data={searchResults}
                    keyExtractor={item => item.id}
                    keyboardShouldPersistTaps="handled"
                    renderItem={({ item }) => {
                      const productUnit = item.unit || 'pcs';
                      const displayProductUnit = translateUnit(productUnit);
                      return (
                        <TouchableOpacity
                          style={styles.searchResultRow}
                          onPress={() => addProductToCart(item)}
                        >
                          <View style={styles.searchResultInfo}>
                            <Text style={styles.searchResultName} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.searchResultMeta} numberOfLines={1}>
                              {item.barcode ? `${item.barcode} • ` : ''}
                              {translateCategory(item.category)} • {t('common.stock')}: {item.stockQuantity} {displayProductUnit}
                            </Text>
                          </View>
                          <View style={styles.searchResultRight}>
                            <Text style={styles.searchResultPrice}>
                              ₹{Number(item.sellingPrice).toFixed(2)}
                            </Text>
                            <Text style={styles.searchResultUnit}>/ {displayProductUnit}</Text>
                          </View>
                          <View style={styles.addIconCircle}>
                            <Plus size={16} color={colors.primary} />
                          </View>
                        </TouchableOpacity>
                      );
                    }}
                  />
                </View>
              )}
            </View>

            <TouchableOpacity
              style={[
                styles.filterToggleBtn,
                showManualForm && styles.filterToggleBtnActive,
              ]}
              onPress={() => setShowManualForm(prev => !prev)}
              activeOpacity={0.8}
            >
              <SlidersHorizontal
                size={18}
                color={showManualForm ? colors.primary : colors.text}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Paused Bills Banner */}
        {pausedBills.length > 0 && (
          <TouchableOpacity
            style={styles.pausedBanner}
            activeOpacity={0.85}
            onPress={() => setPausedModalVisible(true)}
          >
            <View style={styles.pausedBannerLeft}>
              <CirclePause size={18} color="#B45309" />
              <Text style={styles.pausedBannerText}>
                {pausedBills.length === 1
                  ? t('billing.pausedBannerSingle')
                  : t('billing.pausedBannerPlural', { count: pausedBills.length })}
              </Text>
            </View>
            <View style={styles.pausedBannerAction}>
              <Text style={styles.pausedBannerActionText}>{t('billing.resumeAction')}</Text>
              <ChevronRight size={15} color="#B45309" />
            </View>
          </TouchableOpacity>
        )}

        {/* Cart Item List */}
        <ScrollView
          style={styles.cartList}
          contentContainerStyle={styles.cartListContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {cart.length === 0 && (
            <>
              <Card style={[styles.startBillCard, styles.startBillCardCompact]}>
                <View style={styles.startBillIconCircle}>
                  <ReceiptText size={30} color={colors.primary} />
                  <View style={styles.startBillPlusBadge}>
                    <Plus size={12} color={colors.textInverse} />
                  </View>
                </View>

                <Text style={styles.startBillTitle}>{t('billing.startNewBillTitle')}</Text>
                <Text style={styles.startBillSubtitle}>{t('billing.startNewBillDesc')}</Text>

                <TouchableOpacity
                  style={[styles.startScanButton, shadows.button]}
                  onPress={() => setScannerVisible(true)}
                  activeOpacity={0.85}
                >
                  <ScanLine size={18} color={colors.textInverse} />
                  <Text style={styles.startScanButtonText}>{t('billing.scanProduct')}</Text>
                </TouchableOpacity>

                <View style={styles.startSecondaryRow}>
                  <TouchableOpacity
                    style={styles.startSecondaryBtnLeft}
                    onPress={() => navigation.navigate('Products')}
                    activeOpacity={0.8}
                  >
                    <Package size={16} color={colors.text} />
                    <Text style={styles.startSecondaryBtnText} numberOfLines={1}>
                      {t('billing.browseProducts')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.startSecondaryBtnRight}
                    onPress={() => setShowManualForm(true)}
                    activeOpacity={0.8}
                  >
                    <Pencil size={15} color={colors.text} />
                    <Text style={styles.startSecondaryBtnText} numberOfLines={1}>
                      {t('billing.addManually')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </Card>

              <View style={styles.recentSection}>
                <View style={styles.recentHeaderRow}>
                  <Text style={styles.recentSectionTitle}>{t('home.recentTransactions')}</Text>
                  {visibleRecentBills.length > 0 && (
                    <TouchableOpacity
                      style={styles.recentViewAllBtn}
                      onPress={() => navigation.navigate('History')}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.recentViewAllText}>{t('home.viewAll')}</Text>
                      <ChevronRight size={15} color={colors.primary} />
                    </TouchableOpacity>
                  )}
                </View>

                {visibleRecentBills.length > 0 ? (
                  visibleRecentBills.slice(0, 5).map(bill => (
                    <RecentTransactionCard
                      key={bill.id}
                      bill={bill}
                      onPress={() => handleRecentBillPress(bill)}
                    />
                  ))
                ) : (
                  <Card style={styles.noTransactionsCard}>
                    <View style={styles.noTransactionsIconCircle}>
                      <ReceiptIndianRupee size={24} color={colors.primary} />
                    </View>
                    <Text style={styles.noTransactionsTitle}>
                      {t('billing.noTransactionsTitle')}
                    </Text>
                    <Text style={styles.noTransactionsDesc}>
                      {t('billing.noTransactionsDesc')}
                    </Text>
                  </Card>
                )}
              </View>
            </>
          )}

          {cart.length > 0 && (
            <>
              {/* Cart Header */}
              <View style={styles.cartHeaderRow}>
                <View style={styles.cartHeaderTitleWrap}>
                  <Text style={styles.cartSectionTitle}>{t('billing.itemsInBillLabel')}</Text>
                  <View style={styles.cartCountPill}>
                    <Text style={styles.cartCountPillText}>{cart.length}</Text>
                  </View>
                </View>

                <View style={styles.cartHeaderActions}>
                  <TouchableOpacity
                    style={styles.addManualBtn}
                    onPress={() => setShowManualForm(true)}
                    activeOpacity={0.75}
                  >
                    <Plus size={14} color={colors.primary} />
                    <Text style={styles.addManualChipText}>{t('billing.addManually')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.clearAllBtn}
                    onPress={handleClearCart}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.clearCartText}>{t('billing.clearAll')}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Cart Items List */}
              {cart.map((item, index) => {
                const itemUnit = item.unit || 'pcs';
                const displayUnit = getCanonicalDisplayUnit(itemUnit);
                const localizedDisplayUnit = translateUnit(displayUnit);
                const localizedItemUnit = translateUnit(itemUnit);
                const isConvertedDisplay = displayUnit !== itemUnit;
                const displayQty = isConvertedDisplay
                  ? convertQuantity(item.quantity, itemUnit, displayUnit)
                  : Number(item.quantity) || 0;
                const displayUnitPrice = isConvertedDisplay
                  ? convertUnitPrice(item.unitPrice, itemUnit, displayUnit)
                  : Number(item.unitPrice) || 0;
                const itemTotal =
                  Number(item.quantity) * Number(item.unitPrice) - Number(item.discount || 0);
                const calculatedItem = billSummary.items[index];
                const itemTaxAmount = calculatedItem ? Number(calculatedItem.taxAmount) || 0 : 0;
                const selectableUnits = getSelectableUnitsForProduct(
                  item.baseUnit ? { unit: item.baseUnit } : null
                );
                const pieceMode = isPieceUnit(itemUnit);
                const itemImageUri = item?.imageUri || '';
                const showItemImage = Boolean(itemImageUri && !failedImageUris[itemImageUri]);
                const itemKey = item.cartItemId || `${item.id}-${index}`;
                const hasItemDiscount = (Number(item.discount) || 0) > 0;
                return (
                  <Card key={itemKey} style={styles.cartItemCard}>
                    {/* Row 1: Thumb + Name/Rate + Line Total */}
                    <View style={styles.cartItemTop}>
                      {showItemImage ? (
                        <Image
                          style={styles.productImage}
                          source={{ uri: itemImageUri }}
                          resizeMode="cover"
                          onError={() =>
                            setFailedImageUris(prev => ({ ...prev, [itemImageUri]: true }))
                          }
                        />
                      ) : (
                        <View style={styles.productThumbBox}>
                          <Package size={20} color={colors.primary} />
                          <Text style={styles.productThumbUnit} numberOfLines={1}>
                            {localizedDisplayUnit}
                          </Text>
                        </View>
                      )}

                      <View style={styles.cartItemContent}>
                        <Text style={styles.itemName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.itemMeta} numberOfLines={1}>
                          {isConvertedDisplay
                            ? `${formatQuantity(displayQty)} ${localizedDisplayUnit} • `
                            : ''}
                          ₹{formatUnitPrice(displayUnitPrice)}{' '}
                          {t('billing.perUnit', { unit: localizedDisplayUnit })}
                        </Text>
                        {item.taxPercentage > 0 && (
                          <Text style={styles.taxInlineCompact} numberOfLines={1}>
                            GST {item.taxPercentage}% •{' '}
                            {t('billing.taxInlineAmount', {
                              amount: itemTaxAmount.toFixed(2),
                            })}
                          </Text>
                        )}
                      </View>

                      <Text style={styles.itemTotalAmount}>
                        ₹{Math.max(0, itemTotal).toFixed(2)}
                      </Text>
                    </View>

                    {/* Row 2: Pill Stepper + Dashed Discount Pill + Trash */}
                    <View style={styles.cartItemMiddle}>
                      <View style={styles.stepperContainer}>
                        <TouchableOpacity
                          style={styles.stepMinusBtn}
                          onPress={() => updateQuantity(index, -1)}
                          activeOpacity={0.75}
                        >
                          <Minus size={14} color={colors.text} />
                        </TouchableOpacity>
                        <View style={styles.stepValueWrap}>
                          <TextInput
                            value={item.quantityText ?? String(item.quantity)}
                            onChangeText={val => setItemQuantityText(index, val)}
                            onEndEditing={() => finalizeItemQuantity(index)}
                            keyboardType={pieceMode ? 'number-pad' : 'decimal-pad'}
                            selectTextOnFocus
                            style={styles.stepQtyInput}
                          />
                          <Text style={styles.stepUnit}>{localizedItemUnit}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.stepPlusBtn}
                          onPress={() => updateQuantity(index, 1)}
                          activeOpacity={0.8}
                        >
                          <Plus size={14} color={colors.textInverse} />
                        </TouchableOpacity>
                      </View>

                      {billingSettings.allowItemDiscount !== false ? (
                        <Pressable
                          style={[
                            styles.itemDiscountWrapper,
                            hasItemDiscount && styles.itemDiscountWrapperActive,
                          ]}
                          onPress={() => discountInputRefs.current[itemKey]?.focus?.()}
                        >
                          <Tag
                            size={13}
                            color={hasItemDiscount ? colors.primary : colors.textSecondary}
                            style={styles.discIcon}
                          />
                          <Text
                            style={[styles.discLabel, hasItemDiscount && styles.discLabelActive]}
                            numberOfLines={1}
                          >
                            {t('billing.discShortLabel')}
                          </Text>
                          <TextInput
                            ref={ref => {
                              if (ref) {
                                discountInputRefs.current[itemKey] = ref;
                              } else {
                                delete discountInputRefs.current[itemKey];
                              }
                            }}
                            placeholder="0"
                            placeholderTextColor={colors.textMuted}
                            value={
                              item.discountText !== undefined
                                ? item.discountText
                                : item.discount
                                  ? String(item.discount)
                                  : ''
                            }
                            onChangeText={val => updateItemDiscount(index, val)}
                            onEndEditing={() => finalizeItemDiscount(index)}
                            keyboardType="decimal-pad"
                            selectTextOnFocus
                            style={styles.itemDiscTextInput}
                          />
                        </Pressable>
                      ) : (
                        <View style={styles.discountSpacer} />
                      )}

                      <TouchableOpacity
                        onPress={() => removeItem(index)}
                        style={styles.deleteButton}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Trash2 size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </Card>
                );
              })}

              {/* Add More Items Section */}
              <View style={styles.addMoreSection}>
                <View style={styles.addMoreIllustrationWrap}>
                  <Svg
                    width={140}
                    height={76}
                    viewBox="0 0 140 76"
                    style={styles.addMoreBlobSvg}
                  >
                    <Path
                      d="M44 16 C56 8, 72 15, 78 13 C90 9, 108 16, 109 30 C118 33, 121 48, 110 56 C98 64, 80 58, 69 61 C55 66, 36 62, 32 49 C24 44, 24 27, 37 22 Z"
                      fill="#D2EDE0"
                      opacity={0.75}
                    />
                    <Circle cx={16} cy={52} r={2.2} fill="#BCE3D0" />
                    <Circle cx={123} cy={29} r={2.8} fill="#BCE3D0" />
                    <Line
                      x1={47}
                      y1={10}
                      x2={53}
                      y2={17}
                      stroke={colors.primary}
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                    <Line
                      x1={39}
                      y1={19}
                      x2={46}
                      y2={22}
                      stroke={colors.primary}
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  </Svg>
                  <ShoppingCart size={36} color={colors.primary} strokeWidth={2.2} />
                </View>
                <Text style={styles.addMoreTitle}>{t('billing.addMoreTitle')}</Text>
                <Text style={styles.addMoreSubtitle}>{t('billing.addMoreSub')}</Text>
              </View>
            </>
          )}
        </ScrollView>

        {/* Bottom Floating Payable Bar + Expandable Summary */}
        {cart.length > 0 && (
          <View style={styles.bottomSection}>
            {summaryExpanded && (
              <View style={[styles.summaryCard, shadows.card]}>
                <View style={styles.summaryTopBlock}>
                  <Text style={styles.summaryCardHeading}>{t('billing.billSummary')}</Text>

                  <View style={styles.summaryLine}>
                    <Text style={styles.summaryLabel}>{t('billing.subtotalLabel')}</Text>
                    <Text style={styles.summaryValue}>₹{billSummary.subtotal.toFixed(2)}</Text>
                  </View>

                  {billSummary.itemDiscountTotal + billSummary.billDiscount > 0 && (
                    <View style={styles.summaryLine}>
                      <Text style={styles.summaryLabel}>{t('billing.totalDiscountsLabel')}</Text>
                      <Text style={[styles.summaryValue, styles.discountValueText]}>
                        -₹{(billSummary.itemDiscountTotal + billSummary.billDiscount).toFixed(2)}
                      </Text>
                    </View>
                  )}

                  {billSummary.taxTotal > 0 && (
                    <View style={styles.summaryLine}>
                      <Text style={styles.summaryLabel}>{t('billing.gstTaxLabel')}</Text>
                      <Text style={styles.summaryValue}>₹{billSummary.taxTotal.toFixed(2)}</Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            <View style={[styles.floatingCheckoutCard, shadows.modal]}>
              <TouchableOpacity
                style={styles.totalPayableTrigger}
                onPress={() => setSummaryExpanded(prev => !prev)}
                activeOpacity={0.75}
              >
                <View style={styles.totalPayableLabelRow}>
                  <Text style={styles.totalPayableCaption}>
                    {t('billing.totalPayableLabel')}
                  </Text>
                  {summaryExpanded ? (
                    <ChevronDown size={14} color={colors.textSecondary} />
                  ) : (
                    <ChevronUp size={14} color={colors.textSecondary} />
                  )}
                </View>
                <Text style={styles.totalPayableAmount}>
                  ₹{billSummary.finalAmount.toFixed(2)}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.completeBillButton, shadows.button]}
                onPress={handleProceedToPayment}
                activeOpacity={0.85}
              >
                <Text style={styles.completeBillButtonText} numberOfLines={1}>
                  {t('billing.proceedToPayment')}
                </Text>
                <ArrowRight size={17} color={colors.textInverse} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Add Product Manually Popup Modal */}
        <Modal
          visible={showManualForm}
          onClose={handleCloseManualModal}
          title={t('billing.addManualTitle')}
          subtitle={t('billing.addManualSubtitle')}
          footer={
            <Button
              title={t('billing.addToBill')}
              onPress={handleAddManualItem}
              variant="primary"
              size="md"
              icon={<Plus size={18} color={colors.textInverse} />}
            />
          }
        >
          <View>
            {manualError ? (
              <View style={styles.manualErrorBox}>
                <Text style={styles.manualErrorText}>{manualError}</Text>
              </View>
            ) : null}

            <View style={styles.manualNameWrapper}>
              <Input
                label={t('billing.productNameLabel')}
                placeholder={t('billing.productNamePlaceholder')}
                value={manualName}
                onChangeText={handleManualNameChange}
                onClear={() => handleManualNameChange('')}
              />

              {manualSuggestions.length > 0 && (
                <View style={[styles.manualSuggestionsDropdown, shadows.modal]}>
                  {manualSuggestions.map((item, idx) => {
                    const productUnit = item.unit || 'pcs';
                    const displayProductUnit = translateUnit(productUnit);
                    const isLast = idx === manualSuggestions.length - 1;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={[
                          styles.searchResultRow,
                          isLast && styles.manualSuggestionRowLast,
                        ]}
                        onPress={() => handleSelectManualProduct(item)}
                        activeOpacity={0.75}
                      >
                        <View style={styles.manualSuggestionInfo}>
                          <Text style={styles.searchResultName} numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Text style={styles.searchResultMeta} numberOfLines={1}>
                            {item.barcode ? `${item.barcode} • ` : ''}
                            {translateCategory(item.category)} • {t('common.stock')}: {item.stockQuantity} {displayProductUnit}
                          </Text>
                        </View>
                        <View style={styles.searchResultRight}>
                          <Text style={styles.searchResultPrice}>
                            ₹{Number(item.sellingPrice).toFixed(2)}
                          </Text>
                          <Text style={styles.searchResultUnit}>/ {displayProductUnit}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>

            <View style={styles.manualRow}>
              <Input
                label={t('billing.pricePerUnitLabel', { unit: translateUnit(manualUnit || 'pcs') })}
                placeholder={t('billing.pricePlaceholder')}
                value={manualPrice}
                onChangeText={val => {
                  if (!selectedManualProduct) {
                    updateManualField(setManualPrice)(val);
                  }
                }}
                editable={!selectedManualProduct}
                suffix={selectedManualProduct ? <Lock size={14} color={colors.textMuted} /> : null}
                keyboardType="decimal-pad"
                containerStyle={styles.manualPriceInput}
              />
              <Input
                label={
                  isPieceUnit(manualUnit)
                    ? t('billing.countLabel', { unit: translateUnit(manualUnit || 'pcs') })
                    : t('billing.quantityLabel', { unit: translateUnit(manualUnit || 'pcs') })
                }
                placeholder={t('billing.quantityPlaceholder')}
                value={manualQty}
                onChangeText={handleManualQtyChange}
                keyboardType={isPieceUnit(manualUnit) ? 'number-pad' : 'decimal-pad'}
                containerStyle={styles.manualQtyInput}
              />
            </View>

            <Text style={styles.manualUnitLabel}>
              {t('billing.unitLabel')}
              {selectedManualProduct?.unit
                ? t('billing.productUnitHint', { unit: translateUnit(selectedManualProduct.unit) })
                : t('billing.allUnitsHint')}
            </Text>
            <View style={styles.manualUnitRow}>
              {availableManualUnits.map(u => {
                const active = manualUnit === u;
                const unitLabel = translateUnit(u) || getUnitChipLabel(u);
                return (
                  <TouchableOpacity
                    key={u}
                    style={[styles.unitChip, active && styles.unitChipActive]}
                    onPress={() => handleSelectManualUnit(u)}
                  >
                    <Text style={[styles.unitChipText, active && styles.unitChipTextActive]}>
                      {unitLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </Modal>

        {/* Paused Bills Modal */}
        <Modal
          visible={pausedModalVisible}
          onClose={() => setPausedModalVisible(false)}
          title={t('billing.pausedModalTitle')}
          subtitle={t('billing.pausedModalSub')}
        >
          <View>
            {pausedBills.map(paused => {
              const firstNames = (paused.cart || [])
                .slice(0, 2)
                .map(i => i.name)
                .filter(Boolean)
                .join(', ');
              const extraCount = Math.max(0, (paused.cart || []).length - 2);
              const itemsPreview =
                extraCount > 0
                  ? `${firstNames} ${t('billing.pausedItemsMore', { count: extraCount })}`
                  : firstNames;
              const timeStr = paused.pausedAt
                ? new Date(paused.pausedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';

              return (
                <View key={paused.id} style={styles.pausedItemCard}>
                  <View style={styles.pausedItemHeader}>
                    <View style={styles.pausedItemTitleWrap}>
                      <Text style={styles.pausedCustomerName} numberOfLines={1}>
                        {paused.customer?.name ? paused.customer.name : t('home.walkInCustomer')}
                      </Text>
                      <View style={styles.pausedTimeRow}>
                        <Clock size={12} color={colors.textSecondary} />
                        <Text style={styles.pausedTimeText}>
                          {timeStr} • {paused.itemCount}{' '}
                          {paused.itemCount === 1 ? t('common.item') : t('common.items')}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.pausedAmountText}>
                      ₹{Number(paused.totalAmount || 0).toFixed(2)}
                    </Text>
                  </View>

                  {itemsPreview ? (
                    <Text style={styles.pausedItemsPreview} numberOfLines={1}>
                      {itemsPreview}
                    </Text>
                  ) : null}

                  <View style={styles.pausedCardActions}>
                    <TouchableOpacity
                      style={styles.discardPausedBtn}
                      onPress={() => handleDiscardPausedBill(paused)}
                    >
                      <Trash2 size={16} color={colors.danger} />
                    </TouchableOpacity>
                    <Button
                      title={t('billing.resumeBtn')}
                      onPress={() => handleResumePausedBill(paused)}
                      variant="primary"
                      size="sm"
                      icon={<Play size={14} color={colors.textInverse} />}
                      style={styles.resumePausedBtn}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </Modal>

        {/* Scanner Modal */}
        <ScannerModal
          visible={scannerVisible}
          onClose={() => setScannerVisible(false)}
          onBarcodeScanned={handleBarcodeScanned}
          onSearchCatalog={() => {
            setScannerVisible(false);
            if (searchFocusTimerRef.current) {
              clearTimeout(searchFocusTimerRef.current);
            }
            searchFocusTimerRef.current = setTimeout(() => {
              searchInputRef.current?.focus();
            }, 150);
          }}
          billItemCount={cart.length}
          billTotalAmount={billSummary.finalAmount}
          lastAddedName={lastScannedName || cart[cart.length - 1]?.name || ''}
          onViewBill={() => setScannerVisible(false)}
        />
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
  },
  topHeaderContainer: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    zIndex: 20,
  },
  brandHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  brandLogoBadge: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  brandTitle: {
    fontFamily: fonts.extraBold,
    color: colors.text,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: 0.3,
  },
  headerActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerPauseButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#E2EAE6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchContainer: {
    flex: 1,
    position: 'relative',
    marginRight: spacing.sm,
  },
  searchInputContainer: {
    marginBottom: 0,
  },
  searchInput: {
    minHeight: 46,
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    borderColor: '#E2EAE6',
  },
  filterToggleBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#E2EAE6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterToggleBtnActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primary,
  },
  searchDropdown: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    maxHeight: 280,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 100,
    overflow: 'hidden',
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  searchResultName: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 14,
  },
  searchResultInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  searchResultMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  searchResultRight: {
    alignItems: 'flex-end',
    marginRight: spacing.sm,
  },
  searchResultPrice: {
    ...typography.bodyBold,
    color: colors.primary,
    fontSize: 15,
  },
  searchResultUnit: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
  },
  addIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerButton: {
    flexDirection: 'row',
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerButtonText: {
    ...typography.bodyBold,
    color: colors.textInverse,
    fontSize: 14,
    marginLeft: 7,
  },
  cartList: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  cartListContent: {
    paddingBottom: spacing.lg,
  },
  emptyCartScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: spacing.lg,
  },
  startBillCard: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
    borderRadius: radii.xxl,
    borderColor: '#E5EFEA',
    alignItems: 'center',
  },
  startBillCardCompact: {
    paddingVertical: spacing.lg + 2,
    marginTop: spacing.xs,
  },
  recentSection: {
    marginTop: spacing.lg,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm + 2,
  },
  recentSectionTitle: {
    ...typography.h3,
    color: colors.text,
    fontSize: 16.5,
  },
  recentViewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recentViewAllText: {
    ...typography.captionBold,
    color: colors.primary,
    fontSize: 13,
    marginRight: 2,
  },
  noTransactionsCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.xl,
    borderColor: '#E5EFEA',
  },
  noTransactionsIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm + 2,
  },
  noTransactionsTitle: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 4,
  },
  noTransactionsDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12.5,
    textAlign: 'center',
  },
  startBillIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
    position: 'relative',
  },
  startBillPlusBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startBillTitle: {
    ...typography.h2,
    color: colors.text,
    fontSize: 21,
    textAlign: 'center',
    marginBottom: spacing.xs + 2,
  },
  startBillSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 260,
    marginBottom: spacing.xl,
  },
  startScanButton: {
    width: '100%',
    height: 50,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  startScanButtonText: {
    ...typography.bodyBold,
    color: colors.textInverse,
    fontSize: 15,
    marginLeft: spacing.sm,
  },
  startSecondaryRow: {
    flexDirection: 'row',
    width: '100%',
  },
  startSecondaryBtnLeft: {
    flex: 1,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#DDE7E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    marginRight: spacing.sm,
  },
  startSecondaryBtnRight: {
    flex: 1,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#DDE7E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  startSecondaryBtnText: {
    ...typography.captionBold,
    color: colors.text,
    fontSize: 12.5,
    marginLeft: 6,
  },
  emptyBottomSection: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
  },
  emptyBottomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  emptyBottomTotalWrap: {
    marginRight: spacing.md,
  },
  emptyBottomLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12,
  },
  emptyBottomAmount: {
    ...typography.h2,
    color: colors.text,
    fontSize: 21,
    marginTop: 1,
  },
  disabledProceedBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DCECE5',
    borderRadius: radii.full,
    height: 46,
    paddingHorizontal: spacing.md,
  },
  disabledProceedBtnText: {
    ...typography.bodyBold,
    color: colors.textSecondary,
    fontSize: 13.5,
    marginRight: 6,
  },
  manualErrorBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  manualErrorText: {
    ...typography.captionBold,
    color: colors.danger,
  },
  manualRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  manualNameWrapper: {
    position: 'relative',
    zIndex: 15,
  },
  manualSuggestionsDropdown: {
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    overflow: 'hidden',
  },
  manualSuggestionRowLast: {
    borderBottomWidth: 0,
  },
  manualSuggestionInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  manualPriceInput: {
    flex: 1,
    marginRight: spacing.sm,
  },
  manualQtyInput: {
    width: 110,
  },
  manualUnitLabel: {
    ...typography.captionBold,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  manualUnitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: scaleToPixel(8),
  },
  unitChip: {
    alignItems: 'center',
    justifyContent: 'center',
    width: scaleToPixel(70),
    height: scaleToPixel(40),
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  unitChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  unitChipText: {
    ...typography.captionBold,
    color: colors.primaryHover,
  },
  unitChipTextActive: {
    color: colors.textInverse,
  },
  cartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  cartHeaderTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  cartCountPill: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: spacing.sm,
  },
  cartCountPillText: {
    ...typography.captionBold,
    color: colors.textInverse,
    fontSize: 11.5,
  },
  cartHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addManualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 4,
    marginRight: spacing.sm,
  },
  addManualChipText: {
    ...typography.captionBold,
    color: colors.primary,
    fontSize: 12.5,
    marginLeft: 3,
  },
  clearAllBtn: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
  },
  cartSectionTitle: {
    ...typography.h3,
    color: colors.text,
    fontSize: 16,
  },
  clearCartText: {
    ...typography.captionBold,
    color: colors.danger,
    fontSize: 12.5,
  },
  cartItemCard: {
    padding: spacing.md + 2,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    borderColor: '#E5EFEA',
  },
  cartItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  productImage: {
    width: scaleToPixel(48),
    height: scaleToPixel(48),
    aspectRatio: 1,
    borderRadius: 14,
    marginRight: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  productThumbBox: {
    width: scaleToPixel(48),
    height: scaleToPixel(48),
    borderRadius: 14,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    paddingHorizontal: 4,
  },
  productThumbUnit: {
    ...typography.captionBold,
    color: colors.primaryHover,
    fontSize: 9.5,
    marginTop: 1,
    textTransform: 'uppercase',
  },
  cartItemContent: {
    flex: 1,
    marginRight: spacing.sm,
  },
  itemName: {
    fontFamily: fonts.bold,
    color: colors.text,
    fontSize: 15.5,
    lineHeight: 20,
  },
  itemMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  taxInlineCompact: {
    ...typography.captionBold,
    color: colors.primaryHover,
    fontSize: 11,
    marginTop: 2,
  },
  deleteButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cartUnitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
  },
  cartUnitChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    marginRight: spacing.xs + 2,
  },
  cartUnitChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  cartUnitChipText: {
    ...typography.captionBold,
    color: colors.primaryHover,
    fontSize: 11.5,
  },
  cartUnitChipTextActive: {
    color: colors.textInverse,
  },
  cartItemMiddle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F7F5',
    borderRadius: radii.full,
    padding: 2,
    flexShrink: 0,
  },
  stepMinusBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  stepPlusBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
  },
  stepQtyInput: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 13.5,
    minWidth: 18,
    maxWidth: 46,
    paddingVertical: 0,
    paddingHorizontal: 1,
    includeFontPadding: false,
    textAlignVertical: 'center',
    textAlign: 'center',
  },
  stepUnit: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 13,
    marginLeft: 2,
  },
  itemTotalAmount: {
    fontFamily: fonts.bold,
    color: colors.primary,
    fontSize: 18,
    lineHeight: 22,
  },
  itemDiscountWrapper: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    height: 34,
    paddingHorizontal: 8,
    marginHorizontal: 6,
    backgroundColor: '#FAFDFB',
  },
  itemDiscountWrapperActive: {
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySubtle,
  },
  discountSpacer: {
    flex: 1,
  },
  discIcon: {
    flexShrink: 0,
  },
  discLabel: {
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
    fontSize: 12,
    marginLeft: 4,
    flexShrink: 0,
  },
  discLabelActive: {
    color: colors.primaryHover,
  },
  itemDiscTextInput: {
    flex: 1,
    minWidth: 26,
    height: 34,
    fontFamily: fonts.bold,
    color: colors.text,
    fontSize: 12.5,
    paddingVertical: 0,
    paddingHorizontal: 3,
    includeFontPadding: false,
    textAlignVertical: 'center',
    textAlign: 'left',
  },
  addMoreSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xs,
  },
  addMoreIllustrationWrap: {
    width: 140,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  addMoreBlobSvg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  addMoreTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
    marginBottom: 2,
  },
  addMoreSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  bottomSection: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  floatingCheckoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  totalPayableTrigger: {
    flexShrink: 1,
    marginRight: spacing.md,
  },
  totalPayableLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  totalPayableCaption: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12.5,
    marginRight: 4,
  },
  totalPayableAmount: {
    fontFamily: fonts.extraBold,
    color: colors.primary,
    fontSize: 22,
    lineHeight: 28,
    marginTop: 1,
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  summaryTopBlock: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm + 2,
  },
  summaryCardHeading: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
    marginBottom: spacing.xs + 2,
  },
  summaryLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 3,
  },
  summaryLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 13.5,
  },
  summaryValue: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 13.5,
  },
  discountValueText: {
    color: colors.danger,
  },
  completeBillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 16,
    height: 48,
    paddingHorizontal: spacing.lg + 2,
  },
  completeBillButtonText: {
    ...typography.bodyBold,
    color: colors.textInverse,
    fontSize: 15,
    marginRight: 6,
  },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF9E7',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE6A8',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  pausedBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  pausedBannerText: {
    ...typography.captionBold,
    color: '#92400E',
    fontSize: 13,
    marginLeft: spacing.sm,
  },
  pausedBannerAction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pausedBannerActionText: {
    ...typography.captionBold,
    color: '#B45309',
    fontSize: 13,
    marginRight: 2,
  },
  pausedItemCard: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm + 2,
  },
  pausedItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  pausedItemTitleWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  pausedCustomerName: {
    ...typography.bodyBold,
    color: colors.text,
    fontSize: 15,
  },
  pausedTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  pausedTimeText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginLeft: 4,
  },
  pausedAmountText: {
    ...typography.bodyBold,
    color: colors.primary,
    fontSize: 16,
  },
  pausedItemsPreview: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  pausedCardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  discardPausedBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  resumePausedBtn: {
    minWidth: 110,
  },
});
