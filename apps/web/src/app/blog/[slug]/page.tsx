import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Clock3, Lightbulb } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { BLOG_ARTICLES, blogArticlePath, getBlogArticle } from "@/lib/blog";
import { articleJsonLd, breadcrumbListJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";

type ArticlePageProps = {
  params: Promise<{ slug: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return BLOG_ARTICLES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = getBlogArticle(slug);
  if (!article) notFound();

  const metadata = pageMetadata({
    title: article.title,
    description: article.excerpt,
    path: blogArticlePath(article.slug),
  });

  return {
    ...metadata,
    robots: { index: true, follow: true },
    openGraph: {
      ...metadata.openGraph,
      type: "article",
      publishedTime: article.publishedAt,
    },
  };
}

export default async function BlogArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  const article = getBlogArticle(slug);
  if (!article) notFound();

  const relatedArticles = BLOG_ARTICLES.filter((item) => item.slug !== article.slug);

  return (
    <CustomerShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleJsonLd(article)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            breadcrumbListJsonLd([
              { name: "Home", path: "/" },
              { name: "Blog", path: "/blog" },
              { name: article.title, path: blogArticlePath(article.slug) },
            ]),
          ),
        }}
      />
      <section className="catalog-page pb-16 sm:pb-24">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Blog", href: "/blog" },
            { label: article.title, href: blogArticlePath(article.slug), current: true },
          ]}
        />

        <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-12">
          <article className="min-w-0">
            <header className="roadman-card relative overflow-hidden p-6 sm:p-9">
              <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5 bg-[color:var(--roadman-green)]" />
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full bg-[color:var(--roadman-green-soft)] px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.12em] text-[color:var(--roadman-green-dark)]">
                  {article.topic}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[color:var(--text-muted)]">
                  <Clock3 size={13} /> {article.readingMinutes} min read
                </span>
              </div>
              <h1 className="mt-6 break-words text-[clamp(2rem,5vw,3.4rem)] font-extrabold leading-[1.08] tracking-[-0.05em]">
                {article.title}
              </h1>
              <p className="mt-5 text-sm leading-7 text-[color:var(--text-secondary)] sm:text-base sm:leading-8">{article.excerpt}</p>
              <p className="mt-5 border-t border-[color:var(--border-subtle)] pt-5 text-sm leading-7 text-[color:var(--text-secondary)]">{article.intro}</p>
            </header>

            <div className="mt-10 space-y-10">
              {article.sections.map((section, index) => (
                <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-28 border-b border-[color:var(--border-subtle)] pb-10 last:border-b-0 last:pb-0">
                  <div className="flex items-start gap-4">
                    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[color:var(--bg-soft)] text-[10px] font-black text-[color:var(--roadman-green)]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h2 id={`${section.id}-heading`} className="min-w-0 break-words pt-1 text-2xl font-extrabold leading-tight tracking-[-0.035em]">
                      {section.heading}
                    </h2>
                  </div>
                  <div className="mt-5 space-y-4 pl-0 sm:pl-12">
                    {section.paragraphs.map((paragraph) => (
                      <p key={paragraph} className="text-sm leading-7 text-[color:var(--text-secondary)]">{paragraph}</p>
                    ))}
                    {section.bullets && (
                      <ul className="space-y-3 rounded-2xl border border-[color:var(--border-subtle)] bg-white p-5">
                        {section.bullets.map((bullet) => (
                          <li key={bullet} className="flex items-start gap-3 text-xs leading-6 text-[color:var(--text-secondary)]">
                            <Check size={15} className="mt-0.5 shrink-0 text-[color:var(--roadman-green)]" aria-hidden="true" />
                            <span className="min-w-0">{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              ))}
            </div>

            <aside aria-labelledby="takeaways-heading" className="mt-12 rounded-[22px] border border-[#bfdccb] bg-[color:var(--roadman-green-soft)] p-6">
              <h2 id="takeaways-heading" className="flex items-center gap-2 text-lg font-extrabold tracking-[-0.025em] text-[color:var(--roadman-green-dark)]">
                <Lightbulb size={20} aria-hidden="true" /> Key takeaways
              </h2>
              <ul className="mt-4 space-y-3">
                {article.takeaways.map((takeaway) => (
                  <li key={takeaway} className="flex items-start gap-3 text-xs leading-6 text-[color:var(--text-secondary)]">
                    <Check size={15} className="mt-0.5 shrink-0 text-[color:var(--roadman-green)]" aria-hidden="true" />
                    <span>{takeaway}</span>
                  </li>
                ))}
              </ul>
            </aside>

            <section aria-labelledby="related-heading" className="mt-14">
              <h2 id="related-heading" className="text-2xl font-extrabold tracking-[-0.035em]">Keep reading</h2>
              <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                {relatedArticles.map((related) => (
                  <Link key={related.slug} href={blogArticlePath(related.slug)} className="roadman-card group flex min-w-0 flex-col p-5 transition-transform hover:-translate-y-1">
                    <span className="text-[9px] font-black uppercase tracking-[0.12em] text-[color:var(--roadman-green)]">{related.topic}</span>
                    <h3 className="mt-3 break-words text-base font-extrabold leading-snug tracking-[-0.025em] group-hover:text-[color:var(--roadman-green)]">{related.title}</h3>
                    <span className="mt-auto inline-flex items-center gap-2 pt-5 text-[10px] font-black text-[color:var(--roadman-green)]">
                      Read guide <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
                    </span>
                  </Link>
                ))}
              </div>
              <Link href="/blog" className="home-text-link mt-7"><ArrowLeft size={14} /> Back to all guides</Link>
            </section>
          </article>

          <aside className="roadman-card p-6 lg:sticky lg:top-24">
            <nav aria-label="On this page">
              <h2 className="text-xs font-black uppercase tracking-[0.12em] text-[color:var(--text-primary)]">In this guide</h2>
              <ol className="mt-4 space-y-3 border-l border-[color:var(--border-subtle)] pl-4">
                {article.sections.map((section, index) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`} className="block text-xs font-semibold leading-5 text-[color:var(--text-muted)] transition-colors hover:text-[color:var(--roadman-green)]">
                      <span aria-hidden="true" className="mr-2 text-[9px] font-black text-[color:var(--roadman-green)]">{String(index + 1).padStart(2, "0")}</span>
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="mt-6 border-t border-[color:var(--border-subtle)] pt-6">
              <h2 className="text-base font-extrabold tracking-[-0.025em]">Put it into practice</h2>
              <p className="mt-2 text-xs leading-6 text-[color:var(--text-muted)]">Browse local products and services across all four RoadMan categories.</p>
              <Link href="/order" className="roadman-btn-primary mt-5 w-full px-4 py-3 text-xs">Browse marketplace <ArrowRight size={14} /></Link>
            </div>
          </aside>
        </div>
      </section>
    </CustomerShell>
  );
}
