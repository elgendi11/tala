import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogBrowser } from '@/components/CatalogBrowser';
import { fetchCategoryDetail } from '@/lib/api';

export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await fetchCategoryDetail(slug, { limit: '1' });
  if (!detail) {
    return { title: 'Category Not Found' };
  }
  const { category } = detail;
  return {
    title: category.seo?.titleAr || category.seo?.title || `${category.nameAr} | ${category.name}`,
    description:
      category.seo?.descriptionAr ||
      category.seo?.description ||
      category.descriptionAr ||
      category.description ||
      undefined,
  };
}

export default async function CategoryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await fetchCategoryDetail(slug, { limit: '50' });
  if (!detail) notFound();

  return (
    <CatalogBrowser
      titleAr={detail.category.nameAr}
      titleEn={detail.category.name}
      descriptionAr={detail.category.descriptionAr}
      descriptionEn={detail.category.description}
      products={detail.items}
    />
  );
}
