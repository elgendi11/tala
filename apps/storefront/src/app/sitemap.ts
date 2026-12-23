import type { MetadataRoute } from 'next';
import { fetchCategories, fetchCollections, fetchProducts } from '@/lib/api';

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3001').replace(/\/$/, '');
  const now = new Date();

  const [categories, collections, products] = await Promise.all([
    fetchCategories(),
    fetchCollections(),
    fetchProducts({ limit: '50' }),
  ]);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, lastModified: now, changeFrequency: 'hourly', priority: 1 },
    { url: `${siteUrl}/categories`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${siteUrl}/collections`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${siteUrl}/new-arrivals`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = categories.map((cat) => ({
    url: `${siteUrl}/categories/${encodeURIComponent(cat.slug)}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.75,
  }));

  const collectionRoutes: MetadataRoute.Sitemap = collections.map((col) => ({
    url: `${siteUrl}/collections/${encodeURIComponent(col.slug)}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.75,
  }));

  const productRoutes: MetadataRoute.Sitemap = products.items.map((prod) => ({
    url: `${siteUrl}/products/${encodeURIComponent(prod.slug)}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.85,
  }));

  return [...staticRoutes, ...categoryRoutes, ...collectionRoutes, ...productRoutes];
}
