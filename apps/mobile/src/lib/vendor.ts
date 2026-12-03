import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { queryKeys } from './query';
import type { VendorOrder, VendorProduct, VendorProfile, VendorRequestOffer } from '@/types/api';

export function useVendorProfile() {
  return useQuery({
    queryKey: queryKeys.vendorProfile,
    queryFn: async () => (await api.get<VendorProfile>('/vendor/profile')).data,
  });
}

export function useVendorOrders(poll = false) {
  return useQuery({
    queryKey: queryKeys.vendorOrders,
    queryFn: async () => (await api.get<VendorOrder[]>('/vendor/orders')).data,
    refetchInterval: poll ? 15_000 : false,
  });
}

export function useVendorProducts() {
  return useQuery({
    queryKey: queryKeys.vendorProducts,
    queryFn: async () => (await api.get<VendorProduct[]>('/vendor/products')).data,
  });
}

export function useVendorRequests(poll = false) {
  return useQuery({
    queryKey: queryKeys.vendorRequests,
    queryFn: async () => (await api.get<VendorRequestOffer[]>('/vendor/requests')).data,
    refetchInterval: poll ? 15_000 : false,
  });
}

export function vendorOrderAction(status: string): { label: string; next: string } | null {
  if (status === 'placed' || status === 'paid') return { label: 'Accept order', next: 'accepted' };
  if (status === 'accepted') return { label: 'Start preparing', next: 'preparing' };
  if (status === 'preparing') return { label: 'Mark ready for pickup', next: 'ready' };
  return null;
}
