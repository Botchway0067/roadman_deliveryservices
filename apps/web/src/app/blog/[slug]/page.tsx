import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/CustomerShell";
import { JournalNameplate } from "@/components/JournalNameplate";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import {
  JOURNAL_ARTICLES,
  JOURNAL_COVERS,
  articleAuthor,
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
              { name: "Journal", path: "/blog" },
              { name: article.title, path: blogArticlePath(article.slug) },
            ]),
          ),
        }}
      />

      <article className="journal-page">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Journal", href: "/blog" },
            { label: article.title, href: blogArticlePath(article.slug), current: true },
          ]}
        />

        <JournalNameplate />

        <header className="journal-story-head">
          <p className="journal-overline">{article.topic}</p>
          <h1>{article.title}</h1>
          <p className="journal-standfirst">{article.excerpt}</p>
          <p className="journal-byline">
            By {articleAuthor(article)} · {formatJournalDate(article.publishedAt)} ·{" "}
            {article.readingMinutes} min read
          </p>
        </header>

        <figure className="journal-figure">
          <div className="journal-figure-frame">
            <Image src={cover.src} alt={cover.alt} fill priority sizes="100vw" />
          </div>
          <figcaption>{cover.caption}</figcaption>
        </figure>

        <nav className="journal-contents" aria-label="Contents">
          <span className="journal-contents-label">Contents</span>
          <ol>
            {article.sections.map((section, index) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>
                  <span className="journal-contents-index" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{section.heading}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="journal-story-body">
          <p className="journal-lede">{article.intro}</p>

          {article.sections.map((section, index) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-heading`}
              className="journal-section"
            >
              <div className="journal-section-head">
                <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <h2 id={`${section.id}-heading`}>{section.heading}</h2>
              </div>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.bullets && (
                <ul className="journal-dashes">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <aside className="journal-summary" aria-labelledby="journal-summary-heading">
            <h2 id="journal-summary-heading">In summary</h2>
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

        <section className="journal-further" aria-labelledby="journal-further-heading">
          <h2 id="journal-further-heading">Further reading</h2>
          <ul className="journal-further-list">
            {relatedArticles.map((related) => (
              <li key={related.slug}>
                <Link href={blogArticlePath(related.slug)}>
                  <span className="journal-further-date">{formatJournalDate(related.publishedAt)}</span>
                  <span className="journal-further-topic">{related.topic}</span>
                  <span className="journal-further-title">{related.title}</span>
                  <span className="journal-further-read">{related.readingMinutes} min read</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/blog" className="journal-back">&larr; Back to the journal</Link>
        </section>
      </article>
    </CustomerShell>
  );
}
