import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service — RoadMan Delivery",
  description: "The terms that apply when you use RoadMan to order, sell or deliver in Accra, Ghana.",
  path: "/terms",
});

const SECTIONS = [
  {
    title: "1. Using RoadMan",
    body: [
      "RoadMan Delivery connects customers, local vendors and delivery partners in Ghana. By creating an account or placing an order you agree to these terms.",
      "You must be at least 18 years old to open a vendor or rider account. Customer accounts may be used by a parent or guardian on behalf of a minor.",
    ],
  },
  {
    title: "2. Accounts",
    body: [
      "Keep your login details private and your contact information accurate. You are responsible for orders placed through your account.",
      "Rider and vendor accounts are reviewed before they can trade. We may ask for identification, business registration or category-specific licences.",
    ],
  },
  {
    title: "3. Orders and pricing",
    body: [
      "Product prices are set by vendors and shown before checkout. Delivery and service fees are calculated from RoadMan’s live delivery configuration and shown in your quote.",
      "A quote is valid until the expiry time shown at checkout. If delivery details change, request a fresh quote before placing the order.",
    ],
  },
  {
    title: "4. Payment",
    body: [
      "RoadMan currently supports cash on delivery. Pay the assigned delivery partner when your order arrives.",
      "Vendor earnings and partner compensation are recorded when an order is delivered. Disputes about cash payments should be raised through Support within 48 hours.",
    ],
  },
  {
    title: "5. Delivery partners",
    body: [
      "Delivery is performed by independent partners using walking, cycling, motorcycle or car modes. Partner compensation is set by RoadMan delivery configuration.",
      "You will receive a delivery PIN. Share it only with the partner when you have received your order.",
    ],
  },
  {
    title: "6. Vendor obligations",
    body: [
      "Vendors must list accurate products, prices, stock and fulfilment details, and keep listings available only when they can be fulfilled.",
      "Vendors must hold any licence required for their category, including food handling, pharmacy or auto-care permits.",
    ],
  },
  {
    title: "7. Cancellations",
    body: [
      "Customers and vendors may cancel an order before pickup, subject to the options shown in the app. Reserved stock is released and dispatch stops on cancellation.",
      "Orders cancelled after a partner has collected goods may still attract a delivery fee.",
    ],
  },
  {
    title: "8. Acceptable use",
    body: [
      "Do not use RoadMan for unlawful goods, unsafe items, harassment, fraud or attempts to bypass verification and dispatch rules.",
      "We may suspend accounts that break these terms, harm other users or put partners at risk.",
    ],
  },
  {
    title: "9. Liability",
    body: [
      "RoadMan provides the marketplace and dispatch platform. Vendors are responsible for the goods they sell and partners for the deliveries they perform.",
      "To the extent permitted by Ghanaian law, RoadMan is not liable for indirect losses arising from delays, product quality or partner conduct.",
    ],
  },
  {
    title: "10. Changes and contact",
    body: [
      "We may update these terms as the service grows. Material changes will be announced in the app or by email.",
      "Questions about these terms: support@roadman.gh.",
    ],
  },
];

export default function TermsPage() {
  return (
    <CustomerShell>
      <section className="customer-page max-w-3xl mx-auto py-12 sm:py-16">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Terms of Service", href: "/terms", current: true },
          ]}
        />
        <span className="home-kicker">Legal</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2 mb-3">Terms of Service</h1>
        <p className="text-sm text-[color:var(--text-secondary)] mb-10">
          Last updated 3 December 2026. These terms apply to customers, vendors and delivery partners using RoadMan
          in Accra, Ghana.
        </p>
        <div className="roadman-card p-6 sm:p-8 flex flex-col gap-8">
          {SECTIONS.map((section) => (
            <article key={section.title}>
              <h2 className="text-base font-extrabold mb-2">{section.title}</h2>
              {section.body.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-6 text-[color:var(--text-secondary)] mb-3 last:mb-0">
                  {paragraph}
                </p>
              ))}
            </article>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-4 text-sm font-bold">
          <Link href="/privacy" className="home-text-link">Privacy Policy</Link>
          <Link href="/help" className="home-text-link">Help Centre</Link>
          <Link href="/" prefetch={false} className="home-text-link"><ArrowLeft size={14} /> Back to RoadMan</Link>
        </div>
      </section>
    </CustomerShell>
  );
}
