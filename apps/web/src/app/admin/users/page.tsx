"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, Mail, Phone, Search, UserCheck, Users } from "lucide-react";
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
import type { Role } from "@/lib/roles";
import { errorMessage, formatDate } from "@/lib/workspace";

type AdminUser = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  is_active: boolean;
  is_verified: boolean;
  phone_verified: boolean;
  email_verified: boolean;
  created_at: string;
};

type RoleFilter = Role | "all";

type Notice = {
  type: "success" | "error";
  message: string;
} | null;

const ROLE_FILTERS: { value: RoleFilter; label: string }[] = [
  { value: "all", label: "All users" },
  { value: "customer", label: "Customers" },
  { value: "vendor", label: "Vendors" },
  { value: "rider", label: "Riders" },
  { value: "admin", label: "Admins" },
];

export default function AdminUsersPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [notice, setNotice] = useState<Notice>(null);
  const isAdmin = user?.role === "admin";

  const usersQuery = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const { data } = await api.get<AdminUser[]>("/admin/users");
      return data;
    },
    enabled: isAdmin,
  });

  const updateUserStatus = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const { data } = await api.patch<AdminUser>(`/admin/users/${id}/status`, {
        is_active: isActive,
      });
      return data;
    },
    onSuccess: async (updatedUser) => {
      queryClient.setQueryData<AdminUser[]>(["admin", "users"], (current) =>
        current?.map((account) => account.id === updatedUser.id ? updatedUser : account),
      );
      setNotice({
        type: "success",
        message: `${updatedUser.full_name || updatedUser.email} was ${updatedUser.is_active ? "activated" : "deactivated"}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }),
      ]);
    },
    onError: (error) => {
      setNotice({ type: "error", message: errorMessage(error) });
    },
  });

  const updatePhoneVerification = useMutation({
    mutationFn: async ({ id, isVerified }: { id: string; isVerified: boolean }) => {
      const { data } = await api.patch<AdminUser>(`/admin/users/${id}/phone-verification`, {
        is_verified: isVerified,
      });
      return data;
    },
    onSuccess: async (updatedUser) => {
      queryClient.setQueryData<AdminUser[]>(["admin", "users"], (current) =>
        current?.map((account) => account.id === updatedUser.id ? updatedUser : account),
      );
      setNotice({
        type: "success",
        message: `${updatedUser.full_name || updatedUser.email}'s phone was marked ${updatedUser.phone_verified ? "verified" : "unverified"}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => {
      setNotice({ type: "error", message: errorMessage(error) });
    },
  });

  const updateEmailVerification = useMutation({
    mutationFn: async ({ id, isVerified }: { id: string; isVerified: boolean }) => {
      const { data } = await api.patch<AdminUser>(`/admin/users/${id}/email-verification`, {
        is_verified: isVerified,
      });
      return data;
    },
    onSuccess: async (updatedUser) => {
      queryClient.setQueryData<AdminUser[]>(["admin", "users"], (current) =>
        current?.map((account) => account.id === updatedUser.id ? updatedUser : account),
      );
      setNotice({
        type: "success",
        message: `${updatedUser.full_name || updatedUser.email}'s email was marked ${updatedUser.email_verified ? "verified" : "unverified"}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => {
      setNotice({ type: "error", message: errorMessage(error) });
    },
  });

  const users = usersQuery.data ?? [];
  const normalizedSearch = search.trim().toLowerCase();
  const filteredUsers = users.filter((account) => {
    const matchesRole = roleFilter === "all" || account.role === roleFilter;
    const matchesSearch = [account.full_name, account.email, account.phone ?? ""].some((value) =>
      value.toLowerCase().includes(normalizedSearch),
    );
    return matchesRole && matchesSearch;
  });

  const changeStatus = (account: AdminUser) => {
    const isSelf = account.id === user?.id;
    if (isSelf && account.is_active) return;

    if (account.is_active && !window.confirm(
      `Deactivate ${account.full_name || account.email}? They will lose access to their RoadMan account.`,
    )) {
      return;
    }

    setNotice(null);
    updateUserStatus.mutate({ id: account.id, isActive: !account.is_active });
  };

  const changePhoneVerification = (account: AdminUser) => {
    if (!account.phone) return;
    if (account.phone_verified && !window.confirm(
      `Remove phone verification for ${account.full_name || account.email}? They will need to verify again before placing orders.`,
    )) {
      return;
    }
    setNotice(null);
    updatePhoneVerification.mutate({ id: account.id, isVerified: !account.phone_verified });
  };

  const changeEmailVerification = (account: AdminUser) => {
    if (!account.email) return;
    if (account.email_verified && !window.confirm(
      `Remove email verification for ${account.full_name || account.email}? They will need to verify again before placing orders.`,
    )) {
      return;
    }
    setNotice(null);
    updateEmailVerification.mutate({ id: account.id, isVerified: !account.email_verified });
  };

  const emailVerifiedCount = users.filter((account) => account.email_verified).length;
  const phoneVerifiedCount = users.filter((account) => account.phone_verified).length;
  const activeCount = users.filter((account) => account.is_active).length;
  const verifiedCount = users.filter((account) => account.is_verified).length;

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <header className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">Admin console</span>
              <h1>User management</h1>
              <p>Review every account, verify emails and phone numbers, and control access across all RoadMan roles.</p>
            </div>
            <div className="workspace-heading-actions">
              <Link href="/admin" className="role-secondary-button"><ArrowLeft size={16} /> Back to overview</Link>
            </div>
          </header>

          {notice?.type === "success" ? (
            <div className="success-banner" role="status">{notice.message}</div>
          ) : notice ? (
            <WorkspaceError message={notice.message} />
          ) : null}

          {users.length > 0 ? (
            <section className="stat-grid" aria-label="User statistics">
              <WorkspaceStat label="Total accounts" value={users.length} detail="Across every RoadMan role" icon={Users} />
              <WorkspaceStat label="Active access" value={activeCount} detail={`${users.length - activeCount} deactivated`} icon={UserCheck} />
              <WorkspaceStat label="Verified accounts" value={verifiedCount} detail="Approved by an admin" icon={BadgeCheck} />
              <WorkspaceStat label="Emails verified" value={emailVerifiedCount} detail="Ready for account emails" icon={Mail} />
              <WorkspaceStat label="Phones verified" value={phoneVerifiedCount} detail="Legacy contact check" icon={Phone} />
            </section>
          ) : null}

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>All users</h2>
                <p>Search by name, email or phone, then filter by account role.</p>
              </div>
              {usersQuery.data ? <span className="status-badge">{usersQuery.data.length} total</span> : null}
            </div>

            {usersQuery.isLoading ? (
              <WorkspaceLoading />
            ) : usersQuery.isError ? (
              <div className="panel-body">
                <WorkspaceError message={`Could not load users: ${errorMessage(usersQuery.error)}`} />
              </div>
            ) : usersQuery.data?.length === 0 ? (
              <WorkspaceEmpty
                title="No users found"
                description="Registered customers, vendors, riders and admins will appear here."
                icon={Users}
              />
            ) : (
              <>
                <div className="panel-body">
                  <div className="catalog-toolbar">
                    <label className="w-full max-w-md">
                      <span className="sr-only">Search users by name, email or phone</span>
                      <input
                        type="search"
                        className="auth-input"
                        placeholder="Search name, email or phone"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </label>
                    <div className="category-list" role="group" aria-label="Filter users by role">
                      {ROLE_FILTERS.map((filter) => (
                        <button
                          key={filter.value}
                          type="button"
                          className={`category-chip${roleFilter === filter.value ? " active" : ""}`}
                          aria-pressed={roleFilter === filter.value}
                          onClick={() => setRoleFilter(filter.value)}
                        >
                          {filter.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-xs font-semibold text-[color:var(--text-muted)]">
                      {filteredUsers.length} of {users.length} users
                    </span>
                  </div>
                </div>

                {filteredUsers.length === 0 ? (
                  <WorkspaceEmpty
                    title="No matching users"
                    description="Try another name, email, phone or role filter."
                    icon={Search}
                  />
                ) : (
                  <div className="data-table-wrap">
                    <table className="data-table admin-users-table">
                      <thead>
                        <tr>
                          <th scope="col">User</th>
                          <th scope="col">Role</th>
                          <th scope="col">Access</th>
                          <th scope="col">Account</th>
                          <th scope="col">Email</th>
                          <th scope="col">Phone</th>
                          <th scope="col">Joined</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredUsers.map((account) => {
                          const isSelf = account.id === user?.id;
                          const isUpdating = updateUserStatus.isPending && updateUserStatus.variables?.id === account.id;
                          const isPhoneUpdating = updatePhoneVerification.isPending && updatePhoneVerification.variables?.id === account.id;
                          const isEmailUpdating = updateEmailVerification.isPending && updateEmailVerification.variables?.id === account.id;
                          const emailStatus = account.email_verified ? "verified" : "pending";
                          const phoneStatus = account.phone_verified ? "verified" : account.phone ? "pending" : "missing";
                          return (
                            <tr key={account.id}>
                              <td>
                                <strong>{account.full_name || "Unnamed user"}{isSelf ? " (You)" : ""}</strong>
                                <span>{account.email}</span>
                              </td>
                              <td><WorkspaceStatus status={account.role} /></td>
                              <td><WorkspaceStatus status={account.is_active ? "active" : "inactive"} /></td>
                              <td><WorkspaceStatus status={account.is_verified ? "verified" : "unverified"} /></td>
                              <td>
                                <div className="flex flex-col items-start gap-1.5">
                                  <span className="status-badge" data-status={emailStatus}>
                                    {account.email_verified ? "Email verified" : "Email unverified"}
                                  </span>
                                  <button
                                    type="button"
                                    className={`table-action${account.email_verified ? " danger" : ""}`}
                                    disabled={!account.email || isEmailUpdating}
                                    onClick={() => changeEmailVerification(account)}
                                  >
                                    {isEmailUpdating ? "Saving…" : account.email_verified ? "Unverify email" : "Verify email"}
                                  </button>
                                </div>
                              </td>
                              <td>
                                <div className="flex flex-col items-start gap-1.5">
                                  <span className="status-badge" data-status={phoneStatus}>
                                    {account.phone_verified ? "Phone verified" : account.phone ? "Phone unverified" : "No phone"}
                                  </span>
                                  {account.phone ? <span>{account.phone}</span> : null}
                                </div>
                              </td>
                              <td>{formatDate(account.created_at)}</td>
                              <td>
                                <div className="table-actions">
                                  <button
                                    type="button"
                                    className={`table-action${account.phone_verified ? " danger" : ""}`}
                                    disabled={!account.phone || isPhoneUpdating}
                                    title={!account.phone ? "Add a phone number before verifying it" : undefined}
                                    onClick={() => changePhoneVerification(account)}
                                  >
                                    {isPhoneUpdating ? "Saving…" : account.phone_verified ? "Unverify phone" : "Verify phone"}
                                  </button>
                                  <button
                                    type="button"
                                    className={`table-action${account.is_active ? " danger" : ""}`}
                                    disabled={updateUserStatus.isPending || (isSelf && account.is_active)}
                                    title={isSelf && account.is_active ? "You cannot deactivate your own account" : undefined}
                                    onClick={() => changeStatus(account)}
                                  >
                                    {isUpdating ? "Saving…" : account.is_active ? "Deactivate" : "Activate"}
                                  </button>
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
        </div>
      </WorkspaceShell>
    </RoleGuard>
  );
}
