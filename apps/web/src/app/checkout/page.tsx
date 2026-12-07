"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bike,
  CarFront,
  Check,
  Clock3,
  CreditCard,
  Footprints,
  Loader2,
  LocateFixed,
  MapPin,
  Megaphone as Broadcast,
  Navigation,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Truck,
  Users,
  WalletCards,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceEmpty, WorkspaceLoading } from "@/components/WorkspaceUi";
import { api } from "@/lib/api";
import { useCart } from "@/lib/cart-context";
import {
  DELIVERY_MODES,
  type DeliveryMode,
  type DeliveryOption,
  type DeliveryOptions,
  type DeliveryPriority,
} from "@/lib/delivery";
import { normalizeImageUrl, vendorCategoryLabel, type MarketplaceProduct } from "@/lib/marketplace";
import { errorMessage, formatDate, formatPesewas } from "@/lib/workspace";

type OrderMode = "preferred" | "broadcast";

type DestinationForm = {
  address: string;
  notes: string;
  latitude: string;
  longitude: string;
  buildingName: string;
  buildingReference: string;
  compoundName: string;
  unitNumber: string;
  floor: string;
  entrance: string;
  landmark: string;
  locationConfirmed: boolean;
};

type QuoteRequest = {
  vendor_id: string;
  items: { product_id: string; quantity: number }[];
  delivery_address: string;
  delivery_notes: string | null;
  delivery_latitude: number;
  delivery_longitude: number;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  unit_number: string | null;
  floor: string | null;
  entrance: string | null;
  destination_landmark: string | null;
  location_confirmed: boolean;
  priority: DeliveryPriority;
};

const MODE_ICONS: Record<DeliveryMode, LucideIcon> = {
  walk: Footprints,
  cycle: Bike,
  moto: Zap,
  drive: CarFront,
};

type PaymentChoice = "cash" | "momo" | "card";

const PAYMENT_OPTIONS: { value: PaymentChoice; label: string; detail: string; icon: LucideIcon }[] = [
  { value: "cash", label: "Cash on delivery", detail: "Pay your assigned partner on arrival.", icon: Truck },
  { value: "momo", label: "Mobile money", detail: "MTN, Telecel or AT Money through Hubtel.", icon: Smartphone },
  { value: "card", label: "Card", detail: "Visa or Mastercard through Hubtel.", icon: CreditCard },
];

const EMPTY_FORM: DestinationForm = {
  address: "",
  notes: "",
  latitude: "",
  longitude: "",
  buildingName: "",
  buildingReference: "",
  compoundName: "",
  unitNumber: "",
  floor: "",
  entrance: "",
  landmark: "",
  locationConfirmed: false,
};

export default function CheckoutPage() {
  return (
    <RoleGuard role="customer">
      <CustomerShell>
        <CheckoutContent />
      </CustomerShell>
    </RoleGuard>
  );
}

