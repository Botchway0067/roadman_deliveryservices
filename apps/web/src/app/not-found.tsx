import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";

export default function NotFound() {
  return (
    <CustomerShell>
      <section className="not-found-page">
        <span className="not-found-icon"><SearchX size={30} /></span>
        <span className="home-kicker">404 · Page not found</span>
        <h1>This local find isn&apos;t here.</h1>
        <p>The listing may have sold out, been removed, or the link may be incorrect.</p>
        <Link href="/order" className="roadman-btn-primary px-6 py-3.5 text-sm"><ArrowLeft size={16} /> Back to marketplace</Link>
      </section>
    </CustomerShell>
  );
}
