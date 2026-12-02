import type { MarketplaceProduct, VendorCategory } from "@/lib/marketplace";

const API_BASE = (
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8000/api/v1"
).replace(/\/$/, "");

export async function getProducts({
  category,
  limit = 50,
  search,
}: {
  category?: VendorCategory;
  limit?: number;
  search?: string;
} = {}): Promise<MarketplaceProduct[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (category) params.set("vendor_category", category);
  if (search) params.set("q", search);

  try {
    const response = await fetch(`${API_BASE}/products?${params}`, {
      next: { revalidate: 60 },
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];
    return (await response.json()) as MarketplaceProduct[];
  } catch {
    return [];
  }
}

export async function getProduct(id: string): Promise<MarketplaceProduct | null> {
  try {
    const response = await fetch(`${API_BASE}/products/${encodeURIComponent(id)}`, {
      next: { revalidate: 60 },
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    return (await response.json()) as MarketplaceProduct;
  } catch {
    return null;
  }
}
