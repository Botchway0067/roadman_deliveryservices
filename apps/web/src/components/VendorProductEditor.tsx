"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, Trash2, Upload, X } from "lucide-react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/workspace";

export type VendorProductRecord = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price_pesewas: number;
  image_url: string | null;
  is_available: boolean;
  stock_quantity: number | null;
  weight_kg: number | null;
  package_size: string | null;
  is_fragile: boolean;
};

type UploadedProductImage = {
  url: string;
  width: number;
  height: number;
  size_bytes: number;
};

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Draft = {
  name: string;
  category: string;
  description: string;
  price: string;
  imageUrl: string;
  stock: string;
  weight: string;
  packageSize: string;
  fragile: boolean;
  available: boolean;
};

const EMPTY_DRAFT: Draft = {
  name: "",
  category: "",
  description: "",
  price: "",
  imageUrl: "",
  stock: "",
  weight: "",
  packageSize: "",
  fragile: false,
  available: true,
};

function draftFrom(product: VendorProductRecord | null): Draft {
  if (!product) return EMPTY_DRAFT;
  return {
    name: product.name,
    category: product.category ?? "",
    description: product.description ?? "",
    price: (product.price_pesewas / 100).toFixed(2),
    imageUrl: product.image_url ?? "",
    stock: product.stock_quantity?.toString() ?? "",
    weight: product.weight_kg?.toString() ?? "",
    packageSize: product.package_size ?? "",
    fragile: product.is_fragile,
    available: product.is_available,
  };
}

