"use client";

import { useState } from "react";
import { Check, Minus, Plus, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { normalizeImageUrl, type MarketplaceProduct } from "@/lib/marketplace";

export function ProductPurchasePanel({ product }: { product: MarketplaceProduct }) {
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const { addItem, openCart } = useCart();

  const handleAdd = () => {
    addItem({
      productId: product.id,
      vendorId: product.vendor_id,
      vendorName: product.vendor_name,
      vendorCategory: product.vendor_category,
      name: product.name,
      pricePesewas: product.price_pesewas,
      imageUrl: normalizeImageUrl(product.image_url),
    }, quantity);
    setAdded(true);
  };

  return (
    <div className="product-purchase-panel">
      <div className="product-quantity-row">
        <span>Quantity</span>
        <div>
          <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Decrease quantity"><Minus size={15} /></button>
          <b aria-live="polite">{quantity}</b>
          <button type="button" onClick={() => setQuantity((value) => Math.min(20, value + 1))} aria-label="Increase quantity"><Plus size={15} /></button>
        </div>
      </div>
      <button type="button" className="roadman-btn-primary product-add-button" disabled={!product.is_available} onClick={handleAdd}>
        {added ? <Check size={18} /> : <ShoppingBag size={18} />}
        {!product.is_available ? "Currently unavailable" : added ? "Added to cart" : "Add to cart"}
      </button>
      {added && <button type="button" className="product-view-cart" onClick={openCart}>View cart and checkout <ArrowIcon /></button>}
      <p className="product-delivery-note">Cash on delivery · Choose a vendor or broadcast at checkout</p>
    </div>
  );
}

function ArrowIcon() {
  return <span aria-hidden="true">→</span>;
}
