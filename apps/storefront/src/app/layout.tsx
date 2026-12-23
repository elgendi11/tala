import type { Metadata } from 'next';
import { Alexandria, Cormorant_Garamond, Manrope } from 'next/font/google';
import { LanguageProvider } from '@/components/LanguageProvider';
import { MotionProvider } from '@/components/MotionPrimitives';
import { StorefrontFooter } from '@/components/StorefrontFooter';
import { StorefrontHeader } from '@/components/StorefrontHeader';
import { fetchCategories, fetchCollections, fetchSettings } from '@/lib/api';
import './globals.css';

const alexandria = Alexandria({
  subsets: ['arabic', 'latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-alexandria',
  display: 'swap',
});

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-cormorant',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await fetchSettings();
  const title = settings.seo?.titleAr || settings.seo?.title || `${settings.siteNameAr} | ${settings.siteName}`;
  const description =
    settings.seo?.descriptionAr ||
    settings.seo?.description ||
    'TALA Luxury Fashion Accessories Digital Flagship Store';

  return {
    title: {
      default: title,
      template: `%s | ${settings.siteName}`,
    },
    description,
    openGraph: {
      title,
      description,
      type: 'website',
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories, collections] = await Promise.all([
    fetchSettings(),
    fetchCategories(),
    fetchCollections(),
  ]);

  const defaultLang = settings.defaultLang === 'en' ? 'en' : 'ar';

  return (
    <html
      lang={defaultLang}
      dir={defaultLang === 'ar' ? 'rtl' : 'ltr'}
      className={`${alexandria.variable} ${cormorant.variable} ${manrope.variable}`}
      suppressHydrationWarning
    >
      <body>
        <MotionProvider>
          <LanguageProvider defaultLang={defaultLang}>
            <StorefrontHeader settings={settings} />
            <main id="main-content" tabIndex={-1} style={{ minHeight: '72vh', outline: 'none' }}>
              {children}
            </main>
            <StorefrontFooter
              settings={settings}
              categories={categories}
              collections={collections}
            />
          </LanguageProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
