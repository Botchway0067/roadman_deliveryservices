import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import {
  JOURNAL_ARTICLES,
  JOURNAL_COVERS,
  blogArticlePath,
  formatJournalDate,
  getBlogArticle,
} from "@/lib/blog";
import { articleJsonLd, breadcrumbListJsonLd, pageMetadata, serializeJsonLd } from "@/lib/seo";
import "../blog.css";

type ArticlePageProps = {
  params: Promise<{ slug: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return JOURNAL_ARTICLES.map((article) => ({ slug: article.slug }));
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

  const cover = JOURNAL_COVERS[article.topic];
  const relatedArticles = JOURNAL_ARTICLES.filter((item) => item.slug !== article.slug);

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

      <article className="journal-page">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Blog", href: "/blog" },
            { label: article.title, href: blogArticlePath(article.slug), current: true },
          ]}
        />

        <header className="journal-article-head">
          <span className="journal-chip">{article.topic}</span>
          <h1>{article.title}</h1>
          <p className="journal-dek">{article.excerpt}</p>
          <div className="journal-byline">
            <span>The RoadMan team</span>
            <span>{formatJournalDate(article.publishedAt)}</span>
            <span>{article.readingMinutes} min read</span>
          </div>
        </header>

        <figure className="journal-cover">
          <Image src={cover.src} alt={cover.alt} fill priority sizes="100vw" />
        </figure>

        <div className="journal-body">
          <aside className="journal-rail">
            <nav aria-label="In this guide">
              <span className="home-kicker">In this guide</span>
              <ol className="journal-toc">
                {article.sections.map((section, index) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`}>
                      <span className="journal-toc-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                      <span>{section.heading}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="journal-rail-cta">
              <h2>Put it into practice</h2>
              <p>Browse local products and services across all four RoadMan categories.</p>
              <Link href="/order" className="journal-rail-button">
                Browse marketplace <ArrowRight size={14} />
              </Link>
            </div>
          </aside>

          <div className="journal-prose">
            <p className="journal-lede">{article.intro}</p>

            {article.sections.map((section, index) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-heading`}
                className="journal-section"
              >
                <span className="journal-section-number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h2 id={`${section.id}-heading`}>{section.heading}</h2>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.bullets && (
                  <ul className="journal-checks">
                    {section.bullets.map((bullet) => (
                      <li key={bullet}>
                        <Check size={15} aria-hidden="true" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            <aside className="journal-takeaways" aria-labelledby="takeaways-heading">
              <h2 id="takeaways-heading">The short version</h2>
              <ol>
                {article.takeaways.map((takeaway, index) => (
                  <li key={takeaway}>
                    <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <span>{takeaway}</span>
                  </li>
                ))}
              </ol>
            </aside>
          </div>
        </div>

        <section className="journal-related" aria-labelledby="related-heading">
          <span className="home-kicker">Keep reading</span>
          <h2 id="related-heading">More from the journal.</h2>
          <ol className="journal-list">
            {relatedArticles.map((related, index) => (
              <li key={related.slug} className="journal-row">
                <Link href={blogArticlePath(related.slug)}>
                  <span className="journal-row-index">{String(index + 1).padStart(2, "0")}</span>
                  <span className="journal-row-topic">{related.topic}</span>
                  <div className="journal-row-main">
                    <h3>{related.title}</h3>
                    <p>{related.excerpt}</p>
                    <div className="journal-row-meta">
                      <span>{formatJournalDate(related.publishedAt)}</span>
                      <span>{related.readingMinutes} min read</span>
                    </div>
                  </div>
                  <span className="journal-row-arrow"><ArrowRight size={16} /></span>
                </Link>
              </li>
            ))}
          </ol>
          <Link href="/blog" className="journal-back">
            <ArrowLeft size={14} /> Back to all guides
          </Link>
        </section>
      </article>
    </CustomerShell>
  );
}
