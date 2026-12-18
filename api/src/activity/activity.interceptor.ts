import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { AuthUser } from '../auth/auth.types';
import { ActivityService } from './activity.service';
import { classifyRequest } from './classify-request';

type RequestWithUser = Request & { user?: AuthUser };

/** Cuenta cada petición por tenant, superficie y tipo de actor. */
@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(private readonly activity: ActivityService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const hit = classifyRequest(req.path, req.user);
    if (hit) void this.activity.record(hit).catch(() => undefined);
    return next.handle();
  }
}
