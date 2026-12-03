import { createSlice, createSelector } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { showAlert } from '../utils/webCompat';

const BASKET_STORAGE_KEY = 'nhiquela_mobile_basket';

const buildCartKey = (item) => {
  const pkgName = item?.packagingOption?.name ? String(item.packagingOption.name).trim() : '';
  return `${item?._id || ''}::${pkgName}`;
};

function calculateValues(item) {
  if (!item) return { price: 0, discount: 0, earnings: 0 };

  const basePrice = Number(item?.packagingOption?.price ?? item?.price ?? 0);
  const price = Number.isFinite(basePrice) ? basePrice : 0;
  const discount = item?.onSale ? Number(item?.discount || 0) : 0;
  const earnings = item?.onSale
    ? Number(item?.sellerEarningsAfterDiscount ?? price)
    : Number(item?.priceFromSeller ?? price);

  return { price, discount, earnings };
}

function recalculateTotals(state) {
  let totalItems = 0;
  let totalPrice = 0;
  let totalDiscount = 0;
  let totalEarnings = 0;

  state.items.forEach((item) => {
    const qty = Math.max(0.01, Number(item.quantity || 1));
    const { price, discount, earnings } = calculateValues(item);
    totalItems += qty;
    totalPrice += price * qty;
    totalDiscount += discount * qty;
    totalEarnings += earnings * qty;
  });

  state.totalItems = Math.round(totalItems * 100) / 100;
  state.price = Math.round(totalPrice * 100) / 100;
  state.totalPrice = Math.round(totalPrice * 100) / 100;
  state.discount = Math.round(totalDiscount * 100) / 100;
  state.totalSellerEarningsAfterDiscount = Math.round(totalEarnings * 100) / 100;
}

const emptyState = {
  items: [],
  payment: 0,
  iva: 0,
  deliverPrice: 0,
  sellers: [],
  address: '',
  totalItems: 0,
  totalPriceFromSeller: 0,
  sellerEarningsAfterDiscount: 0,
  totalSellerEarningsAfterDiscount: 0,
  totalPrice: 0,
  currentSellerId: null,
  onSale: false,
  discount: 0,
  price: 0,
  selectedVehicle: null,
};

function loadInitialBasketState() {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(BASKET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          const hydrated = { ...emptyState, ...parsed };
          recalculateTotals(hydrated);
          return hydrated;
        }
      }
    }
  } catch (_) {}
  return emptyState;
}

function persistBasketState(state) {
  try {
    const snapshot = JSON.stringify({
      items: state.items,
      sellers: state.sellers,
      currentSellerId: state.currentSellerId,
      address: state.address,
      deliverPrice: state.deliverPrice,
      selectedVehicle: state.selectedVehicle,
    });
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(BASKET_STORAGE_KEY, snapshot);
    } else {
      AsyncStorage.setItem(BASKET_STORAGE_KEY, snapshot).catch(() => {});
    }
  } catch (_) {}
}

