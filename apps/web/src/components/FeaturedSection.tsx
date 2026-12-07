"use client";

import Link from "next/link";
import { ArrowRight, Plus, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { productImageUrl, productPath, vendorCategoryLabel, type MarketplaceProduct } from "@/lib/marketplace";

export function FeaturedSection({ initialProducts }: { initialProducts: MarketplaceProduct[] }) {
  const { addItem } = useCart();

  return (
    <section className="featured-section">
      <div className="section-heading">
        <div>
          <span className="home-kicker">From local vendors</span>
          <h2>Fresh from the marketplace</h2>
          <p>Real products and service listings from people building business in Accra.</p>
        </div>
        <Link href="/order" className="home-text-link">Explore marketplace <ArrowRight size={15} /></Link>
      </div>

      {initialProducts.length === 0 ? (
        <div className="panel empty-state"><ShoppingBag size={28} /><h3>The marketplace is getting ready</h3><p>Listings will appear here as vendors add them.</p></div>
      ) : (
        <div className="product-grid">
          {initialProducts.map((product) => {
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
                  <button
                    type="button"
                    className="add-button"
                    disabled={!product.is_available}
                    aria-label={`Add ${product.name} to cart`}
                    onClick={() => addItem({ productId: product.id, vendorId: product.vendor_id, vendorName: product.vendor_name, vendorCategory: product.vendor_category, name: product.name, pricePesewas: product.price_pesewas, imageUrl: image })}
                  >
                    <Plus size={14} /> {product.is_available ? "Add" : "Unavailable"}
                  </button>
                </div>
              </div>
            </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
