import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { api, getErrorMessage } from './api';
import { getCurrentCoordinates, hapticError, hapticSuccess } from './device';
import { queryKeys } from './query';
import { useToast } from './toast';
import type { RiderEarnings, RiderJob, RiderOffer, RiderProfile } from '@/types/api';

export function useRiderProfile() {
  return useQuery({
    queryKey: queryKeys.riderProfile,
    queryFn: async () => (await api.get<RiderProfile>('/rider/profile')).data,
  });
}

export function useRiderOffers(poll = true) {
  return useQuery({
    queryKey: queryKeys.riderOffers,
    queryFn: async () => (await api.get<RiderOffer[]>('/rider/offers')).data,
    refetchInterval: poll ? 10_000 : false,
  });
}

export function useRiderJobs(poll = true) {
  return useQuery({
    queryKey: queryKeys.riderJobs,
    queryFn: async () => (await api.get<RiderJob[]>('/rider/jobs')).data,
    refetchInterval: poll ? 15_000 : false,
  });
}

export function useRiderEarnings(days = 7) {
  return useQuery({
    queryKey: [...queryKeys.riderEarnings, days],
    queryFn: async () => (await api.get<RiderEarnings>(`/rider/earnings?days=${days}`)).data,
    staleTime: 30_000,
  });
}

export function liveOffers(offers: RiderOffer[] | undefined) {
  const now = Date.now();
  return (offers ?? []).filter(
    (offer) => offer.status === 'pending' && new Date(offer.expires_at).getTime() > now,
  );
}

export function activeRiderJobs(jobs: RiderJob[] | undefined) {
  return (jobs ?? []).filter(
    (job) => job.status === 'rider_assigned' || job.status === 'picked_up',
  );
}

export function useAvailability() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: async (next: boolean) => {
      if (next) {
        const coords = await getCurrentCoordinates();
        await api.patch('/rider/profile/location', coords);
      }
      const { data } = await api.patch<RiderProfile>('/rider/profile/availability', {
        is_available: next,
      });
      return data;
    },
    onSuccess: (profile) => {
      hapticSuccess();
      queryClient.setQueryData(queryKeys.riderProfile, profile);
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderOffers });
      toast.show(
        profile.is_available
          ? "You're online. Nearby offers will show up here."
          : "You're offline. No new offers will be sent.",
        profile.is_available ? 'success' : 'info',
      );
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });
}

export function useUpdateRiderLocation() {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: async () => {
      const coords = await getCurrentCoordinates();
      const { data } = await api.patch<RiderProfile>('/rider/profile/location', coords);
      return data;
    },
    onSuccess: (profile) => {
      hapticSuccess();
      queryClient.setQueryData(queryKeys.riderProfile, profile);
      toast.show('Location updated.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });
}

export function useOfferActions() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.riderOffers });
    void queryClient.invalidateQueries({ queryKey: queryKeys.riderJobs });
    void queryClient.invalidateQueries({ queryKey: queryKeys.riderProfile });
  };

  const accept = useMutation({
    mutationFn: async (offerId: string) => {
      const { data } = await api.post<RiderJob>(`/rider/offers/${offerId}/accept`);
      return data;
    },
    onSuccess: (job) => {
      hapticSuccess();
      toast.show('Delivery accepted. Head to the pickup.', 'success');
      invalidate();
      router.push(`/(rider)/job/${job.id}` as never);
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderOffers });
    },
  });

  const decline = useMutation({
    mutationFn: async (offerId: string) => {
      await api.post(`/rider/offers/${offerId}/decline`);
      return offerId;
    },
    onSuccess: () => {
      toast.show('Offer declined.', 'info');
      invalidate();
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  return { accept, decline };
}
