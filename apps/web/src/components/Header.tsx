"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, LogOut, ShoppingBag, User } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { useAuth } from "@/lib/auth-context";
import { useCart } from "@/lib/cart-context";
import { getRoleHome, ROLE_LABEL } from "@/lib/roles";
import { MobileMenu } from "@/components/MobileMenu";
import { ThemeToggle } from "@/components/ThemeToggle";

export function Header() {
  const { user, logout } = useAuth();
  const { itemCount, openCart } = useCart();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const isCustomer = !user || user.role === "customer";
  const isBlog = pathname === "/blog" || pathname.startsWith("/blog/");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`customer-header${scrolled ? " is-scrolled" : ""}`}>
      <div className="customer-header-inner">
        <Link href="/" prefetch={false} className="customer-brand" aria-label="RoadMan Delivery home">
          <span className="customer-brand-mark"><BrandMark /></span>
          <span><strong>RoadMan</strong><small>Delivery</small></span>
        </Link>

        <nav className="customer-nav" aria-label="Customer navigation">
          <Link href="/order" className={pathname === "/order" ? "active" : ""} aria-current={pathname === "/order" ? "page" : undefined}>Marketplace</Link>
          <Link href="/blog" className={isBlog ? "active" : ""} aria-current={isBlog ? "page" : undefined}>Blog</Link>
          <Link href="/about" className={pathname === "/about" ? "active" : ""} aria-current={pathname === "/about" ? "page" : undefined}>About</Link>
          {user?.role === "customer" && <Link href="/orders" className={pathname === "/orders" ? "active" : ""}>My orders</Link>}
          {(user?.role === "vendor" || user?.role === "rider") && (
            <Link href={getRoleHome(user.role)} className="workspace-link">
              {ROLE_LABEL[user.role]} workspace <ArrowUpRight size={15} />
            </Link>
          )}
        </nav>

        <div className="customer-header-actions">
          <ThemeToggle />
          {isCustomer && (
            <button type="button" onClick={openCart} className="cart-trigger" aria-label={`Open cart with ${itemCount} ${itemCount === 1 ? "item" : "items"}`}>
              <ShoppingBag size={19} />
              <span className="cart-label">Cart</span>
              {itemCount > 0 && <b>{itemCount}</b>}
            </button>
          )}
          {user ? (
            <>
              {user.role === "customer" && (
                <Link href="/account" className="account-trigger" aria-label="Account"><User size={19} /></Link>
              )}
              <button type="button" className="logout-trigger" onClick={logout} aria-label="Log out"><LogOut size={18} /></button>
            </>
          ) : (
            <>
              <Link href="/login" className="login-link">Log in</Link>
              <Link href="/register" className="customer-primary-button">Get started</Link>
            </>
          )}
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
