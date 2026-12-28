import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/ForgotPasswordForm";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Forgot password", path: "/forgot-password", noindex: true });

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
