import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Vendor workspace", path: "/vendor", noindex: true });

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
