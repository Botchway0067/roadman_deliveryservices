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

export const CATEGORY_IMAGES: Record<VendorCategory, string> = {
  food: "/images/marketplace/food.svg",
  pharmacy: "/images/categories/pharmacy.jpg",
  local_store: "/images/categories/local-store.jpg",
  auto_care: "/images/categories/auto-care.jpg",
};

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

export function productImageUrl(product: MarketplaceProduct): string {
  return product.image_url ?? CATEGORY_IMAGES[product.vendor_category];
}

export function productPath(product: Pick<MarketplaceProduct, "id">): string {
  return `/products/${product.id}`;
}
