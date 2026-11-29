import { MemberStatus } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ListQueryDto } from '../../common/list';

/**
 * Alta de afiliado (CU-AFI-001). Sin `password` → `ChangeMe123!` temporal (RN-ASI-003).
 */
export class CreateMemberDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  document?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsUUID('4')
  branchId?: string;
}

export class CreateCustomerDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;
}

/**
 * Alta self-service desde la web del gym: datos del comprador + plan o productos.
 * El email es el de la cuenta Faciliter.
 */
export class StartMemberSignupItemDto {
  @IsUUID()
  id!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class StartMemberSignupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  tenantSlug!: string;

  @IsOptional()
  @IsUUID()
  packId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => StartMemberSignupItemDto)
  items?: StartMemberSignupItemDto[];

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(40)
  document!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;
}

/**
 * Edición de ficha (CU-AFI-002). No cambia status ni password.
 */
export class UpdateMemberDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(40)
  document?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  imageUrl?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  branchId?: string | null;
}

/**
 * Baja / suspensión / reactivación (CU-AFI-003).
 */
export class UpdateMemberStatusDto {
  @IsEnum(MemberStatus)
  status!: MemberStatus;
}

/**
 * Query de listado de afiliados (CU-AFI-001).
 *
 * @remarks `q` busca en email, name y document. `orderBy` acepta
 * `createdAt`, `name`, `email` y `status` (whitelist en el servicio).
 */
export class ListMembersQueryDto extends ListQueryDto {
  @IsOptional()
  @IsEnum(MemberStatus)
  status?: MemberStatus;
}

export class ListCustomersQueryDto extends ListQueryDto {}
