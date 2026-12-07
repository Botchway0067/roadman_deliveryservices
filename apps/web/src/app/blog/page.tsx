import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Clock3, MapPin } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import {
  BLOG_ARTICLES,
  JOURNAL_ARTICLES,
  JOURNAL_COVERS,
  blogArticlePath,
  formatJournalDate,
} from "@/lib/blog";
import { pageMetadata } from "@/lib/seo";
import "./blog.css";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "RoadMan Blog — Guides for local ordering and delivery",
    description:
      "Practical guides to preferred vendors, category broadcasts, inventory acceptance, delivery locations and nearby rider matching on RoadMan.",
    path: "/blog",
  }),
  robots: { index: true, follow: true },
};

export default function BlogPage() {
  const [featured] = JOURNAL_ARTICLES;
  const featuredCover = JOURNAL_COVERS[featured.topic];

  return (
    <CustomerShell>
      <section className="journal-page">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Blog", href: "/blog", current: true },
          ]}
        />

        <header className="journal-masthead">
          <div>
            <span className="home-kicker"><MapPin size={13} /> The RoadMan journal</span>
            <h1>Notes from the <span>road.</span></h1>
            <p className="journal-masthead-lead">
              How the marketplace actually works — ordering, stock and the last mile
              to your door. Written plainly, by the team who builds RoadMan.
            </p>
            <dl className="journal-masthead-meta">
              <div><dt>Guides</dt><dd>{BLOG_ARTICLES.length} published</dd></div>
              <div><dt>Topics</dt><dd>Ordering · Stock · Delivery</dd></div>
              <div><dt>Written by</dt><dd>The RoadMan team</dd></div>
            </dl>
          </div>
          <figure className="journal-masthead-media">
            <Image
              src="/images/journal/hero.webp"
              alt="A vendor handing a bag of groceries to a customer at a kiosk on a busy Accra street at golden hour"
              fill
              priority
              sizes="(max-width: 900px) 100vw, 46vw"
            />
            <figcaption>
              <MapPin size={14} /> Market day in Accra — where every order begins.
            </figcaption>
          </figure>
        </header>

        <section className="journal-feature" aria-labelledby="journal-feature-heading">
          <Link href={blogArticlePath(featured.slug)} className="journal-feature-media">
            <Image
              src={featuredCover.src}
              alt={featuredCover.alt}
              fill
              sizes="(max-width: 900px) 100vw, 58vw"
            />
          </Link>
          <div>
            <span className="journal-chip">Latest · {featured.topic}</span>
            <h2 id="journal-feature-heading">
              <Link href={blogArticlePath(featured.slug)}>{featured.title}</Link>
            </h2>
            <p className="journal-feature-excerpt">{featured.excerpt}</p>
            <div className="journal-meta-row">
              <span>{formatJournalDate(featured.publishedAt)}</span>
              <span><Clock3 size={12} /> {featured.readingMinutes} min read</span>
            </div>
            <Link href={blogArticlePath(featured.slug)} className="journal-read">
              Read the guide <ArrowRight size={15} />
            </Link>
          </div>
        </section>

        <section className="journal-index" aria-labelledby="journal-index-heading">
          <div className="journal-index-head">
            <div>
              <span className="home-kicker">The index</span>
              <h2 id="journal-index-heading">Every guide, in order.</h2>
            </div>
            <p className="journal-index-count">{BLOG_ARTICLES.length} practical reads</p>
          </div>
          <ol className="journal-list">
            {JOURNAL_ARTICLES.map((article, index) => (
              <li key={article.slug} className="journal-row">
                <Link href={blogArticlePath(article.slug)}>
                  <span className="journal-row-index">{String(index + 1).padStart(2, "0")}</span>
                  <span className="journal-row-topic">{article.topic}</span>
                  <div className="journal-row-main">
                    <h3>{article.title}</h3>
                    <p>{article.excerpt}</p>
                    <div className="journal-row-meta">
                      <span>{formatJournalDate(article.publishedAt)}</span>
                      <span>{article.readingMinutes} min read</span>
                    </div>
                  </div>
                  <span className="journal-row-arrow"><ArrowRight size={16} /></span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section className="journal-band" aria-labelledby="journal-band-heading">
          <div>
            <span className="home-kicker">Put it to work</span>
            <h2 id="journal-band-heading">Ready to try the marketplace?</h2>
            <p>
              Browse food, pharmacy, household goods and auto care from vendors in
              your own city — or join the road as a rider and take orders nearby.
            </p>
          </div>
          <div className="journal-band-actions">
            <Link href="/order" className="journal-band-primary">
              Browse marketplace <ArrowRight size={15} />
            </Link>
            <Link href="/about" className="journal-band-secondary">Our story</Link>
          </div>
        </section>
      </section>
    </CustomerShell>
  );
}
