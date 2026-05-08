import { RedisRateLimitGuard } from '../src/modules/common/rate-limit.guard';

describe('RedisRateLimitGuard', () => {
  it('blocks after threshold', async () => {
    const store = new Map<string, number>();
    const redis = {
      client: {
        incr: jest.fn(async (key: string) => {
          const current = (store.get(key) ?? 0) + 1;
          store.set(key, current);
          return current;
        }),
        expire: jest.fn(async () => true)
      }
    };
    const guard = new RedisRateLimitGuard(redis as any);
    const ctx: any = {
      switchToHttp: () => ({
        getRequest: () => ({ ip: '127.0.0.1', route: { path: '/payments' }, url: '/payments' })
      })
    };
    for (let i = 0; i < 120; i += 1) {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    }
    await expect(guard.canActivate(ctx)).rejects.toThrow();
  });
});
