import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

@Injectable()
export class CorrelationContext {
  private readonly storage = new AsyncLocalStorage<{ correlationId: string }>();

  run<T>(correlationId: string, fn: () => T): T {
    return this.storage.run({ correlationId }, fn);
  }

  get correlationId(): string | undefined {
    return this.storage.getStore()?.correlationId;
  }
}
