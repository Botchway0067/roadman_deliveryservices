import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Rider workspace", path: "/rider", noindex: true });

export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
