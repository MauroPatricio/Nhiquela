import { createSlice, createSelector } from '@reduxjs/toolkit';

const BASKET_STORAGE_KEY = 'nhiquela_web_basket';

const buildCartKey = (item) => {
  const pkgName = item?.packagingOption?.name ? String(item.packagingOption.name).trim() : '';
  return `${item?._id || ''}::${pkgName}`;
};

function calculateUnitValues(item) {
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
    const { price, discount, earnings } = calculateUnitValues(item);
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
};

function loadPersistedState() {
  try {
    if (typeof localStorage === 'undefined') return emptyState;
    const raw = localStorage.getItem(BASKET_STORAGE_KEY);
    if (!raw) return emptyState;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return emptyState;
    const hydrated = { ...emptyState, ...parsed };
    recalculateTotals(hydrated);
    return hydrated;
  } catch {
    return emptyState;
  }
}

function persistState(state) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify({
      items: state.items,
      sellers: state.sellers,
      currentSellerId: state.currentSellerId,
      address: state.address,
      deliverPrice: state.deliverPrice,
    }));
  } catch {
    // ignore storage quota errors
  }
}

const basketSlice = createSlice({
  name: 'basket',
  initialState: loadPersistedState(),
  reducers: {
    addToBasket: (state, action) => {
      const newItem = action.payload;
      const sellerId = newItem?.seller?._id || (typeof newItem?.seller === 'string' ? newItem.seller : null);

      if (!newItem?._id || !sellerId) {
        return;
      }

      const normalizedSeller = typeof newItem.seller === 'object'
        ? newItem.seller
        : { _id: sellerId, name: newItem.vendor || 'Fornecedor' };

      if (state.currentSellerId !== null && String(state.currentSellerId) !== String(sellerId)) {
        return;
      }

      const qtyToAdd = Math.max(0.01, Number(newItem.quantity || 1));
      const { price } = calculateUnitValues(newItem);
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
        state.currentSellerId = sellerId;
      }
      if (!state.sellers.some((s) => String(s?._id) === String(sellerId))) {
        state.sellers.push(normalizedSeller);
      }

      recalculateTotals(state);
      persistState(state);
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
      persistState(state);
    },

    removeFromBasket: (state, action) => {
      const payload = action.payload || {};
      const targetKey = payload.cartKey || (payload._id ? buildCartKey(payload) : null);
      const index = state.items.findIndex((item) =>
        targetKey ? (item.cartKey || buildCartKey(item)) === targetKey : item._id === payload._id
      );

      if (index >= 0) {
        state.items.splice(index, 1);
        if (state.items.length === 0) {
          Object.assign(state, emptyState);
        } else {
          recalculateTotals(state);
        }
        persistState(state);
      }
    },

    addTotalToPay: (state, action) => { state.payment = action.payload ?? 0; },
    addIva: (state, action) => { state.iva = action.payload ?? 0; },
    addDeliverPrice: (state, action) => { state.deliverPrice = action.payload ?? 0; },
    addAddress: (state, action) => { state.address = action.payload ?? ''; },

    clearBasket: (state) => {
      Object.assign(state, emptyState);
      persistState(state);
    },

    clearSellers: (state) => { state.sellers = []; },

    removeSeller: (state, action) => {
      const sellerId = action.payload;
      if (!sellerId) return;
      state.sellers = state.sellers.filter((seller) => seller?._id !== sellerId);
      persistState(state);
    },

    addSellers: (state, action) => {
      const newSeller = action.payload?.seller;
      if (!newSeller?._id) return;
      if (!state.sellers.some((seller) => seller?._id === newSeller._id)) {
        state.sellers.push(newSeller);
      }
    },
  },
});

export const {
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

export const selectBasketItemsWithId = createSelector(
  [selectBasketItems, (_, id) => id],
  (items, id) => items.filter((item) => item?._id === id)
);

export const selectItemsBySellerId = createSelector(
  [selectBasketItems, (_, sellerId) => sellerId],
  (items, sellerId) => items.filter((item) => item?.seller?._id === sellerId)
);

export default basketSlice.reducer;
