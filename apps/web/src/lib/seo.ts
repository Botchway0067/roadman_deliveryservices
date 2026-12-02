import type { Metadata } from "next";
import type { MarketplaceProduct, VendorCategory } from "@/lib/marketplace";

export const SITE_NAME = "RoadMan Delivery";
export const SITE_DESCRIPTION =
  "Order food, pharmacy essentials, local goods and auto care services from trusted local vendors in Accra with RoadMan Delivery.";
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "http://localhost:3000"
);

export function absoluteUrl(path = "/"): string {
  return new URL(path, SITE_URL).toString();
}

export function pageMetadata({
  title,
  description,
  path = "/",
  image = "/opengraph-image",
  noindex = false,
}: {
  title: string;
  description?: string;
  path?: string;
  image?: string;
  noindex?: boolean;
}): Metadata {
  const metadataBase = new URL(SITE_URL);
  const resolvedImage = image.startsWith("http") ? image : absoluteUrl(image);

  return {
    metadataBase,
    title,
    description: description ?? SITE_DESCRIPTION,
    alternates: { canonical: absoluteUrl(path) },
    icons: {
      icon: [{ url: "/icon-192.png", type: "image/png" }],
      apple: [{ url: "/apple-touch-icon.png", type: "image/png" }],
    },
    robots: noindex
      ? { index: false, follow: false, noarchive: true, nosnippet: true }
      : undefined,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description: description ?? SITE_DESCRIPTION,
      url: absoluteUrl(path),
      images: [{ url: resolvedImage, width: 1200, height: 630, alt: SITE_NAME }],
      locale: "en_GH",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: description ?? SITE_DESCRIPTION,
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
    : absoluteUrl(product.image_url || "/images/marketplace/food.svg");

  return pageMetadata({
    title,
    description,
    path: `/products/${product.id}`,
    image,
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

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: absoluteUrl("/icon.png"),
    description: SITE_DESCRIPTION,
    areaServed: { "@type": "City", name: "Accra" },
    knowsAbout: ["Local delivery", "Food delivery", "Pharmacy delivery", "Auto care services"],
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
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
        : absoluteUrl(product.image_url || "/images/marketplace/food.svg"),
    sku: product.id,
    brand: { "@type": "Brand", name: product.vendor_name },
    category: product.category || product.vendor_category,
    offers: {
      "@type": "Offer",
      priceCurrency: "GHS",
      price: (product.price_pesewas / 100).toFixed(2),
      availability: product.is_available
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: absoluteUrl(`/products/${product.id}`),
      seller: { "@type": "Organization", name: product.vendor_name },
    },
  };
}

export function breadcrumbJsonLd(product: MarketplaceProduct) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Marketplace", item: absoluteUrl("/order") },
      { "@type": "ListItem", position: 3, name: product.name, item: absoluteUrl(`/products/${product.id}`) },
    ],
  };
}
