import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { queryKeys } from './query';
import type { Order, Product, VendorCategory } from '@/types/api';

export function useProducts(vendorId?: string) {
  return useQuery({
    queryKey: queryKeys.products(vendorId),
    queryFn: async () => {
      const { data } = await api.get<Product[]>('/products', {
        params: { limit: 200, ...(vendorId ? { vendor_id: vendorId } : {}) },
      });
      return data;
    },
  });
}

export function useCustomerOrders(poll = false) {
  return useQuery({
    queryKey: queryKeys.customerOrders,
    queryFn: async () => (await api.get<Order[]>('/orders')).data,
    refetchInterval: poll ? 12_000 : false,
  });
}

export type VendorSummary = {
  id: string;
  name: string;
  category: VendorCategory;
  products: Product[];
};

export function groupVendors(products: Product[]): VendorSummary[] {
  const map = new Map<string, VendorSummary>();
  for (const product of products) {
    const existing = map.get(product.vendor_id);
    if (existing) {
      existing.products.push(product);
    } else {
      map.set(product.vendor_id, {
        id: product.vendor_id,
        name: product.vendor_name,
        category: product.vendor_category,
        products: [product],
      });
    }
  }
  return [...map.values()].sort((a, b) => b.products.length - a.products.length);
}
