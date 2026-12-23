import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogBrowser } from '@/components/CatalogBrowser';
import { fetchCollectionDetail } from '@/lib/api';

export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await fetchCollectionDetail(slug);
  if (!detail) {
    return { title: 'Collection Not Found' };
  }
  const { collection } = detail;
  return {
    title: collection.seo?.titleAr || collection.seo?.title || `${collection.titleAr} | ${collection.title}`,
    description:
      collection.seo?.descriptionAr ||
      collection.seo?.description ||
      collection.descriptionAr ||
      collection.description ||
      undefined,
  };
}

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await fetchCollectionDetail(slug);
  if (!detail) notFound();

  return (
    <CatalogBrowser
      titleAr={detail.collection.titleAr}
      titleEn={detail.collection.title}
      descriptionAr={detail.collection.descriptionAr}
      descriptionEn={detail.collection.description}
      products={detail.items}
    />
  );
}
