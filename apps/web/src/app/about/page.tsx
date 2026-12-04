import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Footprints,
  MapPin,
  Route,
  ShieldCheck,
  Store,
} from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { VENDOR_CATEGORIES } from "@/lib/marketplace";
import { pageMetadata } from "@/lib/seo";
import "./about.css";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "About RoadMan — The story behind the road",
    description:
      "RoadMan began with three friends, a nickname and a simple belief: if you can walk, you can deliver. Meet Julius, Jacob and Gilbert, the founders building local delivery for everyone in Accra.",
    path: "/about",
  }),
  robots: { index: true, follow: true },
};

const FOUNDERS = [
  {
    name: "Julius Botchway",
    role: "Co-founder · Systems & product",
    initials: "JB",
    bio: "Coined the nickname, loves building software and put the idea of a delivery app on the table.",
  },
  {
    name: "Jacob Bortey",
    role: "Co-founder · Business",
    initials: "JB",
    bio: "Said yes first, and helped turn an inside joke from the walk home into a working business.",
  },
  {
    name: "Gilbert Anthony Ennah",
    role: "Co-founder · Brand & visuals",
    initials: "GE",
    bio: "Kept pushing the team to build something of its own — and brought the positivity that made three a team.",
  },
] as const;

const CHAPTERS = [
  {
    number: "01",
    title: "The walk home",
    body: (
      <>
        After work, Julius, Jacob and Gilbert walked the same road home most evenings. Julius loved to tease, and Jacob became <em>RoadMan</em> — “Chaley, how far today? How was the road?” The jokes stuck, and so did the name.
      </>
    ),
  },
  {
    number: "02",
    title: "The idea",
    body: (
      <>
        Jobs were piling on pressure that did not feel worth it, and the three of them wanted something of their own. Julius, who loves building software, suggested a delivery app called RoadMan. Jacob said yes immediately. Gilbert had been nudging Julius to start a business for a while, so he joined the founding team for his energy and his push.
      </>
    ),
  },
  {
    number: "03",
    title: "The road for everyone",
    body: (
      <>
        Most delivery services assume a car, a van or a motorbike. RoadMan starts from the road itself: once you can walk, you can pick up your phone, take an order in your area and earn a commission. Three founders today — more people will join the road as RoadMan grows.
      </>
    ),
  },
] as const;

const VALUES = [
  {
    icon: Footprints,
    title: "The road belongs to everyone",
    body: "Walk, cycle, ride or drive. If you can move, you can earn on RoadMan.",
  },
  {
    icon: Store,
    title: "Local businesses first",
    body: "Food, pharmacy, household goods and auto care from vendors in your own city.",
  },
  {
    icon: ShieldCheck,
    title: "Clear from pickup to doorstep",
    body: "Live order status, cash on delivery and a PIN handoff at the door.",
  },
  {
    icon: Route,
    title: "Built to grow",
    body: "More vendors, more delivery modes and more neighbourhoods as the network expands.",
  },
] as const;

const PATHWAYS = [
  { title: "Shop local", description: "Browse everything nearby", href: "/order" },
  { title: "Sell on RoadMan", description: "Open a vendor workspace", href: "/register?role=vendor" },
  { title: "Deliver on the road", description: "Take orders in your area", href: "/register?role=rider" },
] as const;

