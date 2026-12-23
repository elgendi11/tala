import type { Metadata } from 'next';
import { CatalogIndexView } from '@/components/CatalogIndexView';
import { fetchCollections } from '@/lib/api';

export const revalidate = 30;

export const metadata: Metadata = {
  title: 'المجموعات | Collections',
  description: 'Discover seasonal and signature luxury accessory collections curated by TALA.',
};

export default async function CollectionsPage() {
  const collections = await fetchCollections();

  return (
    <CatalogIndexView
      headingAr="المجموعات الحصرية"
      headingEn="Editorial Collections"
      subtitleAr="تشكيلات موسمية وقطع مختارة تعبر عن هوية تالا الراقية."
      subtitleEn="Seasonal capsules and signature stories curated for the TALA flagship."
      basePath="/collections"
      items={collections.map((col) => ({
        slug: col.slug,
        title: col.title,
        titleAr: col.titleAr,
        description: col.description,
        descriptionAr: col.descriptionAr,
        imageUrl: col.coverImageUrl,
      }))}
      emptyAr="لا توجد مجموعات منشورة حالياً."
      emptyEn="No collections are currently published."
    />
  );
}
