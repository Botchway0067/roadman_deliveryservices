"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Plus, Minus, Trash2, ShoppingBag, Lock } from "lucide-react";
import { useCart } from "@/lib/cart-context";
import { normalizeImageUrl } from "@/lib/marketplace";
import { useAuth } from "@/lib/auth-context";
import { AuthWall } from "./AuthWall";

export function CartDrawer() {
  const router = useRouter();
  const { items, isOpen, closeCart, removeItem, updateQuantity, subtotalPesewas, itemCount } = useCart();
  const { user } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);

  if (!isOpen || (user && user.role !== "customer")) return null;

  const onCheckout = () => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    closeCart();
    router.push("/checkout");
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={closeCart}
      />
      <aside className="fixed top-0 right-0 h-full w-full max-w-md bg-white z-50 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-5 border-b border-[color:var(--border-subtle)]">
          <div className="flex items-center gap-3">
            <ShoppingBag size={22} className="text-[color:var(--roadman-green)]" />
            <h2 className="text-lg font-extrabold">Your cart {itemCount > 0 && `(${itemCount})`}</h2>
          </div>
          <button
            onClick={closeCart}
            className="w-9 h-9 rounded-none flex items-center justify-center text-[color:var(--text-muted)] hover:bg-[color:var(--bg-soft)] transition"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="w-16 h-16 rounded-none bg-[color:var(--bg-soft)] flex items-center justify-center text-[color:var(--roadman-green)] mb-4">
                <ShoppingBag size={28} />
              </div>
              <p className="font-bold text-lg mb-1">Your cart is empty</p>
              <p className="text-sm text-[color:var(--text-muted)] mb-6">Add a product or service from the marketplace to get started.</p>
              <button
                type="button"
                onClick={() => { closeCart(); router.push("/order"); }}
                className="roadman-btn-primary px-6 py-3 text-sm"
              >
                Browse marketplace
              </button>
            </div>
          ) : (
            <ul className="flex flex-col gap-4">
              {items.map((item) => (
                <li
                  key={item.productId}
                  className="flex items-center gap-4 p-3 rounded-none border border-[color:var(--border-subtle)]"
                >
                  <div className="w-16 h-16 rounded-none overflow-hidden bg-[color:var(--bg-soft)] shrink-0">
                    {normalizeImageUrl(item.imageUrl) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={normalizeImageUrl(item.imageUrl)!} alt={item.name} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm truncate">{item.name}</p>
                    <p className="text-sm font-extrabold text-[color:var(--roadman-green)]">
                      GH₵{(item.pricePesewas / 100).toFixed(2)}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <button
                        onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                        className="w-7 h-7 rounded-none border border-[color:var(--border-subtle)] flex items-center justify-center hover:bg-[color:var(--bg-soft)]"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="text-sm font-bold w-6 text-center">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                        className="w-7 h-7 rounded-none border border-[color:var(--border-subtle)] flex items-center justify-center hover:bg-[color:var(--bg-soft)]"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                  <button
                    onClick={() => removeItem(item.productId)}
                    className="w-8 h-8 rounded-none flex items-center justify-center text-[color:var(--text-muted)] hover:bg-red-50 hover:text-red-500 transition"
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[color:var(--border-subtle)] px-6 py-5 space-y-3">
            <div className="flex justify-between text-sm text-[color:var(--text-secondary)]">
              <span>Subtotal</span>
              <span className="font-semibold">GH₵{(subtotalPesewas / 100).toFixed(2)}</span>
            </div>
            <p className="text-xs leading-5 text-[color:var(--text-muted)]">Delivery and service fees are calculated live for your destination and chosen mode at checkout.</p>
            <div className="flex justify-between text-base font-extrabold pt-2 border-t border-[color:var(--border-subtle)]">
              <span>Items subtotal</span>
              <span className="text-[color:var(--roadman-green)]">GH₵{(subtotalPesewas / 100).toFixed(2)}</span>
            </div>

            <button
              onClick={onCheckout}
              className="roadman-btn-primary w-full py-4 flex items-center justify-center gap-2 mt-2"
            >
              {user ? (
                "Checkout"
              ) : (
                <>
                  <Lock size={16} /> Sign in to checkout
                </>
              )}
            </button>

            {!user && (
              <p className="text-xs text-center text-[color:var(--text-muted)]">
                Your cart will be saved. Takes 20 seconds to sign up.
              </p>
            )}
          </div>
        )}
      </aside>

      <AuthWall open={authOpen} onClose={() => setAuthOpen(false)} intent="checkout" />
    </>
  );
}