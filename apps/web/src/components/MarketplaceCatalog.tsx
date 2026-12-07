"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Plus, Search, ShoppingBag, X } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { api } from "@/lib/api";
import { useCart } from "@/lib/cart-context";
import { isVendorCategory, productImageUrl, productPath, VENDOR_CATEGORIES, vendorCategoryLabel, type MarketplaceProduct, type VendorCategory } from "@/lib/marketplace";

type CategoryFilter = VendorCategory | "all";

export default function MarketplaceCatalog({ initialProducts, initialCategory }: { initialProducts: MarketplaceProduct[]; initialCategory: CategoryFilter }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const { addItem } = useCart();
  const categoryParam = searchParams.get("category");
  const category: CategoryFilter = isVendorCategory(categoryParam) ? categoryParam : initialCategory;

  const { data, isFetching, isError } = useQuery({
    queryKey: ["products", category],
    queryFn: async () => {
      const { data } = await api.get<MarketplaceProduct[]>("/products", {
        params: { limit: 200, vendor_category: category === "all" ? undefined : category },
      });
      return data;
    },
    initialData: category === initialCategory ? initialProducts : undefined,
  });

  const products = useMemo(() => (data ?? []).filter((product) => {
    const query = search.trim().toLowerCase();
    return !query || [product.name, product.description, product.category, product.vendor_name, vendorCategoryLabel(product.vendor_category)].some((value) => value?.toLowerCase().includes(query));
  }), [data, search]);

  const updateParams = (next: { category?: CategoryFilter; q?: string }) => {
    const params = new URLSearchParams(searchParams.toString());
    if (!next.category || next.category === "all") params.delete("category");
    else params.set("category", next.category);
    if (next.q?.trim()) params.set("q", next.q.trim());
    else params.delete("q");
    const query = params.toString();
    router.replace(query ? `/order?${query}` : "/order", { scroll: false });
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    updateParams({ category, q: search });
  };

  return (
    <CustomerShell>
      <section className="catalog-page">
        <Link href="/" className="home-text-link mb-6"><ArrowLeft size={14} /> Back home</Link>
        <div className="catalog-heading">
          <div>
            <span className="home-kicker">RoadMan marketplace · Accra, Ghana</span>
            <h1>What do you need today?</h1>
            <p>Food, health essentials, everyday goods and trusted auto care—from local vendors, in one place.</p>
          </div>
          <form className="catalog-search" role="search" onSubmit={submitSearch}>
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search the marketplace" aria-label="Search products and services" />
            {search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(""); updateParams({ category, q: "" }); }}><X size={15} /></button>}
            <button type="submit" className="catalog-search-submit" aria-label="Submit search"><ArrowRight size={16} /></button>
          </form>
        </div>

        <div className="catalog-toolbar">
          <div className="category-list" role="group" aria-label="Filter marketplace by category">
            <button type="button" className={`category-chip${category === "all" ? " active" : ""}`} aria-pressed={category === "all"} onClick={() => updateParams({ category: "all", q: search })}>All categories</button>
            {VENDOR_CATEGORIES.map((item) => (
              <button key={item.value} type="button" className={`category-chip${category === item.value ? " active" : ""}`} aria-pressed={category === item.value} onClick={() => updateParams({ category: item.value, q: search })}>{item.label}</button>
            ))}
          </div>
          <span className="catalog-count" aria-live="polite">{isFetching ? "Updating…" : `${products.length} ${products.length === 1 ? "listing" : "listings"}`}</span>
        </div>

        {isError ? (
          <div className="panel empty-state"><ShoppingBag size={28} /><h3>We couldn&apos;t load the marketplace</h3><p>Please refresh the page and try again.</p></div>
        ) : products.length === 0 && (data ?? []).length === 0 && !search.trim() && category === "all" ? (
          <div className="panel empty-state"><ShoppingBag size={28} /><h3>The marketplace is getting ready</h3><p>Listings appear here as approved vendors publish their items.</p></div>
        ) : products.length === 0 ? (
          <div className="panel empty-state"><Search size={28} /><h3>No matching listings</h3><p>Try another search or category.</p><button type="button" className="roadman-btn-primary px-6 py-3 text-xs mt-6" onClick={() => { setSearch(""); updateParams({ category: "all", q: "" }); }}>Show everything</button></div>
        ) : (
          <div className="product-grid">
            {products.map((product) => {
              const image = productImageUrl(product);
              return (
              <article key={product.id} className="product-card">
                <Link href={productPath(product)} className="product-image">
                  {image ? (
                    <img src={image} alt={product.name} loading="lazy" />
                  ) : (
                    <span className="product-image-placeholder">{vendorCategoryLabel(product.vendor_category)}</span>
                  )}
                  <span className="product-category-badge">{vendorCategoryLabel(product.vendor_category)}</span>
                </Link>
                <div className="product-card-body">
                  <Link href={productPath(product)}><h3>{product.name}</h3></Link>
                  <p>{product.vendor_name} · {product.category ?? vendorCategoryLabel(product.vendor_category)}</p>
                  <div className="product-card-footer">
                    <span className="product-price">GH₵{(product.price_pesewas / 100).toFixed(2)}</span>
                    <button type="button" className="add-button" disabled={!product.is_available} aria-label={`Add ${product.name} to cart`} onClick={() => addItem({ productId: product.id, vendorId: product.vendor_id, vendorName: product.vendor_name, vendorCategory: product.vendor_category, name: product.name, pricePesewas: product.price_pesewas, imageUrl: image })}><Plus size={14} />{product.is_available ? "Add to cart" : "Unavailable"}</button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}
      </section>
    </CustomerShell>
  );
}