export function VendorProductEditor({
  product,
  onClose,
  onSaved,
}: {
  product: VendorProductRecord | null;
  onClose: () => void;
  onSaved: (product: VendorProductRecord, created: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(product));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const update = <Field extends keyof Draft>(field: Field, value: Draft[Field]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError(null);
  };

  const onImageSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError("Choose a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Listing image must be 8 MB or smaller.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("image", file);
      const { data } = await api.post<UploadedProductImage>("/vendor/products/images", form);
      setDraft((current) => ({ ...current, imageUrl: data.url }));
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      setUploading(false);
    }
  };

  const validate = (): string | null => {
    if (draft.name.trim().length < 2) return "Enter a listing name of at least 2 characters.";
    const price = Number(draft.price);
    if (!Number.isFinite(price) || price <= 0) return "Enter a price greater than GHS 0.";
    if (draft.stock.trim() !== "") {
      const stock = Number(draft.stock);
      if (!Number.isInteger(stock) || stock < 0) return "Stock must be a whole number of 0 or more, or left blank for unlimited.";
    }
    if (draft.weight.trim() !== "") {
      const weight = Number(draft.weight);
      if (!Number.isFinite(weight) || weight < 0 || weight > 500) return "Weight must be between 0 and 500 kg, or left blank.";
    }
    if (draft.packageSize.length > 24) return "Package size must be 24 characters or fewer.";
    if (draft.imageUrl.trim() && !/^(https?:\/\/|\/)/i.test(draft.imageUrl.trim())) {
      return "Upload the listing image again.";
    }
    return null;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (uploading) return;
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    const payload = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      category: draft.category.trim() || null,
      price_pesewas: Math.round(Number(draft.price) * 100),
      image_url: draft.imageUrl.trim() || null,
      is_available: draft.available,
      stock_quantity: draft.stock.trim() === "" ? null : Number(draft.stock),
      weight_kg: draft.weight.trim() === "" ? null : Number(draft.weight),
      package_size: draft.packageSize.trim() || null,
      is_fragile: draft.fragile,
    };
    setSaving(true);
    setError(null);
    try {
      if (product) {
        const { data } = await api.patch<VendorProductRecord>(`/vendor/products/${product.id}`, payload);
        onSaved(data, false);
      } else {
        const { data } = await api.post<VendorProductRecord>("/vendor/products", payload);
        onSaved(data, true);
      }
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || uploading;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-editor-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={onSubmit}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[color:var(--bg-card)] p-6 shadow-xl"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="product-editor-title" className="text-lg font-extrabold">
              {product ? "Edit listing" : "Add a listing"}
            </h2>
            <p className="mt-1 text-xs text-[color:var(--text-muted)]">
              Listings appear in the marketplace once your store is verified.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[color:var(--text-muted)] hover:bg-[color:var(--bg-soft)]" aria-label="Close editor">
            <X size={18} />
          </button>
        </div>

        {error && <div className="error-banner mb-4" role="alert">{error}</div>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="form-label">Listing name</span>
            <input className="auth-input" value={draft.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. Jollof rice with chicken" required />
          </label>
          <label>
            <span className="form-label">Category</span>
            <input className="auth-input" value={draft.category} onChange={(event) => update("category", event.target.value)} placeholder="e.g. Rice dishes" />
          </label>
          <label>
            <span className="form-label">Price (GHS)</span>
            <input type="number" min="0" step="0.01" className="auth-input" value={draft.price} onChange={(event) => update("price", event.target.value)} placeholder="35.00" required />
          </label>
          <label className="sm:col-span-2">
            <span className="form-label">Description</span>
            <textarea rows={3} className="auth-input resize-none py-3" value={draft.description} onChange={(event) => update("description", event.target.value)} placeholder="What is included, preparation notes or options" />
          </label>
          <div className="sm:col-span-2">
            <span className="form-label">Listing photo</span>
            <div className="flex items-center gap-4 rounded-xl border border-dashed border-[color:var(--border)] p-3">
              <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-[color:var(--bg-soft)] text-[color:var(--text-muted)]">
                {uploading ? (
                  <Loader2 size={22} className="animate-spin" aria-hidden="true" />
                ) : draft.imageUrl ? (
                  <Image
                    src={draft.imageUrl}
                    alt="Listing photo preview"
                    width={96}
                    height={96}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImagePlus size={24} aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className={`table-action inline-flex items-center gap-1.5 ${busy ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                  >
                    {uploading ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Upload size={13} aria-hidden="true" />}
                    {uploading ? "Uploading..." : draft.imageUrl ? "Replace photo" : "Upload photo"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={busy}
                      onChange={onImageSelected}
                    />
                  </label>
                  {draft.imageUrl && !uploading && (
                    <button
                      type="button"
                      className="table-action inline-flex items-center gap-1 text-[color:var(--roadman-red)]"
                      disabled={busy}
                      onClick={() => update("imageUrl", "")}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      Remove
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] leading-5 text-[color:var(--text-muted)]">
                  JPEG, PNG or WebP up to 8 MB. Photos are checked, cleaned and resized automatically.
                </p>
              </div>
            </div>
          </div>
          <label>
            <span className="form-label">Stock quantity</span>
            <input type="number" min="0" step="1" className="auth-input" value={draft.stock} onChange={(event) => update("stock", event.target.value)} placeholder="Blank = unlimited" />
          </label>
          <label>
            <span className="form-label">Weight (kg)</span>
            <input type="number" min="0" max="500" step="any" className="auth-input" value={draft.weight} onChange={(event) => update("weight", event.target.value)} placeholder="Optional" />
          </label>
          <label>
            <span className="form-label">Package size</span>
            <input maxLength={24} className="auth-input" value={draft.packageSize} onChange={(event) => update("packageSize", event.target.value)} placeholder="e.g. Small box" />
          </label>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="flex items-center gap-2 text-xs font-bold text-[color:var(--text-secondary)]">
              <input type="checkbox" checked={draft.available} onChange={(event) => update("available", event.target.checked)} />
              Available for orders
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-[color:var(--text-secondary)]">
              <input type="checkbox" checked={draft.fragile} onChange={(event) => update("fragile", event.target.checked)} />
              Fragile item
            </label>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button type="button" className="role-secondary-button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="roadman-btn-primary px-5 py-2.5 text-xs" disabled={busy}>
            {saving ? <><Loader2 size={14} className="animate-spin" /> Saving...</> : product ? "Save changes" : "Add listing"}
          </button>
        </div>
      </form>
    </div>
  );
}
