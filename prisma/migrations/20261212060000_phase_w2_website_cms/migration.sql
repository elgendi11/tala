-- Phase W2: Public Website CMS Additive Tables (Zero mutation to existing ERP tables)
-- For isolated DB validation and future controlled deployment only.

CREATE TYPE "PublishStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "BannerPlacement" AS ENUM ('HERO', 'SIDE_1', 'SIDE_2');
CREATE TYPE "BannerDestinationType" AS ENUM ('PRODUCT', 'CATEGORY', 'COLLECTION', 'NEW_ARRIVALS', 'INTERNAL_PAGE', 'EXTERNAL_URL');
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO');

CREATE TABLE "website_settings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "isLive" BOOLEAN NOT NULL DEFAULT false,
  "enablePublicAvailability" BOOLEAN NOT NULL DEFAULT true,
  "siteName" VARCHAR(150) NOT NULL DEFAULT 'TALA',
  "siteNameAr" VARCHAR(150) NOT NULL DEFAULT 'تالا',
  "logoUrl" VARCHAR(512),
  "faviconUrl" VARCHAR(512),
  "defaultLang" VARCHAR(8) NOT NULL DEFAULT 'ar',
  "contactPhone" VARCHAR(64),
  "contactEmail" VARCHAR(160),
  "storeAddress" VARCHAR(255),
  "storeAddressAr" VARCHAR(255),
  "socialLinks" JSONB,
  "defaultSeoTitle" VARCHAR(180),
  "defaultSeoTitleAr" VARCHAR(180),
  "defaultSeoDescription" VARCHAR(320),
  "defaultSeoDescriptionAr" VARCHAR(320),
  "homepageSections" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_settings_storeId_key" UNIQUE ("storeId"),
  CONSTRAINT "website_settings_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "website_banners" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "placement" "BannerPlacement" NOT NULL DEFAULT 'HERO',
  "status" "PublishStatus" NOT NULL DEFAULT 'DRAFT',
  "desktopImageUrl" VARCHAR(512) NOT NULL,
  "tabletImageUrl" VARCHAR(512),
  "mobileImageUrl" VARCHAR(512),
  "videoUrl" VARCHAR(512),
  "headline" VARCHAR(180),
  "headlineAr" VARCHAR(180),
  "subtitle" VARCHAR(240),
  "subtitleAr" VARCHAR(240),
  "description" TEXT,
  "descriptionAr" TEXT,
  "ctaLabel" VARCHAR(80),
  "ctaLabelAr" VARCHAR(80),
  "destinationType" "BannerDestinationType" NOT NULL DEFAULT 'NEW_ARRIVALS',
  "destinationRef" VARCHAR(512),
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "autoplay" BOOLEAN NOT NULL DEFAULT true,
  "durationMs" INTEGER NOT NULL DEFAULT 5500,
  "transitionStyle" VARCHAR(48) NOT NULL DEFAULT 'CURTAIN_CROSSFADE',
  "publishAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_banners_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_banners_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_banners_storeId_placement_status_displayOrder_idx" ON "website_banners"("storeId", "placement", "status", "displayOrder");

CREATE TABLE "website_story_groups" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "titleAr" VARCHAR(120) NOT NULL,
  "coverImageUrl" VARCHAR(512) NOT NULL,
  "status" "PublishStatus" NOT NULL DEFAULT 'DRAFT',
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "publishAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_story_groups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_story_groups_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_story_groups_storeId_status_displayOrder_idx" ON "website_story_groups"("storeId", "status", "displayOrder");

