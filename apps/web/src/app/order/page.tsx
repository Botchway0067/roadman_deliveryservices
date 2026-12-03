import { Suspense } from "react";
import type { Metadata } from "next";
import MarketplaceCatalog from "@/components/MarketplaceCatalog";
import { WorkspaceLoading } from "@/components/WorkspaceUi";
import { getProducts } from "@/lib/marketplace-server";
import { isVendorCategory, type VendorCategory } from "@/lib/marketplace";
import {
  breadcrumbListJsonLd,
  categoryTitle,
  itemListJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

type CatalogSearchParams = { category?: string; q?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<CatalogSearchParams> }): Promise<Metadata> {
  const { category, q } = await searchParams;
  const selectedCategory = isVendorCategory(category) ? category : null;
  const title = categoryTitle(selectedCategory);
  const description = selectedCategory
    ? `Browse ${title.toLowerCase()} from active local vendors on RoadMan Delivery in Accra.`
    : "Browse food, pharmacy essentials, local store goods and auto care services from active local vendors in Accra with RoadMan Delivery.";
  const query = q?.trim();
  const path = query ? `/order?q=${encodeURIComponent(query)}` : selectedCategory ? `/order?category=${selectedCategory}` : "/order";

  return pageMetadata({
    title: query ? `${query} — Marketplace search` : `${title} in Accra`,
    description,
    path,
    noindex: Boolean(query),
  });
}

export default async function OrderPage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  const { category, q } = await searchParams;
  const selectedCategory: VendorCategory | "all" = isVendorCategory(category) ? category : "all";
  const products = await getProducts({
    category: selectedCategory === "all" ? undefined : selectedCategory,
    limit: 200,
    search: q?.trim(),
  });

  const listName = selectedCategory === "all" ? "RoadMan marketplace" : categoryTitle(selectedCategory);
  const listPath = selectedCategory === "all" ? "/order" : `/order?category=${selectedCategory}`;
  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Marketplace", path: "/order" },
    ...(selectedCategory === "all" ? [] : [{ name: listName, path: listPath }]),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(itemListJsonLd(products, { name: listName, path: listPath })),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbListJsonLd(breadcrumbs)) }}
      />
      <Suspense fallback={<section className="catalog-page"><div className="panel"><WorkspaceLoading /></div></section>}>
        <MarketplaceCatalog initialProducts={products} initialCategory={selectedCategory} />
      </Suspense>
    </>
  );
}
