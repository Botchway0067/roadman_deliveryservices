import type { Metadata } from "next";
import type { BlogArticle } from "@/lib/blog";
import { blogArticlePath } from "@/lib/blog";
import type { MarketplaceProduct, VendorCategory } from "@/lib/marketplace";
import { productPath } from "@/lib/marketplace";

export const SITE_NAME = "RoadMan Delivery";
export const SITE_DESCRIPTION =
  "Order food, pharmacy essentials, local goods and auto care services from trusted local vendors in Accra with RoadMan Delivery.";

function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const vercelHost =
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  return process.env.NODE_ENV === "production"
    ? "https://roadmandelivery.vercel.app"
    : "http://localhost:3000";
}

export const SITE_URL = resolveSiteUrl();

export const SITE_KEYWORDS = [
  "RoadMan Delivery",
  "delivery in Accra",
  "food delivery Accra",
  "pharmacy delivery Ghana",
  "local store delivery",
  "auto care services Accra",
  "cash on delivery",
  "local marketplace Ghana",
];

export function absoluteUrl(path = "/"): string {
  return new URL(path, SITE_URL).toString();
}

export function withBrand(title: string): string {
  return title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
}

function siteVerification(): Metadata["verification"] | undefined {
  const google = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim();
  if (!google && !bing) return undefined;
  return {
    ...(google ? { google } : {}),
    ...(bing ? { other: { "msvalidate.01": bing } } : {}),
  };
}

export function pageMetadata({
  title,
  description,
  path = "/",
  image = "/opengraph-image",
  keywords,
  noindex = false,
}: {
  title: string;
  description?: string;
  path?: string;
  image?: string;
  keywords?: string[];
  noindex?: boolean;
}): Metadata {
  const metadataBase = new URL(SITE_URL);
  const resolvedImage = image.startsWith("http") ? image : absoluteUrl(image);
  const brandedTitle = withBrand(title);
  const resolvedDescription = description ?? SITE_DESCRIPTION;
  const blocked = noindex || process.env.VERCEL_ENV === "preview";

  return {
    metadataBase,
    title: brandedTitle,
    description: resolvedDescription,
    keywords: [...(keywords ?? []), ...SITE_KEYWORDS],
    alternates: {
      canonical: absoluteUrl(path),
      languages: { "en-GH": absoluteUrl(path) },
    },
    icons: {
      icon: [{ url: "/icon-192.png", type: "image/png" }],
      apple: [{ url: "/apple-touch-icon.png", type: "image/png" }],
    },
    verification: siteVerification(),
    robots: blocked
      ? { index: false, follow: false, noarchive: true, nosnippet: true }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: brandedTitle,
      description: resolvedDescription,
      url: absoluteUrl(path),
      images: [{ url: resolvedImage, width: 1200, height: 630, alt: brandedTitle }],
      locale: "en_GH",
    },
    twitter: {
      card: "summary_large_image",
      title: brandedTitle,
      description: resolvedDescription,
      images: [resolvedImage],
    },
  };
}

export function productMetadata(product: MarketplaceProduct): Metadata {
  const title = `${product.name} from ${product.vendor_name}`;
  const description =
    product.description?.trim() ||
    `Order ${product.name} from ${product.vendor_name} on RoadMan Delivery in Accra.`;
  const image = product.image_url?.startsWith("http")
    ? product.image_url
    : absoluteUrl(product.image_url || "/images/marketplace/food.webp");

  return pageMetadata({
    title,
    description,
    path: productPath(product),
    image,
    keywords: [product.name, product.category ?? "", product.vendor_name].filter(Boolean),
  });
}

export function categoryTitle(category: VendorCategory | null): string {
  const labels: Record<VendorCategory, string> = {
    food: "Food & drinks",
    pharmacy: "Pharmacy essentials",
    local_store: "Local store goods",
    auto_care: "Auto care services",
  };
  return category ? labels[category] : "Local marketplace";
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: absoluteUrl("/icon-512.png") },
    description: SITE_DESCRIPTION,
    areaServed: { "@type": "City", name: "Accra" },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: "support@roadman.gh",
      availableLanguage: ["en"],
    },
    knowsAbout: ["Local delivery", "Food delivery", "Pharmacy delivery", "Auto care services"],
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    url: SITE_URL,
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage: "en-GH",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${absoluteUrl("/order")}?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function productJsonLd(product: MarketplaceProduct) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description:
      product.description?.trim() || `${product.name} from ${product.vendor_name} on RoadMan.`,
    image:
      product.image_url && product.image_url.startsWith("http")
        ? product.image_url
        : absoluteUrl(product.image_url || "/images/marketplace/food.webp"),
    sku: product.id,
    url: absoluteUrl(productPath(product)),
    brand: { "@type": "Brand", name: product.vendor_name },
    category: product.category || product.vendor_category,
    offers: {
      "@type": "Offer",
      priceCurrency: "GHS",
      price: (product.price_pesewas / 100).toFixed(2),
      itemCondition: "https://schema.org/NewCondition",
      availability: product.is_available
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: absoluteUrl(productPath(product)),
      seller: { "@type": "Organization", name: product.vendor_name },
    },
  };
}

export function breadcrumbListJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function breadcrumbJsonLd(product: MarketplaceProduct) {
  return breadcrumbListJsonLd([
    { name: "Home", path: "/" },
    { name: "Marketplace", path: "/order" },
    { name: product.name, path: productPath(product) },
  ]);
}

export function itemListJsonLd(
  products: MarketplaceProduct[],
  { name, path }: { name: string; path: string },
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url: absoluteUrl(path),
    numberOfItems: products.length,
    itemListElement: products.slice(0, 30).map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: product.name,
      url: absoluteUrl(productPath(product)),
    })),
  };
}

export function articleJsonLd(article: BlogArticle) {
  const url = absoluteUrl(blogArticlePath(article.slug));
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.excerpt,
    datePublished: article.publishedAt,
    dateModified: article.publishedAt,
    articleSection: article.topic,
    inLanguage: "en-GH",
    author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      logo: { "@type": "ImageObject", url: absoluteUrl("/icon-512.png") },
    },
    image: [absoluteUrl("/opengraph-image")],
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url,
  };
}

export function faqJsonLd(faqs: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}
