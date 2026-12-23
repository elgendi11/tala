import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateStoreSettingsDto } from './dto/settings.dto';

export interface StoreSettingsView {
  storeId: string;
  storeCode: string;
  storeName: string;
  storeNameAr: string;
  storeAddress: string | null;
  defaultCurrency: string;
  defaultLanguage: string;
  defaultTaxRate: number;
  taxEnabled: boolean;
  taxNumber: string | null;
  allowNegativeStock: boolean;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  async getSettings(actor: AuthenticatedUser): Promise<StoreSettingsView> {
    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: actor.storeId },
      include: { settings: true },
    });

    const settings =
      store.settings ??
      (await this.prisma.storeSettings.create({
        data: {
          storeId: store.id,
          defaultCurrency: 'EGP',
          defaultLanguage: 'ar',
          defaultTaxRate: 0,
          allowNegativeStock: false,
        },
      }));

    const rate = Number(settings.defaultTaxRate);

    return {
      storeId: store.id,
      storeCode: store.code,
      storeName: store.name,
      storeNameAr: store.nameAr,
      storeAddress: store.address ?? null,
      defaultCurrency: settings.defaultCurrency,
      defaultLanguage: settings.defaultLanguage,
      defaultTaxRate: rate,
      taxEnabled: rate > 0,
      taxNumber: settings.taxNumber ?? null,
      allowNegativeStock: settings.allowNegativeStock,
    };
  }

  async updateSettings(
    actor: AuthenticatedUser,
    dto: UpdateStoreSettingsDto,
    ipAddress?: string
  ): Promise<StoreSettingsView> {
    const before = await this.getSettings(actor);

    const nextTaxRate =
      dto.taxEnabled === false
        ? 0
        : dto.defaultTaxRate !== undefined
        ? dto.defaultTaxRate
        : before.defaultTaxRate;

    const cleanTaxNumber =
      dto.taxNumber === undefined ? before.taxNumber : dto.taxNumber?.trim() || null;

    await this.prisma.$transaction(async (tx) => {
      if (
        dto.storeName !== undefined ||
        dto.storeNameAr !== undefined ||
        dto.storeAddress !== undefined
      ) {
        await tx.store.update({
          where: { id: actor.storeId },
          data: {
            ...(dto.storeName !== undefined ? { name: dto.storeName.trim() } : {}),
            ...(dto.storeNameAr !== undefined ? { nameAr: dto.storeNameAr.trim() } : {}),
            ...(dto.storeAddress !== undefined
              ? { address: dto.storeAddress?.trim() || null }
              : {}),
          },
        });
      }

      await tx.storeSettings.upsert({
        where: { storeId: actor.storeId },
        create: {
          storeId: actor.storeId,
          defaultCurrency: before.defaultCurrency,
          defaultLanguage: dto.defaultLanguage ?? before.defaultLanguage,
          defaultTaxRate: nextTaxRate,
          taxNumber: cleanTaxNumber,
          allowNegativeStock: dto.allowNegativeStock ?? before.allowNegativeStock,
        },
        update: {
          ...(dto.defaultLanguage !== undefined ? { defaultLanguage: dto.defaultLanguage } : {}),
          ...(dto.taxEnabled !== undefined || dto.defaultTaxRate !== undefined
            ? { defaultTaxRate: nextTaxRate }
            : {}),
          ...(dto.taxNumber !== undefined ? { taxNumber: cleanTaxNumber } : {}),
          ...(dto.allowNegativeStock !== undefined
            ? { allowNegativeStock: dto.allowNegativeStock }
            : {}),
        },
      });
    });

    const after = await this.getSettings(actor);

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SETTINGS_UPDATED',
      entityType: 'StoreSettings',
      entityId: actor.storeId,
      beforeData: before,
      afterData: after,
      ipAddress,
    });

    return after;
  }
}

