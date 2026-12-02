import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock3, MapPin, PackageCheck, Store, type LucideIcon } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { BLOG_ARTICLES, blogArticlePath, type BlogTopic } from "@/lib/blog";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "RoadMan Blog — Guides for local ordering and delivery",
    description:
      "Practical guides to preferred vendors, category broadcasts, inventory acceptance, delivery locations and nearby rider matching on RoadMan.",
    path: "/blog",
  }),
  robots: { index: true, follow: true },
};

const TOPIC_ICONS: Record<BlogTopic, LucideIcon> = {
  Ordering: Store,
  "Vendor inventory": PackageCheck,
  Delivery: MapPin,
};

const TOPIC_STYLES: Record<BlogTopic, { bar: string; icon: string }> = {
  Ordering: { bar: "bg-[#087f5b]", icon: "bg-[#e9f5ef] text-[#087f5b]" },
  "Vendor inventory": { bar: "bg-[#b86f16]", icon: "bg-[#fbf3df] text-[#9a6116]" },
  Delivery: { bar: "bg-[#2563a9]", icon: "bg-[#eaf2fb] text-[#2563a9]" },
};

export default function BlogPage() {
  return (
    <CustomerShell>
      <section className="catalog-page pb-16 sm:pb-24">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Blog", href: "/blog", current: true },
          ]}
        />

        <header className="relative isolate overflow-hidden rounded-[28px] bg-[#0c3328] px-6 py-12 text-white sm:px-10 sm:py-16">
          <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#48b88c]/15 blur-2xl" />
          <div aria-hidden="true" className="absolute bottom-0 left-1/3 h-40 w-40 rounded-full bg-[#f3c969]/10 blur-2xl" />
          <div className="relative max-w-3xl min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#f3c969]">
              The RoadMan journal
            </span>
            <h1 className="mt-6 break-words text-[clamp(2.5rem,6vw,4.5rem)] font-extrabold leading-[1.03] tracking-[-0.055em]">
              Local ordering, explained.
            </h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-[#c9d9d1] sm:text-base sm:leading-8">
              Clear, practical answers about choosing a vendor, confirming inventory and getting an order ready for nearby riders.
            </p>
          </div>
        </header>

        <div className="mt-12 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="home-kicker">Start with the essentials</span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-[-0.04em] sm:text-3xl">Latest guides</h2>
          </div>
          <p className="text-xs font-semibold text-[color:var(--text-muted)]">{BLOG_ARTICLES.length} practical reads</p>
        </div>

        <div className="mt-7 grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {BLOG_ARTICLES.map((article) => {
            const Icon = TOPIC_ICONS[article.topic];
            const styles = TOPIC_STYLES[article.topic];
            return (
              <article key={article.slug} className="roadman-card group relative min-w-0 overflow-hidden transition-transform duration-200 hover:-translate-y-1">
                <div aria-hidden="true" className={`h-1.5 w-full ${styles.bar}`} />
                <Link href={blogArticlePath(article.slug)} className="flex h-full min-w-0 flex-col p-6">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${styles.icon}`}>
                      <Icon size={21} aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-[color:var(--border-subtle)] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.1em] text-[color:var(--text-muted)]">
                      {article.topic}
                    </span>
                  </div>
                  <h3 className="mt-6 break-words text-xl font-extrabold leading-snug tracking-[-0.035em] text-[color:var(--text-primary)] transition-colors group-hover:text-[color:var(--roadman-green)]">
                    {article.title}
                  </h3>
                  <p className="mt-4 text-xs leading-6 text-[color:var(--text-secondary)]">{article.excerpt}</p>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-7">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[color:var(--text-muted)]">
                      <Clock3 size={13} /> {article.readingMinutes} min read
                    </span>
                    <span className="inline-flex items-center gap-2 text-[11px] font-black text-[color:var(--roadman-green)]">
                      Read guide <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                    </span>
                  </div>
                </Link>
              </article>
            );
          })}
        </div>

        <aside className="mt-14 flex min-w-0 flex-col gap-6 rounded-[24px] border border-[color:var(--border-subtle)] bg-white p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-[-0.035em]">Ready to put a guide into practice?</h2>
            <p className="mt-2 text-xs leading-6 text-[color:var(--text-muted)]">Browse everyday categories or learn more about the people behind RoadMan.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link href="/order" className="roadman-btn-primary px-5 py-3 text-xs">Browse marketplace</Link>
            <Link href="/about" className="inline-flex items-center justify-center rounded-xl border border-[color:var(--border-subtle)] px-5 py-3 text-xs font-extrabold text-[color:var(--text-secondary)] transition-colors hover:border-[color:var(--roadman-green)] hover:text-[color:var(--roadman-green)]">About RoadMan</Link>
          </div>
        </aside>
      </section>
    </CustomerShell>
  );
}
