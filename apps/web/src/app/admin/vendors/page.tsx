"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BadgeCheck, Clock3, Search, Store, X } from "lucide-react";
import { AdminPageHeader, AdminTabs, type AdminTabOption } from "@/components/AdminUi";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
  WorkspaceStat,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { VENDOR_CATEGORIES, vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";
import { errorMessage, formatDate } from "@/lib/workspace";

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

type VerificationFilter = "all" | VendorVerificationStatus;

type Decision = {
  vendor: AdminVendor;
  status: VendorVerificationStatus;
} | null;

type Notice = {
  type: "success" | "error";
  message: string;
} | null;

const STATUS_LABEL: Record<VendorVerificationStatus, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

function formatCommissionRate(value: number | string): string {
  return `${(Number(value) * 100).toLocaleString("en-GH", { maximumFractionDigits: 2 })}%`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return `${parts[0]?.charAt(0) ?? ""}${parts.length > 1 ? parts[parts.length - 1]?.charAt(0) ?? "" : ""}`.toUpperCase();
}

export default function AdminVendorsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<VendorCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [decision, setDecision] = useState<Decision>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const isAdmin = user?.role === "admin";

  const vendorsQuery = useQuery({
    queryKey: ["admin", "vendors"],
    queryFn: async () => {
      const { data } = await api.get<AdminVendor[]>("/admin/vendors");
      return data;
    },
    enabled: isAdmin,
  });

  const updateVendorVerification = useMutation({
    mutationFn: async ({
      id,
      status,
      note,
    }: {
      id: string;
      status: VendorVerificationStatus;
      note?: string | null;
    }) => {
      const { data } = await api.patch<AdminVendor>(`/admin/vendors/${id}/verification`, {
        verification_status: status,
        note: note ?? null,
      });
      return data;
    },
    onSuccess: async (updatedVendor) => {
      queryClient.setQueryData<AdminVendor[]>(["admin", "vendors"], (current) =>
        current?.map((vendor) => vendor.id === updatedVendor.id ? updatedVendor : vendor),
      );
      setDecision(null);
      setDecisionError(null);
      setNotice({
        type: "success",
        message: `${updatedVendor.name} is now marked ${STATUS_LABEL[updatedVendor.verification_status].toLowerCase()}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "vendors"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "verification"] }),
      ]);
    },
    onError: (error) => {
      setDecisionError(errorMessage(error));
    },
  });

  const vendors = vendorsQuery.data ?? [];
  const approvedCount = vendors.filter((vendor) => vendor.verification_status === "approved").length;
  const activeCount = vendors.filter((vendor) => vendor.is_active).length;
  const pendingCount = vendors.filter((vendor) => vendor.verification_status === "pending").length;
  const rejectedCount = vendors.filter((vendor) => vendor.verification_status === "rejected").length;
  const suspendedCount = vendors.filter((vendor) => vendor.verification_status === "suspended").length;
  const normalizedSearch = search.trim().toLowerCase();
  const filteredVendors = vendors.filter((vendor) => {
    const matchesVerification = verificationFilter === "all" || vendor.verification_status === verificationFilter;
    const matchesCategory = categoryFilter === "all" || vendor.category === categoryFilter;
    const matchesSearch = !normalizedSearch || [
      vendor.name,
      vendor.owner_name,
      vendorCategoryLabel(vendor.category),
    ].some((value) => value.toLowerCase().includes(normalizedSearch));
    return matchesVerification && matchesCategory && matchesSearch;
  });

  const tabs: AdminTabOption<VerificationFilter>[] = [
    { value: "all", label: "All vendors", count: vendors.length },
    { value: "pending", label: "Pending review", count: pendingCount },
    { value: "approved", label: "Approved", count: approvedCount },
    { value: "rejected", label: "Rejected", count: rejectedCount },
    { value: "suspended", label: "Suspended", count: suspendedCount },
  ];

  const openDecision = (vendor: AdminVendor, status: VendorVerificationStatus) => {
    setNotice(null);
    setDecisionError(null);
    setDecision({ vendor, status });
  };

  const closeDecision = () => {
    if (!updateVendorVerification.isPending) {
      setDecision(null);
      setDecisionError(null);
    }
  };

  const confirmDecision = (note: string) => {
    if (!decision) return;
    setDecisionError(null);
    updateVendorVerification.mutate({
      id: decision.vendor.id,
      status: decision.status,
      note: decision.status === "approved" ? null : note,
    });
  };

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <AdminPageHeader
            title="Vendor oversight"
            description="Review partner businesses, commission terms and verification status. Approve, reject or suspend vendors after their KYC documents are checked."
            icon={Store}
            backHref="/admin"
            actions={
              <Link href="/admin/verification" className="role-secondary-button">
                <BadgeCheck size={16} /> KYC queue
              </Link>
            }
          />

          {notice?.type === "success" ? (
            <div className="success-banner" role="status">{notice.message}</div>
          ) : notice ? (
            <WorkspaceError message={notice.message} />
          ) : null}

          {vendorsQuery.isLoading ? (
            <section className="panel"><WorkspaceLoading /></section>
          ) : vendorsQuery.isError ? (
            <section className="panel">
              <div className="panel-body">
                <WorkspaceError message={`Could not load vendors: ${errorMessage(vendorsQuery.error)}`} />
                <button type="button" className="role-secondary-button" onClick={() => void vendorsQuery.refetch()}>
                  Retry
                </button>
              </div>
            </section>
          ) : (
            <>
              <section className="admin-stat-grid" aria-label="Vendor statistics">
                <WorkspaceStat
                  label="Total vendors"
                  value={vendors.length}
                  detail={`${activeCount} currently active`}
                  icon={Store}
                />
                <WorkspaceStat
                  label="Approved"
                  value={approvedCount}
                  detail="Passed KYC review"
                  icon={BadgeCheck}
                />
                <WorkspaceStat
                  label="Pending review"
                  value={pendingCount}
                  detail="Awaiting verification"
                  icon={Clock3}
                />
                <WorkspaceStat
                  label="Active vendors"
                  value={activeCount}
                  detail={`${vendors.length - activeCount} inactive`}
                  icon={Activity}
                />
              </section>

              <section className="panel">
                <div className="panel-header">
                  <div>
                    <h2>Vendor directory</h2>
                    <p>Filter by verification stage, marketplace category or search by name and owner.</p>
                  </div>
                  <span className="status-badge">{filteredVendors.length} of {vendors.length} shown</span>
                </div>

                {vendors.length === 0 ? (
                  <WorkspaceEmpty
                    title="No vendors yet"
                    description="Vendor accounts will appear here when partners register."
                    icon={Store}
                  />
                ) : (
                  <>
                    <div className="panel-body admin-panel-toolbar">
                      <AdminTabs
                        options={tabs}
                        value={verificationFilter}
                        onChange={(value) => setVerificationFilter(value)}
                        ariaLabel="Filter vendors by verification status"
                      />
                      <div className="admin-toolbar">
                        <label className="admin-search">
                          <span className="sr-only">Search vendors by name or owner</span>
                          <Search size={16} aria-hidden="true" />
                          <input
                            type="search"
                            placeholder="Search vendor, owner or category"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                          />
                        </label>
                        <label>
                          <span className="sr-only">Filter vendors by marketplace category</span>
                          <select
                            className="auth-input admin-select"
                            value={categoryFilter}
                            onChange={(event) => setCategoryFilter(event.target.value as VendorCategory | "all")}
                          >
                            <option value="all">All categories</option>
                            {VENDOR_CATEGORIES.map((category) => (
                              <option key={category.value} value={category.value}>{category.label}</option>
                            ))}
                          </select>
                        </label>
                        <span className="admin-result-count">
                          {filteredVendors.length} of {vendors.length} vendors
                        </span>
                      </div>
                    </div>

                    {filteredVendors.length === 0 ? (
                      <WorkspaceEmpty
                        title="No matching vendors"
                        description="Try another search, category or verification filter."
                        icon={Search}
                      />
                    ) : (
                      <div className="data-table-wrap">
                        <table className="data-table admin-vendors-table">
                          <thead>
                            <tr>
                              <th scope="col">Vendor</th>
                              <th scope="col">Commission</th>
                              <th scope="col">Account</th>
                              <th scope="col">Verification</th>
                              <th scope="col">Joined</th>
                              <th scope="col">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredVendors.map((vendor) => {
                              const isUpdating = updateVendorVerification.isPending
                                && updateVendorVerification.variables?.id === vendor.id;
                              return (
                                <tr key={vendor.id}>
                                  <td>
                                    <div className="admin-person">
                                      <span className="admin-avatar small" aria-hidden="true">{initials(vendor.name)}</span>
                                      <div>
                                        <strong>{vendor.name}</strong>
                                        <span>{vendor.owner_name} · {vendorCategoryLabel(vendor.category)}</span>
                                      </div>
                                    </div>
                                  </td>
                                  <td><strong>{formatCommissionRate(vendor.commission_rate)}</strong></td>
                                  <td><WorkspaceStatus status={vendor.is_active ? "active" : "inactive"} /></td>
                                  <td>
                                    <div className="admin-verification-cell">
                                      <WorkspaceStatus status={vendor.verification_status} />
                                      {vendor.verification_note ? (
                                        <p title={vendor.verification_note}>{vendor.verification_note}</p>
                                      ) : null}
                                    </div>
                                  </td>
                                  <td>{formatDate(vendor.created_at)}</td>
                                  <td>
                                    <div className="table-actions">
                                      {vendor.verification_status !== "approved" ? (
                                        <button
                                          type="button"
                                          className="admin-action approve"
                                          disabled={updateVendorVerification.isPending}
                                          onClick={() => openDecision(vendor, "approved")}
                                        >
                                          <BadgeCheck size={14} /> {isUpdating ? "Saving…" : "Approve"}
                                        </button>
                                      ) : null}
                                      {vendor.verification_status !== "rejected" ? (
                                        <button
                                          type="button"
                                          className="admin-action reject"
                                          disabled={updateVendorVerification.isPending}
                                          onClick={() => openDecision(vendor, "rejected")}
                                        >
                                          <X size={14} /> Reject
                                        </button>
                                      ) : null}
                                      {vendor.verification_status === "approved" ? (
                                        <button
                                          type="button"
                                          className="admin-action reject"
                                          disabled={updateVendorVerification.isPending}
                                          onClick={() => openDecision(vendor, "suspended")}
                                        >
                                          Suspend
                                        </button>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </section>
            </>
          )}
        </div>

        {decision ? (
          <VendorDecisionDialog
            key={`${decision.vendor.id}-${decision.status}`}
            vendor={decision.vendor}
            status={decision.status}
            busy={updateVendorVerification.isPending}
            error={decisionError}
            onCancel={closeDecision}
            onConfirm={confirmDecision}
          />
        ) : null}
      </WorkspaceShell>
    </RoleGuard>
  );
}

function VendorDecisionDialog({
  vendor,
  status,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  vendor: AdminVendor;
  status: VendorVerificationStatus;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (note: string) => void;
}) {
  const requiresNote = status === "rejected" || status === "suspended";
  const [note, setNote] = useState(requiresNote ? vendor.verification_note ?? "" : "");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [busy, onCancel]);

  const title = status === "approved"
    ? `Approve ${vendor.name}?`
    : status === "rejected"
      ? `Reject ${vendor.name}?`
      : `Suspend ${vendor.name}?`;

  const consequence = status === "approved"
    ? "This marks the business as verified. All required KYC documents must already be approved before this succeeds."
    : status === "rejected"
      ? "The vendor will be notified with your reason and must resubmit for review."
      : "Suspending removes the verified badge and notifies the vendor. You can approve the vendor again later.";

  const confirmLabel = status === "approved"
    ? "Approve vendor"
    : status === "rejected"
      ? "Reject vendor"
      : "Suspend vendor";

  const submit = () => {
    if (requiresNote && !note.trim()) {
      setLocalError("Add a reason before continuing.");
      return;
    }
    setLocalError(null);
    onConfirm(note.trim());
  };

  return (
    <div className="delivery-dialog-backdrop" role="presentation">
      <section
        className="delivery-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="vendor-decision-title"
        aria-describedby="vendor-decision-description"
      >
        <div className="delivery-dialog-icon"><Store size={22} /></div>
        <h2 id="vendor-decision-title">{title}</h2>
        <p id="vendor-decision-description">{consequence}</p>

        {requiresNote ? (
          <div className="admin-dialog-field">
            <label htmlFor="vendor-decision-note">
              Reason shown to the vendor <span>required</span>
            </label>
            <textarea
              id="vendor-decision-note"
              className="auth-input"
              maxLength={500}
              rows={3}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setLocalError(null);
              }}
              placeholder={status === "rejected" ? "e.g. Business registration document is unreadable" : "e.g. Repeated policy violations"}
            />
          </div>
        ) : (
          <p className="delivery-dialog-note">
            Tip: approve the KYC documents in Verification centre first if this request returns a missing-document error.
          </p>
        )}

        {localError || error ? (
          <p className="admin-dialog-error" role="alert">{localError ?? error}</p>
        ) : null}

        <div className="delivery-dialog-actions">
          <button type="button" className="role-secondary-button" disabled={busy} onClick={onCancel}>
            <X size={15} /> Cancel
          </button>
          <button
            type="button"
            className={`role-primary-button${requiresNote ? " admin-danger-button" : ""}`}
            disabled={busy}
            onClick={submit}
          >
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
