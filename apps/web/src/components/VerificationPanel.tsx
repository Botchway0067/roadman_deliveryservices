"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/workspace";
import {
  VERIFICATION_STATUS_LABEL,
  verificationKindLabel,
  type VerificationDocument,
  type VerificationOverview,
} from "@/lib/verification";
import { WorkspaceError, WorkspaceLoading } from "./WorkspaceUi";

const MAX_BYTES = 8 * 1024 * 1024;

export function VerificationPanel({ description }: { description?: string }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["verification"],
    queryFn: async () => {
      const { data } = await api.get<VerificationOverview>("/verification");
      return data;
    },
  });

  const upload = useMutation({
    mutationFn: async ({ kind, file }: { kind: string; file: File }) => {
      const form = new FormData();
      form.append("kind", kind);
      form.append("upload", file);
      const { data } = await api.post<VerificationDocument>("/verification/documents", form);
      return data;
    },
    onSuccess: async (document) => {
      setNotice({
        type: "success",
        message: `${verificationKindLabel(document.kind)} uploaded. An admin will review it shortly.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["verification"] });
    },
    onError: (error) => setNotice({ type: "error", message: errorMessage(error) }),
  });

  const rows = useMemo(() => {
    const overview = overviewQuery.data;
    if (!overview) return [];
    const kinds = [...overview.required];
    overview.documents.forEach((document) => {
      if (!kinds.includes(document.kind)) kinds.push(document.kind);
    });
    return kinds.map((kind) => ({
      kind,
      document: overview.documents.find((item) => item.kind === kind) ?? null,
      required: overview.required.includes(kind),
    }));
  }, [overviewQuery.data]);

  if (overviewQuery.isLoading) {
    return <section className="panel"><WorkspaceLoading /></section>;
  }
  if (overviewQuery.isError) {
    return <WorkspaceError message={`Could not load verification: ${errorMessage(overviewQuery.error)}`} />;
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2 className="flex items-center gap-2"><ShieldCheck size={18} /> KYC verification</h2>
          <p>
            {description
              ?? "Upload clear photos or PDFs. Admins review every document before your account or delivery modes are approved."}
          </p>
        </div>
        <span className="status-badge">{overviewQuery.data?.documents.length ?? 0} uploaded</span>
      </div>

      {notice ? (
        notice.type === "success" ? (
          <div className="success-banner" role="status" style={{ marginBottom: 14 }}>{notice.message}</div>
        ) : (
          <WorkspaceError message={notice.message} />
        )
      ) : null}

      <div className="order-list">
        {rows.map(({ kind, document, required }) => {
          const isUploading = upload.isPending && upload.variables?.kind === kind;
          return (
            <div
              key={kind}
              className="order-row"
              style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}
            >
              <div>
                <p className="text-sm font-bold">
                  {verificationKindLabel(kind)}
                  {required ? <span className="text-xs font-semibold text-[color:var(--text-muted)]"> · required</span> : null}
                </p>
                {document?.status === "rejected" && document.review_note ? (
                  <p className="text-xs text-[color:var(--roadman-red)] mt-1">Rejected: {document.review_note}</p>
                ) : document?.reviewed_at ? (
                  <p className="text-xs text-[color:var(--text-muted)] mt-1">Reviewed {new Date(document.reviewed_at).toLocaleDateString("en-GH")}</p>
                ) : (
                  <p className="text-xs text-[color:var(--text-muted)] mt-1">
                    JPEG, PNG, WebP or PDF · up to 8 MB
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="status-badge"
                  data-status={document ? document.status : "missing"}
                >
                  {document ? VERIFICATION_STATUS_LABEL[document.status] ?? document.status : "Not uploaded"}
                </span>
                <label
                  className="table-action"
                  style={{ cursor: upload.isPending ? "not-allowed" : "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  <Upload size={13} />
                  {isUploading ? "Uploading…" : document ? "Replace" : "Upload"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    hidden
                    disabled={upload.isPending}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (!file) return;
                      if (file.size > MAX_BYTES) {
                        setNotice({ type: "error", message: "That file is larger than 8 MB." });
                        return;
                      }
                      setNotice(null);
                      upload.mutate({ kind, file });
                    }}
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {overviewQuery.data?.missing.length ? (
        <p className="text-xs font-semibold text-[color:var(--roadman-amber)]" style={{ marginTop: 14 }}>
          Still awaiting admin approval: {overviewQuery.data.missing.join(", ")}.
        </p>
      ) : (
        <p className="text-xs font-semibold text-[color:var(--roadman-green)]" style={{ marginTop: 14 }}>
          All required documents are approved.
        </p>
      )}
    </section>
  );
}
