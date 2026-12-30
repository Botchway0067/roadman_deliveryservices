"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Bike,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileImage,
  LocateFixed,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  Radar,
  ShieldCheck,
  Store,
  WalletCards,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { RiderJobMap } from "@/components/RiderJobMap";
import { RoleGuard } from "@/components/RoleGuard";
import { VerificationPanel } from "@/components/VerificationPanel";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceHero,
  WorkspaceLoading,
  WorkspaceStat,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { DELIVERY_MODES, type DeliveryMode } from "@/lib/delivery";
import { errorMessage, formatDate, formatPesewas, statusLabel } from "@/lib/workspace";

type PartnerMode = {
  id: string;
  mode: DeliveryMode;
  status: "pending" | "approved" | "rejected" | "suspended";
  max_weight_kg: number;
  max_item_count: number;
  allowed_package_sizes: string[];
  licence_reference: string | null;
  insurance_reference: string | null;
  vehicle_reference: string | null;
  reviewed_at: string | null;
};

type RiderProfile = {
  id: string;
  user_id: string;
  vehicle_type: string | null;
  plate_number: string | null;
  active_mode: DeliveryMode | null;
  building_reference: string | null;
  compound_name: string | null;
  modes: PartnerMode[];
  is_available: boolean;
  is_verified: boolean;
  latitude: number | null;
  longitude: number | null;
  location_updated_at: string | null;
};

type RiderOffer = {
  id: string;
  order_id: string;
  mode: DeliveryMode;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
  partner_compensation_pesewas: number;
  expires_at: string;
  pickup_area: string;
  destination_area: string;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  delivery_latitude?: number | null;
  delivery_longitude?: number | null;
  pickup_distance_km: number;
  delivery_distance_km: number;
  estimated_pickup_minutes: number;
  estimated_delivery_minutes: number;
  package_summary: string;
  item_count: number;
  total_weight_kg: number | null;
  is_fragile: boolean;
  score: number;
  explanation: string[];
  created_at: string;
};

type RiderJob = {
  id: string;
  status: string;
  vendor_name: string;
  pickup_address: string | null;
  pickup_landmark: string | null;
  pickup_instructions: string | null;
  pickup_building_reference: string | null;
  delivery_address: string;
  delivery_notes: string | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  unit_number: string | null;
  floor: string | null;
  entrance: string | null;
  destination_landmark: string | null;
  distance_km: number | null;
  total_pesewas: number;
  delivery_fee_pesewas: number;
  partner_compensation_pesewas: number | null;
  delivery_proof_uploaded_at: string | null;
  items: { product_name: string; quantity: number }[];
  created_at: string;
};

type ModeDraft = {
  mode: DeliveryMode;
  max_weight_kg: string;
  max_item_count: string;
  allowed_package_sizes: string[];
  licence_reference: string;
  insurance_reference: string;
  vehicle_reference: string;
};

type RiderView = "dashboard" | "jobs" | "earnings";
type Coordinates = { latitude: number; longitude: number };
type Notice = { kind: "success" | "error"; message: string };

const PROFILE_KEY = ["rider-profile"] as const;
const OFFERS_KEY = ["rider-offers"] as const;
const JOBS_KEY = ["rider-jobs"] as const;
const MODES = Object.keys(DELIVERY_MODES) as DeliveryMode[];
const PACKAGE_SIZES = ["small", "medium", "large", "extra_large"];
const ACTIVE_STATUSES = new Set(["rider_assigned", "picked_up"]);
const MODE_DEFAULTS: Record<DeliveryMode, Pick<ModeDraft, "max_weight_kg" | "max_item_count" | "allowed_package_sizes">> = {
  walk: { max_weight_kg: "10", max_item_count: "8", allowed_package_sizes: ["small", "medium"] },
  cycle: { max_weight_kg: "20", max_item_count: "12", allowed_package_sizes: ["small", "medium", "large"] },
  moto: { max_weight_kg: "25", max_item_count: "20", allowed_package_sizes: ["small", "medium", "large"] },
  drive: { max_weight_kg: "150", max_item_count: "50", allowed_package_sizes: ["small", "medium", "large", "extra_large"] },
};

function getView(value: string | null): RiderView {
  return value === "jobs" || value === "earnings" ? value : "dashboard";
}

function isActiveJob(job: RiderJob) {
  return ACTIVE_STATUSES.has(job.status);
}

function getCurrentCoordinates() {
  return new Promise<Coordinates>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location is not supported in this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => reject(new Error("Location access was denied. Allow location access and try again.")),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  });
}

function modeDraft(mode: DeliveryMode): ModeDraft {
  return {
    mode,
    ...MODE_DEFAULTS[mode],
    allowed_package_sizes: [...MODE_DEFAULTS[mode].allowed_package_sizes],
    licence_reference: "",
    insurance_reference: "",
    vehicle_reference: "",
  };
}

function secondsRemaining(value: string, now: number) {
  if (now === 0) return null;
  return Math.max(0, Math.ceil((new Date(value).getTime() - now) / 1000));
}

