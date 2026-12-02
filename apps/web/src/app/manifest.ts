import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RoadMan Delivery",
    short_name: "RoadMan",
    description: "Local products and services delivered in Accra, Ghana.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f8f4",
    theme_color: "#087f5b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
