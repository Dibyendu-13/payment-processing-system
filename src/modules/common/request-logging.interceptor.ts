import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Http');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const start = Date.now();
    const correlationId = req.correlationId;
    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log({
            correlationId,
            method: req.method,
            path: req.url,
            statusCode: res.statusCode,
            durationMs: Date.now() - start
          });
        },
        error: (error) => {
          this.logger.error({
            correlationId,
            method: req.method,
            path: req.url,
            durationMs: Date.now() - start,
            error: error?.message ?? 'unknown_error'
          });
        }
      })
    );
  }
}
