import { CanActivate, ExecutionContext, Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { RedisService } from './redis.service';

@Injectable()
export class RedisRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const bucket = `rl:${req.ip}:${req.route?.path ?? req.url}`;
    const current = await this.redis.client.incr(bucket);
    if (current === 1) {
      await this.redis.client.expire(bucket, 60);
    }
    if (current > 120) {
      throw new HttpException('Rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
