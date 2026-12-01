import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeListQuery, toListResult } from '../common/list';
import type { ListPublicProductsQueryDto } from './dto/product.dto';
import { PrismaService } from '../prisma/prisma.service';

type PublicProductRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
};

type ProductCategoryRow = { code: string; name: string };

@Injectable()
export class PublicProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async listCategories(tenantId: string): Promise<ProductCategoryRow[]> {
    return this.prisma.$queryRaw<ProductCategoryRow[]>`
      SELECT DISTINCT c.code, c.name
      FROM faciliter_product_categories c
      JOIN products p ON p.category_code = c.code
      WHERE p.tenant_id = ${tenantId}::uuid AND p.active = true
      ORDER BY c.name`;
  }

  async list(tenantId: string, query: ListPublicProductsQueryDto) {
    const n = normalizeListQuery(query);
    const conditions = [
      Prisma.sql`tenant_id = ${tenantId}::uuid`,
      Prisma.sql`active = true`,
    ];
    if (n.q) {
      conditions.push(
        Prisma.sql`(position(${n.q.toLowerCase()} in lower(name)) > 0 OR position(${n.q.toLowerCase()} in lower(coalesce(description, ''))) > 0)`,
      );
    }
    if (query.categoryCode) {
      conditions.push(Prisma.sql`category_code = ${query.categoryCode}`);
    }
    const where = Prisma.join(conditions, ' AND ');
    const [count] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) AS count FROM products WHERE ${where}`;
    const total = Number(count?.count ?? 0);
    const page = Math.min(n.page, Math.max(1, Math.ceil(total / n.pageSize)));
    const rows = await this.prisma.$queryRaw<PublicProductRow[]>`
      SELECT id, name, description, price, image_url FROM products
      WHERE ${where}
      ORDER BY created_at DESC LIMIT ${n.take} OFFSET ${(page - 1) * n.pageSize}`;
    return toListResult(
      rows.map(({ id, name, description, price, image_url }) => ({
        id,
        name,
        description,
        price,
        imageUrl: image_url,
      })),
      total,
      page,
      n.pageSize,
    );
  }
}