CREATE TABLE "website_story_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL,
  "mediaType" "MediaType" NOT NULL DEFAULT 'IMAGE',
  "mediaUrl" VARCHAR(512) NOT NULL,
  "thumbnailUrl" VARCHAR(512),
  "durationMs" INTEGER NOT NULL DEFAULT 5000,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "title" VARCHAR(140),
  "titleAr" VARCHAR(140),
  "description" VARCHAR(320),
  "descriptionAr" VARCHAR(320),
  "ctaLabel" VARCHAR(80),
  "ctaLabelAr" VARCHAR(80),
  "destinationType" "BannerDestinationType",
  "destinationRef" VARCHAR(512),
  "status" "PublishStatus" NOT NULL DEFAULT 'DRAFT',
  "publishAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_story_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_story_items_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "website_story_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_story_items_groupId_status_displayOrder_idx" ON "website_story_items"("groupId", "status", "displayOrder");

CREATE TABLE "website_category_meta" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "categoryId" UUID NOT NULL,
  "isVisible" BOOLEAN NOT NULL DEFAULT false,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "slug" VARCHAR(120) NOT NULL,
  "displayName" VARCHAR(140),
  "displayNameAr" VARCHAR(140),
  "description" TEXT,
  "descriptionAr" TEXT,
  "coverImageUrl" VARCHAR(512),
  "mobileImageUrl" VARCHAR(512),
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "seoTitle" VARCHAR(180),
  "seoTitleAr" VARCHAR(180),
  "seoDescription" VARCHAR(320),
  "seoDescriptionAr" VARCHAR(320),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_category_meta_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_category_meta_categoryId_key" UNIQUE ("categoryId"),
  CONSTRAINT "website_category_meta_slug_key" UNIQUE ("slug"),
  CONSTRAINT "website_category_meta_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_category_meta_isVisible_isFeatured_displayOrder_idx" ON "website_category_meta"("isVisible", "isFeatured", "displayOrder");

CREATE TABLE "website_product_meta" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "productId" UUID NOT NULL,
  "isPublished" BOOLEAN NOT NULL DEFAULT false,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "isNewArrival" BOOLEAN NOT NULL DEFAULT false,
  "showPrice" BOOLEAN NOT NULL DEFAULT true,
  "showAvailability" BOOLEAN NOT NULL DEFAULT true,
  "slug" VARCHAR(160) NOT NULL,
  "displayName" VARCHAR(180),
  "displayNameAr" VARCHAR(180),
  "description" TEXT,
  "descriptionAr" TEXT,
  "galleryUrls" JSONB,
  "seoTitle" VARCHAR(180),
  "seoTitleAr" VARCHAR(180),
  "seoDescription" VARCHAR(320),
  "seoDescriptionAr" VARCHAR(320),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_product_meta_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_product_meta_productId_key" UNIQUE ("productId"),
  CONSTRAINT "website_product_meta_slug_key" UNIQUE ("slug"),
  CONSTRAINT "website_product_meta_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_product_meta_isPublished_isFeatured_isNewArrival_idx" ON "website_product_meta"("isPublished", "isFeatured", "isNewArrival");

CREATE TABLE "website_collections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "storeId" UUID NOT NULL,
  "slug" VARCHAR(140) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "titleAr" VARCHAR(160) NOT NULL,
  "description" TEXT,
  "descriptionAr" TEXT,
  "coverImageUrl" VARCHAR(512),
  "status" "PublishStatus" NOT NULL DEFAULT 'DRAFT',
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "publishAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "seoTitle" VARCHAR(180),
  "seoTitleAr" VARCHAR(180),
  "seoDescription" VARCHAR(320),
  "seoDescriptionAr" VARCHAR(320),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "website_collections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_collections_slug_key" UNIQUE ("slug"),
  CONSTRAINT "website_collections_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_collections_storeId_status_displayOrder_idx" ON "website_collections"("storeId", "status", "displayOrder");

CREATE TABLE "website_collection_products" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "collectionId" UUID NOT NULL,
  "productId" UUID NOT NULL,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "website_collection_products_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_collection_products_collectionId_productId_key" UNIQUE ("collectionId", "productId"),
  CONSTRAINT "website_collection_products_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "website_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "website_collection_products_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "website_collection_products_collectionId_displayOrder_idx" ON "website_collection_products"("collectionId", "displayOrder");
