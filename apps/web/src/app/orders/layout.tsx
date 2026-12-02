import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Your orders", path: "/orders", noindex: true });

export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
