"use client";

import Link from "next/link";
import { ArrowRight, Star, Store } from "lucide-react";

// Placeholder data — will be fetched from /vendors once that endpoint ships
const RESTAURANTS = [
  {
    id: "1",
    name: "Pizza Fusion",
    image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=136&h=136&fit=crop",
    rating: 4.8,
    cuisine: "Italian · $$",
    eta: "20–30'",
  },
  {
    id: "2",
    name: "Sushi Zen",
    image: "https://images.unsplash.com/photo-1579584425555-c3ce17fd4351?w=136&h=136&fit=crop",
    rating: 4.9,
    cuisine: "Japanese · $$$",
    eta: "15–25'",
  },
  {
    id: "3",
    name: "Smash & Co.",
    image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=136&h=136&fit=crop",
    rating: 4.7,
    cuisine: "Burgers · $$",
    eta: "10–20'",
  },
  {
    id: "4",
    name: "Green & Grain",
    image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=136&h=136&fit=crop",
    rating: 4.6,
    cuisine: "Vegan · $$",
    eta: "20–30'",
  },
];

export function RestaurantsSection() {
  return (
    <section className="max-w-[1380px] mx-auto px-8 py-8">
      <div className="flex items-baseline justify-between mb-5">
        <h3 className="text-[1.4rem] font-extrabold tracking-[-0.02em] flex items-center gap-2">
          <Store size={22} strokeWidth={2} className="text-[color:var(--roadman-green)]" />
          Near you · fast delivery
        </h3>
        <Link
          href="/restaurants"
          className="text-sm font-bold text-[color:var(--roadman-green)] hover:text-[color:var(--roadman-green-dark)] inline-flex items-center gap-1"
        >
          View all <ArrowRight size={14} />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {RESTAURANTS.map((r) => (
          <Link
            key={r.id}
            href={`/restaurants/${r.id}`}
            className="flex items-center gap-5 bg-[color:var(--bg-card)] rounded-[22px] border-[1.5px] border-[color:var(--border-subtle)] px-5 py-4 hover:-translate-y-0.5 hover:border-[color:var(--border-glow)] hover:shadow-[0_12px_28px_-12px_rgba(108,60,224,0.2)] transition-all"
          >
            <div className="w-[68px] h-[68px] rounded-[20px] overflow-hidden border border-[color:var(--border-subtle)] shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.image} alt={r.name} className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-base mb-1 truncate">{r.name}</p>
              <div className="flex items-center gap-2 text-[0.8rem] font-medium text-[color:var(--text-muted)]">
                <span className="inline-flex items-center gap-1 text-[color:var(--roadman-amber)]">
                  <Star size={13} strokeWidth={2} fill="currentColor" /> {r.rating}
                </span>
                <span className="w-1 h-1 rounded-full bg-[color:var(--text-muted)]" />
                <span>{r.cuisine}</span>
              </div>
            </div>
            <div className="font-bold text-[0.8rem] text-[color:var(--roadman-green)] bg-[color:var(--bg-soft)] border border-[rgba(108,60,224,0.12)] px-3.5 py-2 rounded-full whitespace-nowrap">
              {r.eta}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}