import { HomepageView } from '@/components/HomepageView';
import { fetchHomepage } from '@/lib/api';

export const revalidate = 30;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ previewToken?: string }>;
}) {
  const sp = await searchParams;
  const data = await fetchHomepage(sp.previewToken);
  return <HomepageView data={data} />;
}
