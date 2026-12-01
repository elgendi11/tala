import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateCustomerDto,
  ListCustomersQueryDto,
  QuickCustomerDto,
  UpdateCustomerDto,
} from './dto/customers.dto';
import { buildPhoneSearchTerms, normalizePhone, phoneLookupCandidates } from './phone.util';

const POS_CUSTOMER_SELECT = {
  id: true,
  name: true,
  nameAr: true,
  phone: true,
  tier: true,
  visitsCount: true,
  marketingConsent: true,
} as const;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListCustomersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const phoneTerms = search ? buildPhoneSearchTerms(search) : [];

    const where = {
      isActive: true,
      ...(query.tier && query.tier !== 'all' ? { tier: query.tier } : {}),
      ...(query.marketingOnly === 'true' ? { marketingConsent: true } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { nameAr: { contains: search } },
              { email: { contains: search, mode: 'insensitive' as const } },
              ...phoneTerms.map((term) => ({ phone: { contains: term } })),
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async create(dto: CreateCustomerDto) {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('Invalid phone number');
    const dup = await this.prisma.customer.findFirst({
      where: { phone: { in: phoneLookupCandidates(phone) } },
    });
    if (dup) throw new ConflictException('Customer phone already registered');

    const consent = dto.marketingConsent === true;
    return this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        nameAr: dto.nameAr.trim(),
        phone,
        email: dto.email?.trim().toLowerCase(),
        tier: dto.tier ?? 'silver',
        creditEnabled: dto.creditEnabled ?? false,
        source: 'ADMIN',
        marketingConsent: consent,
        marketingConsentAt: consent ? new Date() : null,
      },
    });
  }

  /** Finds an active customer by phone (any stored format). Returns { customer: null } when unknown. */
  async lookupByPhone(rawPhone: string) {
    const phone = normalizePhone(rawPhone);
    if (!phone) throw new BadRequestException('Invalid phone number');
    const customer = await this.prisma.customer.findFirst({
      where: { isActive: true, phone: { in: phoneLookupCandidates(phone) } },
      select: POS_CUSTOMER_SELECT,
    });
    return { customer: customer ?? null };
  }

  /**
   * POS quick capture: returns the existing customer for this phone, or registers a new one.
   * Existing customers are never renamed from the till; consent can only be granted here, not revoked.
   */
  async quickUpsert(dto: QuickCustomerDto) {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new BadRequestException('Invalid phone number');
    const name = dto.name.trim().replace(/\s+/g, ' ');
    if (!name) throw new BadRequestException('Customer name is required');

    const existing = await this.prisma.customer.findFirst({
      where: { phone: { in: phoneLookupCandidates(phone) } },
    });

    if (existing) {
      const grant = dto.marketingConsent === true && !existing.marketingConsent;
      return this.prisma.customer.update({
        where: { id: existing.id },
        data: {
          isActive: true,
          ...(grant ? { marketingConsent: true, marketingConsentAt: new Date() } : {}),
        },
        select: POS_CUSTOMER_SELECT,
      });
    }

    try {
      return await this.prisma.customer.create({
        data: {
          name,
          nameAr: name,
          phone,
          tier: 'silver',
          source: 'POS',
          marketingConsent: dto.marketingConsent === true,
          marketingConsentAt: dto.marketingConsent === true ? new Date() : null,
        },
        select: POS_CUSTOMER_SELECT,
      });
    } catch (err) {
      // Concurrent registration of the same phone from two tills.
      const code = (err as { code?: string }).code;
      if (code === 'P2002') {
        const again = await this.prisma.customer.findFirst({
          where: { phone: { in: phoneLookupCandidates(phone) } },
          select: POS_CUSTOMER_SELECT,
        });
        if (again) return again;
      }
      throw err;
    }
  }

  /** Customers who opted in to marketing messages (owner/manager export). */
  async listMarketingContacts() {
    const items = await this.prisma.customer.findMany({
      where: { isActive: true, marketingConsent: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        nameAr: true,
        phone: true,
        tier: true,
        visitsCount: true,
        lifetimeSpend: true,
        marketingConsentAt: true,
      },
    });
    return { items };
  }

  async update(id: string, dto: UpdateCustomerDto) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Customer not found');

    let nextPhone: string | undefined;
    if (dto.phone !== undefined) {
      const parsed = normalizePhone(dto.phone);
      if (!parsed) throw new BadRequestException('Invalid phone number');
      const dup = await this.prisma.customer.findFirst({
        where: { id: { not: id }, phone: { in: phoneLookupCandidates(parsed) } },
      });
      if (dup) throw new ConflictException('Customer phone already registered');
      nextPhone = parsed;
    }

    const consentChanged =
      dto.marketingConsent !== undefined && dto.marketingConsent !== existing.marketingConsent;

    return this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.nameAr ? { nameAr: dto.nameAr.trim() } : {}),
        ...(nextPhone ? { phone: nextPhone } : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim().toLowerCase() || null } : {}),
        ...(dto.tier ? { tier: dto.tier } : {}),
        ...(consentChanged
          ? {
              marketingConsent: dto.marketingConsent,
              marketingConsentAt: dto.marketingConsent ? new Date() : null,
            }
          : {}),
      },
    });
  }
}

