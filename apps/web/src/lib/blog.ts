export type BlogTopic = "Ordering" | "Vendor inventory" | "Delivery";

export type BlogSection = {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
};

export type BlogArticle = {
  slug: string;
  title: string;
  excerpt: string;
  topic: BlogTopic;
  readingMinutes: number;
  publishedAt: string;
  intro: string;
  sections: BlogSection[];
  takeaways: string[];
};

export const BLOG_ARTICLES: readonly BlogArticle[] = [
  {
    slug: "preferred-vendor-or-category-broadcast",
    title: "Preferred vendor or category broadcast: which should you choose?",
    excerpt:
      "Understand direct vendor orders, single-item category requests and what happens after you send each one.",
    topic: "Ordering",
    readingMinutes: 4,
    publishedAt: "2026-11-26",
    intro:
      "RoadMan gives you two ways to order: go directly to a vendor you already know, or ask active vendors in the same category to fulfil one selected item. The right choice depends on how specific your request is.",
    sections: [
      {
        id: "preferred-vendor-orders",
        heading: "Preferred vendor: a direct order",
        paragraphs: [
          "A preferred-vendor order sends your cart directly to the vendor attached to the items you selected. It is the straightforward option when you know the business you want and have chosen your products from its listings.",
          "Preferred ordering supports a cart from one vendor at a time. If your cart contains items from different vendors, separate the order or use a category broadcast for a single item instead.",
        ],
        bullets: [
          "Choose this when the vendor matters as much as the product.",
          "Review availability and quantities before placing the order.",
          "Follow the resulting order from the customer order view.",
        ],
      },
      {
        id: "category-broadcast-requests",
        heading: "Category broadcast: one item, matching vendors",
        paragraphs: [
          "A category broadcast creates a request for one selected item and its quantity. RoadMan notifies active vendors in that item's category, so a pharmacy request stays with pharmacy vendors and an auto-care request stays with auto-care vendors.",
          "The listing you started from helps describe what you need. It does not reserve stock or guarantee a particular price. A responding vendor selects an available product from its own inventory and confirms the final product and price when it accepts.",
        ],
        bullets: [
          "Choose this when you are flexible about which same-category vendor fulfils the item.",
          "Select the item and quantity carefully; one item is sent per request.",
          "Treat the checkout total as an estimate until a vendor accepts.",
        ],
      },
      {
        id: "after-you-send",
        heading: "What happens after you send a request",
        paragraphs: [
          "Vendors can review the open request and accept or decline it. The first valid acceptance creates the order, and other open offers for that request close automatically.",
          "If no vendor accepts, the request can remain open until it is cancelled or reaches its expiry window. Keep an eye on the request status rather than assuming that sending it has already created an order.",
        ],
      },
      {
        id: "quick-decision",
        heading: "A simple way to decide",
        paragraphs: [
          "Use a preferred vendor when you have a specific business in mind and your cart belongs to that vendor. Use a category broadcast when the item is clear but the same-category vendor is flexible.",
          "Neither option removes the need to check availability. Your chosen vendor still needs to have the product and quantity available when the order or accepted request is processed.",
        ],
      },
    ],
    takeaways: [
      "Preferred vendor orders send one vendor's cart directly.",
      "Category broadcasts send one selected item to active vendors in the same category.",
      "A broadcast becomes an order only when a vendor accepts it.",
    ],
  },
  {
    slug: "how-vendor-inventory-acceptance-works",
    title: "How vendor inventory acceptance works",
    excerpt:
      "Learn why stock is checked again, what acceptance reserves and how broadcast requests differ from direct orders.",
    topic: "Vendor inventory",
    readingMinutes: 4,
    publishedAt: "2026-11-29",
    intro:
      "A listing can look available while you browse and change before checkout. RoadMan checks inventory again when an order is created or a vendor accepts a broadcast request, so the accepted quantity has to be available at that point.",
    sections: [
      {
        id: "availability-is-rechecked",
        heading: "Availability is checked again",
        paragraphs: [
          "The marketplace listing is a starting point, not a stock reservation. Product availability, active status and tracked stock are checked again while the order is being created.",
          "If an item has become unavailable, or its tracked stock is lower than the requested quantity, the order cannot be completed as submitted. Review the current listing or cart before trying again.",
        ],
      },
      {
        id: "preferred-order-stock",
        heading: "When a preferred order uses stock",
        paragraphs: [
          "For a direct preferred-vendor order, each product must belong to the selected vendor, be active and be available. Products with tracked inventory must also have enough stock for the requested quantity.",
          "When that order is created, the tracked quantities are reduced as part of the same process. This helps keep the inventory shown to other customers aligned with accepted orders.",
        ],
      },
      {
        id: "broadcast-does-not-reserve",
        heading: "Why a broadcast does not reserve stock",
        paragraphs: [
          "Sending a category request does not set aside a product. It asks active vendors in the category whether they can fulfil the item, and each vendor reviews the request against its own inventory.",
          "A vendor that cannot supply the item can decline the request. Declining does not create an order or reserve stock for another vendor.",
        ],
      },
      {
        id: "vendor-acceptance",
        heading: "What a vendor checks before accepting",
        paragraphs: [
          "Before accepting, the vendor selects a product from its own listings. That product must be active, available and have enough tracked stock for the requested quantity.",
          "Acceptance then creates the order using that product and quantity, reduces tracked stock where applicable, and closes the other open offers for the request.",
        ],
        bullets: [
          "Confirm the selected product matches what the customer requested.",
          "Check the quantity against current inventory.",
          "Use a decline note when the request cannot be fulfilled.",
        ],
      },
      {
        id: "inventory-changes",
        heading: "If inventory changes after acceptance",
        paragraphs: [
          "Acceptance and order creation happen together, so the stock check and the order use the same confirmed selection. Later fulfilment updates should be managed through the vendor workspace against the created order.",
          "Customers should use the order or request status as the source of truth, rather than relying only on an earlier marketplace listing.",
        ],
      },
    ],
    takeaways: [
      "Browsing a listing does not reserve it.",
      "Tracked stock is checked and reduced when an order is created.",
      "A broadcast vendor must choose an available product before accepting.",
    ],
  },
  {
    slug: "delivery-location-and-nearby-rider-matching",
    title: "How delivery location and nearby rider matching work",
    excerpt:
      "See why checkout asks for a delivery pin and how rider availability and location help surface nearby jobs.",
    topic: "Delivery",
    readingMinutes: 4,
    publishedAt: "2026-12-02",
    intro:
      "A useful delivery location helps RoadMan connect a ready order with riders who are available nearby. Checkout asks for both a written address and map coordinates because each supports a different part of the handoff.",
    sections: [
      {
        id: "delivery-details",
        heading: "Why checkout asks for coordinates",
        paragraphs: [
          "The delivery address gives the rider the street, area, landmark and directions needed to complete the drop-off. Latitude and longitude add a geographic point that can be compared with a rider's saved location.",
          "You can use your browser's current-location permission or enter approximate coordinates manually. Check the values before submitting, especially when the delivery point differs from where your device is being used.",
        ],
      },
      {
        id: "nearby-matching",
        heading: "How nearby rider matching works",
        paragraphs: [
          "RoadMan considers orders that are ready for delivery, have not yet been assigned to a rider, include delivery coordinates and belong to an active vendor.",
          "For a rider to see nearby work, the rider must be available, have a recent saved location and not already have an active delivery. RoadMan then compares the rider's location with the delivery pin within the configured search area.",
        ],
        bullets: [
          "A written address alone is not enough for the nearby-job match.",
          "An old rider location can prevent the rider from becoming available or accepting a job.",
          "Nearby matching is based on geographic distance, not a promised road travel time.",
        ],
      },
      {
        id: "rider-handoff",
        heading: "What happens when a rider accepts",
        paragraphs: [
          "A rider reviews the available job and accepts it when ready to collect from the vendor. The order is then assigned to that rider and moves into the active delivery flow.",
          "The delivery address, coordinates and any customer notes travel with the order so the assigned rider has the information needed for pickup and drop-off.",
        ],
      },
      {
        id: "better-delivery-pin",
        heading: "Tips for a useful delivery pin",
        paragraphs: [
          "Use the current-location control while at the delivery destination when possible. If you enter coordinates manually, use an accurate approximate point rather than leaving placeholder values in place.",
          "Add clear landmarks and directions in the address or delivery notes. This is particularly helpful where a map pin and the practical entrance to a property are not identical.",
        ],
        bullets: [
          "Confirm the pin before placing the order or sending a request.",
          "Keep the written address specific and easy to follow.",
          "Ask the rider to call on arrival through the delivery notes when needed.",
        ],
      },
    ],
    takeaways: [
      "Checkout uses an address plus coordinates for delivery and matching.",
      "Riders need availability, a fresh location and no active delivery to accept nearby work.",
      "Clear landmarks make the final handoff easier to complete.",
    ],
  },
];

export function getBlogArticle(slug: string): BlogArticle | undefined {
  return BLOG_ARTICLES.find((article) => article.slug === slug);
}

export function blogArticlePath(slug: string): string {
  return `/blog/${slug}`;
}

export const JOURNAL_COVERS: Record<BlogTopic, { src: string; alt: string; caption: string }> = {
  Ordering: {
    src: "/images/journal/ordering.webp",
    alt: "A customer at a roadside food stall in Accra while the vendor wraps food on the counter",
    caption: "A roadside kitchen off a busy Accra street, mid-order.",
  },
  "Vendor inventory": {
    src: "/images/journal/inventory.webp",
    alt: "Market traders selling tomatoes and produce from baskets at an open-air market in Accra",
    caption: "Produce arriving at an Accra market.",
  },
  Delivery: {
    src: "/images/journal/delivery.webp",
    alt: "A RoadMan rider in a helmet with a delivery backpack on an Accra street",
    caption: "A rider collecting an order before the drop-off.",
  },
};

export const JOURNAL_ARTICLES: readonly BlogArticle[] = [...BLOG_ARTICLES].sort((a, b) =>
  b.publishedAt.localeCompare(a.publishedAt),
);

export function formatJournalDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}
