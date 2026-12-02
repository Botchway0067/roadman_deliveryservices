import type { Metadata } from "next";
import { RegisterForm } from "@/components/RegisterForm";
import { isRole, type Role } from "@/lib/roles";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Create an account", path: "/register", noindex: true });

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  const initialRole: Exclude<Role, "admin"> = isRole(role) && role !== "admin" ? role : "customer";
  return <RegisterForm initialRole={initialRole} />;
}
