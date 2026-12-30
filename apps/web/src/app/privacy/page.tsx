import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy — RoadMan Delivery",
  description: "How RoadMan collects, uses and protects personal data for customers, vendors and delivery partners in Ghana.",
  path: "/privacy",
});

const SECTIONS = [
  {
    title: "What we collect",
    body: [
      "Account details: name, email address, phone number and password hash.",
      "Order details: products, prices, delivery address, building references, delivery notes and order status history.",
      "Delivery location: the approximate pickup and delivery coordinates used for pricing and partner matching. Exact location is only captured when you use the location button.",
      "Operational data: device and browser information, authentication events and support messages.",
    ],
  },
  {
    title: "How we use it",
    body: [
      "To create and secure your account, process orders, calculate delivery quotes and match orders to eligible partners.",
      "To share the minimum information a vendor or partner needs to fulfil your order: vendor name and pickup details with the partner; customer name, phone number and delivery instructions with the assigned partner.",
      "To detect fraud, enforce verification rules and improve the reliability of dispatch.",
    ],
  },
  {
    title: "Who we share with",
    body: [
      "Vendors receive the items and delivery details needed to prepare your order.",
      "Assigned delivery partners receive your name, phone number, delivery address and PIN instructions while the order is active.",
      "Infrastructure providers host the platform and database. We do not sell personal data.",
    ],
  },
  {
    title: "Location data",
    body: [
      "RoadMan uses coordinates to price delivery and to find nearby partners. While a delivery is active, the assigned partner's live position is shared only with people allowed to view that order (its customer, the assigned partner, the vendor and admins) and stops at handover. We do not track partners in the background in the current release.",
      "Partners see the approximate pickup and delivery points during an active job. Building references and access notes are shown only when needed for the handoff.",
    ],
  },
  {
    title: "Retention and security",
    body: [
      "Order records and status history are retained for accounting, dispute resolution and legal compliance.",
      "Passwords are stored as salted hashes. Access tokens expire and can be refreshed without re-entering your password. Delivery PINs are stored only as hashes.",
    ],
  },
  {
    title: "Your rights",
    body: [
      "Under Ghana’s Data Protection Act 2012 (Act 843) you may request access to, correction of or deletion of your personal data, subject to legal retention duties.",
      "To exercise these rights, contact privacy@roadman.gh from the email address on your account.",
    ],
  },
  {
    title: "Cookies",
    body: [
      "The web app stores your session token and cart locally in your browser so you stay signed in and keep your cart between visits. No third-party advertising cookies are used.",
    ],
  },
  {
    title: "Contact",
    body: [
      "Privacy questions: privacy@roadman.gh. General support: support@roadman.gh.",
      "We may update this policy as the platform changes. The latest version is always available on this page.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <CustomerShell>
      <section className="customer-page max-w-3xl mx-auto py-12 sm:py-16">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Privacy Policy", href: "/privacy", current: true },
          ]}
        />
        <span className="home-kicker">Legal</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2 mb-3">Privacy Policy</h1>
        <p className="text-sm text-[color:var(--text-secondary)] mb-10">
          Last updated 3 December 2026. This policy explains what RoadMan collects and how it is used.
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
          <Link href="/terms" className="home-text-link">Terms of Service</Link>
          <Link href="/help" className="home-text-link">Help Centre</Link>
          <Link href="/" prefetch={false} className="home-text-link"><ArrowLeft size={14} /> Back to RoadMan</Link>
        </div>
      </section>
    </CustomerShell>
  );
}
