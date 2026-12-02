import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Bike,
  HeartHandshake,
  MapPin,
  Pill,
  ShoppingBag,
  ShoppingBasket,
  Store,
  Truck,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { PageBreadcrumbs } from "@/components/PageBreadcrumbs";
import { VENDOR_CATEGORIES, type VendorCategory } from "@/lib/marketplace";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "About RoadMan — Local commerce in Ghana",
    description:
      "Meet the team behind RoadMan and explore our mission to make local commerce easier for customers, vendors and delivery riders in Ghana.",
    path: "/about",
  }),
  robots: { index: true, follow: true },
};

const CATEGORY_ICONS: Record<VendorCategory, LucideIcon> = {
  food: UtensilsCrossed,
  pharmacy: Pill,
  local_store: ShoppingBasket,
  auto_care: Wrench,
};

const TEAM = [
  { name: "Julius Botchway", role: "Senior Systems Engineer", initials: "JB" },
  { name: "Jacob Bortey", role: "Senior Business Developer", initials: "JB" },
  { name: "Edwin Koomson", role: "Senior Digital Marketer", initials: "EK" },
  { name: "Gilbert Anthony Ennah", role: "Senior Video/Photo Graphics", initials: "GAE" },
] as const;

const PATHWAYS = [
  {
    title: "For customers",
    description: "Find everyday products and services from local vendors.",
    href: "/order",
    action: "Browse marketplace",
    icon: ShoppingBag,
  },
  {
    title: "For vendors",
    description: "Build your catalog and manage orders in a focused workspace.",
    href: "/register?role=vendor",
    action: "Become a vendor",
    icon: Store,
  },
  {
    title: "For riders",
    description: "Go online, find nearby work and manage each delivery handoff.",
    href: "/register?role=rider",
    action: "Become a rider",
    icon: Bike,
  },
] as const;

