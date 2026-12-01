import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { normalizeListQuery, toListResult } from '../common/list';
import { PrismaService } from '../prisma/prisma.service';
import { UploadService } from '../upload/upload.service';
import {
  CreateProductAttributeDefinitionDto,
  CreateProductDto,
  CreateStockAdjustmentDto,
  ListProductAttributeDefinitionsQueryDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/product.dto';
import { validateProductAttributes } from './product-attributes';
import { assertCompleteDimensions } from './product-catalog-validation';
import { calculateStockAfter } from './stock';

type ProductRow = {
  id: string;
  tenant_id: string;
  category_code: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  sku: string | null;
  brand: string | null;
  model: string | null;
  gtin: string | null;
  weight_grams: number | null;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  attributes: Record<string, unknown>;
  stock_quantity: number;
  active: boolean;
  created_at: Date;
  updated_at: Date;
};
type MovementRow = {
  id: string;
  type: 'IN' | 'OUT';
  quantity: number;
  quantity_delta: number;
  quantity_after: number;
  reason: string;
  created_by_staff_id: string | null;
  created_by_name: string | null;
  created_at: Date;
};
type AttributeDefinitionRow = {
  id: string;
  category_code: string | null;
  key: string;
  label: string;
  value_type: 'TEXT' | 'NUMBER' | 'BOOLEAN';
  required: boolean;
};
type AttributeValue = {
  definitionId: string;
  value: string | number | boolean;
};

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly upload: UploadService,
  ) {}

  async listCategories() {
    return this.prisma.$queryRaw<{ code: string; name: string }[]>`
      SELECT code, name FROM faciliter_product_categories ORDER BY sort_order`;
  }

  async listAttributeDefinitions(
    tenantId: string,
    query: ListProductAttributeDefinitionsQueryDto,
  ) {
    const rows = await this.prisma.$queryRaw<AttributeDefinitionRow[]>`
      SELECT id, category_code, key, label, value_type, required
      FROM product_attribute_definitions
      WHERE tenant_id = ${tenantId}::uuid
        AND (category_code IS NULL OR category_code = ${query.categoryCode ?? null})
      ORDER BY category_code NULLS FIRST, label`;
    return rows.map((row) => this.attributeDefinition(row));
  }

  async createAttributeDefinition(
    tenantId: string,
    dto: CreateProductAttributeDefinitionDto,
  ) {
    const key = dto.key.trim().toLowerCase();
    const label = dto.label.trim();
    if (!label) throw new BadRequestException('El nombre es obligatorio.');
    const [existing] = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM product_attribute_definitions
      WHERE tenant_id = ${tenantId}::uuid AND lower(key) = ${key}`;
    if (existing) {
      throw new ConflictException('Ya existe un atributo con esa clave.');
    }
    try {
      const [row] = await this.prisma.$queryRaw<AttributeDefinitionRow[]>`
        INSERT INTO product_attribute_definitions
          (id, tenant_id, category_code, key, label, value_type, required)
        VALUES (
          ${randomUUID()}::uuid, ${tenantId}::uuid, ${dto.categoryCode ?? null},
          ${key}, ${label}, ${dto.valueType}, ${dto.required ?? false}
        )
        RETURNING id, category_code, key, label, value_type, required`;
      return this.attributeDefinition(row);
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException('Ya existe un atributo con esa clave.');
      }
      throw error;
    }
  }

  async list(tenantId: string, query: ListProductsQueryDto) {
    const n = normalizeListQuery(query);
    const filter = Prisma.sql`
      AND (${n.q ?? null}::text IS NULL OR p.name ILIKE '%' || ${n.q ?? ''} || '%')
      ${
        query.active === undefined
          ? Prisma.empty
          : Prisma.sql`AND p.active = ${query.active === 'true'}`
      }
    `;
    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<ProductRow[]>`
        SELECT p.*, COALESCE(a.attributes, '{}'::jsonb) AS attributes
        FROM products p
        LEFT JOIN LATERAL (
          SELECT jsonb_object_agg(d.key, v.value) AS attributes
          FROM product_attribute_values v
          JOIN product_attribute_definitions d
            ON d.tenant_id = v.tenant_id AND d.id = v.definition_id
          WHERE v.tenant_id = p.tenant_id AND v.product_id = p.id
        ) a ON true
        WHERE p.tenant_id = ${tenantId}::uuid ${filter}
        ORDER BY p.created_at DESC LIMIT ${n.take} OFFSET ${n.skip}`,
      this.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT count(*) AS count FROM products p
        WHERE p.tenant_id = ${tenantId}::uuid ${filter}`,
    ]);
    return toListResult(
      rows.map((row) => this.detail(row)),
      Number(count[0]?.count ?? 0),
      n.page,
      n.pageSize,
    );
  }

  async get(tenantId: string, productId: string) {
    return this.detail(await this.findProduct(tenantId, productId));
  }

  async create(tenantId: string, dto: CreateProductDto) {
    const name = dto.name.trim();
    if (name.length < 2) {
      throw new BadRequestException('El nombre es demasiado corto.');
    }
    assertCompleteDimensions(dto.lengthMm, dto.widthMm, dto.heightMm);
    this.assertImage(tenantId, dto.imageUrl);
    const attributes = await this.resolveAttributes(
      tenantId,
      dto.categoryCode,
      dto.attributes ?? {},
    );
    const id = randomUUID();
    try {
      await this.prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO products
            (id, tenant_id, category_code, name, description, price, image_url,
             sku, brand, model, gtin, weight_grams, length_mm, width_mm, height_mm)
          VALUES (
            ${id}::uuid, ${tenantId}::uuid, ${dto.categoryCode}, ${name},
            ${dto.description?.trim() || null}, ${dto.price}, ${dto.imageUrl ?? null},
            ${this.clean(dto.sku)?.toUpperCase() ?? null}, ${this.clean(dto.brand)},
            ${this.clean(dto.model)}, ${dto.gtin ?? null}, ${dto.weightGrams ?? null},
            ${dto.lengthMm ?? null}, ${dto.widthMm ?? null}, ${dto.heightMm ?? null}
          ) RETURNING id`;
        if (!row) throw new Error('No se pudo crear el producto.');
        await this.replaceAttributeValues(tx, tenantId, id, attributes);
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException('Ya existe un producto con ese SKU.');
      }
      throw error;
    }
    return this.get(tenantId, id);
  }

  async update(tenantId: string, productId: string, dto: UpdateProductDto) {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException(
        'Indicá al menos un campo para actualizar.',
      );
    }
    if (dto.name !== undefined && dto.name.trim().length < 2) {
      throw new BadRequestException('El nombre es demasiado corto.');
    }
    const before = await this.findProduct(tenantId, productId);
    const imageUrl =
      dto.imageUrl === undefined ? before.image_url : dto.imageUrl;
    this.assertImage(tenantId, imageUrl);
    const dimensions = {
      lengthMm: dto.lengthMm === undefined ? before.length_mm : dto.lengthMm,
      widthMm: dto.widthMm === undefined ? before.width_mm : dto.widthMm,
      heightMm: dto.heightMm === undefined ? before.height_mm : dto.heightMm,
    };
    assertCompleteDimensions(
      dimensions.lengthMm,
      dimensions.widthMm,
      dimensions.heightMm,
    );
    const categoryCode =
      dto.categoryCode === undefined ? before.category_code : dto.categoryCode;
    const attributes = await this.resolveAttributes(
      tenantId,
      categoryCode,
      dto.attributes ?? before.attributes,
    );
    const sets = [
      dto.categoryCode === undefined
        ? null
        : Prisma.sql`category_code = ${dto.categoryCode}`,
      dto.name === undefined ? null : Prisma.sql`name = ${dto.name.trim()}`,
      dto.description === undefined
        ? null
        : Prisma.sql`description = ${this.clean(dto.description)}`,
      dto.price === undefined ? null : Prisma.sql`price = ${dto.price}`,
      dto.imageUrl === undefined
        ? null
        : Prisma.sql`image_url = ${dto.imageUrl}`,
      dto.sku === undefined
        ? null
        : Prisma.sql`sku = ${this.clean(dto.sku)?.toUpperCase() ?? null}`,
      dto.brand === undefined
        ? null
        : Prisma.sql`brand = ${this.clean(dto.brand)}`,
      dto.model === undefined
        ? null
        : Prisma.sql`model = ${this.clean(dto.model)}`,
      dto.gtin === undefined ? null : Prisma.sql`gtin = ${dto.gtin}`,
      dto.weightGrams === undefined
        ? null
        : Prisma.sql`weight_grams = ${dto.weightGrams}`,
      dto.lengthMm === undefined
        ? null
        : Prisma.sql`length_mm = ${dto.lengthMm}`,
      dto.widthMm === undefined ? null : Prisma.sql`width_mm = ${dto.widthMm}`,
      dto.heightMm === undefined
        ? null
        : Prisma.sql`height_mm = ${dto.heightMm}`,
      dto.active === undefined ? null : Prisma.sql`active = ${dto.active}`,
    ].filter((part): part is Prisma.Sql => part !== null);
    const setSql = sets.length
      ? Prisma.join([...sets, Prisma.sql`updated_at = now()`])
      : Prisma.sql`updated_at = now()`;
    try {
      await this.prisma.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          UPDATE products SET ${setSql}
          WHERE id = ${productId}::uuid AND tenant_id = ${tenantId}::uuid
          RETURNING id`;
        if (!row) throw new NotFoundException('Producto no encontrado.');
        await this.replaceAttributeValues(tx, tenantId, productId, attributes);
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException('Ya existe un producto con ese SKU.');
      }
      throw error;
    }
    if (dto.imageUrl !== undefined) {
      await this.upload.replaceOwnedPublicImage(
        tenantId,
        before.image_url,
        dto.imageUrl,
      );
    }
    return this.get(tenantId, productId);
  }

  async remove(tenantId: string, productId: string): Promise<void> {
    const product = await this.findProduct(tenantId, productId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM products
        WHERE id = ${productId}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE`;
      const [usage] = await tx.$queryRaw<{ count: bigint }[]>`
        SELECT count(*) AS count FROM product_stock_movements
        WHERE product_id = ${productId}::uuid AND tenant_id = ${tenantId}::uuid`;
      if (Number(usage?.count ?? 0) > 0) {
        throw new ConflictException(
          'El producto tiene historial de stock; archiválo para conservarlo.',
        );
      }
      await tx.$executeRaw`
        DELETE FROM products
        WHERE id = ${productId}::uuid AND tenant_id = ${tenantId}::uuid`;
    });
    await this.upload.replaceOwnedPublicImage(
      tenantId,
      product.image_url,
      null,
    );
  }

  async adjustStock(
    tenantId: string,
    productId: string,
    dto: CreateStockAdjustmentDto,
    staffUserId: string,
  ) {
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('El motivo es obligatorio.');
    const movement = await this.prisma.$transaction(async (tx) => {
      const [product] = await tx.$queryRaw<ProductRow[]>`
        SELECT p.*, '{}'::jsonb AS attributes FROM products p
        WHERE p.id = ${productId}::uuid AND p.tenant_id = ${tenantId}::uuid
        FOR UPDATE`;
      if (!product) throw new NotFoundException('Producto no encontrado.');
      const next = calculateStockAfter(
        product.stock_quantity,
        dto.type,
        dto.quantity,
      );
      if (next === null) {
        throw new BadRequestException(
          'El ajuste no puede dejar el stock por debajo de cero.',
        );
      }
      const delta = dto.type === 'IN' ? dto.quantity : -dto.quantity;
      await tx.$executeRaw`
        UPDATE products SET stock_quantity = ${next}, updated_at = now()
        WHERE id = ${productId}::uuid AND tenant_id = ${tenantId}::uuid`;
      const [row] = await tx.$queryRaw<MovementRow[]>`
        INSERT INTO product_stock_movements
          (id, tenant_id, product_id, type, quantity, quantity_delta,
           quantity_after, reason, created_by_staff_id)
        VALUES (
          ${randomUUID()}::uuid, ${tenantId}::uuid, ${productId}::uuid,
          ${dto.type}, ${dto.quantity}, ${delta}, ${next}, ${reason},
          ${staffUserId}::uuid
        ) RETURNING *, NULL::text AS created_by_name`;
      return this.movement(row);
    });
    return { product: await this.get(tenantId, productId), movement };
  }

  async listMovements(
    tenantId: string,
    productId: string,
    query: ListProductsQueryDto,
  ) {
    await this.findProduct(tenantId, productId);
    const n = normalizeListQuery(query);
    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<MovementRow[]>`
        SELECT m.*, COALESCE(s.name, s.email) AS created_by_name
        FROM product_stock_movements m
        LEFT JOIN staff_users s
          ON s.id = m.created_by_staff_id AND s.tenant_id = m.tenant_id
        WHERE m.tenant_id = ${tenantId}::uuid
          AND m.product_id = ${productId}::uuid
        ORDER BY m.created_at DESC LIMIT ${n.take} OFFSET ${n.skip}`,
      this.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT count(*) AS count FROM product_stock_movements
        WHERE tenant_id = ${tenantId}::uuid AND product_id = ${productId}::uuid`,
    ]);
    return toListResult(
      rows.map((row) => this.movement(row)),
      Number(count[0]?.count ?? 0),
      n.page,
      n.pageSize,
    );
  }

  async uploadImage(
    tenantId: string,
    file: { mimetype: string; size: number; buffer: Buffer },
  ) {
    return this.upload.uploadImage(file, 'products', tenantId);
  }

  private async findProduct(
    tenantId: string,
    productId: string,
  ): Promise<ProductRow> {
    const [row] = await this.prisma.$queryRaw<ProductRow[]>`
      SELECT p.*, COALESCE(a.attributes, '{}'::jsonb) AS attributes
      FROM products p
      LEFT JOIN LATERAL (
        SELECT jsonb_object_agg(d.key, v.value) AS attributes
        FROM product_attribute_values v
        JOIN product_attribute_definitions d
          ON d.tenant_id = v.tenant_id AND d.id = v.definition_id
        WHERE v.tenant_id = p.tenant_id AND v.product_id = p.id
      ) a ON true
      WHERE p.id = ${productId}::uuid AND p.tenant_id = ${tenantId}::uuid`;
    if (!row) throw new NotFoundException('Producto no encontrado.');
    return row;
  }

  private async resolveAttributes(
    tenantId: string,
    categoryCode: string | null,
    values: Record<string, unknown>,
  ): Promise<AttributeValue[]> {
    const definitions = await this.prisma.$queryRaw<AttributeDefinitionRow[]>`
      SELECT id, category_code, key, label, value_type, required
      FROM product_attribute_definitions
      WHERE tenant_id = ${tenantId}::uuid
        AND (category_code IS NULL OR category_code = ${categoryCode})`;
    return validateProductAttributes(definitions, values);
  }

  private async replaceAttributeValues(
    tx: Prisma.TransactionClient,
    tenantId: string,
    productId: string,
    attributes: AttributeValue[],
  ) {
    await tx.$executeRaw`
      DELETE FROM product_attribute_values
      WHERE tenant_id = ${tenantId}::uuid AND product_id = ${productId}::uuid`;
    for (const attribute of attributes) {
      await tx.$executeRaw`
        INSERT INTO product_attribute_values
          (tenant_id, product_id, definition_id, value)
        VALUES (
          ${tenantId}::uuid, ${productId}::uuid, ${attribute.definitionId}::uuid,
          ${JSON.stringify(attribute.value)}::jsonb
        )`;
    }
  }

  private clean(value: string | null | undefined): string | null {
    return value?.trim() || null;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2002' ||
        (error.code === 'P2010' && error.meta?.code === '23505'))
    );
  }

  private assertImage(
    tenantId: string,
    imageUrl: string | null | undefined,
  ): void {
    if (
      imageUrl &&
      !this.upload.isOwnedPublicImage(tenantId, imageUrl, 'products')
    ) {
      throw new BadRequestException(
        'La imagen no pertenece al catálogo de este tenant.',
      );
    }
  }

  private attributeDefinition(row: AttributeDefinitionRow) {
    return {
      id: row.id,
      categoryCode: row.category_code,
      key: row.key,
      label: row.label,
      valueType: row.value_type,
      required: row.required,
    };
  }

  private detail(row: ProductRow) {
    return {
      id: row.id,
      categoryCode: row.category_code,
      name: row.name,
      description: row.description,
      price: row.price,
      imageUrl: row.image_url,
      sku: row.sku,
      brand: row.brand,
      model: row.model,
      gtin: row.gtin,
      weightGrams: row.weight_grams,
      lengthMm: row.length_mm,
      widthMm: row.width_mm,
      heightMm: row.height_mm,
      attributes: row.attributes,
      stockQuantity: row.stock_quantity,
      active: row.active,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  private movement(row: MovementRow) {
    return {
      id: row.id,
      type: row.type,
      quantity: row.quantity,
      quantityDelta: row.quantity_delta,
      quantityAfter: row.quantity_after,
      reason: row.reason,
      createdBy: row.created_by_name,
      createdAt: row.created_at.toISOString(),
    };
  }
}
