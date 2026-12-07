import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BadgeCheck, Clock3, MapPin, ShieldCheck, Store, Truck } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { ProductPurchasePanel } from "@/components/ProductPurchasePanel";
import { getProduct } from "@/lib/marketplace-server";
import { productImageUrl, vendorCategoryLabel } from "@/lib/marketplace";
import { breadcrumbJsonLd, productJsonLd, productMetadata, serializeJsonLd } from "@/lib/seo";

type ProductPageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) return { title: "Listing not found", robots: { index: false, follow: false } };
  return productMetadata(product);
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();

  return (
    <CustomerShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd(product)) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd(product)) }} />
      <section className="product-detail-page">
        <nav aria-label="Breadcrumb" className="product-breadcrumb">
          <Link href="/order"><ArrowLeft size={14} /> Marketplace</Link>
          <span>/</span>
          <Link href={`/order?category=${product.vendor_category}`}>{vendorCategoryLabel(product.vendor_category)}</Link>
          <span>/</span>
          <span aria-current="page">{product.name}</span>
        </nav>

        <article className="product-detail">
          <div className="product-detail-image">
            {productImageUrl(product) ? (
              <img src={productImageUrl(product)!} alt={product.name} fetchPriority="high" />
            ) : (
              <span className="product-image-placeholder product-image-placeholder-lg">{vendorCategoryLabel(product.vendor_category)}</span>
            )}
            <span className="product-category-badge">{vendorCategoryLabel(product.vendor_category)}</span>
          </div>
          <div className="product-detail-copy">
            <span className="home-kicker"><Store size={13} /> {product.vendor_name}</span>
            <h1>{product.name}</h1>
            <p>{product.description ?? `Available from ${product.vendor_name} on RoadMan Delivery in Accra.`}</p>
            <div className="product-detail-price">GH₵{(product.price_pesewas / 100).toFixed(2)}</div>
            <div className="product-availability"><span />{product.is_available ? "Available to order" : "Currently unavailable"}</div>
            <ProductPurchasePanel product={product} />
            <div className="product-assurances">
              <div><ShieldCheck size={17} /><span><strong>Active vendor</strong><small>Listings come from verified active businesses</small></span></div>
              <div><Truck size={17} /><span><strong>Tracked delivery</strong><small>Follow every status update in your orders</small></span></div>
              <div><Clock3 size={17} /><span><strong>Cash on delivery</strong><small>Pay when your order arrives</small></span></div>
            </div>
          </div>
        </article>

        <section className="product-local-note">
          <BadgeCheck size={25} />
          <div><h2>Keep it local. Keep it clear.</h2><p>Every RoadMan order supports an Accra business and follows a visible path from vendor to rider to you.</p></div>
          <Link href="/order" className="home-text-link"><MapPin size={14} /> Explore nearby listings</Link>
        </section>
      </section>
    </CustomerShell>
  );
}
