import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBrandDto, CreateCategoryDto, UpdateCategoryDto } from './dto/catalog.dto';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  listCategories() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(dto: CreateCategoryDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.category.findUnique({ where: { code } });
    if (existing) throw new ConflictException('Category code already exists');

    return this.prisma.category.create({
      data: {
        code,
        name: dto.name.trim(),
        nameAr: dto.nameAr.trim(),
      },
    });
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Category not found');

    return this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.nameAr ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  listBrands() {
    return this.prisma.brand.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async createBrand(dto: CreateBrandDto) {
    const name = dto.name.trim();
    const existing = await this.prisma.brand.findUnique({ where: { name } });
    if (existing) throw new ConflictException('Brand already exists');

    return this.prisma.brand.create({
      data: {
        name,
        nameAr: dto.nameAr.trim(),
        origin: dto.origin?.trim(),
      },
    });
  }
}

