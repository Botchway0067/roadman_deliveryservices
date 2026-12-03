import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryKeys = {
  me: ['auth', 'me'] as const,
  products: (vendorId?: string) => ['products', vendorId ?? 'all'] as const,
  riderProfile: ['rider', 'profile'] as const,
  riderOffers: ['rider', 'offers'] as const,
  riderJobs: ['rider', 'jobs'] as const,
  riderEarnings: ['rider', 'earnings'] as const,
  customerOrders: ['customer', 'orders'] as const,
  order: (id: string) => ['customer', 'order', id] as const,
  tracking: (id: string) => ['customer', 'tracking', id] as const,
  vendorProfile: ['vendor', 'profile'] as const,
  vendorOrders: ['vendor', 'orders'] as const,
  vendorProducts: ['vendor', 'products'] as const,
  vendorRequests: ['vendor', 'requests'] as const,
};
