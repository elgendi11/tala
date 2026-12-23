import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductDetailView } from '@/components/ProductDetailView';
import { fetchProductDetail } from '@/lib/api';
import { resolveMediaUrl } from '@/lib/navigation';

export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await fetchProductDetail(slug);
  if (!detail) {
    return { title: 'Piece Not Found' };
  }
  const { product } = detail;
  const title = product.seo?.titleAr || product.seo?.title || `${product.nameAr} | ${product.name}`;
  const description =
    product.seo?.descriptionAr ||
    product.seo?.description ||
    product.descriptionAr ||
    product.description ||
    undefined;
  const firstImage = resolveMediaUrl(product.images[0]);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      ...(firstImage ? { images: [{ url: firstImage }] } : {}),
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await fetchProductDetail(slug);
  if (!detail) notFound();

  return (
    <ProductDetailView
      product={detail.product}
      relatedProducts={detail.relatedProducts}
    />
  );
}
