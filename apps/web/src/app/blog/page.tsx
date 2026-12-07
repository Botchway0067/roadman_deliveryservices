import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { JournalNameplate } from "@/components/JournalNameplate";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import {
  BLOG_ARTICLES,
  JOURNAL_ARTICLES,
  JOURNAL_COVERS,
  articleAuthor,
  blogArticlePath,
  formatJournalDate,
} from "@/lib/blog";
import { pageMetadata } from "@/lib/seo";
import "./blog.css";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "The RoadMan Journal — Notes on ordering and delivery",
    description:
      "Founder notes, vendor decisions and delivery lessons from the team building RoadMan in Accra.",
    path: "/blog",
  }),
  robots: { index: true, follow: true },
};

export default function BlogPage() {
  const [featured, ...rest] = JOURNAL_ARTICLES;
  const featuredCover = JOURNAL_COVERS[featured.topic];

  return (
    <CustomerShell>
      <section className="journal-page">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Journal", href: "/blog", current: true },
          ]}
        />

        <JournalNameplate />

        <div className="journal-front">
          <article className="journal-lead">
            <p className="journal-overline">Latest · {featured.topic}</p>
            <h1><Link href={blogArticlePath(featured.slug)}>{featured.title}</Link></h1>
            <p className="journal-standfirst">{featured.excerpt}</p>
            <p className="journal-byline">
              By {articleAuthor(featured)} · {formatJournalDate(featured.publishedAt)} ·{" "}
              {featured.readingMinutes} min read
            </p>
            <figure className="journal-lead-figure">
              <Link href={blogArticlePath(featured.slug)} aria-label={featured.title}>
                <Image
                  src={featuredCover.src}
                  alt={featuredCover.alt}
                  fill
                  priority
                  sizes="(max-width: 860px) 100vw, 58vw"
                />
              </Link>
              <figcaption>{featuredCover.caption}</figcaption>
            </figure>
            <Link href={blogArticlePath(featured.slug)} className="journal-continue">
              Continue reading <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </article>

          <aside className="journal-aside">
            <h2 className="journal-aside-title">Also in this issue</h2>
            <ol className="journal-aside-list">
              {rest.map((article) => (
                <li key={article.slug}>
                  <Link href={blogArticlePath(article.slug)}>
                    <span className="journal-aside-meta">
                      {article.topic} · {formatJournalDate(article.publishedAt)}
                    </span>
                    <h3>{article.title}</h3>
                    <span className="journal-aside-read">{article.readingMinutes} min read</span>
                  </Link>
                </li>
              ))}
            </ol>
            <p className="journal-aside-note">
              The RoadMan Journal is written by the team behind the marketplace:
              plain answers about ordering, stock and the last mile across Accra.
            </p>
          </aside>
        </div>

        <hr className="journal-rule" />

        <section className="journal-archive" aria-labelledby="journal-archive-heading">
          <div className="journal-archive-head">
            <h2 id="journal-archive-heading">The archive</h2>
            <span>{BLOG_ARTICLES.length} pieces, newest first</span>
          </div>
          <table className="journal-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Subject</th>
                <th scope="col">Guide</th>
                <th scope="col">Read</th>
              </tr>
            </thead>
            <tbody>
              {JOURNAL_ARTICLES.map((article) => (
                <tr key={article.slug}>
                  <td className="journal-cell-date">{formatJournalDate(article.publishedAt)}</td>
                  <td className="journal-cell-topic">{article.topic}</td>
                  <td className="journal-cell-title">
                    <Link href={blogArticlePath(article.slug)}>{article.title}</Link>
                  </td>
                  <td className="journal-cell-read">{article.readingMinutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="journal-footer">
          <p>
            Food, pharmacy, household goods and auto care — from vendors on your
            own road, delivered by people who walk it every day.
          </p>
          <Link href="/order" className="journal-footer-link">
            Browse the marketplace <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </footer>
      </section>
    </CustomerShell>
  );
}