const basketSlice = createSlice({
  name: 'basket',
  initialState: loadInitialBasketState(),
  reducers: {
    hydrateBasket: (state, action) => {
      const parsed = action.payload;
      if (parsed && Array.isArray(parsed.items)) {
        Object.assign(state, { ...emptyState, ...parsed });
        recalculateTotals(state);
      }
    },

    addToBasket: (state, action) => {
      const newItem = action.payload;
      const newSellerId = newItem?.seller?._id || (typeof newItem?.seller === 'string' ? newItem.seller : null);

      if (!newItem?._id || !newSellerId) {
        showAlert('Erro', 'Item inválido, não pode ser adicionado.');
        return;
      }

      const normalizedSeller = typeof newItem.seller === 'object'
        ? newItem.seller
        : { _id: newSellerId, name: newItem.sellerName || newItem.vendor || 'Fornecedor' };

      if (state.currentSellerId !== null && String(state.currentSellerId) !== String(newSellerId)) {
        showAlert(
          'Produtos de diferentes fornecedores',
          'Só é aceitável adicionar produtos do mesmo fornecedor ao carrinho!'
        );
        return;
      }

      const qtyToAdd = Math.max(0.01, Number(newItem.quantity || 1));
      const { price } = calculateValues(newItem);
      const cartKey = buildCartKey(newItem);

      const existing = state.items.find((item) => (item.cartKey || buildCartKey(item)) === cartKey);
      if (existing) {
        existing.quantity = Math.round((Number(existing.quantity || 1) + qtyToAdd) * 100) / 100;
        existing.price = price;
        if (newItem.packagingOption) existing.packagingOption = newItem.packagingOption;
      } else {
        state.items.push({
          ...newItem,
          seller: normalizedSeller,
          price,
          quantity: qtyToAdd,
          cartKey,
        });
      }

      if (state.currentSellerId === null) {
        state.currentSellerId = newSellerId;
      }

      if (!state.sellers.some((seller) => String(seller?._id) === String(newSellerId))) {
        state.sellers.push(normalizedSeller);
      }

      recalculateTotals(state);
      persistBasketState(state);
    },

    updateItemQuantity: (state, action) => {
      const { cartKey, _id, packagingOption, quantity } = action.payload || {};
      const targetKey = cartKey || `${_id || ''}::${packagingOption?.name ? String(packagingOption.name).trim() : ''}`;
      const index = state.items.findIndex((item) => (item.cartKey || buildCartKey(item)) === targetKey || (!cartKey && item._id === _id));
      if (index < 0) return;

      const nextQty = Number(quantity);
      if (!Number.isFinite(nextQty) || nextQty <= 0) {
        state.items.splice(index, 1);
      } else {
        state.items[index].quantity = Math.round(nextQty * 100) / 100;
      }

      if (state.items.length === 0) {
        Object.assign(state, emptyState);
      } else {
        recalculateTotals(state);
      }
      persistBasketState(state);
    },

    removeFromBasket: (state, action) => {
      const payload = action.payload || {};
      const targetKey = payload.cartKey || (payload.packagingOption ? buildCartKey(payload) : null);
      const index = state.items.findIndex((item) =>
        targetKey ? (item.cartKey || buildCartKey(item)) === targetKey : item?._id === payload?._id
      );

      if (index >= 0) {
        const currentQty = Number(state.items[index].quantity || 1);
        const decrementBy = Number(payload.decrementBy || 0);
        if (decrementBy > 0 && currentQty - decrementBy > 0) {
          state.items[index].quantity = Math.round((currentQty - decrementBy) * 100) / 100;
        } else {
          state.items.splice(index, 1);
        }

        if (state.items.length === 0) {
          Object.assign(state, emptyState);
        } else {
          recalculateTotals(state);
        }
        persistBasketState(state);
      }
    },

    addTotalToPay: (state, action) => { state.payment = action.payload ?? 0; },
    addIva: (state, action) => { state.iva = action.payload ?? 0; },
    addDeliverPrice: (state, action) => { state.deliverPrice = action.payload ?? 0; },
    addAddress: (state, action) => { state.address = action.payload ?? ''; },

    clearBasket: (state) => {
      Object.assign(state, emptyState);
      persistBasketState(state);
    },

    clearSellers: (state) => { state.sellers = []; },

    removeSeller: (state, action) => {
      const sellerId = action.payload?.sellerId || action.payload;
      if (!sellerId) return;
      state.sellers = state.sellers.filter((seller) => String(seller?._id) !== String(sellerId));
      persistBasketState(state);
    },

    addSellers: (state, action) => {
      const newSeller = action.payload?.seller;
      if (!newSeller?._id) return;

      if (!state.sellers.some((seller) => String(seller?._id) === String(newSeller._id))) {
        state.sellers.push(newSeller);
      }
    },

    setSelectedVehicle: (state, action) => {
      state.selectedVehicle = action.payload;
    },
  },
});

export const {
  hydrateBasket,
  addToBasket,
  updateItemQuantity,
  removeFromBasket,
  addTotalToPay,
  addIva,
  addDeliverPrice,
  addAddress,
  clearBasket,
  clearSellers,
  removeSeller,
  addSellers,
  setSelectedVehicle,
} = basketSlice.actions;

export const selectBasket = (state) => state.basket;
export const selectBasketItems = (state) => state.basket.items;
export const selectBasketTotal = (state) => state.basket.totalPrice;
export const selectTotalPriceFromSeller = (state) => state.basket.totalPriceFromSeller;
export const selectTotalItems = (state) => state.basket.totalItems;
export const selectSellers = (state) => state.basket.sellers;
export const selectAddress = (state) => state.basket.address;
export const selectDeliverPrice = (state) => state.basket.deliverPrice;
export const selectIva = (state) => state.basket.iva;
export const selectTotalToPay = (state) => state.basket.payment;
export const selectCurrentSellerId = (state) => state.basket.currentSellerId;
export const selectTotalSellerEarningsAfterDiscount = (state) => state.basket.totalSellerEarningsAfterDiscount;
export const selectSelectedVehicle = (state) => state.basket.selectedVehicle;

export const selectBasketItemsWithId = createSelector(
  [selectBasketItems, (_, id) => id],
  (items, id) => items.filter((item) => item?._id === id)
);

export const selectItemsBySellerId = createSelector(
  [selectBasketItems, (_, sellerId) => sellerId],
  (items, sellerId) => items.filter((item) => item?.seller?._id === sellerId)
);

export const getItemsBySellerId = (items, sellerId) =>
  (Array.isArray(items) ? items : []).filter((item) => item?.seller?._id === sellerId);

export default basketSlice.reducer;
