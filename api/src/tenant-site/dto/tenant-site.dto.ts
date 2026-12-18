import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { SITE_LIMITS } from '../tenant-site.constants';
import {
  SITE_BUTTON_TARGETS,
  SITE_FOCUS_X,
  SITE_FOCUS_Y,
  SITE_OVERLAYS,
  SITE_TONES,
  type SiteButtonTarget,
  type SiteFocusX,
  type SiteFocusY,
  type SiteOverlay,
  type SiteTone,
} from '../tenant-site.types';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export class SiteImageDto {
  /** URL pública del R2 del tenant (la valida el servicio). */
  @IsString()
  @MaxLength(SITE_LIMITS.url.max)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(SITE_LIMITS.imageAlt.max)
  alt?: string | null;

  @IsIn(SITE_FOCUS_X)
  focusX!: SiteFocusX;

  @IsIn(SITE_FOCUS_Y)
  focusY!: SiteFocusY;
}

/** Colores de un bloque en un tema (claro u oscuro). */
export class SiteThemeColorsDto {
  @IsIn(SITE_TONES)
  tone!: SiteTone;

  @IsOptional()
  @Matches(HEX_COLOR, { message: 'accent must be #rrggbb' })
  accent?: string | null;

  @IsIn(SITE_OVERLAYS)
  overlay!: SiteOverlay;
}

/** Fondo comunes a hero y slide: imagen compartida y colores por tema. */
class SiteVisualDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => SiteImageDto)
  image?: SiteImageDto | null;

  @ValidateNested()
  @Type(() => SiteThemeColorsDto)
  light!: SiteThemeColorsDto;

  @ValidateNested()
  @Type(() => SiteThemeColorsDto)
  dark!: SiteThemeColorsDto;
}

export class SiteButtonDto {
  @IsString()
  @Length(SITE_LIMITS.buttonLabel.min, SITE_LIMITS.buttonLabel.max)
  label!: string;

  @IsIn(SITE_BUTTON_TARGETS)
  target!: SiteButtonTarget;

  @IsOptional()
  @IsUUID()
  packId?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(SITE_LIMITS.url.max)
  url?: string | null;
}

/** Los enlaces sociales deben ser HTTPS; el servicio valida su dominio. */
export class SiteSocialLinksDto {
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(SITE_LIMITS.url.max)
  facebook?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(SITE_LIMITS.url.max)
  x?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(SITE_LIMITS.url.max)
  tiktok?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(SITE_LIMITS.url.max)
  instagram?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(SITE_LIMITS.url.max)
  whatsapp?: string | null;
}

export class SiteHeroDto extends SiteVisualDto {
  @IsString()
  @Length(SITE_LIMITS.heroTitle.min, SITE_LIMITS.heroTitle.max)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(SITE_LIMITS.heroSubtitle.max)
  subtitle?: string | null;
}

export class SiteSlideDto extends SiteVisualDto {
  @IsString()
  @Length(1, SITE_LIMITS.id.max)
  id!: string;

  @IsString()
  @Length(SITE_LIMITS.slideTitle.min, SITE_LIMITS.slideTitle.max)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(SITE_LIMITS.slideBody.max)
  body?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => SiteButtonDto)
  button?: SiteButtonDto | null;
}

export class SiteSliderDto {
  @IsString()
  @Length(1, SITE_LIMITS.id.max)
  id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(SITE_LIMITS.sliderTitle.max)
  title?: string | null;

  @IsArray()
  @ArrayMinSize(SITE_LIMITS.slides.min)
  @ArrayMaxSize(SITE_LIMITS.slides.max)
  @ValidateNested({ each: true })
  @Type(() => SiteSlideDto)
  slides!: SiteSlideDto[];
}

/**
 * `PUT /tenant-site`: reemplaza todo el contenido (guardar = publicar).
 *
 * @remarks Aquí solo forma y largos; contraste, imágenes del tenant y destinos
 * de botón los valida {@link TenantSiteService}.
 */
export class PutTenantSiteDto {
  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR, { message: 'themeColor must be #rrggbb' })
  themeColor?: string | null;

  /** Color del texto de los botones; null = lo elige la web por contraste. */
  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR, { message: 'buttonTextColor must be #rrggbb' })
  buttonTextColor?: string | null;

  /** Ícono público subido a la carpeta `site`; si se omite, se conserva. */
  @IsOptional()
  @IsString()
  @MaxLength(SITE_LIMITS.url.max)
  brandIcon?: string | null;

  /** Correo público de contacto; si se omite, se conserva. */
  @IsOptional()
  @IsEmail()
  @MaxLength(SITE_LIMITS.contactEmail.max)
  contactEmail?: string | null;

  /** Si se omite, se conservan los enlaces existentes. */
  @IsOptional()
  @ValidateNested()
  @Type(() => SiteSocialLinksDto)
  socialLinks?: SiteSocialLinksDto;

  @ValidateNested()
  @Type(() => SiteHeroDto)
  hero!: SiteHeroDto;

  @IsArray()
  @ArrayMaxSize(SITE_LIMITS.sliders.max)
  @ValidateNested({ each: true })
  @Type(() => SiteSliderDto)
  sliders!: SiteSliderDto[];
}
