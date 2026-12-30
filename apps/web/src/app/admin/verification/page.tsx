"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  Clock3,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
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
import { api } from "@/lib/api";
import { errorMessage, formatDate } from "@/lib/workspace";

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

const KIND_ORDER = Object.keys(KIND_LABELS);
const STATUS_ORDER: Record<string, number> = { pending: 0, rejected: 1, approved: 2 };

type Filter = "pending" | "approved" | "rejected" | "all";

type Summary = {
  total: number;
  approved: number;
  pending: number;
  rejected: number;
};

type ApplicantGroup = {
  userId: string;
  name: string;
  email: string | null;
  role: string | null;
  vendorName: string | null;
  documents: VerificationDocument[];
  overall: Summary;
  latestAt: number;
};

function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind.replaceAll("_", " ");
}

function kindIndex(kind: string): number {
  const index = KIND_ORDER.indexOf(kind);
  return index === -1 ? KIND_ORDER.length : index;
}

function summarize(documents: VerificationDocument[]): Summary {
  return {
    total: documents.length,
    approved: documents.filter((document) => document.status === "approved").length,
    pending: documents.filter((document) => document.status === "pending").length,
    rejected: documents.filter((document) => document.status === "rejected").length,
  };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return `${parts[0]?.charAt(0) ?? ""}${parts.length > 1 ? parts[parts.length - 1]?.charAt(0) ?? "" : ""}`.toUpperCase();
}

