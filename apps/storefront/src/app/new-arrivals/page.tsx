import type { Metadata } from 'next';
import { CatalogBrowser } from '@/components/CatalogBrowser';
import { fetchProducts } from '@/lib/api';

export const revalidate = 30;

export const metadata: Metadata = {
  title: 'وصل حديثاً | New Arrivals',
  description: 'Discover the newest luxury accessories and curated arrivals at TALA.',
};

export default async function NewArrivalsPage() {
  const data = await fetchProducts({
    newArrival: 'true',
    sort: 'newest',
    limit: '48',
  });

  return (
    <CatalogBrowser
      titleAr="وصل حديثاً"
      titleEn="New Arrivals"
      descriptionAr="أحدث القطع المضافة إلى معرض تالا للإكسسوارات النسائية."
      descriptionEn="The latest luxury pieces added to the TALA editorial showcase."
      products={data.items}
    />
  );
}
