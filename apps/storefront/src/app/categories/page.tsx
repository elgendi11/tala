import type { Metadata } from 'next';
import { CatalogIndexView } from '@/components/CatalogIndexView';
import { fetchCategories } from '@/lib/api';

export const revalidate = 30;

export const metadata: Metadata = {
  title: 'الأقسام | Categories',
  description: 'Explore TALA luxury women’s accessory categories — fine rings, bracelets, watches, and handbags.',
};

export default async function CategoriesPage() {
  const categories = await fetchCategories();

  return (
    <CatalogIndexView
      headingAr="الأقسام المختارة"
      headingEn="Curated Categories"
      subtitleAr="تصفحي أقسام الإكسسوارات النسائية الفاخرة المصممة بعناية."
      subtitleEn="Explore our curated women’s accessory departments crafted with quiet elegance."
      basePath="/categories"
      items={categories.map((cat) => ({
        slug: cat.slug,
        title: cat.name,
        titleAr: cat.nameAr,
        description: cat.description,
        descriptionAr: cat.descriptionAr,
        imageUrl: cat.coverImageUrl || cat.mobileImageUrl,
      }))}
      emptyAr="لا توجد أقسام منشورة حالياً."
      emptyEn="No categories are currently published."
    />
  );
}
