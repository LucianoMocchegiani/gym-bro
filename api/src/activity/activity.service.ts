import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  businessYmdOf,
  formatBusinessDate,
  parseBusinessDate,
} from '../common/business-date';
import {
  ActivityActor,
  ActivityHit,
  ActivityRow,
  ActivitySurface,
} from './activity.types';

const FLUSH_MS = 30_000;

type Bucket = { tenantId: string; day: string; surface: string; actor: string };

/**
 * Buffer en memoria de peticiones por (tenant, día, superficie, actor) y
 * volcado periódico a `activity_daily`.
 *
 * @remarks Sin IP, URL ni identidad en lo que se persiste.
 * shortcut: el buffer vive en el proceso; con más de una instancia de la API
 * cada una cuenta lo suyo y un reinicio pierde hasta 30 s de conteos — pasar a
 * upsert directo o a Redis si se escala la API.
 */
@Injectable()
export class ActivityService implements OnModuleInit, OnApplicationShutdown {
  private buffer = new Map<string, Bucket & { requests: number }>();
  private slugs = new Map<string, string>();
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref?.();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }

  /** Clasifica y acumula una petición; nunca propaga errores al request. */
  async record(hit: ActivityHit): Promise<void> {
    const tenantId =
      hit.tenantId ?? (hit.slug ? await this.resolveSlug(hit.slug) : null);
    if (!tenantId) return;
    const day = businessYmdOf(new Date());
    const key = `${tenantId}|${day}|${hit.surface}|${hit.actor}`;
    const current = this.buffer.get(key);
    if (current) {
      current.requests += 1;
      return;
    }
    this.buffer.set(key, {
      tenantId,
      day,
      surface: hit.surface,
      actor: hit.actor,
      requests: 1,
    });
  }

  /** Vuelca el buffer a la tabla de contadores. */
  async flush(): Promise<void> {
    if (this.buffer.size === 0) return;
    const rows = [...this.buffer.values()];
    this.buffer = new Map();
    try {
      for (const r of rows) {
        await this.prisma.activityDaily.upsert({
          where: {
            tenantId_day_surface_actor: {
              tenantId: r.tenantId,
              day: new Date(`${r.day}T00:00:00.000Z`),
              surface: r.surface,
              actor: r.actor,
            },
          },
          create: {
            tenantId: r.tenantId,
            day: new Date(`${r.day}T00:00:00.000Z`),
            surface: r.surface,
            actor: r.actor,
            requests: r.requests,
          },
          update: { requests: { increment: r.requests } },
        });
      }
    } catch {
      // El contador es métrica: si falla el volcado no se reintenta ni corta la API.
    }
  }

  /** Actividad agregada en un rango de días BA (default: últimos 30 días). */
  async list(from?: string, to?: string): Promise<ActivityRow[]> {
    const end = parseBusinessDate(to ?? businessYmdOf(new Date()));
    const start = parseBusinessDate(
      from ?? businessYmdOf(new Date(end.getTime() - 29 * 86_400_000)),
    );
    const rows = await this.prisma.activityDaily.findMany({
      where: { day: { gte: start, lte: end } },
      orderBy: [{ day: 'asc' }, { requests: 'desc' }],
      include: { tenant: { select: { id: true, name: true } } },
    });
    return rows.map((r) => ({
      tenantId: r.tenantId,
      tenantName: r.tenant.name,
      day: formatBusinessDate(r.day),
      surface: r.surface as ActivitySurface,
      actor: r.actor as ActivityActor,
      requests: r.requests,
    }));
  }

  private async resolveSlug(slug: string): Promise<string | null> {
    const cached = this.slugs.get(slug);
    if (cached) return cached;
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      select: { id: true },
    });
    if (!tenant) return null;
    this.slugs.set(slug, tenant.id);
    return tenant.id;
  }
}