function CheckoutContent() {
  const router = useRouter();
  const { items, clearCart, removeItem, hydrated } = useCart();
  const [mode, setMode] = useState<OrderMode>("preferred");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [priority, setPriority] = useState<DeliveryPriority>("standard");
  const [paymentMethod, setPaymentMethod] = useState<PaymentChoice>("cash");
  const effectivePaymentMethod: PaymentChoice = mode === "broadcast" ? "cash" : paymentMethod;
  const [form, setForm] = useState<DestinationForm>(EMPTY_FORM);
  const [locating, setLocating] = useState(false);
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const [quotedInputKey, setQuotedInputKey] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const productQuery = useQuery({
    queryKey: ["checkout-products", items.map((item) => item.productId).join(",")],
    queryFn: async () => {
      const results = await Promise.all(
        items.map(async (item) => {
          const { data } = await api.get<MarketplaceProduct>(`/products/${item.productId}`);
          return data;
        }),
      );
      return results;
    },
    enabled: hydrated && items.length > 0,
    staleTime: 30_000,
  });

  const vendorIds = new Set(items.map((item) => item.vendorId));
  const hasMixedVendors = vendorIds.size > 1;
  const selectedItem = items.find((item) => item.productId === selectedProductId) ?? items[0];
  const checkoutItems = useMemo(
    () => mode === "preferred" ? items : selectedItem ? [selectedItem] : [],
    [items, mode, selectedItem],
  );
  const checkoutProducts = checkoutItems.map((item) =>
    productQuery.data?.find((product) => product.id === item.productId),
  );
  const productsReady = productQuery.isSuccess && checkoutProducts.every(Boolean);
  const preferredVendorName = selectedItem?.vendorName ?? checkoutProducts[0]?.vendor_name ?? "Your preferred vendor";
  const broadcastCategory = selectedItem?.vendorCategory ?? checkoutProducts[0]?.vendor_category;
  const checkoutSubtotal = checkoutItems.reduce((total, item) => {
    const product = productQuery.data?.find((candidate) => candidate.id === item.productId);
    return total + (product?.price_pesewas ?? item.pricePesewas) * item.quantity;
  }, 0);

  const currentQuoteRequest = useMemo<QuoteRequest>(() => ({
    vendor_id: selectedItem?.vendorId ?? "",
    items: checkoutItems.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
    delivery_address: form.address.trim(),
    delivery_notes: form.notes.trim() || null,
    delivery_latitude: Number(form.latitude),
    delivery_longitude: Number(form.longitude),
    building_name: form.buildingName.trim() || null,
    building_reference: form.buildingReference.trim() || null,
    compound_name: form.compoundName.trim() || null,
    unit_number: form.unitNumber.trim() || null,
    floor: form.floor.trim() || null,
    entrance: form.entrance.trim() || null,
    destination_landmark: form.landmark.trim() || null,
    location_confirmed: form.locationConfirmed,
    priority,
  }), [checkoutItems, form, priority, selectedItem?.vendorId]);

  const currentInputKey = JSON.stringify(currentQuoteRequest);
  const quotesAreCurrent = quotedInputKey !== null && quotedInputKey === currentInputKey;
  const quoteMutation = useMutation({
    mutationFn: async (payload: QuoteRequest) => {
      const { data } = await api.post<DeliveryOptions>("/delivery/quotes", payload);
      return data;
    },
    onSuccess: (data, payload) => {
      setQuotedInputKey(JSON.stringify(payload));
      setSelectedQuoteId(data.options.find((option) => option.recommended)?.quote_id ?? data.options[0]?.quote_id ?? null);
    },
  });

  const quoteOptions = quotesAreCurrent ? quoteMutation.data?.options ?? [] : [];
  const selectedOption = quoteOptions.find((option) => option.quote_id === selectedQuoteId) ?? null;
  const selectedQuoteExpired = selectedOption
    ? now > 0 && new Date(selectedOption.expires_at).getTime() <= now
    : false;
  const total = selectedOption
    ? checkoutSubtotal + selectedOption.delivery_fee_pesewas + selectedOption.service_fee_pesewas
    : null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!hydrated) {
    return <section className="customer-page max-w-5xl mx-auto"><div className="panel"><WorkspaceLoading /></div></section>;
  }

  if (items.length === 0) {
    return (
      <section className="customer-page max-w-md mx-auto text-center">
        <div className="panel">
          <WorkspaceEmpty
            icon={ShoppingBag}
            title="Your cart is empty"
            description="Add a product or service from the marketplace before heading to checkout."
          />
          <div className="pb-7"><Link href="/order" className="roadman-btn-primary px-6 py-3 text-sm">Browse marketplace</Link></div>
        </div>
      </section>
    );
  }

  const updateForm = <Field extends keyof DestinationForm>(field: Field, value: DestinationForm[Field]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null);
  };

  const validateQuoteInput = () => {
    if (form.address.trim().length < 5) return "Please enter a delivery address.";
    if (!form.latitude.trim() || !form.longitude.trim()) {
      return "Add your delivery location so nearby partners can find the order quickly.";
    }
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (
      !Number.isFinite(latitude)
      || !Number.isFinite(longitude)
      || latitude < -90
      || latitude > 90
      || longitude < -180
      || longitude > 180
      || (latitude === 0 && longitude === 0)
    ) {
      return "Enter a valid approximate latitude and longitude.";
    }
    if (!form.locationConfirmed) return "Confirm the delivery pin and building details before continuing.";
    if (!productsReady) return "Wait for the latest product details before requesting delivery options.";
    if (checkoutProducts.some((product) => !product?.is_available)) {
      return "One of the selected products is no longer available. Update your cart and try again.";
    }
    if (mode === "preferred" && hasMixedVendors) {
      return "Please order from one vendor at a time, or broadcast a single item instead.";
    }
    return null;
  };

  const captureLocation = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError("Location is not supported in this browser. Enter approximate coordinates instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({
          ...current,
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      () => {
        setLocating(false);
        setError("We could not access your location. Allow location access or enter approximate coordinates.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const loadQuotes = () => {
    const validationError = validateQuoteInput();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSelectedQuoteId(null);
    quoteMutation.mutate(currentQuoteRequest);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!selectedOption || !quotesAreCurrent || selectedQuoteExpired) {
      setError("Refresh delivery options and choose an available mode before continuing.");
      return;
    }

    const destination = {
      delivery_address: form.address.trim(),
      delivery_notes: form.notes.trim() || null,
      delivery_latitude: Number(form.latitude),
      delivery_longitude: Number(form.longitude),
      building_name: form.buildingName.trim() || null,
      building_reference: form.buildingReference.trim() || null,
      compound_name: form.compoundName.trim() || null,
      unit_number: form.unitNumber.trim() || null,
      floor: form.floor.trim() || null,
      entrance: form.entrance.trim() || null,
      destination_landmark: form.landmark.trim() || null,
      location_confirmed: form.locationConfirmed,
    };

    try {
      if (mode === "broadcast") {
        const { data } = await api.post<{ id: string }>("/order-requests", {
          product_id: selectedItem.productId,
          quantity: selectedItem.quantity,
          quote_id: selectedOption.quote_id,
          ...destination,
        });
        removeItem(selectedItem.productId);
        router.push(`/requests/${data.id}`);
        return;
      }

      const { data } = await api.post<{ id: string }>("/orders", {
        vendor_id: selectedItem.vendorId,
        quote_id: selectedOption.quote_id,
        items: checkoutItems.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
        payment_method: effectivePaymentMethod,
        ...destination,
      });
      clearCart();
      if (effectivePaymentMethod !== "cash") {
        try {
          const { data: pay } = await api.post<{ checkout_url: string }>("/payments/checkout", {
            order_id: data.id,
          });
          window.location.assign(pay.checkout_url);
          return;
        } catch (paymentError) {
          setError(
            `Order was created but the payment page could not start: ${errorMessage(paymentError)}. Open the order to retry.`,
          );
          router.push(`/orders/${data.id}`);
          return;
        }
      }
      router.push(`/orders/${data.id}`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  return (
    <section className="customer-page max-w-6xl mx-auto">
      <Link href="/order" className="home-text-link mb-6"><ArrowLeft size={15} /> Continue shopping</Link>
      <span className="home-kicker">Customer checkout</span>
      <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2 mb-2">Choose how your order travels.</h1>
      <p className="text-sm text-[color:var(--text-secondary)] mb-8">Live pricing, clear limits and the right delivery mode for every local order.</p>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {productQuery.isError && <div className="error-banner" role="alert">Could not refresh product details. {errorMessage(productQuery.error)}</div>}

      <form onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-7 items-start">
        <div className="lg:col-span-2 flex flex-col gap-5">
          <div className="roadman-card p-6">
            <h2 className="text-lg font-extrabold mb-2">1. Choose your ordering mode</h2>
            <p className="text-xs text-[color:var(--text-muted)] mb-5">Order from a preferred vendor or ask active vendors in the same category to compete.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                className={`rounded-none border p-4 text-left transition ${mode === "preferred" ? "border-[color:var(--roadman-green)] bg-[color:var(--bg-soft)]" : "border-[color:var(--border-subtle)]"}`}
                aria-pressed={mode === "preferred"}
                disabled={hasMixedVendors}
                onClick={() => { setMode("preferred"); setSelectedQuoteId(null); }}
              >
                <span className="flex items-center justify-between mb-3"><Store size={21} className="text-[color:var(--roadman-green)]" />{mode === "preferred" && <Check size={17} className="text-[color:var(--roadman-green)]" />}</span>
                <span className="block text-sm font-extrabold">Preferred vendor</span>
                <span className="block text-xs leading-5 text-[color:var(--text-muted)] mt-1">Send the full cart directly to {preferredVendorName}.</span>
                {hasMixedVendors && <span className="block text-[11px] font-bold text-red-600 mt-2">Your cart contains multiple vendors.</span>}
              </button>
              <button
                type="button"
                className={`rounded-none border p-4 text-left transition ${mode === "broadcast" ? "border-[color:var(--roadman-green)] bg-[color:var(--bg-soft)]" : "border-[color:var(--border-subtle)]"}`}
                aria-pressed={mode === "broadcast"}
                onClick={() => { setMode("broadcast"); setSelectedQuoteId(null); }}
              >
                <span className="flex items-center justify-between mb-3"><Broadcast size={21} className="text-[color:var(--roadman-teal)]" />{mode === "broadcast" && <Check size={17} className="text-[color:var(--roadman-green)]" />}</span>
                <span className="block text-sm font-extrabold">Ask matching vendors</span>
                <span className="block text-xs leading-5 text-[color:var(--text-muted)] mt-1">Notify active {broadcastCategory ? vendorCategoryLabel(broadcastCategory) : "same-category"} vendors. They accept or decline.</span>
              </button>
            </div>

            {mode === "broadcast" && (
              <div className="mt-5 rounded-none bg-[color:var(--bg-soft)] p-4">
                <p className="text-xs font-extrabold mb-3">Which item should we broadcast?</p>
                {items.length > 1 && (
                  <div className="flex flex-col gap-2 mb-4">
                    {items.map((item) => (
                      <label key={item.productId} className="flex items-center gap-3 text-sm cursor-pointer">
                        <input type="radio" name="broadcast-item" value={item.productId} checked={selectedItem.productId === item.productId} onChange={() => setSelectedProductId(item.productId)} />
                        <span className="flex-1 min-w-0 truncate">{item.name} <span className="text-[color:var(--text-muted)]">× {item.quantity}</span></span>
                        <span className="font-bold">{formatPesewas(item.pricePesewas * item.quantity)}</span>
                      </label>
                    ))}
                  </div>
                )}
                <p className="text-xs leading-5 text-[color:var(--text-secondary)]">One item is sent per request. A vendor with matching inventory can accept, then you review and confirm its final product and delivery price before stock is reserved.</p>
              </div>
            )}
          </div>

          <div className="roadman-card p-6">
            <h2 className="text-lg font-extrabold mb-5 flex items-center gap-2"><MapPin size={20} className="text-[color:var(--roadman-green)]" /> 2. Delivery details</h2>
            <label className="block mb-5">
              <span className="text-xs font-bold text-[color:var(--text-secondary)] mb-2 block">Delivery address</span>
              <textarea required value={form.address} onChange={(event) => updateForm("address", event.target.value)} placeholder="Street, area, landmark and any directions" rows={4} className="auth-input resize-none py-3" />
            </label>
            <div className="rounded-none border border-[color:var(--border-subtle)] p-4 mb-5">
              <div className="flex items-start gap-3">
                <Navigation size={20} className="text-[color:var(--roadman-teal)] shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-extrabold">Approximate delivery pin</p>
                  <p className="text-xs leading-5 text-[color:var(--text-muted)] mt-1">Used for pricing and pickup-based partner matching. Exact address and contact details are shared only when operationally required.</p>
                  <button type="button" onClick={captureLocation} disabled={locating} className="role-secondary-button mt-3">
                    {locating ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} />}
                    {locating ? "Locating…" : form.latitude && form.longitude ? "Update with current location" : "Use my current location"}
                  </button>
                  <p className="mt-3 text-[11px] font-bold text-[color:var(--text-secondary)]">
                    {form.latitude && form.longitude
                      ? `Pin captured · ${Number(form.latitude).toFixed(4)}, ${Number(form.longitude).toFixed(4)}`
                      : "No pin captured yet."}
                  </p>
                </div>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-[11px] font-bold text-[color:var(--text-secondary)]">Enter coordinates manually</summary>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <label><span className="form-label">Latitude</span><input type="number" step="any" min="-90" max="90" value={form.latitude} onChange={(event) => updateForm("latitude", event.target.value)} placeholder="5.6037" className="auth-input" /></label>
                  <label><span className="form-label">Longitude</span><input type="number" step="any" min="-180" max="180" value={form.longitude} onChange={(event) => updateForm("longitude", event.target.value)} placeholder="-0.1870" className="auth-input" /></label>
                </div>
              </details>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <label><span className="form-label">Building or property name</span><input value={form.buildingName} onChange={(event) => updateForm("buildingName", event.target.value)} placeholder="e.g. Ridge Towers" className="auth-input" /></label>
              <label><span className="form-label">Confirmed building reference</span><input value={form.buildingReference} onChange={(event) => updateForm("buildingReference", event.target.value)} placeholder="Shared code or official name" className="auth-input" /></label>
              <label><span className="form-label">Compound or estate</span><input value={form.compoundName} onChange={(event) => updateForm("compoundName", event.target.value)} placeholder="Optional" className="auth-input" /></label>
              <label><span className="form-label">Unit or room</span><input value={form.unitNumber} onChange={(event) => updateForm("unitNumber", event.target.value)} placeholder="Optional" className="auth-input" /></label>
              <label><span className="form-label">Floor</span><input value={form.floor} onChange={(event) => updateForm("floor", event.target.value)} placeholder="Optional" className="auth-input" /></label>
              <label><span className="form-label">Entrance</span><input value={form.entrance} onChange={(event) => updateForm("entrance", event.target.value)} placeholder="Gate or entrance name" className="auth-input" /></label>
            </div>
            <label className="block mb-4"><span className="form-label">Destination landmark</span><input value={form.landmark} onChange={(event) => updateForm("landmark", event.target.value)} placeholder="A nearby public landmark" className="auth-input" /></label>
            <label className="flex items-start gap-3 text-xs leading-5 text-[color:var(--text-secondary)]"><input type="checkbox" checked={form.locationConfirmed} onChange={(event) => updateForm("locationConfirmed", event.target.checked)} className="mt-1" /><span>I confirm this pin and the building details above. RoadMan will not assume two locations share a building from GPS proximity alone.</span></label>
            <label className="block mt-5"><span className="form-label">Delivery notes <span className="font-normal text-[color:var(--text-muted)]">(optional)</span></span><input type="text" value={form.notes} onChange={(event) => updateForm("notes", event.target.value)} placeholder="For example: call on arrival" className="auth-input" /></label>
          </div>

          <div className="roadman-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <h2 className="text-lg font-extrabold flex items-center gap-2"><Truck size={20} className="text-[color:var(--roadman-green)]" /> 3. Delivery speed</h2>
              <label className="flex items-center gap-2 text-xs font-bold text-[color:var(--text-secondary)]">Priority
                <select value={priority} onChange={(event) => { setPriority(event.target.value as DeliveryPriority); setSelectedQuoteId(null); }} className="auth-input !w-auto py-2">
                  <option value="economy">Economy</option>
                  <option value="standard">Standard</option>
                  <option value="express">Express</option>
                  <option value="immediate">Immediate</option>
                </select>
              </label>
            </div>
            <div className="rounded-none bg-[color:var(--bg-soft)] p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs leading-5 text-[color:var(--text-secondary)] flex items-center gap-2"><ShieldCheck size={17} className="text-[color:var(--roadman-green)] shrink-0" /> Prices and availability come from RoadMan’s live delivery configuration.</p>
              <button type="button" onClick={loadQuotes} disabled={quoteMutation.isPending} className="roadman-btn-primary px-5 py-2.5 text-xs">
                {quoteMutation.isPending ? <><Loader2 size={15} className="animate-spin" /> Checking modes…</> : <><RefreshCw size={15} /> {quoteMutation.data ? "Refresh options" : "See delivery options"}</>}
              </button>
            </div>
            {quoteMutation.isError && <div className="error-banner mt-4" role="alert">{errorMessage(quoteMutation.error)}</div>}
            {quoteMutation.data && !quotesAreCurrent && <div className="error-banner mt-4" role="alert">Delivery details changed. Refresh options to get a current price.</div>}

            {quotesAreCurrent && quoteMutation.data && (
              <div className="mt-5">
                {quoteMutation.data.recommendation_reason && <p className="text-xs font-bold text-[color:var(--roadman-green)] mb-3 flex items-center gap-2"><Sparkles size={15} /> {quoteMutation.data.recommendation_reason}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {quoteMutation.data.options.map((option) => (
                    <DeliveryOptionCard
                      key={option.quote_id}
                      option={option}
                      selected={option.quote_id === selectedQuoteId}
                      expired={now > 0 && new Date(option.expires_at).getTime() <= now}
                      onSelect={() => setSelectedQuoteId(option.quote_id)}
                    />
                  ))}
                </div>
                {quoteMutation.data.unavailable.length > 0 && (
                  <div className="mt-5">
                    <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-secondary)] mb-2">Unavailable for this order</p>
                    <div className="flex flex-col gap-2">
                      {quoteMutation.data.unavailable.map((option) => (
                        <div key={option.mode} className="rounded-none border border-dashed border-[color:var(--border-subtle)] p-3 text-xs text-[color:var(--text-muted)]"><strong className="text-[color:var(--text-secondary)]">{option.label}:</strong> {option.reasons.join(" · ")}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="roadman-card p-6">
            <h2 className="text-lg font-extrabold mb-4 flex items-center gap-2"><WalletCards size={20} className="text-[color:var(--roadman-green)]" /> 4. Payment</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PAYMENT_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = effectivePaymentMethod === option.value;
                const disabled = mode === "broadcast" && option.value !== "cash";
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPaymentMethod(option.value)}
                    aria-pressed={selected}
                    className={`rounded-none border p-4 text-left transition disabled:opacity-50 ${selected ? "border-[color:var(--roadman-green)] bg-[color:var(--bg-soft)]" : "border-[color:var(--border-subtle)]"}`}
                  >
                    <Icon size={20} className={selected ? "text-[color:var(--roadman-green)]" : "text-[color:var(--text-muted)]"} />
                    <p className="font-bold text-sm mt-2 flex items-center gap-2">{option.label}{selected && <Check size={14} className="text-[color:var(--roadman-green)]" />}</p>
                    <p className="text-xs text-[color:var(--text-muted)] mt-1">{option.detail}</p>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[color:var(--text-muted)] mt-3">
              {mode === "broadcast"
                ? "Broadcast requests are created without payment; you pay after confirming the vendor's final quote."
                : effectivePaymentMethod === "cash"
                  ? "Pay your assigned partner when the order arrives."
                  : "You will be redirected to Hubtel's secure page to pay by mobile money or card."}
            </p>
          </div>

          <button type="submit" disabled={!selectedOption || selectedQuoteExpired || quoteMutation.isPending} className="roadman-btn-primary py-4 text-sm disabled:opacity-60">
            {quoteMutation.isPending ? <><Loader2 size={18} className="animate-spin" /> Checking delivery…</> : mode === "broadcast" ? `Send vendor request${total !== null ? ` — ${formatPesewas(total)} estimated` : ""}` : `Place order${total !== null ? ` — ${formatPesewas(total)}` : ""}`}
          </button>
        </div>

        <aside className="roadman-card p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-extrabold mb-5">{mode === "broadcast" ? "Request summary" : "Your order"}</h2>
          <ul className="flex flex-col gap-4 mb-5">
            {checkoutItems.map((item) => {
              const product = productQuery.data?.find((candidate) => candidate.id === item.productId);
              return (
                <li key={item.productId} className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-none overflow-hidden bg-[color:var(--bg-soft)] shrink-0">{normalizeImageUrl(item.imageUrl) && (<img src={normalizeImageUrl(item.imageUrl)!} alt="" className="w-full h-full object-cover" />)}</span>
                  <div className="flex-1 min-w-0"><p className="text-sm font-bold truncate">{item.name}</p><p className="text-xs text-[color:var(--text-muted)]">Qty {item.quantity}{product ? ` · ${formatPesewas(product.price_pesewas)} each` : ""}</p></div>
                  <p className="text-xs font-bold">{formatPesewas((product?.price_pesewas ?? item.pricePesewas) * item.quantity)}</p>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-[color:var(--border-subtle)] pt-4 flex flex-col gap-3 text-sm">
            <div className="flex justify-between text-[color:var(--text-secondary)]"><span>Subtotal</span><span className="font-semibold">{formatPesewas(checkoutSubtotal)}</span></div>
            <div className="flex justify-between text-[color:var(--text-secondary)]"><span>Delivery</span><span className="font-semibold">{selectedOption ? formatPesewas(selectedOption.delivery_fee_pesewas) : "Calculated live"}</span></div>
            <div className="flex justify-between text-[color:var(--text-secondary)]"><span>Service fee</span><span className="font-semibold">{selectedOption ? formatPesewas(selectedOption.service_fee_pesewas) : "Calculated live"}</span></div>
            <div className="flex justify-between font-extrabold text-base pt-3 border-t border-[color:var(--border-subtle)]"><span>{mode === "broadcast" ? "Estimated total" : "Total"}</span><span className="text-[color:var(--roadman-green)]">{total !== null ? formatPesewas(total) : "—"}</span></div>
          </div>
          {selectedOption && <div className="mt-4 rounded-none bg-[color:var(--bg-soft)] p-3 text-xs text-[color:var(--text-secondary)]"><strong>{selectedOption.label}</strong> · about {selectedOption.estimated_delivery_minutes} min · {selectedOption.distance_km.toFixed(1)} km route<br />Quote valid until {formatDate(selectedOption.expires_at)}.</div>}
          {mode === "broadcast" && <p className="text-[11px] leading-5 text-[color:var(--text-muted)] mt-4">This is an initial estimate. The accepting vendor provides a final quote for you to confirm before any order is created.</p>}
          <p className="text-[11px] leading-5 text-[color:var(--text-muted)] mt-4 flex items-start gap-2"><Users size={14} className="shrink-0 mt-0.5" /> {selectedOption ? `${selectedOption.available_partner_count} eligible ${selectedOption.available_partner_count === 1 ? "partner is" : "partners are"} currently available in this mode.` : "Partner availability is checked when you request options."}</p>
        </aside>
      </form>
    </section>
  );
}

function DeliveryOptionCard({
  option,
  selected,
  expired,
  onSelect,
}: {
  option: DeliveryOption;
  selected: boolean;
  expired: boolean;
  onSelect: () => void;
}) {
  const Icon = MODE_ICONS[option.mode];
  return (
    <label className={`rounded-none border p-4 transition ${selected ? "border-[color:var(--roadman-green)] bg-[color:var(--bg-soft)]" : "border-[color:var(--border-subtle)]"} ${expired ? "opacity-60" : "cursor-pointer hover:border-[color:var(--roadman-green)]"}`}>
      <span className="flex items-start justify-between gap-3">
        <span className="flex items-center gap-3"><span className="w-10 h-10 rounded-none bg-white grid place-items-center text-[color:var(--roadman-green)]"><Icon size={21} /></span><span><strong className="block text-sm">{option.label}</strong><small className="text-[10px] text-[color:var(--text-muted)]">{DELIVERY_MODES[option.mode].shortLabel} delivery</small></span></span>
        <input type="radio" name="delivery-mode" checked={selected} disabled={expired} onChange={onSelect} />
      </span>
      <span className="block text-xs leading-5 text-[color:var(--text-muted)] mt-3">{option.description}</span>
      <span className="flex items-center justify-between gap-3 mt-4"><strong className="text-base text-[color:var(--roadman-green)]">{formatPesewas(option.delivery_fee_pesewas)}</strong><span className="text-xs font-bold flex items-center gap-1"><Clock3 size={13} /> {option.estimated_delivery_minutes} min</span></span>
      <span className="block text-[10px] text-[color:var(--text-muted)] mt-1">{option.distance_km.toFixed(1)} km · {option.available_partner_count} partners available</span>
      {option.recommended && <span className="inline-flex items-center gap-1 mt-3 rounded-none bg-[color:var(--roadman-green)] px-2 py-1 text-[10px] font-bold text-white"><Sparkles size={11} /> Recommended</span>}
      {expired && <span className="block text-[10px] font-bold text-red-600 mt-2">Quote expired — refresh options</span>}
      {option.limitations.length > 0 && <span className="block text-[10px] leading-4 text-[color:var(--text-muted)] mt-2">{option.limitations.join(" · ")}</span>}
    </label>
  );
}
