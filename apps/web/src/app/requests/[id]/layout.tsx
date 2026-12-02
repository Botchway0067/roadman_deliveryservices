import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Vendor request", path: "/requests", noindex: true });

export default function RequestsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
