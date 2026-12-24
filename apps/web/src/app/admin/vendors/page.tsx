"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowLeft, BadgeCheck, Clock3, Store } from "lucide-react";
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

type VerificationFilter = "all" | "pending" | "approved" | "rejected";

type Notice = {
  type: "success" | "error";
  message: string;
} | null;

const VERIFICATION_FILTERS: { value: VerificationFilter; label: string }[] = [
  { value: "all", label: "All vendors" },
  { value: "pending", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const STATUS_LABEL: Record<VendorVerificationStatus, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

function formatCommissionRate(value: number | string): string {
  return `${(Number(value) * 100).toLocaleString("en-GH", { maximumFractionDigits: 2 })}%`;
}

export default function AdminVendorsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<VendorCategory | "all">("all");
  const [notice, setNotice] = useState<Notice>(null);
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
      setNotice({
        type: "success",
        message: `${updatedVendor.name} is now ${STATUS_LABEL[updatedVendor.verification_status].toLowerCase()}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "vendors"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "verification"] }),
      ]);
    },
    onError: (error) => {
      setNotice({ type: "error", message: errorMessage(error) });
    },
  });

  const vendors = vendorsQuery.data ?? [];
  const approvedCount = vendors.filter((vendor) => vendor.verification_status === "approved").length;
  const activeCount = vendors.filter((vendor) => vendor.is_active).length;
  const pendingCount = vendors.filter((vendor) => vendor.verification_status === "pending").length;
  const filteredVendors = vendors.filter((vendor) => {
    const matchesVerification = verificationFilter === "all"
      || vendor.verification_status === verificationFilter;
    const matchesCategory = categoryFilter === "all" || vendor.category === categoryFilter;
    return matchesVerification && matchesCategory;
  });

  const reviewVendor = (vendor: AdminVendor, status: VendorVerificationStatus) => {
    let note: string | null = null;
    if (status === "rejected" || status === "suspended") {
      const entered = window.prompt(
        `Reason for marking ${vendor.name} ${status}? This is shown to the vendor.`,
        vendor.verification_note ?? "",
      );
      if (entered === null) return;
      if (!entered.trim()) {
        setNotice({ type: "error", message: "A note is required when rejecting or suspending a vendor." });
        return;
      }
      note = entered.trim();
    } else if (status === "approved" && !window.confirm(
      `Approve ${vendor.name}? Its KYC documents must already be approved before this succeeds.`,
    )) {
      return;
    }

    setNotice(null);
    updateVendorVerification.mutate({ id: vendor.id, status, note });
  };

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <header className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">Admin console</span>
              <h1>Vendor oversight</h1>
              <p>Review partner KYC, verification status, commission terms and account status.</p>
            </div>
            <div className="workspace-heading-actions">
              <Link href="/admin/verification" className="role-secondary-button">KYC queue</Link>
              <Link href="/admin" className="role-secondary-button"><ArrowLeft size={16} /> Back to overview</Link>
            </div>
          </header>

          {notice?.type === "success" ? (
            <div className="success-banner" role="status">{notice.message}</div>
          ) : notice ? (
            <WorkspaceError message={notice.message} />
          ) : null}

          {vendorsQuery.isLoading ? (
            <section className="panel"><WorkspaceLoading /></section>
          ) : vendorsQuery.isError ? (
            <WorkspaceError message={`Could not load vendors: ${errorMessage(vendorsQuery.error)}`} />
          ) : (
            <>
              <div className="stat-grid">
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
              </div>

              <div className="catalog-toolbar">
                <div className="category-list" role="group" aria-label="Filter vendors by verification">
                  {VERIFICATION_FILTERS.map((filter) => (
                    <button
                      key={filter.value}
                      type="button"
                      className={`category-chip${verificationFilter === filter.value ? " active" : ""}`}
                      aria-pressed={verificationFilter === filter.value}
                      onClick={() => setVerificationFilter(filter.value)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
                <label>
                  <span className="sr-only">Filter vendors by marketplace category</span>
                  <select className="auth-input h-10 w-48" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as VendorCategory | "all")}>
                    <option value="all">All categories</option>
                    {VENDOR_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
                  </select>
                </label>
                <span className="text-xs font-semibold text-[color:var(--text-muted)]">
                  {filteredVendors.length} of {vendors.length} vendors
                </span>
              </div>

              <section className="panel">
                <div className="panel-header">
                  <div>
                    <h2>Vendor directory</h2>
                    <p>Commission rates and KYC verification status for every partner.</p>
                  </div>
                  <span className="status-badge">{vendors.length} total</span>
                </div>

                {vendors.length === 0 ? (
                  <WorkspaceEmpty
                    title="No vendors yet"
                    description="Vendor accounts will appear here when partners register."
                    icon={Store}
                  />
                ) : filteredVendors.length === 0 ? (
                  <WorkspaceEmpty
                    title="No matching vendors"
                    description="Choose another verification filter to see more partners."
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
                          <th scope="col">Commission</th>
                          <th scope="col">Status</th>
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
                              <td><strong>{vendor.name}</strong></td>
                              <td>{vendorCategoryLabel(vendor.category)}</td>
                              <td>{vendor.owner_name}</td>
                              <td><strong>{formatCommissionRate(vendor.commission_rate)}</strong></td>
                              <td><WorkspaceStatus status={vendor.is_active ? "active" : "inactive"} /></td>
                              <td>
                                <WorkspaceStatus status={vendor.verification_status} />
                                {vendor.verification_note ? (
                                  <p className="text-xs text-[color:var(--text-muted)]" title={vendor.verification_note} style={{ marginTop: 4, maxWidth: 180 }}>
                                    {vendor.verification_note}
                                  </p>
                                ) : null}
                              </td>
                              <td>{formatDate(vendor.created_at)}</td>
                              <td>
                                <div className="flex flex-wrap gap-1.5">
                                  {vendor.verification_status !== "approved" ? (
                                    <button
                                      type="button"
                                      className="table-action"
                                      disabled={updateVendorVerification.isPending}
                                      onClick={() => reviewVendor(vendor, "approved")}
                                    >
                                      {isUpdating ? "Saving…" : "Approve"}
                                    </button>
                                  ) : null}
                                  {vendor.verification_status !== "rejected" ? (
                                    <button
                                      type="button"
                                      className="table-action danger"
                                      disabled={updateVendorVerification.isPending}
                                      onClick={() => reviewVendor(vendor, "rejected")}
                                    >
                                      Reject
                                    </button>
                                  ) : null}
                                  {vendor.verification_status === "approved" ? (
                                    <button
                                      type="button"
                                      className="table-action danger"
                                      disabled={updateVendorVerification.isPending}
                                      onClick={() => reviewVendor(vendor, "suspended")}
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
              </section>
            </>
          )}
        </div>
      </WorkspaceShell>
    </RoleGuard>
  );
}
