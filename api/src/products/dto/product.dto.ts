import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ListQueryDto } from '../../common/list';
import { PRODUCT_CATEGORY_CODES } from '../product-categories';

const MAX_INTEGER = 2_147_483_647;
// shortcut: validates GTIN length and digits, not its check digit; add checksum validation before bulk imports.
const GTIN_PATTERN = /^(?:\d{8}|\d{12,14})$/;
const ATTRIBUTE_TYPES = ['TEXT', 'NUMBER', 'BOOLEAN'] as const;

export class ListPublicProductsQueryDto extends ListQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(PRODUCT_CATEGORY_CODES)
  categoryCode?: (typeof PRODUCT_CATEGORY_CODES)[number];
}

export class ListProductsQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number;

  @IsOptional()
  @IsIn(['true', 'false'])
  active?: string;
}

export class ListProductAttributeDefinitionsQueryDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]+$/)
  categoryCode?: string;
}

export class CreateProductAttributeDefinitionDto {
  @IsOptional()
  @IsString()
  @IsIn(PRODUCT_CATEGORY_CODES)
  categoryCode?: string | null;

  @IsString()
  @Matches(/^[a-z][a-z0-9_]{0,63}$/)
  key!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label!: string;

  @IsString()
  @IsIn(ATTRIBUTE_TYPES)
  valueType!: (typeof ATTRIBUTE_TYPES)[number];

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

export class CreateProductDto {
  @IsString()
  @IsIn(PRODUCT_CATEGORY_CODES)
  categoryCode!: (typeof PRODUCT_CATEGORY_CODES)[number];

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsInt()
  @Min(0)
  @Max(MAX_INTEGER)
  price!: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  imageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  brand?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string | null;

  @IsOptional()
  @IsString()
  @Matches(GTIN_PATTERN)
  gtin?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  weightGrams?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  lengthMm?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  widthMm?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  heightMm?: number | null;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;
}

export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @IsIn(PRODUCT_CATEGORY_CODES)
  categoryCode?: (typeof PRODUCT_CATEGORY_CODES)[number] | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_INTEGER)
  price?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  imageUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  brand?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string | null;

  @IsOptional()
  @IsString()
  @Matches(GTIN_PATTERN)
  gtin?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  weightGrams?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  lengthMm?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  widthMm?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  heightMm?: number | null;

  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateStockAdjustmentDto {
  @IsString()
  @IsIn(['IN', 'OUT'])
  type!: 'IN' | 'OUT';

  @IsInt()
  @Min(1)
  @Max(MAX_INTEGER)
  quantity!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