export default function AboutPage() {
  return (
    <CustomerShell>
      <section className="catalog-page pb-16 sm:pb-24">
        <PageBreadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "About", href: "/about", current: true },
          ]}
        />

        <div className="relative isolate overflow-hidden rounded-[28px] bg-[#0c3328] text-white">
          <div aria-hidden="true" className="absolute -left-20 -top-24 h-72 w-72 rounded-full bg-[#f3c969]/10 blur-2xl" />
          <div aria-hidden="true" className="absolute -bottom-28 right-1/3 h-72 w-72 rounded-full bg-[#48b88c]/10 blur-2xl" />
          <div className="relative grid min-w-0 gap-10 p-6 sm:p-10 lg:grid-cols-2 lg:items-center lg:gap-14 lg:p-14">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#f3c969]">
                <HeartHandshake size={14} /> Our story
              </span>
              <h1 className="mt-6 break-words text-[clamp(2.6rem,6vw,4.8rem)] font-extrabold leading-[1.02] tracking-[-0.055em]">
                Rooted in local life.
              </h1>
              <p className="mt-6 max-w-xl text-sm leading-7 text-[#c9d9d1] sm:text-base sm:leading-8">
                RoadMan&apos;s story begins with a simple idea: the people running local businesses should be easier to find, order from and support. Everyday needs are connected by food vendors, pharmacies, local shops and auto-care providers. RoadMan brings those categories onto one shared marketplace, with a clear path from browsing to delivery.
              </p>
              <p className="mt-5 max-w-xl text-sm leading-7 text-[#c9d9d1] sm:text-base sm:leading-8">
                Built with Ghana in mind, the platform is about more than moving items. It is about making local commerce easier to discover and easier to take part in.
              </p>
              <Link href="/blog" className="mt-7 inline-flex items-center gap-2 text-xs font-black text-[#f3c969] transition-colors hover:text-white">
                Read the RoadMan guides <ArrowRight size={15} />
              </Link>
            </div>

            <div className="relative min-h-[320px] overflow-hidden rounded-[24px] border border-white/15 bg-[#08271f] sm:min-h-[380px]">
              <Image
                src="/images/categories/local-store.jpg"
                alt="A shopkeeper standing among everyday goods in a local grocery store"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#08271f] via-[#08271f]/55 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#f3c969]">
                  <MapPin size={14} /> Our mission
                </span>
                <h2 className="mt-3 max-w-md text-2xl font-extrabold leading-tight tracking-[-0.035em]">
                  Make local commerce easier to join.
                </h2>
                <p className="mt-3 max-w-md text-xs leading-6 text-[#d7e4dd] sm:text-sm">
                  We connect customers with active local vendors, give vendors focused tools for their catalog and orders, and help riders find nearby work while keeping each handoff visible.
                </p>
              </div>
            </div>
          </div>
        </div>

        <section aria-labelledby="category-breadth" className="mt-20 sm:mt-24">
          <div className="max-w-2xl">
            <span className="home-kicker">Everyday needs, one marketplace</span>
            <h2 id="category-breadth" className="mt-3 text-3xl font-extrabold tracking-[-0.045em] sm:text-4xl">
              A broader view of local delivery.
            </h2>
            <p className="mt-4 text-sm leading-7 text-[color:var(--text-secondary)]">
              RoadMan covers four everyday categories, so a local order can begin with a meal, a health essential, a household find or vehicle care.
            </p>
          </div>
          <div className="mt-8 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VENDOR_CATEGORIES.map((category) => {
              const Icon = CATEGORY_ICONS[category.value];
              return (
                <Link
                  key={category.value}
                  href={`/order?category=${category.value}`}
                  className="roadman-card group min-w-0 p-5 transition-transform hover:-translate-y-1"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-[color:var(--roadman-green-soft)] text-[color:var(--roadman-green)]">
                    <Icon size={21} />
                  </span>
                  <h3 className="mt-5 text-base font-extrabold tracking-[-0.025em]">{category.label}</h3>
                  <p className="mt-2 text-xs leading-6 text-[color:var(--text-muted)]">{category.description}</p>
                  <span className="mt-5 inline-flex items-center gap-2 text-[11px] font-black text-[color:var(--roadman-green)]">
                    Explore category <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="team-heading" className="mt-20 sm:mt-24">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="home-kicker">The people behind the platform</span>
              <h2 id="team-heading" className="mt-3 text-3xl font-extrabold tracking-[-0.045em] sm:text-4xl">
                Meet Team RoadMan.
              </h2>
            </div>
            <p className="max-w-sm text-xs leading-6 text-[color:var(--text-muted)]">
              Systems, business development, digital marketing and visual storytelling, brought together around local commerce.
            </p>
          </div>
          <ul className="mt-8 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            {TEAM.map((member) => (
              <li key={member.name} className="roadman-card flex min-w-0 items-center gap-4 p-5 sm:p-6">
                <span
                  aria-hidden="true"
                  className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#0c3328] text-sm font-black tracking-[0.08em] text-[#f3c969]"
                >
                  {member.initials}
                </span>
                <div className="min-w-0">
                  <h3 className="break-words text-base font-extrabold tracking-[-0.025em]">{member.name}</h3>
                  <p className="mt-1 text-xs font-semibold leading-5 text-[color:var(--text-muted)]">{member.role}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="participate-heading" className="mt-20 overflow-hidden rounded-[28px] border border-[color:var(--border-subtle)] bg-[color:var(--bg-soft)] p-6 sm:mt-24 sm:p-10">
          <div className="max-w-2xl">
            <span className="home-kicker">Take the next step</span>
            <h2 id="participate-heading" className="mt-3 text-3xl font-extrabold tracking-[-0.045em] sm:text-4xl">
              There is a place for you on this road.
            </h2>
            <p className="mt-4 text-sm leading-7 text-[color:var(--text-secondary)]">
              Shop from local vendors, grow your business or deliver nearby orders. Choose the path that fits what you want to do.
            </p>
          </div>
          <div className="mt-8 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
            {PATHWAYS.map((pathway) => {
              const Icon = pathway.icon;
              return (
                <article key={pathway.title} className="flex min-w-0 flex-col rounded-2xl border border-[color:var(--border-subtle)] bg-white p-5">
                  <Icon size={23} className="text-[color:var(--roadman-green)]" aria-hidden="true" />
                  <h3 className="mt-4 text-base font-extrabold">{pathway.title}</h3>
                  <p className="mt-2 text-xs leading-6 text-[color:var(--text-muted)]">{pathway.description}</p>
                  <Link href={pathway.href} className="mt-5 inline-flex items-center gap-2 text-[11px] font-black text-[color:var(--roadman-green)]">
                    {pathway.action} <ArrowRight size={13} />
                  </Link>
                </article>
              );
            })}
          </div>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[color:var(--border-subtle)] pt-6">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-[color:var(--text-secondary)]">
              <Truck size={16} className="text-[color:var(--roadman-green)]" /> Clear handoffs, from vendor to rider to customer.
            </span>
            <Link href="/blog" className="home-text-link">Explore the blog <ArrowRight size={14} /></Link>
          </div>
        </section>
      </section>
    </CustomerShell>
  );
}
