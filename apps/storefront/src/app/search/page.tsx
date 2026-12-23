import type { Metadata } from 'next';
import { SearchResultsView } from '@/components/SearchResultsView';
import { fetchSearch } from '@/lib/api';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'البحث | Search',
  description: 'Search TALA luxury women’s accessories, categories, and collections.',
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q || '').trim().slice(0, 100);
  const results = q ? await fetchSearch(q) : { products: [], categories: [], collections: [] };

  return <SearchResultsView initialQuery={q} results={results} />;
}