function roleLabel(role: string | null): string {
  if (!role) return "User";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export default function AdminVerificationPage() {
  const [filter, setFilter] = useState<Filter>("pending");
  const [search, setSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["admin", "verification", "all"],
    queryFn: async () => {
      const { data } = await api.get<VerificationDocument[]>("/admin/verification");
      return data;
    },
    refetchInterval: 60_000,
  });

  const allDocuments = useMemo(() => query.data ?? [], [query.data]);

  const counts = useMemo(
    () => ({
      pending: allDocuments.filter((document) => document.status === "pending").length,
      approved: allDocuments.filter((document) => document.status === "approved").length,
      rejected: allDocuments.filter((document) => document.status === "rejected").length,
      all: allDocuments.length,
    }),
    [allDocuments],
  );

  const applicantsInQueue = useMemo(
    () => new Set(allDocuments.filter((document) => document.status === "pending").map((document) => document.user_id)).size,
    [allDocuments],
  );

  const allByUser = useMemo(() => {
    const map = new Map<string, VerificationDocument[]>();
    for (const document of allDocuments) {
      const list = map.get(document.user_id);
      if (list) list.push(document);
      else map.set(document.user_id, [document]);
    }
    return map;
  }, [allDocuments]);

  const groups = useMemo<ApplicantGroup[]>(() => {
    const filteredDocuments = filter === "all"
      ? allDocuments
      : allDocuments.filter((document) => document.status === filter);
    const byUser = new Map<string, VerificationDocument[]>();
    for (const document of filteredDocuments) {
      const list = byUser.get(document.user_id);
      if (list) list.push(document);
      else byUser.set(document.user_id, [document]);
    }
    const normalizedSearch = search.trim().toLowerCase();
    return Array.from(byUser.entries())
      .map(([userId, documents]) => {
        const sortedDocuments = [...documents].sort(
          (a, b) => (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3) || kindIndex(a.kind) - kindIndex(b.kind),
        );
        const first = sortedDocuments[0];
        return {
          userId,
          name: first.user_name ?? "Unknown applicant",
          email: first.user_email,
          role: first.user_role,
          vendorName: first.vendor_name,
          documents: sortedDocuments,
          overall: summarize(allByUser.get(userId) ?? sortedDocuments),
          latestAt: Math.max(...sortedDocuments.map((document) => new Date(document.updated_at || document.created_at).getTime())),
        };
      })
      .filter((group) => {
        if (!normalizedSearch) return true;
        return [
          group.name,
          group.email ?? "",
          group.vendorName ?? "",
          group.role ?? "",
          ...group.documents.map((document) => kindLabel(document.kind)),
        ].some((value) => value.toLowerCase().includes(normalizedSearch));
      })
      .sort((a, b) => b.latestAt - a.latestAt);
  }, [allDocuments, filter, search, allByUser]);

  const selectedGroup = groups.find((group) => group.userId === selectedUserId) ?? groups[0] ?? null;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "verification"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
  };

  const tabs: AdminTabOption<Filter>[] = [
    { value: "pending", label: "Needs review", count: counts.pending },
    { value: "approved", label: "Approved", count: counts.approved },
    { value: "rejected", label: "Rejected", count: counts.rejected },
    { value: "all", label: "All documents", count: counts.all },
  ];

  const emptyCopy = (() => {
    if (allDocuments.length === 0) {
      return {
        title: "No documents uploaded yet",
        description: "Rider and vendor KYC documents will appear here as soon as they are submitted.",
        icon: ShieldCheck,
      };
    }
    if (search.trim()) {
      return {
        title: "No matching applicants",
        description: "Try another name, email, vendor or document type.",
        icon: Search,
      };
    }
    if (filter === "pending") {
      return {
        title: "The review queue is clear",
        description: "No documents are waiting for a decision right now. New uploads appear here automatically.",
        icon: BadgeCheck,
      };
    }
    if (filter === "approved") {
      return {
        title: "No approved documents yet",
        description: "Approved documents will be grouped here by applicant.",
        icon: BadgeCheck,
      };
    }
    if (filter === "rejected") {
      return {
        title: "No rejected documents",
        description: "Documents rejected with a reason will appear here.",
        icon: ShieldCheck,
      };
    }
    return {
      title: "No documents yet",
      description: "Uploaded documents will appear here.",
      icon: ShieldCheck,
    };
  })();

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <AdminPageHeader
            title="Verification centre"
            description="Review identity and business documents grouped by applicant. Approve or reject each document with a clear audit trail."
            icon={ShieldCheck}
            backHref="/admin"
            actions={
              <button
                type="button"
                className="role-secondary-button"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <RefreshCw size={16} className={query.isFetching ? "animate-spin" : undefined} /> Refresh
              </button>
            }
          />

          <section className="admin-stat-grid" aria-label="Verification statistics">
            <WorkspaceStat
              label="Pending documents"
              value={counts.pending}
              detail={`${applicantsInQueue} applicant${applicantsInQueue === 1 ? "" : "s"} waiting`}
              icon={Clock3}
            />
            <WorkspaceStat
              label="Approved"
              value={counts.approved}
              detail="Verified and cleared"
              icon={BadgeCheck}
            />
            <WorkspaceStat
              label="Rejected"
              value={counts.rejected}
              detail="Applicant must resubmit"
              icon={AlertCircle}
            />
            <WorkspaceStat
              label="Total documents"
              value={counts.all}
              detail="Across all applicants"
              icon={Users}
            />
          </section>

          <div className="stack">
            <div className="admin-toolbar">
              <AdminTabs
                options={tabs}
                value={filter}
                onChange={(value) => setFilter(value)}
                ariaLabel="Filter verification documents by status"
              />
            </div>

            {query.isLoading ? (
              <section className="panel"><WorkspaceLoading /></section>
            ) : query.isError ? (
              <section className="panel">
                <div className="panel-body">
                  <WorkspaceError message={`Could not load documents: ${errorMessage(query.error)}`} />
                  <button type="button" className="role-secondary-button" onClick={() => void query.refetch()}>
                    <RefreshCw size={15} /> Retry
                  </button>
                </div>
              </section>
            ) : groups.length === 0 ? (
              <section className="panel">
                <WorkspaceEmpty title={emptyCopy.title} description={emptyCopy.description} icon={emptyCopy.icon} />
              </section>
            ) : (
              <div className="verify-layout">
                <aside className="panel verify-queue" aria-label="Applicants in this view">
                  <div className="verify-queue-head">
                    <label className="admin-search">
                      <span className="sr-only">Search applicants or document types</span>
                      <Search size={16} aria-hidden="true" />
                      <input
                        type="search"
                        placeholder="Search applicant, vendor or document"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </label>
                  </div>
                  <ul className="verify-applicant-list">
                    {groups.map((group) => {
                      const active = selectedGroup?.userId === group.userId;
                      return (
                        <li key={group.userId}>
                          <button
                            type="button"
                            className={`verify-applicant${active ? " active" : ""}`}
                            aria-pressed={active}
                            onClick={() => setSelectedUserId(group.userId)}
                          >
                            <span className="admin-avatar" aria-hidden="true">{initials(group.name)}</span>
                            <span className="verify-applicant-copy">
                              <span className="verify-applicant-top">
                                <strong>{group.name}</strong>
                                <span className={`admin-role-tag${group.role ? ` role-${group.role}` : ""}`}>
                                  {roleLabel(group.role)}
                                </span>
                              </span>
                              <small>{group.vendorName || group.email || "No email on file"}</small>
                              <span className="verify-progress" aria-hidden="true">
                                {group.overall.approved > 0 ? (
                                  <span className="approved" style={{ width: `${(group.overall.approved / group.overall.total) * 100}%` }} />
                                ) : null}
                                {group.overall.pending > 0 ? (
                                  <span className="pending" style={{ width: `${(group.overall.pending / group.overall.total) * 100}%` }} />
                                ) : null}
                                {group.overall.rejected > 0 ? (
                                  <span className="rejected" style={{ width: `${(group.overall.rejected / group.overall.total) * 100}%` }} />
                                ) : null}
                              </span>
                              <span className="verify-applicant-meta">
                                <span>
                                  {group.overall.approved}/{group.overall.total} approved
                                  {filter !== "all" ? ` · ${group.documents.length} shown` : ""}
                                </span>
                                {group.overall.pending > 0 ? (
                                  <b className="verify-count pending">{group.overall.pending} pending</b>
                                ) : group.overall.rejected > 0 ? (
                                  <b className="verify-count rejected">{group.overall.rejected} rejected</b>
                                ) : (
                                  <b className="verify-count approved">All approved</b>
                                )}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </aside>

                {selectedGroup ? (
                  <section className="panel verify-review" aria-label={`Documents for ${selectedGroup.name}`}>
                    <header className="verify-review-head">
                      <div className="admin-person">
                        <span className="admin-avatar large" aria-hidden="true">{initials(selectedGroup.name)}</span>
                        <div>
                          <div className="verify-review-title">
                            <h2>{selectedGroup.name}</h2>
                            <span className={`admin-role-tag${selectedGroup.role ? ` role-${selectedGroup.role}` : ""}`}>
                              {roleLabel(selectedGroup.role)}
                            </span>
                            {selectedGroup.vendorName ? <span className="admin-role-tag">{selectedGroup.vendorName}</span> : null}
                          </div>
                          <p>{selectedGroup.email || "No email on file"}</p>
                        </div>
                      </div>
                      <div className="verify-summary" aria-label="Applicant document summary">
                        <span className="verify-summary-pill approved"><Check size={13} /> {selectedGroup.overall.approved} approved</span>
                        <span className="verify-summary-pill pending"><Clock3 size={13} /> {selectedGroup.overall.pending} pending</span>
                        <span className="verify-summary-pill rejected"><X size={13} /> {selectedGroup.overall.rejected} rejected</span>
                      </div>
                    </header>

                    <div className="verify-context">
                      <AlertCircle size={16} aria-hidden="true" />
                      <p>
                        {selectedGroup.role === "vendor" ? (
                          <>
                            Approve every required business document here first, then finalise the vendor account in{" "}
                            <Link href="/admin/vendors">Vendor oversight</Link>.
                          </>
                        ) : selectedGroup.role === "rider" ? (
                          <>
                            Approve the KYC documents here, then verify the partner account and delivery modes in{" "}
                            <Link href="/admin/delivery">Delivery operations</Link>.
                          </>
                        ) : (
                          "Review each document and approve it or reject it with a clear reason."
                        )}
                        {filter !== "all" ? (
                          <>
                            {" "}Showing {filter === "pending" ? "documents that need review" : `${filter} documents`} only.{" "}
                            <button type="button" className="admin-text-button" onClick={() => setFilter("all")}>
                              Show all {selectedGroup.overall.total} documents
                            </button>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="verify-doc-list">
                      {selectedGroup.documents.map((document) => (
                        <DocumentRow key={document.id} document={document} onReviewed={invalidate} />
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </WorkspaceShell>
    </RoleGuard>
  );
}

function DocumentRow({
  document,
  onReviewed,
}: {
  document: VerificationDocument;
  onReviewed: () => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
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
        note: status === "rejected" ? note.trim() : null,
      });
      return data;
    },
    onSuccess: () => {
      setRejecting(false);
      setNote("");
      setActionError(null);
      onReviewed();
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const approving = review.isPending && review.variables === "approved";
  const rejectingNow = review.isPending && review.variables === "rejected";

  return (
    <article className="verify-doc">
      <div className="verify-doc-main">
        <span className="verify-doc-icon" aria-hidden="true"><FileText size={18} /></span>
        <div className="verify-doc-copy">
          <div className="verify-doc-title">
            <strong>{kindLabel(document.kind)}</strong>
            <WorkspaceStatus status={document.status} />
          </div>
          <p>
            Uploaded {formatDate(document.created_at)} · {Math.max(1, Math.round(document.size_bytes / 1024))} KB · {isImage ? "Image" : "PDF"}
            {document.reviewed_at ? ` · Reviewed ${formatDate(document.reviewed_at)}` : ""}
          </p>
          {document.review_note ? (
            <p className={`verify-doc-note${document.status === "rejected" ? " rejected" : ""}`}>
              {document.status === "rejected" ? "Rejection reason" : "Review note"}: {document.review_note}
            </p>
          ) : null}
        </div>
      </div>

      <div className="verify-doc-actions">
        <button type="button" className="admin-action" onClick={() => void loadPreview()} disabled={loadingPreview}>
          <FileText size={14} /> {previewUrl ? "Hide document" : loadingPreview ? "Loading…" : "View document"}
        </button>
        {document.status !== "approved" ? (
          <button
            type="button"
            className="admin-action approve"
            disabled={review.isPending}
            onClick={() => {
              setActionError(null);
              review.mutate("approved");
            }}
          >
            <Check size={14} /> {approving ? "Approving…" : "Approve"}
          </button>
        ) : null}
        {document.status !== "rejected" ? (
          <button
            type="button"
            className={`admin-action reject${rejecting ? " active" : ""}`}
            disabled={review.isPending}
            onClick={() => {
              setRejecting((current) => !current);
              setActionError(null);
            }}
          >
            <X size={14} /> {rejecting ? "Cancel" : "Reject"}
          </button>
        ) : null}
      </div>

      {rejecting ? (
        <div className="verify-reject-form">
          <label className="verify-reject-label" htmlFor={`reject-note-${document.id}`}>
            Reason for rejection <span>required · shown to the applicant</span>
          </label>
          <div className="verify-reject-row">
            <input
              id={`reject-note-${document.id}`}
              className="auth-input"
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Photo is blurry — resubmit a clearer image"
            />
            <button
              type="button"
              className="admin-action reject solid"
              disabled={!note.trim() || review.isPending}
              onClick={() => review.mutate("rejected")}
            >
              {rejectingNow ? "Rejecting…" : "Confirm rejection"}
            </button>
          </div>
        </div>
      ) : null}

      {actionError ? (
        <p className="verify-doc-error" role="alert"><AlertCircle size={14} /> {actionError}</p>
      ) : null}
      {previewError ? (
        <p className="verify-doc-error" role="alert"><AlertCircle size={14} /> {previewError}</p>
      ) : null}

      {previewUrl ? (
        <div className="verify-preview">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={`${kindLabel(document.kind)} for ${document.user_name ?? "applicant"}`}
            />
          ) : (
            <div className="verify-preview-pdf">
              <FileText size={22} />
              <div>
                <strong>PDF document ready</strong>
                <span>Opens safely in a new tab.</span>
              </div>
              <a href={previewUrl} target="_blank" rel="noreferrer" className="role-secondary-button">
                Open PDF
              </a>
            </div>
          )}
        </div>
      ) : null}
    </article>
  );
}
