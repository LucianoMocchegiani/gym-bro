import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { rateLimitRule } from './rate-limit';
import { RateLimitService } from './rate-limit.service';

type RequestWithUser = Request & { user?: { userId: string } };

/** Corta con 429 la petición que agotó el tope por minuto de su bucket. */
@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  constructor(private readonly limits: RateLimitService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const rule = rateLimitRule(req, req.user);
    if (!rule) return next.handle();

    if (!this.limits.allow(rule.key, rule.limit)) {
      const retryAfter = this.limits.retryAfterSeconds(rule.key);
      context
        .switchToHttp()
        .getResponse<{ setHeader(name: string, value: string): void }>()
        .setHeader('Retry-After', String(retryAfter));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Demasiadas peticiones. Probá de nuevo en unos segundos.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return next.handle();
  }
}
