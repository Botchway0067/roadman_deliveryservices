"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { getRoleHome, ROLE_LABEL } from "@/lib/roles";

const categoryLinks = [
  { href: "/order?category=food", label: "Food & drinks" },
  { href: "/order?category=pharmacy", label: "Pharmacy" },
  { href: "/order?category=local_store", label: "Local store" },
  { href: "/order?category=auto_care", label: "Auto care" },
];

export function MobileMenu() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="mobile-menu-trigger"
        aria-label={open ? "Close navigation" : "Open navigation"}
        aria-expanded={open}
        aria-controls="mobile-navigation"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={21} /> : <Menu size={21} />}
      </button>
      {open && (
        <nav id="mobile-navigation" className="mobile-navigation" aria-label="Mobile customer navigation">
          <Link href="/order" onClick={() => setOpen(false)}>Marketplace</Link>
          <Link href="/blog" onClick={() => setOpen(false)}>Blog</Link>
          <Link href="/about" onClick={() => setOpen(false)}>About</Link>
          {categoryLinks.map((link) => <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>{link.label}</Link>)}
          {user?.role === "customer" && <Link href="/orders" onClick={() => setOpen(false)}>My orders</Link>}
          {(user?.role === "vendor" || user?.role === "rider") && (
            <Link href={getRoleHome(user.role)} onClick={() => setOpen(false)}>{ROLE_LABEL[user.role]} workspace <ArrowUpRight size={14} /></Link>
          )}
          <Link href="/register?role=vendor" onClick={() => setOpen(false)}>Become a vendor</Link>
          <Link href="/register?role=rider" onClick={() => setOpen(false)}>Become a rider</Link>
          <Link href={user ? "/account" : "/login"} onClick={() => setOpen(false)}>{user ? "My account" : "Log in"}</Link>
        </nav>
      )}
    </>
  );
}
