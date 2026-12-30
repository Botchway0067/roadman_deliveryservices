import Link from "next/link";
import { ArrowRight, Bike, MapPin, ShoppingBag, Store } from "lucide-react";
import { Header } from "@/components/Header";
import { BrandMark } from "@/components/BrandMark";

const categoryLinks = [
  { href: "/order?category=food", label: "Food & drinks" },
  { href: "/order?category=pharmacy", label: "Pharmacy" },
  { href: "/order?category=local_store", label: "Local store" },
  { href: "/order?category=auto_care", label: "Auto care" },
];

export function CustomerShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="customer-shell">
      <Header />
      <main id="main-content">{children}</main>
      <footer className="customer-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Link href="/" prefetch={false} className="customer-brand">
              <span className="customer-brand-mark"><BrandMark /></span>
              <span><strong>RoadMan</strong><small>Delivery</small></span>
            </Link>
            <p>Local products and services, delivered with clarity across Accra, Ghana.</p>
            <span className="footer-location"><MapPin size={14} /> Accra, Ghana</span>
            <nav aria-label="Company" className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
              <Link href="/about" className="text-[11px] font-bold text-[#b7c8be] transition-colors hover:text-[#f3c969]">About RoadMan</Link>
              <Link href="/blog" className="text-[11px] font-bold text-[#b7c8be] transition-colors hover:text-[#f3c969]">Blog</Link>
            </nav>
          </div>
          <div className="footer-column">
            <h2>Marketplace</h2>
            {categoryLinks.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
            <Link href="/order">Browse everything</Link>
          </div>
          <div className="footer-column">
            <h2>Work with RoadMan</h2>
            <Link href="/register?role=vendor"><Store size={13} /> Become a vendor</Link>
            <Link href="/register?role=rider"><Bike size={13} /> Become a rider</Link>
            <Link href="/login"><ShoppingBag size={13} /> Customer login</Link>
          </div>
          <div className="footer-column footer-promise">
            <h2>The RoadMan promise</h2>
            <p>Active local vendors. Clear order status. Cash on delivery. One marketplace for everyday life.</p>
            <Link href="/order" className="home-text-link">Start an order <ArrowRight size={14} /></Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} RoadMan Delivery. Built for local life.</span>
          <nav aria-label="Legal and support" className="flex flex-wrap gap-x-5 gap-y-1">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/help">Help</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
