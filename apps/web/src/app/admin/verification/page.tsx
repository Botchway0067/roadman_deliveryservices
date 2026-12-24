"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, FileText, ShieldCheck, X } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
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

type Filter = "pending" | "all";

export default function AdminVerificationPage() {
  const [filter, setFilter] = useState<Filter>("pending");
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "verification", filter],
    queryFn: async () => {
      const { data } = await api.get<VerificationDocument[]>(
        filter === "pending" ? "/admin/verification?status=pending" : "/admin/verification",
      );
      return data;
    },
    refetchInterval: 60_000,
  });

  const documents = query.data ?? [];
  const pendingCount = documents.filter((document) => document.status === "pending").length;

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <header className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">Admin console</span>
              <h1>Identity verification</h1>
              <p>Review Ghana Cards, licences, insurance and business documents before approval.</p>
            </div>
            <div className="workspace-heading-actions">
              <Link href="/admin" className="role-secondary-button"><ArrowLeft size={16} /> Back to overview</Link>
            </div>
          </header>

          <div className="flex gap-2">
            {(["pending", "all"] as Filter[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={`px-4 py-2 rounded-full text-xs font-black uppercase tracking-wide border transition ${
                  filter === value
                    ? "bg-[color:var(--roadman-green)] text-white border-transparent"
                    : "bg-[color:var(--bg-card)] border-[color:var(--line)] text-[color:var(--text-muted)]"
                }`}
              >
                {value === "pending" ? `Pending (${pendingCount || 0})` : "All documents"}
              </button>
            ))}
          </div>

          {query.isLoading ? (
            <section className="panel"><WorkspaceLoading /></section>
          ) : query.isError ? (
            <WorkspaceError message={`Could not load documents: ${errorMessage(query.error)}`} />
          ) : documents.length === 0 ? (
            <section className="panel">
              <WorkspaceEmpty
                title="Nothing to review"
                description={filter === "pending" ? "No documents are waiting for review." : "No documents have been uploaded yet."}
                icon={ShieldCheck}
              />
            </section>
          ) : (
            <div className="grid gap-3">
              {documents.map((document) => (
                <DocumentCard
                  key={document.id}
                  document={document}
                  onReviewed={() => {
                    void queryClient.invalidateQueries({ queryKey: ["admin", "verification"] });
                  }}
                />
              ))}
            </div>
          )}
        </div>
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
        <p className="text-xs mt-2 text-[color:var(--roadman-red)]">Note: {document.review_note}</p>
      ) : null}

      <div className="flex flex-wrap gap-2 mt-4">
        <button
          type="button"
          onClick={() => void loadPreview()}
          className="role-secondary-button"
        >
          <FileText size={15} /> {previewUrl ? "Hide document" : loadingPreview ? "Loading…" : "View document"}
        </button>
        {document.status !== "approved" ? (
          <button
            type="button"
            disabled={review.isPending}
            onClick={() => review.mutate("approved")}
            className="roadman-btn-primary px-4 py-2 text-xs disabled:opacity-50"
          >
            <Check size={15} /> Approve
          </button>
        ) : null}
        {document.status !== "rejected" ? (
          <button
            type="button"
            onClick={() => setRejecting((current) => !current)}
            className="px-4 py-2 rounded-full border border-[color:var(--roadman-red)] text-[color:var(--roadman-red)] text-xs font-bold"
          >
            <X size={15} /> Reject
          </button>
        ) : null}
      </div>

      {rejecting ? (
        <div className="flex flex-col sm:flex-row gap-2 mt-3">
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Reason for rejection (required)"
            className="flex-1 rounded-xl border border-[color:var(--line)] px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={!note.trim() || review.isPending}
            onClick={() => review.mutate("rejected")}
            className="px-4 py-2 rounded-xl bg-[color:var(--roadman-red)] text-white text-xs font-black uppercase tracking-wide disabled:opacity-50"
          >
            Confirm rejection
          </button>
        </div>
      ) : null}

      {previewError ? <p className="text-xs text-[color:var(--roadman-red)] mt-2">{previewError}</p> : null}

      {previewUrl ? (
        isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt={`${KIND_LABELS[document.kind] ?? document.kind} for ${document.user_name ?? "user"}`}
            className="mt-4 max-h-[420px] w-auto rounded-xl border border-[color:var(--line)]"
          />
        ) : (
          <a
            href={previewUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-block mt-4 text-sm font-bold text-[color:var(--roadman-green)] underline"
          >
            Open PDF document
          </a>
        )
      ) : null}
    </article>
  );
}
