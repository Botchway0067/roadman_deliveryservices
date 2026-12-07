"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  FileText,
  Search,
  ShieldCheck,
  Store,
  Users,
  X,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
  WorkspaceStat,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { VENDOR_CATEGORIES, vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";
import { errorMessage, formatDate, statusLabel } from "@/lib/workspace";

type VerificationDocument = {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  vendor_name: string | null;
  kind: string;
  status: string;
  review_note: string | null;
  content_type: string;
  size_bytes: number;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

const KIND_LABELS: Record<string, string> = {
  ghana_card_front: "Ghana Card (front)",
  ghana_card_back: "Ghana Card (back)",
  selfie: "Selfie holding Ghana Card",
  driver_licence: "Driver's licence",
  vehicle_registration: "Vehicle registration",
  insurance: "Vehicle insurance",
  business_registration: "Business registration",
  category_licence: "Category licence",
  premises_photo: "Premises photo",
};

type DeliveryMode = "walk" | "cycle" | "moto" | "drive";
type PartnerModeStatus = "pending" | "approved" | "rejected" | "suspended";

type PartnerModeOut = {
  id: string;
  mode: DeliveryMode;
  status: PartnerModeStatus;
  max_weight_kg: number;
  max_item_count: number;
  allowed_package_sizes: string[];
  licence_reference: string | null;
  insurance_reference: string | null;
  vehicle_reference: string | null;
  reviewed_at: string | null;
};

type AdminPartnerOut = {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  is_verified: boolean;
  is_available: boolean;
  active_mode: DeliveryMode | null;
  modes: PartnerModeOut[];
};

type VendorVerificationStatus = "pending" | "approved" | "rejected" | "suspended";

type AdminVendor = {
  id: string;
  name: string;
  category: VendorCategory;
  owner_name: string;
  is_active: boolean;
  is_verified: boolean;
  verification_status: VendorVerificationStatus;
  verification_note: string | null;
  commission_rate: number | string;
  created_at: string;
};

type TabKey = "documents" | "partners" | "vendors";

type DecisionTarget =
  | { kind: "partner-account"; partner: AdminPartnerOut; isVerified: boolean }
  | { kind: "partner-mode"; partner: AdminPartnerOut; capability: PartnerModeOut; status: PartnerModeStatus }
  | { kind: "vendor"; vendor: AdminVendor; status: VendorVerificationStatus };

type DecisionState = DecisionTarget & { note: string; busy: boolean };

type DocumentFilter = "pending" | "all";
type VendorFilter = "pending" | "all";

const TABS: { value: TabKey; label: string; icon: typeof FileText }[] = [
  { value: "documents", label: "Identity documents", icon: FileText },
  { value: "partners", label: "Delivery partners", icon: BadgeCheck },
  { value: "vendors", label: "Vendors", icon: Store },
];

const PARTNER_MODE_STATUSES: PartnerModeStatus[] = ["pending", "approved", "rejected", "suspended"];

function modeLabel(mode: DeliveryMode): string {
  return mode.charAt(0).toUpperCase() + mode.slice(1);
}

function decisionId(target: DecisionTarget): string {
  if (target.kind === "partner-account") return target.partner.user_id;
  if (target.kind === "partner-mode") return target.capability.id;
  return target.vendor.id;
}

function describeDecision(decision: DecisionState): { title: string; description: string; confirmLabel: string } {
  if (decision.kind === "partner-account") {
    const name = decision.partner.full_name || decision.partner.email;
    return decision.isVerified
      ? {
          title: `Verify ${name}?`,
          description: "The partner account and rider profile will be verified. Each delivery mode still needs its own approval.",
          confirmLabel: "Confirm decision",
        }
      : {
          title: `Remove verification from ${name}?`,
          description: "The partner account and profile will be unverified, and the partner will be taken offline.",
          confirmLabel: "Confirm decision",
        };
  }
  if (decision.kind === "partner-mode") {
    const description = decision.status === "approved"
      ? "This partner will be eligible for this mode, subject to account verification, availability, location and job limits."
      : decision.status === "suspended"
        ? "This capability will be suspended. If it is the active mode, the partner will be taken offline and their active mode cleared."
        : decision.status === "rejected"
          ? "This capability will be rejected. If it is the active mode, the partner will be taken offline and their active mode cleared."
          : "This capability will return to pending review and cannot be used for dispatch.";
    return {
      title: `Set ${modeLabel(decision.capability.mode)} to ${statusLabel(decision.status)}?`,
      description,
      confirmLabel: "Confirm decision",
    };
  }
  const description = decision.status === "approved"
    ? "The vendor will be approved on the marketplace. Its KYC documents should already be approved."
    : decision.status === "suspended"
      ? "The vendor will be suspended, its storefront will stop accepting orders, and the note will be shown to the vendor."
      : "The vendor stays off the marketplace, and the note will be shown to the vendor.";
  return {
    title: `${statusLabel(decision.status)} ${decision.vendor.name}?`,
    description,
    confirmLabel: "Confirm decision",
  };
}

export default function AdminVerificationPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>("documents");
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [decision, setDecision] = useState<DecisionState | null>(null);
  const [modeNotes, setModeNotes] = useState<Record<string, string>>({});
  const [documentFilter, setDocumentFilter] = useState<DocumentFilter>("pending");
  const [documentSearch, setDocumentSearch] = useState("");
  const [vendorFilter, setVendorFilter] = useState<VendorFilter>("pending");
  const [vendorCategory, setVendorCategory] = useState<VendorCategory | "all">("all");

  const documentsQuery = useQuery({
    queryKey: ["admin", "verification"],
    queryFn: async () => {
      const { data } = await api.get<VerificationDocument[]>("/admin/verification");
      return data;
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });
  const partnersQuery = useQuery({
    queryKey: ["admin", "partners"],
    queryFn: async () => {
      const { data } = await api.get<AdminPartnerOut[]>("/admin/partners");
      return data;
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });
  const vendorsQuery = useQuery({
    queryKey: ["admin", "vendors"],
    queryFn: async () => {
      const { data } = await api.get<AdminVendor[]>("/admin/vendors");
      return data;
    },
    enabled: isAdmin,
  });

  const documents = documentsQuery.data ?? [];
  const partners = partnersQuery.data ?? [];
  const vendors = vendorsQuery.data ?? [];
  const pendingDocuments = documents.filter((document) => document.status === "pending").length;
  const partnersAwaiting = partners.filter((partner) => !partner.is_verified).length;
  const pendingModeReviews = partners.reduce(
    (total, partner) => total + partner.modes.filter((mode) => mode.status === "pending").length,
    0,
  );
  const pendingVendors = vendors.filter((vendor) => vendor.verification_status === "pending").length;
  const busy = decision !== null;

  const visibleDocuments = useMemo(() => {
    const query = documentSearch.trim().toLowerCase();
    return documents
      .filter((document) => documentFilter === "all" || document.status === "pending")
      .filter((document) => !query || [document.user_name, document.user_email, document.vendor_name, KIND_LABELS[document.kind] ?? document.kind]
        .some((value) => value?.toLowerCase().includes(query)))
      .sort((a, b) => Number(a.status !== "pending") - Number(b.status !== "pending") || b.created_at.localeCompare(a.created_at));
  }, [documents, documentFilter, documentSearch]);

  const visibleVendors = useMemo(() => {
    return vendors
      .filter((vendor) => vendorFilter === "all" || vendor.verification_status === "pending")
      .filter((vendor) => vendorCategory === "all" || vendor.category === vendorCategory)
      .sort((a, b) => Number(a.verification_status !== "pending") - Number(b.verification_status !== "pending") || a.name.localeCompare(b.name));
  }, [vendors, vendorFilter, vendorCategory]);

  const startDecision = (target: DecisionTarget) => {
    setReviewError(null);
    setNotice(null);
    const note = target.kind === "partner-mode"
      ? modeNotes[target.capability.id] ?? ""
      : target.kind === "vendor"
        ? ""
        : "";
    setDecision({ ...target, note, busy: false });
  };
  const closeDecision = () => {
    if (!decision?.busy) setDecision(null);
  };

  const verificationMutation = useMutation({
    mutationFn: async ({ userId, isVerified }: { userId: string; isVerified: boolean }) => {
      const { data } = await api.patch<AdminPartnerOut>(`/admin/partners/${userId}/verification`, { is_verified: isVerified });
      return data;
    },
  });
  const modeMutation = useMutation({
    mutationFn: async ({ modeId, status, note }: { modeId: string; status: PartnerModeStatus; note: string }) => {
      const { data } = await api.patch<AdminPartnerOut>(`/admin/partners/modes/${modeId}`, { status, note: note.trim() || null });
      return data;
    },
  });
  const vendorMutation = useMutation({
    mutationFn: async ({ vendorId, status, note }: { vendorId: string; status: VendorVerificationStatus; note: string }) => {
      const { data } = await api.patch<AdminVendor>(`/admin/vendors/${vendorId}/verification`, {
        verification_status: status,
        note: note.trim() || null,
      });
      return data;
    },
  });

  const finishDecision = (message: string) => {
    setDecision(null);
    setModeNotes({});
    setNotice(message);
    void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
  };
  const failDecision = (error: unknown) => {
    setDecision(null);
    setReviewError(errorMessage(error));
  };

  const confirmDecision = () => {
    if (!decision || decision.busy) return;
    setDecision({ ...decision, busy: true });
    setReviewError(null);
    const id = decisionId(decision);
    if (decision.kind === "partner-account") {
      verificationMutation.mutate({ userId: id, isVerified: decision.isVerified }, {
        onSuccess: (updated) => {
          queryClient.setQueryData<AdminPartnerOut[]>(["admin", "partners"], (current) =>
            current?.map((partner) => partner.user_id === updated.user_id ? updated : partner));
          finishDecision(`${updated.full_name || updated.email} is now ${updated.is_verified ? "verified" : "unverified"}.`);
        },
        onError: failDecision,
      });
      return;
    }
    if (decision.kind === "partner-mode") {
      modeMutation.mutate({ modeId: id, status: decision.status, note: decision.note }, {
        onSuccess: (updated) => {
          queryClient.setQueryData<AdminPartnerOut[]>(["admin", "partners"], (current) =>
            current?.map((partner) => partner.user_id === updated.user_id ? updated : partner));
          finishDecision(`${updated.full_name || updated.email}: ${modeLabel(decision.capability.mode)} is now ${statusLabel(decision.status)}.`);
        },
        onError: failDecision,
      });
      return;
    }
    vendorMutation.mutate({ vendorId: id, status: decision.status, note: decision.note }, {
      onSuccess: (updated) => {
        queryClient.setQueryData<AdminVendor[]>(["admin", "vendors"], (current) =>
          current?.map((vendor) => vendor.id === updated.id ? updated : vendor));
        finishDecision(`${updated.name} is now ${statusLabel(updated.verification_status).toLowerCase()}.`);
      },
      onError: failDecision,
    });
  };

  const dialog = decision ? describeDecision(decision) : null;

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <header className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">Admin console</span>
              <h1>Verification &amp; compliance</h1>
              <p>One review queue for identity documents, delivery partners and vendor KYC decisions.</p>
            </div>
            <div className="workspace-heading-actions">
              <Link href="/admin" className="role-secondary-button"><ArrowLeft size={16} /> Back to overview</Link>
            </div>
          </header>

          {notice ? <div className="success-banner" role="status"><Check size={16} />{notice}</div> : null}
          {reviewError ? <WorkspaceError message={reviewError} /> : null}

          <div className="stat-grid">
            <WorkspaceStat label="Pending documents" value={pendingDocuments} detail="Identity files awaiting review" icon={FileText} />
            <WorkspaceStat label="Partners awaiting verification" value={partnersAwaiting} detail={`${partners.length} partner accounts`} icon={BadgeCheck} />
            <WorkspaceStat label="Pending mode reviews" value={pendingModeReviews} detail="Capability decisions needed" icon={ShieldCheck} />
            <WorkspaceStat label="Vendors pending review" value={pendingVendors} detail={`${vendors.length} vendors in total`} icon={Store} />
          </div>

          <div className="category-list" role="tablist" aria-label="Verification queues">
            {TABS.map((item) => {
              const Icon = item.icon;
              const count = item.value === "documents" ? pendingDocuments : item.value === "partners" ? partnersAwaiting + pendingModeReviews : pendingVendors;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  id={`verification-tab-${item.value}`}
                  aria-selected={tab === item.value}
                  aria-controls={`verification-panel-${item.value}`}
                  className={`category-chip${tab === item.value ? " active" : ""}`}
                  disabled={busy}
                  onClick={() => { setTab(item.value); setNotice(null); setReviewError(null); }}
                >
                  <Icon size={14} /> {item.label}{count > 0 ? ` · ${count}` : ""}
                </button>
              );
            })}
          </div>

          {tab === "documents" ? (
            <div role="tabpanel" id="verification-panel-documents" aria-labelledby="verification-tab-documents" className="stack">
              <section className="panel">
                <div className="panel-header">
                  <div>
                    <h2>Identity document review</h2>
                    <p>Ghana Cards, licences, insurance and business documents. Pending files are listed first.</p>
                  </div>
                  <span className="status-badge">{documents.length} documents</span>
                </div>
                <div className="panel-body">
                  <div className="catalog-toolbar" style={{ marginBottom: 0 }}>
                    <div className="category-list" role="group" aria-label="Filter documents by status">
                      {(["pending", "all"] as DocumentFilter[]).map((value) => (
                        <button key={value} type="button" className={`category-chip${documentFilter === value ? " active" : ""}`} aria-pressed={documentFilter === value} onClick={() => setDocumentFilter(value)}>
                          {value === "pending" ? `Pending · ${pendingDocuments}` : `All documents · ${documents.length}`}
                        </button>
                      ))}
                    </div>
                    <label className="w-full max-w-md">
                      <span className="sr-only">Search documents</span>
                      <input type="search" className="auth-input" placeholder="Search name, vendor or document type" value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} />
                    </label>
                    <span className="text-xs font-semibold text-[#8a8692]">{visibleDocuments.length} of {documents.length} shown</span>
                  </div>
                </div>
              </section>

              {documentsQuery.isLoading ? (
                <section className="panel"><WorkspaceLoading /></section>
              ) : documentsQuery.isError ? (
                <WorkspaceError message={`Could not load documents: ${errorMessage(documentsQuery.error)}`} />
              ) : visibleDocuments.length === 0 ? (
                <section className="panel">
                  <WorkspaceEmpty
                    title={documents.length === 0 ? "No documents uploaded" : "Nothing to review"}
                    description={documents.length === 0 ? "Vendor and rider documents will appear here after upload." : documentFilter === "pending" ? "No documents are waiting for review." : "Try another search."}
                    icon={ShieldCheck}
                  />
                </section>
              ) : (
                <div className="grid gap-3">
                  {visibleDocuments.map((document) => (
                    <DocumentCard
                      key={document.id}
                      document={document}
                      onReviewed={() => {
                        void queryClient.invalidateQueries({ queryKey: ["admin", "verification"] });
                        void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === "partners" ? (
            <div role="tabpanel" id="verification-panel-partners" aria-labelledby="verification-tab-partners" className="stack">
              <div className="stat-grid">
                <WorkspaceStat label="Delivery partners" value={partners.length} detail="All rider accounts" icon={Users} />
                <WorkspaceStat label="Verified profiles" value={partners.filter((partner) => partner.is_verified).length} detail={`${partnersAwaiting} awaiting verification`} icon={BadgeCheck} />
                <WorkspaceStat label="Pending mode reviews" value={pendingModeReviews} detail="Capability decisions needed" icon={ShieldCheck} />
                <WorkspaceStat label="Available partners" value={partners.filter((partner) => partner.is_available).length} detail="Currently marked available" icon={Users} />
              </div>
              {partnersQuery.isLoading ? (
                <section className="panel"><WorkspaceLoading /></section>
              ) : partnersQuery.isError ? (
                <section className="panel"><div className="panel-body"><WorkspaceError message={`Could not load delivery partners: ${errorMessage(partnersQuery.error)}`} /></div></section>
              ) : (
                <PartnerDirectory
                  partners={partners}
                  disabled={busy}
                  notes={modeNotes}
                  setNotes={setModeNotes}
                  onVerify={(partner, isVerified) => startDecision({ kind: "partner-account", partner, isVerified })}
                  onReviewMode={(partner, capability, status) => startDecision({ kind: "partner-mode", partner, capability, status })}
                />
              )}
            </div>
          ) : null}

          {tab === "vendors" ? (
            <div role="tabpanel" id="verification-panel-vendors" aria-labelledby="verification-tab-vendors" className="stack">
              <section className="panel">
                <div className="panel-header">
                  <div>
                    <h2>Vendor verification queue</h2>
                    <p>Approve, reject or suspend vendors. Pending vendors are listed first.</p>
                  </div>
                  <Link href="/admin/vendors" className="role-secondary-button">Open vendor directory</Link>
                </div>
                <div className="panel-body">
                  <div className="catalog-toolbar" style={{ marginBottom: 0 }}>
                    <div className="category-list" role="group" aria-label="Filter vendors by status">
                      {(["pending", "all"] as VendorFilter[]).map((value) => (
                        <button key={value} type="button" className={`category-chip${vendorFilter === value ? " active" : ""}`} aria-pressed={vendorFilter === value} onClick={() => setVendorFilter(value)}>
                          {value === "pending" ? `Pending review · ${pendingVendors}` : `All vendors · ${vendors.length}`}
                        </button>
                      ))}
                    </div>
                    <label>
                      <span className="sr-only">Filter vendors by marketplace category</span>
                      <select className="auth-input h-10 w-48" value={vendorCategory} onChange={(event) => setVendorCategory(event.target.value as VendorCategory | "all")}>
                        <option value="all">All categories</option>
                        {VENDOR_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
                      </select>
                    </label>
                    <span className="text-xs font-semibold text-[#8a8692]">{visibleVendors.length} of {vendors.length} shown</span>
                  </div>
                </div>

                {vendorsQuery.isLoading ? (
                  <WorkspaceLoading />
                ) : vendorsQuery.isError ? (
                  <div className="panel-body"><WorkspaceError message={`Could not load vendors: ${errorMessage(vendorsQuery.error)}`} /></div>
                ) : visibleVendors.length === 0 ? (
                  <WorkspaceEmpty
                    title={vendors.length === 0 ? "No vendors yet" : "Nothing to review"}
                    description={vendors.length === 0 ? "Vendor accounts appear here when partners register." : "Choose another filter to see more vendors."}
                    icon={Store}
                  />
                ) : (
                  <div className="data-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Vendor</th>
                          <th scope="col">Category</th>
                          <th scope="col">Owner</th>
                          <th scope="col">KYC status</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleVendors.map((vendor) => (
                          <tr key={vendor.id}>
                            <td>
                              <strong>{vendor.name}</strong>
                              <span>Joined {formatDate(vendor.created_at)}</span>
                            </td>
                            <td>{vendorCategoryLabel(vendor.category)}</td>
                            <td>{vendor.owner_name}</td>
                            <td>
                              <WorkspaceStatus status={vendor.verification_status} />
                              {vendor.verification_note ? <p className="text-xs text-[#8a8692]" style={{ marginTop: 4, maxWidth: 200 }} title={vendor.verification_note}>{vendor.verification_note}</p> : null}
                            </td>
                            <td>
                              <div className="flex flex-wrap gap-1.5">
                                {vendor.verification_status !== "approved" ? (
                                  <button type="button" className="table-action" disabled={busy} onClick={() => startDecision({ kind: "vendor", vendor, status: "approved" })}>Approve</button>
                                ) : null}
                                {vendor.verification_status !== "rejected" ? (
                                  <button type="button" className="table-action danger" disabled={busy} onClick={() => startDecision({ kind: "vendor", vendor, status: "rejected" })}>Reject</button>
                                ) : null}
                                {vendor.verification_status === "approved" ? (
                                  <button type="button" className="table-action danger" disabled={busy} onClick={() => startDecision({ kind: "vendor", vendor, status: "suspended" })}>Suspend</button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </div>

        {decision && dialog ? (
          <ConfirmDialog
            title={dialog.title}
            description={dialog.description}
            confirmLabel={dialog.confirmLabel}
            busy={decision.busy}
            note={decision.kind === "partner-mode" ? decision.note.trim() || "None" : null}
            noteInput={decision.kind === "vendor" ? {
              value: decision.note,
              onChange: (note) => setDecision((current) => current && current.kind === "vendor" ? { ...current, note } : current),
              placeholder: "Reason (required for rejection or suspension)",
              required: decision.status !== "approved",
            } : undefined}
            onCancel={closeDecision}
            onConfirm={confirmDecision}
          />
        ) : null}
      </WorkspaceShell>
    </RoleGuard>
  );
}

function DocumentCard({ document, onReviewed }: { document: VerificationDocument; onReviewed: () => void }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const isImage = document.content_type.startsWith("image/");

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const loadPreview = async () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const response = await api.get(`/admin/verification/${document.id}/file`, { responseType: "blob" });
      setPreviewUrl(URL.createObjectURL(response.data));
    } catch (error) {
      setPreviewError(errorMessage(error));
    } finally {
      setLoadingPreview(false);
    }
  };

  const review = useMutation({
    mutationFn: async (status: "approved" | "rejected") => {
      const { data } = await api.patch<VerificationDocument>(`/admin/verification/${document.id}`, {
        status,
        note: note.trim() || null,
      });
      return data;
    },
    onSuccess: () => {
      setRejecting(false);
      onReviewed();
    },
    onError: (error) => setPreviewError(errorMessage(error)),
  });

  return (
    <article className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-extrabold">
            {document.user_name ?? "Unknown user"}
            <span className="ml-2 text-[10px] font-black uppercase tracking-wide text-[color:var(--text-muted)]">
              {document.user_role}
            </span>
          </p>
          <p className="text-xs text-[color:var(--text-muted)]">
            {document.user_email}
            {document.vendor_name ? ` · ${document.vendor_name}` : ""}
          </p>
          <p className="text-xs font-bold mt-1">{KIND_LABELS[document.kind] ?? document.kind}</p>
          <p className="text-[10px] text-[color:var(--text-muted)] mt-1">
            Uploaded {formatDate(document.created_at)} · {(document.size_bytes / 1024).toFixed(0)} KB
          </p>
        </div>
        <WorkspaceStatus status={document.status} />
      </div>

      {document.review_note ? (
        <p className="text-xs mt-2 text-red-600">Note: {document.review_note}</p>
      ) : null}

      <div className="flex flex-wrap gap-2 mt-4">
        <button type="button" onClick={() => void loadPreview()} className="role-secondary-button">
          <FileText size={15} /> {previewUrl ? "Hide document" : loadingPreview ? "Loading…" : "View document"}
        </button>
        {document.status !== "approved" ? (
          <button type="button" disabled={review.isPending} onClick={() => review.mutate("approved")} className="roadman-btn-primary px-4 py-2 text-xs disabled:opacity-50">
            <Check size={15} /> Approve
          </button>
        ) : null}
        {document.status !== "rejected" ? (
          <button type="button" onClick={() => setRejecting((current) => !current)} className="px-4 py-2 rounded-none border border-red-200 text-red-600 text-xs font-bold">
            <X size={15} /> Reject
          </button>
        ) : null}
      </div>

      {rejecting ? (
        <div className="flex flex-col sm:flex-row gap-2 mt-3">
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Reason for rejection (required)" className="flex-1 rounded-none border border-[color:var(--line)] px-3 py-2 text-sm" />
          <button type="button" disabled={!note.trim() || review.isPending} onClick={() => review.mutate("rejected")} className="px-4 py-2 rounded-none bg-red-600 text-white text-xs font-black uppercase tracking-wide disabled:opacity-50">
            Confirm rejection
          </button>
        </div>
      ) : null}

      {previewError ? <p className="text-xs text-red-600 mt-2">{previewError}</p> : null}

      {previewUrl ? (
        isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt={`${KIND_LABELS[document.kind] ?? document.kind} for ${document.user_name ?? "user"}`} className="mt-4 max-h-[420px] w-auto rounded-none border border-[color:var(--line)]" />
        ) : (
          <a href={previewUrl} target="_blank" rel="noreferrer" className="inline-block mt-4 text-sm font-bold text-[color:var(--roadman-green)] underline">
            Open PDF document
          </a>
        )
      ) : null}
    </article>
  );
}

function PartnerDirectory({
  partners,
  disabled,
  notes,
  setNotes,
  onVerify,
  onReviewMode,
}: {
  partners: AdminPartnerOut[];
  disabled: boolean;
  notes: Record<string, string>;
  setNotes: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onVerify: (partner: AdminPartnerOut, isVerified: boolean) => void;
  onReviewMode: (partner: AdminPartnerOut, capability: PartnerModeOut, status: PartnerModeStatus) => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PartnerModeStatus>("all");
  const normalized = search.trim().toLowerCase();
  const filtered = partners.filter((partner) => {
    const matchesSearch = [partner.full_name, partner.email, partner.phone ?? ""].some((value) => value.toLowerCase().includes(normalized));
    return matchesSearch && (statusFilter === "all" || partner.modes.some((mode) => mode.status === statusFilter));
  });

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Partner verification and capabilities</h2>
          <p>Account and profile verification is separate from each delivery mode approval.</p>
        </div>
        <span className="status-badge">{partners.length} partners</span>
      </div>
      <div className="panel-body">
        <div className="catalog-toolbar" style={{ marginBottom: 0 }}>
          <label className="w-full max-w-md"><span className="sr-only">Search delivery partners</span><input type="search" className="auth-input" placeholder="Search name, email or phone" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label><span className="sr-only">Filter partners by mode status</span><select className="role-secondary-button" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "all" | PartnerModeStatus)}><option value="all">All mode statuses</option>{PARTNER_MODE_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>
          <span className="text-xs font-semibold text-[#8a8692]">{filtered.length} of {partners.length} shown</span>
        </div>
      </div>
      {filtered.length === 0 ? (
        <WorkspaceEmpty title={partners.length === 0 ? "No delivery partners yet" : "No matching partners"} description={partners.length === 0 ? "Rider accounts will appear here when they register." : "Try another search or mode status."} icon={Users} />
      ) : (
        <div className="delivery-partner-list">
          {filtered.map((partner) => (
            <article className="delivery-partner-card" key={partner.user_id}>
              <div className="delivery-partner-summary">
                <div>
                  <strong>{partner.full_name || "Unnamed partner"}</strong>
                  <span>{partner.email}</span>
                  <small>{partner.phone || "No phone number"} · {partner.active_mode ? `Active mode: ${modeLabel(partner.active_mode)}` : "No active mode"}</small>
                </div>
                <div className="delivery-partner-actions">
                  <div className="delivery-status-list">
                    <WorkspaceStatus status={partner.is_active ? "active" : "inactive"} />
                    <WorkspaceStatus status={partner.is_verified ? "verified" : "unverified"} />
                    <WorkspaceStatus status={partner.is_available ? "available" : "unavailable"} />
                  </div>
                  <button type="button" className={`table-action${partner.is_verified ? " danger" : ""}`} disabled={disabled} onClick={() => onVerify(partner, !partner.is_verified)}>
                    {partner.is_verified ? "Remove verification" : "Verify account & profile"}
                  </button>
                </div>
              </div>
              {!partner.is_verified && <p className="delivery-partner-warning">Removing verification also marks the rider profile unverified and takes the partner offline.</p>}
              {partner.modes.length === 0 ? (
                <p className="delivery-partner-warning">No rider profile or delivery modes have been submitted. Account verification does not create a mode capability.</p>
              ) : (
                <div className="delivery-mode-reviews">
                  {partner.modes.map((capability) => {
                    const note = notes[capability.id] ?? "";
                    return (
                      <div className="delivery-mode-review" key={capability.id}>
                        <div className="delivery-capability-heading">
                          <div>
                            <strong>{modeLabel(capability.mode)} capability</strong>
                            <span>Up to {capability.max_weight_kg} kg · {capability.max_item_count} items · {capability.allowed_package_sizes.join(", ")}</span>
                          </div>
                          <WorkspaceStatus status={capability.status} />
                        </div>
                        <dl className="delivery-reference-list">
                          <div><dt>Licence</dt><dd>{capability.licence_reference || "Not supplied"}</dd></div>
                          <div><dt>Insurance</dt><dd>{capability.insurance_reference || "Not supplied"}</dd></div>
                          <div><dt>Vehicle</dt><dd>{capability.vehicle_reference || "Not supplied"}</dd></div>
                          <div><dt>Last reviewed</dt><dd>{capability.reviewed_at ? formatDate(capability.reviewed_at) : "Not reviewed"}</dd></div>
                        </dl>
                        <label className="auth-field">
                          <span className="auth-field-label">Review note<small>Optional · {note.length}/255 · stored in the audit log</small></span>
                          <input className="auth-input" maxLength={255} value={note} placeholder="Reason for this decision" onChange={(event) => setNotes((current) => ({ ...current, [capability.id]: event.target.value }))} />
                        </label>
                        <div className="delivery-review-buttons" role="group" aria-label={`${modeLabel(capability.mode)} review actions`}>
                          {PARTNER_MODE_STATUSES.map((status) => (
                            <button key={status} type="button" className={`table-action${status === "rejected" || status === "suspended" ? " danger" : ""}`} disabled={disabled || capability.status === status} onClick={() => onReviewMode(partner, capability, status)}>
                              {statusLabel(status)}
                            </button>
                          ))}
                        </div>
                        {(capability.status === "rejected" || capability.status === "suspended") && partner.active_mode === capability.mode && (
                          <p className="delivery-partner-warning">This was the active mode; the partner will be taken offline when the decision is saved.</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
