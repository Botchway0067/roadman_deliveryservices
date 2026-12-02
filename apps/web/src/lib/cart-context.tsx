"use client";

import { createContext, useCallback, useContext, useSyncExternalStore, useState } from "react";
import type { VendorCategory } from "./marketplace";

export type CartItem = {
  productId: string;
  vendorId: string;
  vendorName?: string;
  vendorCategory?: VendorCategory;
  name: string;
  pricePesewas: number;
  imageUrl: string | null;
  quantity: number;
};

type CartState = {
  items: CartItem[];
  itemCount: number;
  subtotalPesewas: number;
  isOpen: boolean;
  hydrated: boolean;
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
};

const CART_KEY = "roadman_cart_v1";
const EMPTY_ITEMS: CartItem[] = [];
const CartContext = createContext<CartState | null>(null);
const listeners = new Set<() => void>();

let storedItems: CartItem[] = EMPTY_ITEMS;
let isHydrated = false;

function isCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.productId === "string" &&
    typeof item.vendorId === "string" &&
    typeof item.name === "string" &&
    typeof item.pricePesewas === "number" &&
    Number.isFinite(item.pricePesewas) &&
    item.pricePesewas >= 0 &&
    (item.imageUrl === null || typeof item.imageUrl === "string") &&
    typeof item.quantity === "number" &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0
  );
}

function emitChange() {
  listeners.forEach((listener) => listener());
}

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    storedItems = Array.isArray(parsed) ? parsed.filter(isCartItem) : EMPTY_ITEMS;
  } catch {
    storedItems = EMPTY_ITEMS;
  }
  isHydrated = true;
  emitChange();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!isHydrated) loadCart();

  const onStorage = (event: StorageEvent) => {
    if (event.key === CART_KEY) loadCart();
  };
  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getItemsSnapshot() {
  return storedItems;
}

function getServerItemsSnapshot() {
  return EMPTY_ITEMS;
}

function getHydratedSnapshot() {
  return isHydrated;
}

function getServerHydratedSnapshot() {
  return false;
}

function commitItems(nextItems: CartItem[]) {
  storedItems = nextItems;
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(nextItems));
  } catch {
    emitChange();
    return;
  }
  emitChange();
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const items = useSyncExternalStore(subscribe, getItemsSnapshot, getServerItemsSnapshot);
  const hydrated = useSyncExternalStore(subscribe, getHydratedSnapshot, getServerHydratedSnapshot);
  const [isOpen, setIsOpen] = useState(false);

  const addItem = useCallback((item: Omit<CartItem, "quantity">, quantity = 1) => {
    const existing = storedItems.find((current) => current.productId === item.productId);
    if (existing) {
      commitItems(storedItems.map((current) =>
        current.productId === item.productId
          ? { ...current, quantity: current.quantity + quantity }
          : current,
      ));
    } else {
      commitItems([...storedItems, { ...item, quantity }]);
    }
    setIsOpen(true);
  }, []);

  const removeItem = useCallback((productId: string) => {
    commitItems(storedItems.filter((item) => item.productId !== productId));
  }, []);

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    if (quantity <= 0) {
      commitItems(storedItems.filter((item) => item.productId !== productId));
      return;
    }
    commitItems(storedItems.map((item) =>
      item.productId === productId ? { ...item, quantity } : item,
    ));
  }, []);

  const clearCart = useCallback(() => commitItems([]), []);
  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalPesewas = items.reduce((sum, item) => sum + item.pricePesewas * item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotalPesewas,
        isOpen,
        hydrated,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        openCart,
        closeCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
