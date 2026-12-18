import { Injectable } from '@nestjs/common';
import { RATE_LIMIT_WINDOW_MS } from './rate-limit';

/**
 * Contador de ventana fija por bucket.
 *
 * @remarks En memoria del proceso: con una sola instancia de API alcanza.
 * shortcut: el conteo no se comparte entre instancias; pasar a Redis si se escala la API.
 */
@Injectable()
export class RateLimitService {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  /** `true` si la petición entra; `false` si agotó el tope del minuto. */
  allow(key: string, limit: number): boolean {
    const now = Date.now();
    const current = this.buckets.get(key);
    if (!current || current.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      this.prune(now);
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  }

  /** Segundos hasta que se libera el bucket (para `Retry-After`). */
  retryAfterSeconds(key: string): number {
    const current = this.buckets.get(key);
    if (!current) return 1;
    return Math.max(1, Math.ceil((current.resetAt - Date.now()) / 1000));
  }

  private prune(now: number): void {
    if (this.buckets.size < 10_000) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}
