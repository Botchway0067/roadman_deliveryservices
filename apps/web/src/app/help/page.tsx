import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bike, Mail, MessageCircle, ShoppingBag, Store } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { pageMetadata, faqJsonLd, serializeJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Help Centre — RoadMan Delivery",
  description: "Answers about ordering, cash on delivery, vendor verification, rider applications and account security on RoadMan.",
  path: "/help",
});

const FAQS = [
  {
    question: "How do I place an order?",
    answer:
      "Add items to your cart from the marketplace, open checkout, enter your delivery address and capture your delivery pin. Choose a delivery mode, then place the order. You can order from one vendor at a time, or broadcast a single item to matching vendors.",
  },
  {
    question: "How does payment work?",
    answer:
      "RoadMan currently uses cash on delivery. Pay the assigned delivery partner when your order arrives. Your order page shows the total, including delivery and service fees from the live quote.",
  },
  {
    question: "Why is a vendor not appearing in the marketplace?",
    answer:
      "Only verified, active vendors with available stock are listed. If a vendor has just registered, an admin still needs to verify the store before its products appear publicly.",
  },
  {
    question: "How do I become a vendor?",
    answer:
      "Register with a vendor account, then complete your store profile and add listings in the vendor workspace. An admin reviews your store, and may request category licences such as food handling or pharmacy permits before verification.",
  },
  {
    question: "How do I become a delivery partner?",
    answer:
      "Register with a rider account and add the delivery modes you can support. Walking and cycling applications are reviewed with ID checks; motorcycle and car modes may require additional documents. You can only go online once approved for a mode.",
  },
  {
    question: "What is the delivery PIN?",
    answer:
      "It is a one-time code shown to the customer. The partner enters it at handover to confirm delivery. Never share the PIN before you have received your order — the PIN is what releases vendor and partner settlement records.",
  },
  {
    question: "Can I cancel an order?",
    answer:
      "Yes, before pickup where the order state allows it. Cancelling releases reserved stock and stops dispatch. If a partner has already collected goods, a delivery fee may still apply.",
  },
  {
    question: "I forgot my password or my session expired.",
    answer:
      "Use the password recovery flow on the login screen, or contact support@roadman.gh from your registered email. Sessions refresh automatically in the app; if you are signed out, sign in again.",
  },
];

const CONTACTS = [
  {
    title: "Customer support",
    description: "Orders, delivery issues, refunds and account help.",
    email: "support@roadman.gh",
    icon: ShoppingBag,
  },
  {
    title: "Vendor support",
    description: "Verification, catalog setup, payouts and order disputes.",
    email: "vendors@roadman.gh",
    icon: Store,
  },
  {
    title: "Partner support",
    description: "Applications, mode approvals, dispatch and earnings.",
    email: "partners@roadman.gh",
    icon: Bike,
  },
];

export default function HelpPage() {
  return (
    <CustomerShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd(FAQS)) }}
      />
      <section className="customer-page max-w-4xl mx-auto py-12 sm:py-16">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Help Centre", href: "/help", current: true },
          ]}
        />
        <span className="home-kicker">Support</span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2 mb-3">Help Centre</h1>
        <p className="text-sm text-[color:var(--text-secondary)] mb-10">
          Quick answers for customers, vendors and delivery partners across Accra.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
          {CONTACTS.map((contact) => {
            const Icon = contact.icon;
            return (
              <a key={contact.email} href={`mailto:${contact.email}`} className="roadman-card p-5 block transition hover:-translate-y-0.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-none bg-[color:var(--roadman-green-soft)] text-[color:var(--roadman-green)] mb-3">
                  <Icon size={19} />
                </span>
                <strong className="block text-sm">{contact.title}</strong>
                <span className="block text-xs leading-5 text-[color:var(--text-muted)] mt-1 mb-2">{contact.description}</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[color:var(--roadman-green-dark)]">
                  <Mail size={13} /> {contact.email}
                </span>
              </a>
            );
          })}
        </div>

        <div className="roadman-card p-6 sm:p-8">
          <h2 className="text-lg font-extrabold mb-5 flex items-center gap-2">
            <MessageCircle size={19} className="text-[color:var(--roadman-green)]" /> Frequently asked questions
          </h2>
          <div className="flex flex-col divide-y divide-[color:var(--border-subtle)]">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group py-4 first:pt-0 last:pb-0">
                <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-bold">
                  {faq.question}
                  <ArrowRight size={15} className="shrink-0 text-[color:var(--text-muted)] transition-transform group-open:rotate-90" />
                </summary>
                <p className="mt-2 text-sm leading-6 text-[color:var(--text-secondary)]">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-4 text-sm font-bold">
          <Link href="/terms" className="home-text-link">Terms of Service</Link>
          <Link href="/privacy" className="home-text-link">Privacy Policy</Link>
          <Link href="/about" className="home-text-link">About RoadMan</Link>
        </div>
      </section>
    </CustomerShell>
  );
}
