import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo";
import { getProducts } from "@/lib/marketplace-server";
import { productPath } from "@/lib/marketplace";
import { BLOG_ARTICLES, blogArticlePath } from "@/lib/blog";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await getProducts({ limit: 200 });

  return [
    { url: absoluteUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: absoluteUrl("/about"), changeFrequency: "monthly", priority: 0.8 },
    { url: absoluteUrl("/blog"), changeFrequency: "weekly", priority: 0.8 },
    ...BLOG_ARTICLES.map((article) => ({
      url: absoluteUrl(blogArticlePath(article.slug)),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: absoluteUrl("/order"), changeFrequency: "daily", priority: 0.9 },
    ...["food", "pharmacy", "local_store", "auto_care"].map((category) => ({
      url: absoluteUrl(`/order?category=${category}`),
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...products.map((product) => ({
      url: absoluteUrl(productPath(product)),
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
