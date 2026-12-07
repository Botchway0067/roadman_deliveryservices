export const VENDOR_CATEGORIES = [
  {
    value: "food",
    label: "Food & drinks",
    shortLabel: "Food",
    description: "Meals, drinks and local treats",
    imageAlt: "Illustration of food and drinks available on RoadMan",
  },
  {
    value: "pharmacy",
    label: "Pharmacy",
    shortLabel: "Pharmacy",
    description: "Health, wellness and essentials",
    imageAlt: "Pharmacist checking medicine on shelves in a pharmacy",
  },
  {
    value: "local_store",
    label: "Local store",
    shortLabel: "Local store",
    description: "Everyday goods and local finds",
    imageAlt: "Shopkeeper standing among everyday goods in a local grocery store",
  },
  {
    value: "auto_care",
    label: "Auto care",
    shortLabel: "Auto care",
    description: "Repairs, maintenance and vehicle care",
    imageAlt: "Mechanic working on an engine in an auto repair shop",
  },
] as const;

export type VendorCategory = (typeof VENDOR_CATEGORIES)[number]["value"];

const DRIVE_PATTERNS = [
  /^https?:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})\//,
  /^https?:\/\/drive\.google\.com\/open\?id=([A-Za-z0-9_-]{10,})(?:&|$)/,
  /^https?:\/\/drive\.google\.com\/uc\?(?:[^#]*&)?id=([A-Za-z0-9_-]{10,})(?:&|$)/,
];

export function normalizeImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  for (const pattern of DRIVE_PATTERNS) {
    const match = value.match(pattern);
    if (match) return `https://lh3.googleusercontent.com/d/${match[1]}`;
  }
  return value;
}

export type MarketplaceProduct = {
  id: string;
  slug: string;
  vendor_id: string;
  vendor_name: string;
  vendor_category: VendorCategory;
  name: string;
  description: string | null;
  price_pesewas: number;
  image_url: string | null;
  category: string | null;
  is_available: boolean;
};

export function isVendorCategory(value: unknown): value is VendorCategory {
  return VENDOR_CATEGORIES.some((category) => category.value === value);
}

export function vendorCategoryLabel(value: string | null | undefined): string {
  return VENDOR_CATEGORIES.find((category) => category.value === value)?.label ?? "Local business";
}

export function productImageUrl(product: MarketplaceProduct): string | null {
  return normalizeImageUrl(product.image_url);
}

export function productPath(product: Pick<MarketplaceProduct, "id">): string {
  return `/products/${product.id}`;
}
