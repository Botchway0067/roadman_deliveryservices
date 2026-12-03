import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { Product } from '@/types/api';

export type CartLine = {
  product: Product;
  quantity: number;
};

type CartState = {
  lines: CartLine[];
  vendorId: string | null;
  vendorName: string | null;
  add: (product: Product, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
};

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      lines: [],
      vendorId: null,
      vendorName: null,
      add: (product, quantity = 1) => {
        const state = get();
        const isSameVendor = !state.vendorId || state.vendorId === product.vendor_id;
        const baseLines = isSameVendor ? state.lines : [];
        const existing = baseLines.find((line) => line.product.id === product.id);
        const lines = existing
          ? baseLines.map((line) =>
              line.product.id === product.id
                ? { ...line, quantity: Math.min(50, line.quantity + quantity) }
                : line,
            )
          : [...baseLines, { product, quantity }];
        set({
          lines,
          vendorId: product.vendor_id,
          vendorName: product.vendor_name,
        });
      },
      setQuantity: (productId, quantity) => {
        const lines = get()
          .lines.map((line) =>
            line.product.id === productId
              ? { ...line, quantity: Math.max(1, Math.min(50, quantity)) }
              : line,
          )
          .filter((line) => line.quantity > 0);
        set({ lines });
      },
      remove: (productId) => {
        const lines = get().lines.filter((line) => line.product.id !== productId);
        set({
          lines,
          vendorId: lines.length ? get().vendorId : null,
          vendorName: lines.length ? get().vendorName : null,
        });
      },
      clear: () => set({ lines: [], vendorId: null, vendorName: null }),
    }),
    {
      name: 'roadman-cart-v1',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

export function cartSubtotal(lines: CartLine[]) {
  return lines.reduce((total, line) => total + line.product.price_pesewas * line.quantity, 0);
}

export function cartItemCount(lines: CartLine[]) {
  return lines.reduce((total, line) => total + line.quantity, 0);
}
