export interface CatalogImagePreset {
  id: string;
  labelEn: string;
  labelAr: string;
  url: string;
}

export const CATALOG_IMAGE_PRESETS: CatalogImagePreset[] = [
  {
    id: 'BAGS',
    labelEn: 'Leather Bag',
    labelAr: 'حقيبة جلدية',
    url: '/uploads/catalog/bags.jpg',
  },
  {
    id: 'BRACELETS',
    labelEn: 'Gold Cuff',
    labelAr: 'سوار ذهبي',
    url: '/uploads/catalog/bracelets.jpg',
  },
  {
    id: 'WATCHES',
    labelEn: 'Chronograph Watch',
    labelAr: 'ساعة فاخرة',
    url: '/uploads/catalog/watches.jpg',
  },
  {
    id: 'EARRINGS',
    labelEn: 'Diamond Earrings',
    labelAr: 'أقراط ألماس',
    url: '/uploads/catalog/earrings.svg',
  },
  {
    id: 'RINGS',
    labelEn: 'Solitaire Ring',
    labelAr: 'خاتم سوليتير',
    url: '/uploads/catalog/rings.svg',
  },
  {
    id: 'NECKLACES',
    labelEn: 'Pendant Necklace',
    labelAr: 'عقد فاخـر',
    url: '/uploads/catalog/necklaces.svg',
  },
  {
    id: 'SUNGLASSES',
    labelEn: 'Sunglasses',
    labelAr: 'نظارة شمسية',
    url: '/uploads/catalog/sunglasses.svg',
  },
  {
    id: 'BELTS',
    labelEn: 'Leather Belt',
    labelAr: 'حزام جلد فاخر',
    url: '/uploads/catalog/belts.svg',
  },
];

const CATEGORY_FALLBACK_MAP: Record<string, string> = {
  BAGS: '/uploads/catalog/bags.jpg',
  WALLETS: '/uploads/catalog/bags.jpg',
  BRACELETS: '/uploads/catalog/bracelets.jpg',
  HAIR_ACCESSORIES: '/uploads/catalog/bracelets.jpg',
  WATCHES: '/uploads/catalog/watches.jpg',
  MENS_ACCESSORIES: '/uploads/catalog/watches.jpg',
  EARRINGS: '/uploads/catalog/earrings.svg',
  RINGS: '/uploads/catalog/rings.svg',
  NECKLACES: '/uploads/catalog/necklaces.svg',
  SUNGLASSES: '/uploads/catalog/sunglasses.svg',
  BELTS: '/uploads/catalog/belts.svg',
};

export function resolveProductImage(
  imageUrl?: string | null,
  categoryCode?: string | null
): string {
  const clean = imageUrl?.trim();
  if (clean) return clean;
  const code = categoryCode?.trim().toUpperCase() ?? '';
  return CATEGORY_FALLBACK_MAP[code] ?? '/uploads/catalog/bracelets.jpg';
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 720,
  quality = 0.84
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Invalid image file'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.fillStyle = '#0D0E12';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