export default function AboutPage() {
  return (
    <CustomerShell>
      <div className="about-page">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "About", href: "/about", current: true },
          ]}
        />

        <header className="about-hero">
          <div className="about-hero-copy">
            <span className="home-kicker"><MapPin size={13} /> Our story · Accra, Ghana</span>
            <h1>Every road has a <span>RoadMan.</span></h1>
            <p className="about-hero-lead">
              Three friends, one nickname, and a belief that delivery should not need a car.
              RoadMan is a marketplace built on the road — for the people who walk it every day.
            </p>
            <div className="about-hero-actions">
              <Link href="/order" className="roadman-btn-primary">Explore the marketplace <ArrowRight size={16} /></Link>
              <Link href="/register?role=rider" className="home-secondary-button">Become a rider</Link>
            </div>
            <dl className="about-hero-facts">
              <div><dt>Founded in</dt><dd>Accra, Ghana</dd></div>
              <div><dt>Delivery modes</dt><dd>Walk · Cycle · Moto · Drive</dd></div>
              <div><dt>Founders</dt><dd>Julius · Jacob · Gilbert</dd></div>
            </dl>
          </div>
          <figure className="about-hero-media">
            <Image
              src="/images/about/road-hero.webp"
              alt="A courier walking along a residential Accra street at sunset with a bag of groceries"
              fill
              priority
              sizes="(max-width: 900px) 100vw, 46vw"
            />
            <figcaption>
              <MapPin size={14} /> Accra, Ghana — where the idea started on the walk home.
            </figcaption>
          </figure>
        </header>

        <figure className="about-band">
          <Image
            src="/images/about/founders-road.webp"
            alt="Three friends walking together along a residential road in Accra at golden hour"
            fill
            sizes="100vw"
          />
          <figcaption>
            <blockquote>“Chaley, how far today? How was the road?”</blockquote>
            <span>The walk home that started it all</span>
          </figcaption>
        </figure>

        <section className="about-story" aria-labelledby="about-story-heading">
          <aside className="about-story-aside">
            <span className="home-kicker">How it started</span>
            <h2 id="about-story-heading">It began with a nickname.</h2>
            <p>
              No pitch deck, no office. Just three friends on the same road after work,
              one running joke, and a question that would not leave them alone:
              why should delivery only belong to people with vehicles?
            </p>
          </aside>
          <ol className="about-chapters">
            {CHAPTERS.map((chapter) => (
              <li key={chapter.number} className="about-chapter">
                <span aria-hidden="true">{chapter.number}</span>
                <div>
                  <h3>{chapter.title}</h3>
                  <p>{chapter.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="about-founders" aria-labelledby="about-founders-heading">
          <div className="section-heading">
            <div>
              <span className="home-kicker">The founding team</span>
              <h2 id="about-founders-heading">Three founders, one road.</h2>
            </div>
            <p>
              Julius, Jacob and Gilbert started RoadMan together. As the network grows,
              more hands will join them on the road.
            </p>
          </div>
          <div className="about-founder-grid">
            {FOUNDERS.map((founder) => (
              <article key={founder.name} className="about-founder">
                <span aria-hidden="true" className="about-founder-mark">{founder.initials}</span>
                <h3>{founder.name}</h3>
                <p className="about-founder-role">{founder.role}</p>
                <p>{founder.bio}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-values" aria-labelledby="about-values-heading">
          <span className="home-kicker">What we believe</span>
          <h2 id="about-values-heading">The road is open. So is the business.</h2>
          <div className="about-value-grid">
            {VALUES.map((value) => {
              const Icon = value.icon;
              return (
                <div key={value.title} className="about-value">
                  <Icon size={20} aria-hidden="true" />
                  <h3>{value.title}</h3>
                  <p>{value.body}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="about-categories" aria-labelledby="about-categories-heading">
          <div>
            <span className="home-kicker">What moves on RoadMan</span>
            <h2 id="about-categories-heading">Everyday needs, one marketplace.</h2>
          </div>
          <div className="about-category-links">
            {VENDOR_CATEGORIES.map((category) => (
              <Link key={category.value} href={`/order?category=${category.value}`}>
                {category.label}
                <ArrowRight size={14} />
              </Link>
            ))}
          </div>
        </section>

        <section className="about-cta" aria-labelledby="about-cta-heading">
          <div>
            <span className="home-kicker">Join the road</span>
            <h2 id="about-cta-heading">There is a place for you on this road.</h2>
            <p>
              Shop from local vendors, grow your business or earn by delivering nearby
              orders on foot, by bike, moto or car. Choose your path.
            </p>
          </div>
          <div className="about-cta-links">
            {PATHWAYS.map((pathway) => (
              <Link key={pathway.title} href={pathway.href} className="about-cta-link">
                <strong>{pathway.title}</strong>
                <span>{pathway.description}</span>
                <ArrowRight size={15} />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </CustomerShell>
  );
}
