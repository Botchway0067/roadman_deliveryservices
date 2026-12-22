import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Bike, Clock3, PackageCheck, Pill, ShoppingBag, ShoppingBasket, Store, Truck, UtensilsCrossed, Wrench, type LucideIcon } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { FeaturedSection } from "@/components/FeaturedSection";
import { HomeActions } from "@/components/HomeActions";
import { Reveal } from "@/components/Reveal";
import { getProducts } from "@/lib/marketplace-server";
import { VENDOR_CATEGORIES, type VendorCategory } from "@/lib/marketplace";

const CATEGORY_ICONS: Record<VendorCategory, LucideIcon> = {
  food: UtensilsCrossed,
  pharmacy: Pill,
  local_store: ShoppingBasket,
  auto_care: Wrench,
};

const CATEGORY_ART: Record<VendorCategory, string> = {
  food: "/images/marketplace/food.webp",
  pharmacy: "/images/marketplace/pharmacy.webp",
  local_store: "/images/marketplace/local-store.webp",
  auto_care: "/images/marketplace/auto-care.webp",
};

const PORTALS = [
  {
    role: "customer",
    icon: ShoppingBag,
    title: "For customers",
    description: "Discover local products and services, order in a few taps and follow every handoff.",
    href: "/order",
    action: "Browse marketplace",
  },
  {
    role: "vendor",
    icon: Store,
    title: "For local vendors",
    description: "Build your catalog, accept orders and run your business from one focused workspace.",
    href: "/register?role=vendor",
    action: "Grow with RoadMan",
  },
  {
    role: "rider",
    icon: Bike,
    title: "For delivery riders",
    description: "Choose when to go online, find nearby jobs and track every delivery and earning.",
    href: "/register?role=rider",
    action: "Start delivering",
  },
] as const;

export default async function HomePage() {
  const featured = await getProducts({ limit: 4 });

  return (
    <CustomerShell>
      <section className="home-hero">
        <div className="home-hero-copy">
          <span className="home-kicker"><Truck size={14} /> Accra&apos;s local delivery, reimagined</span>
          <h1>Local finds.<br /><span>Delivered fresh.</span></h1>
          <p>From your morning meal to your next repair, discover the people and businesses that keep Accra moving — tracked live from checkout to your door.</p>
          <HomeActions />
          <div className="home-hero-notes">
            <span><Clock3 size={15} /> Live order tracking</span>
            <span><ShoppingBag size={15} /> Cash on delivery</span>
            <span><BadgeCheck size={15} /> Trusted local vendors</span>
          </div>
        </div>
        <div className="home-hero-visual">
          <img src="/images/marketplace/hero-rider.webp" alt="Delivery rider with a thermal backpack and a bag of local groceries in an Accra neighborhood" fetchPriority="high" width={1200} height={900} />
          <div className="hero-float-card hero-float-one">
            <span className="hero-float-icon"><Bike size={18} /></span>
            <span><strong>Rider on the way</strong><small>Live GPS · ETA updates</small></span>
          </div>
          <div className="hero-float-card hero-float-two">
            <span className="hero-float-icon"><BadgeCheck size={18} /></span>
            <span><strong>Secure handoff</strong><small>Delivery PIN on arrival</small></span>
          </div>
        </div>
      </section>

      <section className="marketplace-section">
        <Reveal className="section-heading">
          <div>
            <span className="home-kicker">More than food</span>
            <h2>What keeps your day moving?</h2>
            <p>One marketplace for the things you need close to home.</p>
          </div>
          <Link href="/order" className="home-text-link">View everything <ArrowRight size={15} /></Link>
        </Reveal>
        <div className="marketplace-category-grid">
          {VENDOR_CATEGORIES.map((category, index) => {
            const Icon = CATEGORY_ICONS[category.value];
            return (
              <Reveal key={category.value} delay={index * 70}>
                <Link href={`/order?category=${category.value}`} className="marketplace-category-card">
                  <span className="category-card-art">
                    <Image
                      src={CATEGORY_ART[category.value]}
                      alt=""
                      fill
                      sizes="(max-width: 680px) 50vw, 25vw"
                      className="category-card-image"
                      loading="lazy"
                    />
                  </span>
                  <span className="marketplace-category-icon"><Icon size={20} /></span>
                  <strong>{category.label}</strong>
                  <small>{category.description}</small>
                  <span className="marketplace-category-cta">Browse <ArrowRight size={14} /></span>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      <FeaturedSection initialProducts={featured} />

      <section className="how-it-works">
        <Reveal className="section-heading">
          <div>
            <span className="home-kicker">Simple by design</span>
            <h2>From your cart to your door.</h2>
            <p>No mystery handoffs. Just a clear path from local vendor to you.</p>
          </div>
        </Reveal>
        <div className="how-it-works-grid">
          {[
            { number: "01", icon: ShoppingBag, title: "Choose locally", text: "Browse four everyday categories and add from a single local vendor." },
            { number: "02", icon: PackageCheck, title: "We coordinate", text: "Your vendor prepares the order while RoadMan keeps status updates moving." },
            { number: "03", icon: Truck, title: "Receive with clarity", text: "Follow the delivery and pay with cash on delivery when your order arrives." },
          ].map((step, index) => {
            const Icon = step.icon;
            return (
              <Reveal key={step.number} delay={index * 80}>
                <article className="how-step-card">
                  <div className="how-step-top"><span>{step.number}</span><Icon size={23} /></div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      <section className="portal-section">
        <Reveal className="section-heading">
          <div>
            <span className="home-kicker">Built for every side of the delivery</span>
            <h2>A marketplace that works for everyone.</h2>
            <p>Shop locally, grow your business or deliver on your own schedule.</p>
          </div>
        </Reveal>
        <div className="portal-grid">
          {PORTALS.map((portal, index) => {
            const Icon = portal.icon;
            return (
              <Reveal key={portal.role} delay={index * 80}>
                <article className="portal-card" data-role={portal.role}>
                  <span className="portal-icon"><Icon size={23} /></span>
                  <h3>{portal.title}</h3>
                  <p>{portal.description}</p>
                  <Link href={portal.href}>{portal.action} <ArrowRight size={14} /></Link>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      <Reveal className="home-principles">
        <div><span>01</span><h3>Order without noise</h3><p>A focused storefront for local products, services, your cart and checkout.</p></div>
        <div><span>02</span><h3>Tools that fit your work</h3><p>Distinct workspaces for local vendors, riders and the people who run RoadMan.</p></div>
        <div><span>03</span><h3>See every handoff</h3><p>Order status moves from the vendor to the rider to your door.</p></div>
      </Reveal>
    </CustomerShell>
  );
}
