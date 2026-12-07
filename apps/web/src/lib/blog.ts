export type BlogTopic = "The road" | "Ordering" | "Vendor inventory" | "Delivery";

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
  author: string;
  authorRole?: string;
  readingMinutes: number;
  publishedAt: string;
  intro: string;
  sections: BlogSection[];
  takeaways: string[];
};

export const BLOG_ARTICLES: readonly BlogArticle[] = [
  {
    slug: "chaley-how-far-today",
    title: "Chaley, how far today? How a walk home named RoadMan",
    excerpt:
      "Before the app and the vendors, there was a road home and three friends who walked it. This is where the name came from.",
    topic: "The road",
    author: "Julius Botchway",
    authorRole: "Co-founder",
    readingMinutes: 5,
    publishedAt: "2026-12-05",
    intro:
      "Most evenings, the three of us took the same road home from work. Everything about this company starts there: the name, the joke behind it, and the belief that the person on foot matters.",
    sections: [
      {
        id: "the-joke",
        heading: "A joke that outlasted the walk",
        paragraphs: [
          "I have always enjoyed teasing my friends, and Jacob was the easiest target on that road. \u201cChaley, how far today? How was the road?\u201d I would ask. It was a small question, repeated so often that it became a habit.",
          "Somewhere along those walks, Jacob became RoadMan. The nickname stuck so well that it stopped belonging to the joke. By the time we started talking about building something of our own, the name was already there, waiting.",
        ],
      },
      {
        id: "leaving-the-job",
        heading: "A job that took more than it gave",
        paragraphs: [
          "Work was piling on pressure that did not feel worth it. The three of us wanted something we could point to and call ours.",
          "I love building software, so the suggestion to turn the name into a delivery app was mine. Jacob said yes almost immediately. Gilbert had been nudging me to start a business for a while, and he joined for his energy and his push.",
        ],
      },
      {
        id: "starting-on-foot",
        heading: "Starting from the road itself",
        paragraphs: [
          "Every delivery service we studied was built around a vehicle. A car, a van, a motorbike. Fuel, paperwork, a licence. Accra does not move like that. Most of the city moves on foot.",
          "So we started from the road instead: if you can walk, you can pick up your phone, take an order in your area and earn a commission. That one sentence has driven almost every decision since.",
          "RoadMan is now a marketplace for food, pharmacy, household goods and auto care. The vendors, riders and customers on it are usually neighbours, or at least on the same few streets.",
        ],
      },
      {
        id: "the-name-still-means",
        heading: "What the name still means",
        paragraphs: [
          "The name did not come from a branding agency. It came from a walk home between friends, which is probably why it fits. It describes the person at the centre of the product: the rider on the road.",
          "When you open RoadMan, you are not ordering from a warehouse far across the city. You are asking someone who knows the area to pick something up and bring it to your door.",
        ],
      },
    ],
    takeaways: [
      "RoadMan began as a nickname between three friends walking home.",
      "Julius, Jacob and Gilbert built the company around one belief: if you can walk, you can deliver.",
      "The rider on the road is still the centre of the product.",
    ],
  },
  {
    slug: "delivery-location-and-nearby-rider-matching",
    title: "Give the rider something to find",
    excerpt:
      "A pin is not an address, and an address is not a landmark. Here is what actually gets an order to the door.",
    topic: "Delivery",
    author: "The RoadMan team",
    readingMinutes: 3,
    publishedAt: "2026-12-02",
    intro:
      "The last hundred metres are the hardest part of any delivery. Checkout asks for a written address and a map pin because they solve two different problems, and skipping either one costs time at the door.",
    sections: [
      {
        id: "two-locations",
        heading: "Two different kinds of location",
        paragraphs: [
          "The address tells the rider the street, area, landmark and directions. The pin gives a geographic point that RoadMan can compare with a rider's saved location. One is for reading, the other for matching.",
          "Use the current-location control while you are at the delivery point. If you enter coordinates by hand, check them before submitting, especially when you are ordering for somewhere other than where you are standing.",
        ],
      },
      {
        id: "how-riders-see-jobs",
        heading: "How a rider sees your job",
        paragraphs: [
          "Riders are shown deliveries that are ready, unassigned, have coordinates and come from an active vendor. The rider also has to be available, have a recent saved location and no active delivery of their own.",
          "Matching uses distance from the pin within a search area. It is not a promised travel time, and no map can fix what traffic does to a road.",
        ],
      },
      {
        id: "the-gate-problem",
        heading: "The gate problem",
        paragraphs: [
          "Pins land on roofs, not gates. Where the map point and the real entrance differ, say so in the delivery notes: the blue gate after the kiosk, the second compound, the door facing the road.",
          "Ask for a call on arrival if the entrance is hard to spot. When the order changes hands, the one-time PIN confirms it reached the right person.",
        ],
        bullets: [
          "Capture the pin at the delivery point, not from memory.",
          "Write an address a stranger could follow.",
          "Add the last-turn landmark in the notes.",
        ],
      },
      {
        id: "small-things",
        heading: "Small things that save the trip",
        paragraphs: [
          "None of this takes long at checkout. A checked pin, a clear address and one useful landmark are usually the difference between a delivery finished in one attempt and a rider circling a compound for ten minutes.",
        ],
      },
    ],
    takeaways: [
      "The address and the pin do different jobs; give both.",
      "Riders are matched by distance from the pin, not travel time.",
      "Landmarks and a call request finish the last hundred metres.",
    ],
  },
  {
    slug: "if-you-can-walk-you-can-deliver",
    title: "If you can walk, you can deliver",
    excerpt:
      "Most delivery platforms are designed around a vehicle. Ours is designed around a person.",
    topic: "The road",
    author: "The RoadMan team",
    readingMinutes: 4,
    publishedAt: "2026-11-30",
    intro:
      "Open most delivery apps and you will find the same assumption underneath: a car, a van or a motorbike, a fuel budget and paperwork most people cannot produce. We started somewhere else.",
    sections: [
      {
        id: "who-delivery-assumes",
        heading: "Who delivery usually assumes",
        paragraphs: [
          "Vehicle-based platforms are efficient for long distances and heavy loads. They are also closed to a large part of the city: students, shop assistants, people between jobs, anyone with a phone, an area they know and some time on their hands.",
          "Accra runs on people who walk. We built for them on purpose.",
        ],
      },
      {
        id: "what-a-rider-needs",
        heading: "What a rider needs",
        paragraphs: [
          "A phone with the app, an area you know well, and the willingness to be on the road. That is the list.",
          "A rider marks themselves available, keeps their saved location current, and takes jobs from the deliveries that fall within the search area around each pin. The app also stops a rider accepting a new job while a delivery is active, so one rider carries one order and nobody has to guess who is holding what.",
        ],
        bullets: [
          "Be available, and keep your location fresh.",
          "Take jobs in an area you actually know.",
          "Finish an active delivery before accepting the next.",
        ],
      },
      {
        id: "what-the-customer-gets",
        heading: "What the customer gets",
        paragraphs: [
          "Because riders are matched from the people near the destination, your order is handed to someone local. Checkout asks for a written address and a map pin: the address carries the street, landmark and directions, while the pin lets RoadMan compare the delivery point with riders nearby.",
          "Payment is cash on delivery. You pay the assigned partner when the order arrives, and a one-time PIN confirms the handover at the door. It is a simple loop, and it is the one most people in this city already understand.",
        ],
      },
      {
        id: "why-we-keep-it",
        heading: "Why we keep it this way",
        paragraphs: [
          "It would be easier to promise ten-minute deliveries and a fleet of vans. Easier to say, harder to keep. We would rather promise something true: an order collected by someone close by, paid for on arrival, confirmed at the door.",
        ],
      },
    ],
    takeaways: [
      "RoadMan riders are matched on foot, from the area around the delivery.",
      "Cash on delivery and a PIN handover keep the final step simple.",
      "Vendors, riders and customers are usually neighbours.",
    ],
  },
  {
    slug: "how-vendor-inventory-acceptance-works",
    title: "One item, every vendor: how acceptance actually works",
    excerpt:
      "We could have built a catalogue of everything in Accra. We built a question instead, and we send it to the people best placed to answer it.",
    topic: "Vendor inventory",
    author: "Jacob Bortey",
    authorRole: "Co-founder \u00b7 Business",
    readingMinutes: 4,
    publishedAt: "2026-11-22",
    intro:
      "Listing every product in Accra sounds impressive until you try to keep it true. Stock moves, shops open late, prices change at the market. So the marketplace works a little differently.",
    sections: [
      {
        id: "two-ways",
        heading: "Two ways to order",
        paragraphs: [
          "A preferred-vendor order goes straight to the business attached to the items in your cart. You know the vendor, you picked the products, and the order belongs to them.",
          "A category broadcast works differently. You select one item and a quantity, and RoadMan asks active vendors in that category whether they can fulfil it. A pharmacy request goes to pharmacy vendors. An auto-care request stays with auto-care vendors.",
        ],
      },
      {
        id: "a-request-not-an-order",
        heading: "Why a request instead of an order",
        paragraphs: [
          "A listing can look available while you browse and be gone by the time you check out. A broadcast does not pretend otherwise. Nothing is reserved, and the price on the listing is not a promise.",
          "When a vendor accepts, they choose a product from their own inventory, confirm the quantity and set the price. That is the moment an order exists. The first valid acceptance creates it, and the other open offers for that request close.",
        ],
      },
      {
        id: "what-customers-see",
        heading: "What it means for the customer",
        paragraphs: [
          "The total at checkout is an estimate until a vendor accepts. That can sound like a weakness. We think it is more honest than showing a price and a stock level that nobody has checked today.",
          "If no one accepts, no order is created. The request stays open until it expires or you cancel it, and you can watch its status instead of assuming the sale already happened.",
        ],
      },
      {
        id: "what-vendors-get",
        heading: "What it means for vendors",
        paragraphs: [
          "A small shop needs a phone and stock. It does not need a website, an advertising budget or someone updating listings all day. When a request arrives, the vendor makes one decision: accept with something they actually have, or decline with a note.",
          "That is the whole idea. Demand travels to whoever can meet it, and the vendor keeps control of what is sold, at what price.",
        ],
      },
    ],
    takeaways: [
      "Preferred-vendor orders go to one known business.",
      "A broadcast asks same-category vendors, one item at a time.",
      "An order only exists once a vendor accepts real stock at a real price.",
    ],
  },
];

export function getBlogArticle(slug: string): BlogArticle | undefined {
  return BLOG_ARTICLES.find((article) => article.slug === slug);
}

export function blogArticlePath(slug: string): string {
  return `/blog/${slug}`;
}

export function articleAuthor(article: BlogArticle): string {
  return article.authorRole ? `${article.author}, ${article.authorRole}` : article.author;
}

export const JOURNAL_COVERS: Record<BlogTopic, { src: string; alt: string; caption: string }> = {
  "The road": {
    src: "/images/journal/hero.webp",
    alt: "A vendor hands an order to a customer on an Accra street in the evening light",
    caption: "A handover on an Accra street, near the end of the day.",
  },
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