function countdown(value: string, now: number) {
  const seconds = secondsRemaining(value, now);
  if (seconds === null) return "Calculating…";
  if (seconds <= 0) return "Expired";
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} left`;
}

export default function RiderPage() {
  return (
    <RoleGuard role="rider">
      <WorkspaceShell role="rider">
        <Suspense fallback={<WorkspaceLoading />}>
          <RiderWorkspace />
        </Suspense>
      </WorkspaceShell>
    </RoleGuard>
  );
}

function RiderWorkspace() {
  const searchParams = useSearchParams();
  const view = getView(searchParams.get("view"));
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [now, setNow] = useState(0);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const canLoad = user?.role === "rider";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const profileQuery = useQuery({
    queryKey: PROFILE_KEY,
    queryFn: async () => {
      const { data } = await api.get<RiderProfile>("/rider/profile");
      return data;
    },
    enabled: canLoad,
  });
  const profile = profileQuery.data;
  const approvedModes = profile?.modes.filter((mode) => mode.status === "approved") ?? [];
  const canAcceptJobs = Boolean(profile?.is_verified && approvedModes.some((mode) => mode.mode === profile.active_mode));

  const offersQuery = useQuery({
    queryKey: OFFERS_KEY,
    queryFn: async () => {
      const { data } = await api.get<RiderOffer[]>("/rider/offers");
      return data;
    },
    enabled: canLoad,
    refetchInterval: 10_000,
  });
  const jobsQuery = useQuery({
    queryKey: JOBS_KEY,
    queryFn: async () => {
      const { data } = await api.get<RiderJob[]>("/rider/jobs");
      return data;
    },
    enabled: canLoad,
    refetchInterval: 15_000,
  });

  const invalidateWorkspace = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: PROFILE_KEY }),
      queryClient.invalidateQueries({ queryKey: OFFERS_KEY }),
      queryClient.invalidateQueries({ queryKey: JOBS_KEY }),
    ]);
  };

  const onboardingMutation = useMutation({
    mutationFn: async (payload: {
      vehicle_type: string | null;
      plate_number: string | null;
      building_reference: string | null;
      compound_name: string | null;
      active_mode: DeliveryMode;
      modes: {
        mode: DeliveryMode;
        max_weight_kg: number;
        max_item_count: number;
        allowed_package_sizes: string[];
        licence_reference: string | null;
        insurance_reference: string | null;
        vehicle_reference: string | null;
      }[];
    }) => {
      const { data } = await api.patch<RiderProfile>("/rider/profile/onboarding", payload);
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(PROFILE_KEY, data);
      setNotice({ kind: "success", message: "Capabilities saved. Submitted modes are pending review and availability is off." });
      void invalidateWorkspace();
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const activeModeMutation = useMutation({
    mutationFn: async (activeMode: DeliveryMode) => {
      const { data } = await api.patch<RiderProfile>("/rider/profile/mode", { active_mode: activeMode });
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(PROFILE_KEY, data);
      setNotice({ kind: "success", message: `Active delivery mode changed to ${DELIVERY_MODES[data.active_mode!].label}.` });
      void invalidateWorkspace();
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const locationMutation = useMutation({
    mutationFn: async (coordinates: Coordinates) => {
      const { data } = await api.patch<RiderProfile>("/rider/profile/location", coordinates);
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(PROFILE_KEY, data);
      setNotice({ kind: "success", message: "Location updated. During an active delivery your position is shared with that order's customer until handover." });
      void queryClient.invalidateQueries({ queryKey: OFFERS_KEY });
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const availabilityMutation = useMutation({
    mutationFn: async (isAvailable: boolean) => {
      if (isAvailable) {
        const coordinates = await getCurrentCoordinates();
        await api.patch("/rider/profile/location", coordinates);
      }
      const { data } = await api.patch<RiderProfile>("/rider/profile/availability", { is_available: isAvailable });
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(PROFILE_KEY, data);
      setNotice({
        kind: "success",
        message: data.is_available
          ? "You are available for targeted nearby offers. Location updates happen only when you choose."
          : "You are unavailable for new offers. Existing deliveries can still be updated.",
      });
      void invalidateWorkspace();
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const offerMutation = useMutation({
    mutationFn: async ({ offerId, action }: { offerId: string; action: "accept" | "decline" }) => {
      await api.post(`/rider/offers/${offerId}/${action}`);
    },
    onSuccess: (_data, variables) => {
      setNotice({
        kind: "success",
        message: variables.action === "accept"
          ? "Offer accepted. Pickup and delivery details are now available in your active delivery."
          : "Offer declined. It will not be assigned to you.",
      });
      void invalidateWorkspace();
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const jobMutation = useMutation({
    mutationFn: async ({ job, action, pin }: { job: RiderJob; action: "picked_up" | "verify-pin"; pin?: string }) => {
      const { data } = action === "picked_up"
        ? await api.patch<RiderJob>(`/rider/jobs/${job.id}/status`, { status: "picked_up" })
        : await api.post<RiderJob>(`/rider/jobs/${job.id}/verify-pin`, { delivery_pin: pin });
      return data;
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData<RiderJob[]>(JOBS_KEY, (current) =>
        current?.map((job) => job.id === data.id ? data : job),
      );
      setNotice({
        kind: "success",
        message: variables.action === "picked_up"
          ? "Order marked picked up. Ask the customer for their current six-digit delivery PIN."
          : "Delivery PIN verified. The customer can now view the delivery proof.",
      });
      void invalidateWorkspace();
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const proofMutation = useMutation({
    mutationFn: async ({ job, file }: { job: RiderJob; file: File }) => {
      const formData = new FormData();
      formData.append("upload", file);
      const { data } = await api.post<RiderJob>(`/rider/jobs/${job.id}/proof`, formData, {
        headers: { "Content-Type": undefined },
      });
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData<RiderJob[]>(JOBS_KEY, (current) =>
        current?.map((job) => job.id === data.id ? data : job),
      );
      setNotice({ kind: "success", message: "Private delivery proof uploaded." });
      void queryClient.invalidateQueries({ queryKey: JOBS_KEY });
    },
    onError: (error) => setNotice({ kind: "error", message: errorMessage(error) }),
  });

  const updateLocation = () => {
    setNotice(null);
    void getCurrentCoordinates()
      .then((coordinates) => locationMutation.mutate(coordinates))
      .catch((error: unknown) => setNotice({
        kind: "error",
        message: error instanceof Error ? error.message : errorMessage(error),
      }));
  };

  const jobs = jobsQuery.data ?? [];
  const offers = (offersQuery.data ?? []).filter((offer) =>
    offer.status === "pending" && (secondsRemaining(offer.expires_at, now) ?? 1) > 0,
  );
  const activeJobs = jobs.filter(isActiveJob);
  const effectiveOfferId =
    selectedOfferId && offers.some((offer) => offer.id === selectedOfferId)
      ? selectedOfferId
      : offers[0]?.id ?? null;
  const riderLocation =
    profile?.latitude != null && profile?.longitude != null
      ? { latitude: profile.latitude, longitude: profile.longitude }
      : null;
  const currentJob = activeJobs.find((job) => job.status === "picked_up") ?? activeJobs[0] ?? null;
  const deliveredJobs = jobs.filter((job) => job.status === "delivered" || job.status === "completed");
  const compensationTotal = deliveredJobs.reduce(
    (total, job) => total + (job.partner_compensation_pesewas ?? 0),
    0,
  );
  const busy = onboardingMutation.isPending || activeModeMutation.isPending || locationMutation.isPending || availabilityMutation.isPending;

  // Share live GPS only while this partner has an active delivery and the page is visible.
  const sharingLiveLocation = activeJobs.length > 0;
  useEffect(() => {
    if (!sharingLiveLocation || typeof navigator === "undefined" || !navigator.geolocation) return;
    let cancelled = false;
    let watchId: number | null = null;
    let sending = false;
    let lastSentAt = 0;

    const send = async (latitude: number, longitude: number) => {
      if (cancelled || sending) return;
      if (latitude === 0 && longitude === 0) return;
      const now = Date.now();
      // The API throttles location updates (default 20s); leave a small buffer.
      if (now - lastSentAt < 21_000) return;
      sending = true;
      try {
        await api.patch("/rider/profile/location", { latitude, longitude });
        lastSentAt = Date.now();
      } catch {
        // Rate-limited or temporarily offline: the next GPS fix will retry.
      } finally {
        sending = false;
      }
    };

    const start = () => {
      if (watchId !== null || cancelled) return;
      navigator.geolocation.getCurrentPosition(
        (position) => void send(position.coords.latitude, position.coords.longitude),
        () => {},
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 10_000 },
      );
      watchId = navigator.geolocation.watchPosition(
        (position) => void send(position.coords.latitude, position.coords.longitude),
        () => {},
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 8_000 },
      );
    };

    const stop = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [sharingLiveLocation]);

  return (
    <div className="stack">
      {notice?.kind === "error" && <WorkspaceError message={notice.message} />}
      {notice?.kind === "success" && <div className="success-banner" role="status"><CheckCircle2 size={16} />{notice.message}</div>}

      {view === "dashboard" && (
        <>
          <WorkspaceHero
            eyebrow="Partner dashboard"
            title={`Welcome back, ${user?.full_name?.trim().split(/\s+/)[0] || "partner"}.`}
            description="Track nearby jobs on the live radar, manage your availability, and complete deliveries securely."
            icon={Bike}
            signals={[
              {
                label: "Availability",
                value: profile?.is_available ? "Online" : "Offline",
                detail: profile?.active_mode ? DELIVERY_MODES[profile.active_mode].label : "No active mode",
              },
              {
                label: "Targeted offers",
                value: offers.length,
                detail: profile?.is_available ? "Live nearby jobs" : "Go online to receive",
              },
              {
                label: "Active deliveries",
                value: activeJobs.length,
                detail: activeJobs.length ? "Job in progress" : "One job at a time",
              },
              {
                label: "Recorded compensation",
                value: formatPesewas(compensationTotal),
                detail: `${deliveredJobs.length} delivered records`,
              },
            ]}
            actions={<>
              <Link href="/rider?view=jobs" className="role-primary-button">Delivery jobs <ArrowRight size={15} /></Link>
              <Link href="/rider?view=earnings" className="role-secondary-button"><WalletCards size={15} /> Earnings</Link>
            </>}
          />

          <RiderJobMap
            offers={offers}
            selectedOfferId={effectiveOfferId}
            onSelect={setSelectedOfferId}
            riderLocation={riderLocation}
            activeJob={currentJob}
            now={now}
          />

          <div className="workspace-grid">
            <div className="stack">
              <CurrentDelivery jobs={activeJobs} onPickup={(job) => jobMutation.mutate({ job, action: "picked_up" })} pendingJobId={jobMutation.isPending ? jobMutation.variables?.job.id ?? null : null} onVerify={(job, pin) => jobMutation.mutate({ job, action: "verify-pin", pin })} onProof={(job, file) => proofMutation.mutate({ job, file })} proofPending={proofMutation.isPending} />
              <OfferInbox offers={offers} now={now} disabled={!profile?.is_available || !canAcceptJobs || Boolean(activeJobs.length)} pendingOfferId={offerMutation.isPending ? offerMutation.variables?.offerId ?? null : null} selectedOfferId={effectiveOfferId} onSelect={setSelectedOfferId} onAction={(offerId, action) => offerMutation.mutate({ offerId, action })} compact />
            </div>
            <div className="stack">
              <AvailabilityPanel profile={profile} canAcceptJobs={canAcceptJobs} pending={availabilityMutation.isPending} locationPending={locationMutation.isPending} onToggle={(isAvailable) => availabilityMutation.mutate(isAvailable)} onLocate={updateLocation} />
              {profile && <OnboardingPanel key={profile.id} profile={profile} pending={onboardingMutation.isPending || busy} onSave={onboardingMutation.mutate} onActiveMode={(mode) => activeModeMutation.mutate(mode)} />}
              <VerificationPanel description="Upload your Ghana Card, a selfie, and vehicle documents for any moto or driving mode. Admins approve these before you can go online." />
            </div>
          </div>
        </>
      )}

      {view === "jobs" && (
        <>
          <RiderHeading
            eyebrow="Delivery jobs"
            title="Offers and active deliveries"
            description="Live radar, pickup and drop-off estimates, and every job matched to your approved mode and operational location."
            icon={Radar}
          />
          <RiderJobMap
            offers={offers}
            selectedOfferId={effectiveOfferId}
            onSelect={setSelectedOfferId}
            riderLocation={riderLocation}
            activeJob={currentJob}
            now={now}
          />
          <div className="workspace-grid">
            <div className="stack">
              <OfferInbox offers={offers} now={now} disabled={!profile?.is_available || !canAcceptJobs || Boolean(activeJobs.length)} pendingOfferId={offerMutation.isPending ? offerMutation.variables?.offerId ?? null : null} selectedOfferId={effectiveOfferId} onSelect={setSelectedOfferId} onAction={(offerId, action) => offerMutation.mutate({ offerId, action })} />
              <CurrentDelivery jobs={activeJobs} onPickup={(job) => jobMutation.mutate({ job, action: "picked_up" })} pendingJobId={jobMutation.isPending ? jobMutation.variables?.job.id ?? null : null} onVerify={(job, pin) => jobMutation.mutate({ job, action: "verify-pin", pin })} onProof={(job, file) => proofMutation.mutate({ job, file })} proofPending={proofMutation.isPending} />
            </div>
            <AvailabilityPanel profile={profile} canAcceptJobs={canAcceptJobs} pending={availabilityMutation.isPending} locationPending={locationMutation.isPending} onToggle={(isAvailable) => availabilityMutation.mutate(isAvailable)} onLocate={updateLocation} />
          </div>
        </>
      )}

      {view === "earnings" && <EarningsView jobs={deliveredJobs} total={compensationTotal} />}
    </div>
  );
}

function RiderHeading({ eyebrow, title, description, icon: Icon, action }: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <header className="rider-page-header">
      <div className="rider-page-header-main">
        <span className="rider-page-header-icon" aria-hidden="true"><Icon size={21} /></span>
        <div>
          <span className="workspace-eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>
      {action && <div className="rider-page-header-actions">{action}</div>}
    </header>
  );
}

function AvailabilityPanel({ profile, canAcceptJobs, pending, locationPending, onToggle, onLocate }: {
  profile: RiderProfile | undefined;
  canAcceptJobs: boolean;
  pending: boolean;
  locationPending: boolean;
  onToggle: (isAvailable: boolean) => void;
  onLocate: () => void;
}) {
  return (
    <section className="panel" aria-labelledby="availability-heading">
      <div className="panel-header">
        <div><h2 id="availability-heading">Operational availability</h2><p>You control location sharing and job availability.</p></div>
        {profile && (
          <button type="button" role="switch" className="availability-toggle" aria-checked={profile.is_available} aria-label="Available for delivery offers" onClick={() => onToggle(!profile.is_available)} disabled={pending || locationPending || (!profile.is_available && !canAcceptJobs)}>
            <span />
          </button>
        )}
      </div>
      <div className="panel-body stack">
        {!profile ? <WorkspaceLoading /> : (
          <>
            <p><strong>{profile.is_available ? "Available for targeted offers." : "Not accepting new offers."}</strong></p>
            <div className="rounded-2xl bg-[color:var(--bg-soft)] p-4">
              <p className="flex items-center gap-2 text-sm font-extrabold"><MapPin size={16} className="text-[color:var(--roadman-green)]" /> Operational location</p>
              <p className="mt-2 text-xs leading-5">
                {profile.latitude !== null && profile.longitude !== null
                  ? `${profile.latitude.toFixed(5)}, ${profile.longitude.toFixed(5)}`
                  : "No location saved."}
              </p>
              {profile.location_updated_at && <p className="mt-1">Updated {formatDate(profile.location_updated_at)}</p>}
              <button type="button" className="role-secondary-button mt-3" onClick={onLocate} disabled={locationPending || pending}>
                {locationPending ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />}
                {locationPending ? "Updating…" : "Update location once"}
              </button>
              <p className="mt-3 text-[11px] leading-5">No background GPS watching. Update your location when you move or start a delivery. Stale locations are excluded from matching.</p>
            </div>
            <dl className="stack">
              <div className="flex justify-between gap-3 text-xs"><dt>Vehicle</dt><dd className="font-bold">{profile.vehicle_type || "Not provided"}</dd></div>
              <div className="flex justify-between gap-3 text-xs"><dt>Plate</dt><dd className="font-bold">{profile.plate_number || "Not provided"}</dd></div>
              <div className="flex justify-between gap-3 text-xs"><dt>Active mode</dt><dd className="font-bold">{profile.active_mode ? DELIVERY_MODES[profile.active_mode].label : "Not selected"}</dd></div>
            </dl>
            {profile.is_verified ? (
              <div className="success-banner"><ShieldCheck size={16} /> Partner profile verified.</div>
            ) : (
              <p><strong>Verification pending.</strong> Your account, partner profile, and active mode must all be approved before availability can be enabled.</p>
            )}
            {!profile.is_verified || !canAcceptJobs ? <p className="text-xs">Complete onboarding and wait for admin approval to accept offers.</p> : null}
          </>
        )}
      </div>
    </section>
  );
}

function OnboardingPanel({ profile, pending, onSave, onActiveMode }: {
  profile: RiderProfile | undefined;
  pending: boolean;
  onActiveMode: (mode: DeliveryMode) => void;
  onSave: (payload: {
    vehicle_type: string | null;
    plate_number: string | null;
    building_reference: string | null;
    compound_name: string | null;
    active_mode: DeliveryMode;
    modes: {
      mode: DeliveryMode;
      max_weight_kg: number;
      max_item_count: number;
      allowed_package_sizes: string[];
      licence_reference: string | null;
      insurance_reference: string | null;
      vehicle_reference: string | null;
    }[];
  }, options?: { onSuccess?: () => void }) => void;
}) {
  const [open, setOpen] = useState(false);
  const initialDrafts = Object.fromEntries(
    MODES.map((mode) => {
      const existing = profile?.modes.find((item) => item.mode === mode);
      return [mode, existing ? {
        mode,
        max_weight_kg: String(existing.max_weight_kg),
        max_item_count: String(existing.max_item_count),
        allowed_package_sizes: [...existing.allowed_package_sizes],
        licence_reference: existing.licence_reference ?? "",
        insurance_reference: existing.insurance_reference ?? "",
        vehicle_reference: existing.vehicle_reference ?? "",
      } : undefined];
    }),
  ) as Record<DeliveryMode, ModeDraft | undefined>;
  const [drafts, setDrafts] = useState<Record<DeliveryMode, ModeDraft | undefined>>(initialDrafts);
  const [activeMode, setActiveMode] = useState<DeliveryMode>(profile?.active_mode ?? "moto");
  const [vehicleType, setVehicleType] = useState(profile?.vehicle_type ?? "");
  const [plateNumber, setPlateNumber] = useState(profile?.plate_number ?? "");
  const [buildingReference, setBuildingReference] = useState(profile?.building_reference ?? "");
  const [compoundName, setCompoundName] = useState(profile?.compound_name ?? "");
  const [formError, setFormError] = useState<string | null>(null);
  const selectedModes = MODES.filter((mode) => drafts[mode]);

  const updateDraft = (mode: DeliveryMode, patch: Partial<ModeDraft>) => {
    setDrafts((current) => current[mode] ? { ...current, [mode]: { ...current[mode]!, ...patch } } : current);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (selectedModes.length === 0 || !drafts[activeMode]) {
      setFormError("Select at least one mode and include your active mode.");
      return;
    }
    onSave({
      vehicle_type: vehicleType.trim() || null,
      plate_number: plateNumber.trim() || null,
      building_reference: buildingReference.trim() || null,
      compound_name: compoundName.trim() || null,
      active_mode: activeMode,
      modes: selectedModes.map((mode) => {
        const draft = drafts[mode]!;
        return {
          mode,
          max_weight_kg: Number(draft.max_weight_kg),
          max_item_count: Number(draft.max_item_count),
          allowed_package_sizes: draft.allowed_package_sizes,
          licence_reference: draft.licence_reference.trim() || null,
          insurance_reference: draft.insurance_reference.trim() || null,
          vehicle_reference: draft.vehicle_reference.trim() || null,
        };
      }),
    }, { onSuccess: () => setOpen(false) });
  };

  return (
    <section className="panel" aria-labelledby="onboarding-heading">
      <div className="panel-header">
        <div><h2 id="onboarding-heading">Modes &amp; verification</h2><p>Set the loads and vehicles you can safely handle.</p></div>
        <button type="button" className="role-secondary-button" onClick={() => setOpen((value) => !value)}>{open ? "Close" : "Edit capabilities"}</button>
      </div>
      <div className="panel-body stack">
        {profile?.modes.length ? profile.modes.map((mode) => (
          <div key={mode.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color:var(--border-subtle)] p-3">
            <div><strong>{DELIVERY_MODES[mode.mode].label}</strong><p className="text-[11px]">Up to {mode.max_weight_kg} kg · {mode.max_item_count} items · {mode.allowed_package_sizes.join(", ")}</p></div>
            <WorkspaceStatus status={mode.status} />
          </div>
        )) : <p>No delivery capabilities submitted yet.</p>}
        {profile?.active_mode && (
          <div>
            <label className="block text-xs font-bold" htmlFor="active-mode">Switch approved active mode</label>
            <select id="active-mode" className="auth-input mt-2" value={profile.active_mode} onChange={(event) => onActiveMode(event.target.value as DeliveryMode)} disabled={pending}>
              {MODES.map((mode) => {
                const capability = profile.modes.find((item) => item.mode === mode);
                return <option key={mode} value={mode} disabled={capability?.status !== "approved"}>{DELIVERY_MODES[mode].label}{capability?.status !== "approved" ? " — not approved" : ""}</option>;
              })}
            </select>
          </div>
        )}
        {open && (
          <form className="stack" onSubmit={submit}>
            <p className="text-xs leading-5">Saving capabilities turns availability off and resets submitted modes to pending review. Existing approvals for unsubmitted modes remain unchanged.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold">Vehicle type<input className="auth-input mt-1" value={vehicleType} onChange={(event) => setVehicleType(event.target.value)} placeholder="Motorcycle, bicycle, car" /></label>
              <label className="text-xs font-bold">Plate number<input className="auth-input mt-1" value={plateNumber} onChange={(event) => setPlateNumber(event.target.value)} placeholder="Optional" /></label>
              <label className="text-xs font-bold">Base building reference<input className="auth-input mt-1" value={buildingReference} onChange={(event) => setBuildingReference(event.target.value)} placeholder="Confirmed reference" /></label>
              <label className="text-xs font-bold">Compound or estate<input className="auth-input mt-1" value={compoundName} onChange={(event) => setCompoundName(event.target.value)} placeholder="Optional" /></label>
            </div>
            <fieldset className="stack">
              <legend className="text-xs font-extrabold">Delivery modes</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {MODES.map((mode) => (
                  <label key={mode} className="flex items-center gap-2 rounded-xl border border-[color:var(--border-subtle)] p-3 text-xs font-bold">
                    <input type="checkbox" checked={Boolean(drafts[mode])} onChange={() => {
                      setDrafts((current) => ({ ...current, [mode]: current[mode] ? undefined : modeDraft(mode) }));
                      if (activeMode === mode && drafts[mode]) setActiveMode(MODES.find((item) => item !== mode && drafts[item]) ?? mode);
                    }} />
                    {DELIVERY_MODES[mode].shortLabel}
                  </label>
                ))}
              </div>
            </fieldset>
            {selectedModes.map((mode) => {
              const draft = drafts[mode]!;
              return (
                <fieldset key={mode} className="stack rounded-2xl border border-[color:var(--border-subtle)] p-4">
                  <legend className="px-2 text-sm font-extrabold">{DELIVERY_MODES[mode].label}</legend>
                  <label className="flex items-center gap-2 text-xs font-bold"><input type="radio" name="active-mode" checked={activeMode === mode} onChange={() => setActiveMode(mode)} /> Use as active mode</label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-bold">Maximum weight (kg)<input type="number" min="0.1" max="500" step="0.1" className="auth-input mt-1" value={draft.max_weight_kg} onChange={(event) => updateDraft(mode, { max_weight_kg: event.target.value })} /></label>
                    <label className="text-xs font-bold">Maximum item count<input type="number" min="1" max="100" step="1" className="auth-input mt-1" value={draft.max_item_count} onChange={(event) => updateDraft(mode, { max_item_count: event.target.value })} /></label>
                  </div>
                  <fieldset>
                    <legend className="mb-2 text-xs font-bold">Approved package sizes</legend>
                    <div className="flex flex-wrap gap-3">
                      {PACKAGE_SIZES.map((size) => <label key={size} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.allowed_package_sizes.includes(size)} onChange={() => updateDraft(mode, { allowed_package_sizes: draft.allowed_package_sizes.includes(size) ? draft.allowed_package_sizes.filter((item) => item !== size) : [...draft.allowed_package_sizes, size] })} />{statusLabel(size)}</label>)}
                    </div>
                  </fieldset>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(["licence_reference", "insurance_reference", "vehicle_reference"] as const).map((field) => <label key={field} className="text-xs font-bold">{statusLabel(field)}<input className="auth-input mt-1" value={draft[field]} onChange={(event) => updateDraft(mode, { [field]: event.target.value })} /></label>)}
                  </div>
                </fieldset>
              );
            })}
            {formError && <WorkspaceError message={formError} />}
            <button type="submit" className="role-primary-button" disabled={pending}>{pending ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Submit for verification</button>
          </form>
        )}
      </div>
    </section>
  );
}

function OfferInbox({ offers, now, disabled, pendingOfferId, selectedOfferId, onSelect, onAction, compact = false }: {
  offers: RiderOffer[];
  now: number;
  disabled: boolean;
  pendingOfferId: string | null;
  selectedOfferId?: string | null;
  onSelect?: (offerId: string) => void;
  onAction: (offerId: string, action: "accept" | "decline") => void;
  compact?: boolean;
}) {
  const visibleOffers = compact ? offers.slice(0, 3) : offers;
  return (
    <section className="panel" aria-labelledby="offer-inbox-heading">
      <div className="panel-header">
        <div>
          <h2 id="offer-inbox-heading">Targeted offer inbox</h2>
          <p>{disabled ? "Enable verified availability with no active job to accept offers." : "Ranked nearby offers refresh every 10 seconds. Tap a job to preview its route on the radar."}</p>
        </div>
        <span className="status-badge">{offers.length} open</span>
      </div>
      {visibleOffers.length === 0 ? (
        <WorkspaceEmpty icon={ClipboardList} title="No targeted offers right now" description="RoadMan shares only matched approximate areas and package details before you accept." />
      ) : (
        <div className="rider-offer-list">
          {visibleOffers.map((offer, index) => {
            const pending = pendingOfferId === offer.id;
            const expired = (secondsRemaining(offer.expires_at, now) ?? 1) <= 0;
            const selected = selectedOfferId === offer.id;
            const customerLegMinutes = Math.max(1, offer.estimated_delivery_minutes - offer.estimated_pickup_minutes);
            return (
              <article key={offer.id} className={`rider-offer${selected ? " is-selected" : ""}${expired ? " is-expired" : ""}`} aria-busy={pending}>
                <button
                  type="button"
                  className="rider-offer-select"
                  onClick={() => onSelect?.(offer.id)}
                  aria-pressed={selected}
                >
                  <span className="rider-offer-top">
                    <span className="rider-offer-index">{index + 1}</span>
                    <WorkspaceStatus status={offer.status} />
                    <span className="rider-offer-id">{DELIVERY_MODES[offer.mode].label} · #{offer.order_id.slice(0, 8).toUpperCase()}</span>
                    <span className={`rider-offer-countdown${expired ? " is-expired" : ""}`}>
                      <Clock3 size={12} aria-hidden="true" />
                      {expired ? "Expired" : countdown(offer.expires_at, now)}
                    </span>
                  </span>
                  <span className="rider-offer-summary">
                    <span className="rider-offer-package">{offer.package_summary}</span>
                    <span className="rider-offer-meta">
                      <span><Package size={12} aria-hidden="true" /> {offer.item_count} item{offer.item_count === 1 ? "" : "s"}</span>
                      {offer.total_weight_kg !== null ? <span>{offer.total_weight_kg} kg</span> : null}
                      {offer.is_fragile ? <span className="is-fragile">Fragile · handle with care</span> : null}
                    </span>
                  </span>
                  <span className="rider-route">
                    <span className="rider-route-stop">
                      <span className="rider-route-icon is-vendor" aria-hidden="true"><Store size={14} /></span>
                      <span className="rider-route-copy">
                        <span className="rider-route-label">Vendor pickup</span>
                        <strong>{offer.pickup_area}</strong>
                        <small>{offer.pickup_distance_km.toFixed(1)} km from you · ~{offer.estimated_pickup_minutes} min to pick up</small>
                      </span>
                    </span>
                    <span className="rider-route-leg">
                      <ArrowRight size={11} aria-hidden="true" />
                      ~{customerLegMinutes} min to customer · {offer.delivery_distance_km.toFixed(1)} km
                    </span>
                    <span className="rider-route-stop">
                      <span className="rider-route-icon is-customer" aria-hidden="true"><MapPin size={14} /></span>
                      <span className="rider-route-copy">
                        <span className="rider-route-label">Customer drop-off</span>
                        <strong>{offer.destination_area}</strong>
                        <small>Approximate area shared until you accept</small>
                      </span>
                    </span>
                  </span>
                  <span className="rider-offer-why">Why you matched: {offer.explanation.join(" · ")}</span>
                </button>
                <div className="rider-offer-side">
                  <div className="rider-offer-pay">
                    <span>Your compensation</span>
                    <strong>{formatPesewas(offer.partner_compensation_pesewas)}</strong>
                  </div>
                  <dl className="rider-eta-chips">
                    <div><dt>Pickup</dt><dd>{offer.estimated_pickup_minutes} min</dd></div>
                    <div><dt>To customer</dt><dd>{customerLegMinutes} min</dd></div>
                    <div><dt>Total trip</dt><dd>{offer.estimated_delivery_minutes} min</dd></div>
                  </dl>
                  <div className="rider-offer-actions">
                    <button type="button" className="role-primary-button" disabled={disabled || pending || expired} onClick={() => onAction(offer.id, "accept")}>{pending ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Accept job</button>
                    <button type="button" className="role-secondary-button" disabled={pending || expired} onClick={() => onAction(offer.id, "decline")}><XCircle size={15} /> Decline</button>
                  </div>
                  <p className="rider-offer-note">Exact addresses and operational notes are shared after acceptance.</p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CurrentDelivery({ jobs, onPickup, pendingJobId, onVerify, onProof, proofPending = false }: {
  jobs: RiderJob[];
  onPickup: (job: RiderJob) => void;
  pendingJobId: string | null;
  onVerify?: (job: RiderJob, pin: string) => void;
  onProof?: (job: RiderJob, file: File) => void;
  proofPending?: boolean;
}) {
  const currentJob = jobs.find((job) => job.status === "picked_up") ?? jobs[0];
  return (
    <section className="panel" aria-labelledby="current-delivery-heading">
      <div className="panel-header"><div><h2 id="current-delivery-heading">Active delivery</h2><p>Full operational details are available only after assignment.</p></div>{currentJob && <WorkspaceStatus status={currentJob.status} />}</div>
      {currentJob ? <div className="order-list"><JobCard job={currentJob} onPickup={onPickup} pending={pendingJobId === currentJob.id} onVerify={onVerify} onProof={onProof} proofPending={proofPending} /></div> : <WorkspaceEmpty icon={Bike} title="No active delivery" description="Accept a targeted offer to see pickup, destination, PIN, and proof controls here." />}
    </section>
  );
}

function JobCard({ job, onPickup, pending, onVerify, onProof, proofPending }: {
  job: RiderJob;
  onPickup: (job: RiderJob) => void;
  pending: boolean;
  onVerify?: (job: RiderJob, pin: string) => void;
  onProof?: (job: RiderJob, file: File) => void;
  proofPending: boolean;
}) {
  const [pin, setPin] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const pickupDetails = [
    ["Landmark", job.pickup_landmark],
    ["Building reference", job.pickup_building_reference],
    ["Instructions", job.pickup_instructions],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const deliveryDetails = [
    ["Building", job.building_name],
    ["Building reference", job.building_reference],
    ["Compound", job.compound_name],
    ["Unit", job.unit_number],
    ["Floor", job.floor],
    ["Entrance", job.entrance],
    ["Landmark", job.destination_landmark],
    ["Notes", job.delivery_notes],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (
    <article className="rider-job" aria-busy={pending || proofPending}>
      <div className="rider-job-head">
        <div>
          <span className="rider-offer-top">
            <WorkspaceStatus status={job.status} />
            <span className="rider-offer-id">#{job.id.slice(0, 8).toUpperCase()} · {formatDate(job.created_at)}</span>
          </span>
          <h3>{job.vendor_name}</h3>
        </div>
        <div className="rider-job-pay">
          <span>Your compensation</span>
          <strong>{formatPesewas(job.partner_compensation_pesewas ?? 0)}</strong>
        </div>
      </div>

      <div className="rider-job-grid">
        <section className="rider-stop-card" aria-label="Pickup from vendor">
          <header>
            <span className="rider-route-icon is-vendor" aria-hidden="true"><Store size={15} /></span>
            <div>
              <span className="rider-route-label">Pickup from vendor</span>
              <strong>{job.pickup_address || job.pickup_landmark || "See vendor instructions"}</strong>
            </div>
          </header>
          {pickupDetails.length > 0 ? (
            <dl className="rider-stop-details">
              {pickupDetails.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          ) : null}
        </section>

        <section className="rider-stop-card is-customer" aria-label="Deliver to customer">
          <header>
            <span className="rider-route-icon is-customer" aria-hidden="true"><MapPin size={15} /></span>
            <div>
              <span className="rider-route-label">Deliver to customer</span>
              <strong>{job.delivery_address}</strong>
            </div>
          </header>
          {deliveryDetails.length > 0 ? (
            <dl className="rider-stop-details">
              {deliveryDetails.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          ) : null}
        </section>
      </div>

      <div className="rider-job-items">
        <span className="rider-route-label">Order items</span>
        <p>{job.items.map((item) => `${item.quantity}× ${item.product_name}`).join(", ")}</p>
      </div>

      {job.status === "rider_assigned" && (
        <div className="rider-job-actions">
          <button type="button" className="role-primary-button" onClick={() => onPickup(job)} disabled={pending}>
            {pending ? <Loader2 size={15} className="animate-spin" /> : <PackageCheck size={15} />} Mark picked up
          </button>
        </div>
      )}

      {job.status === "picked_up" && (
        <div className="rider-job-actions-grid">
          <form className="rider-job-form" onSubmit={(event) => { event.preventDefault(); if (pin.length === 6) onVerify?.(job, pin); }}>
            <label htmlFor={`delivery-pin-${job.id}`}>Customer delivery PIN
              <input id={`delivery-pin-${job.id}`} className="auth-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Six digits" />
            </label>
            <p className="rider-job-hint">Five incorrect attempts lock the current PIN. Ask the customer to regenerate it if needed.</p>
            <button type="submit" className="role-primary-button" disabled={pending || pin.length !== 6}>
              {pending ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Verify PIN &amp; complete
            </button>
          </form>
          <form className="rider-job-form" onSubmit={(event) => { event.preventDefault(); if (proof) onProof?.(job, proof); }}>
            <label htmlFor={`delivery-proof-${job.id}`}>Delivery proof image
              <input id={`delivery-proof-${job.id}`} type="file" accept="image/jpeg,image/png,image/webp" className="auth-input" onChange={(event) => setProof(event.target.files?.[0] ?? null)} />
            </label>
            <p className="rider-job-hint">Stored privately. The authenticated customer can download it after delivery.</p>
            <button type="submit" className="role-secondary-button" disabled={!proof || proofPending}>
              {proofPending ? <Loader2 size={15} className="animate-spin" /> : <FileImage size={15} />} Upload private proof
            </button>
          </form>
        </div>
      )}

      {job.delivery_proof_uploaded_at && (
        <p className="rider-job-proof-note"><FileImage size={14} /> Proof uploaded {formatDate(job.delivery_proof_uploaded_at)}</p>
      )}

      <dl className="rider-job-metrics">
        <div><dt>Customer delivery fee</dt><dd>{formatPesewas(job.delivery_fee_pesewas)}</dd></div>
        {job.distance_km !== null && <div><dt>Distance from your last location</dt><dd>{job.distance_km.toFixed(1)} km</dd></div>}
        <div><dt>Order total</dt><dd>{formatPesewas(job.total_pesewas)}</dd></div>
      </dl>
    </article>
  );
}

function EarningsView({ jobs, total }: { jobs: RiderJob[]; total: number }) {
  return (
    <>
      <RiderHeading eyebrow="Delivery earnings" title="Recorded partner compensation" description="Compensation attached to recent delivered records, separate from the customer delivery fee." icon={WalletCards} />
      <div className="stat-grid"><WorkspaceStat label="Delivered records" value={jobs.length} detail="Latest 20 returned by RoadMan" icon={PackageCheck} /><WorkspaceStat label="Recorded compensation" value={formatPesewas(total)} detail="Not a payout statement" icon={WalletCards} /></div>
      <section className="panel"><div className="panel-header"><div><h2>How to read this total</h2><p>Operational records, not verified settlement.</p></div></div><div className="panel-body"><p>This total covers only recent delivered jobs returned by the API. It does not include deductions, adjustments, payment status, or lifetime earnings. A real payout provider and settlement webhook are required before this can be presented as money owed.</p></div></section>
      <section className="panel"><div className="panel-header"><div><h2>Recent delivered jobs</h2><p>Partner compensation per completed delivery</p></div></div>{jobs.length === 0 ? <WorkspaceEmpty icon={WalletCards} title="No delivered records" description="Completed deliveries and their compensation will appear here." /> : <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Job</th><th>Vendor</th><th>Status</th><th>Compensation</th></tr></thead><tbody>{jobs.map((job) => <tr key={job.id}><td><strong>#{job.id.slice(0, 8).toUpperCase()}</strong><span>{formatDate(job.created_at)}</span></td><td>{job.vendor_name}</td><td><WorkspaceStatus status={job.status} /></td><td><strong>{formatPesewas(job.partner_compensation_pesewas ?? 0)}</strong></td></tr>)}</tbody></table></div>}</section>
    </>
  );
}
