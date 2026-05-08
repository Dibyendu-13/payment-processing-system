# Payment Orchestration Backend

Production-oriented payment processing backend built with NestJS, PostgreSQL, Prisma, Redis, BullMQ, and Jest.

## Architecture

This system models a payment orchestrator rather than a CRUD service. Requests create an immutable payment intent, persist an idempotency record, and enqueue asynchronous execution. A worker owns the payment execution path while webhook ingestion is handled independently and reconciled asynchronously.

### Folder Structure

```text
src/
  modules/
    payments/
    gateway/
    webhooks/
    queues/
    workers/
    common/
  prisma/
  test/
```

### State Machine

Allowed transitions:
- `PENDING -> PROCESSING`
- `PROCESSING -> SUCCESS`
- `PROCESSING -> FAILED`
- `FAILED -> PROCESSING`

Disallowed transitions are rejected centrally in `src/modules/common/state-machine.ts`.

### Concurrency Strategy

- Idempotency key is enforced at the database layer with a unique constraint.
- Critical state changes use transactions.
- Payment execution uses row-level locking via `SELECT ... FOR UPDATE`.
- Duplicate queue jobs are prevented with deterministic BullMQ `jobId`s.
- Webhook delivery is deduplicated by webhook event id.

### Retry Strategy

- Worker retries are queue-managed.
- Exponential backoff is applied at the job level.
- Failed attempts never create a second successful payment because updates only apply if the payment is still in a valid state.
- Timeouts are treated as non-terminal transport failures and reconciled separately.

### Webhook Reconciliation

- Duplicate webhook deliveries are ignored through webhook event upserts.
- Early callbacks are stored even if the payment row is not yet in its final state.
- Conflicting states are resolved by validating the payment state machine before applying updates.
- A reconciliation cron marks stale `PROCESSING` payments as failed so the system can recover from partial failures.

### Failure Handling

- Gateway timeouts do not overwrite successful terminal states.
- The worker only mutates a payment if it still holds the `PROCESSING` state.
- Webhooks and worker outcomes are both idempotent.

### Tradeoffs

- This implementation favors correctness and clarity over aggressive optimization.
- An in-memory rate limiter is included for demonstration, but Redis-backed rate limiting would be preferred in a multi-instance deployment.
- The gateway simulator is intentionally nondeterministic to exercise failure paths, so tests should mock it for exact behavior.

### Scaling Considerations

- Run multiple worker replicas with shared Redis.
- Keep the queue names stable to preserve operational semantics.
- Use Postgres as the source of truth and Redis only for queueing and transient orchestration.
- If throughput grows, separate payment execution and webhook reconciliation into dedicated worker pools.

## Local Run

1. Copy `.env.example` to `.env`.
2. Start infrastructure:
   ```bash
   docker compose up -d postgres redis
   ```
3. Install dependencies and generate Prisma client:
   ```bash
   npm install
   npm run prisma:generate
   npm run prisma:migrate
   ```
4. Start the app:
   ```bash
   npm run start:dev
   ```

Swagger is available at `/docs`.

## API Examples

### Create Payment

```bash
curl -X POST http://localhost:3000/payments \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: pay-123' \
  -d '{"merchantId":"m_1","idempotencyKey":"pay-123","amount":1000,"currency":"INR"}'
```

### Fetch Payment

```bash
curl http://localhost:3000/payments/<paymentId>
```

### Webhook

```bash
curl -X POST http://localhost:3000/webhooks/gateway \
  -H 'Content-Type: application/json' \
  -H 'X-Webhook-Id: wh_1' \
  -d '{"gatewayRef":"gw_x","eventType":"payment.succeeded"}'
```

## Sequence Diagram

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant DB
  participant Queue
  participant Worker
  participant Gateway
  participant Webhook

  Client->>API: Create payment with idempotency key
  API->>DB: Insert payment + idempotency record in transaction
  API->>Queue: Enqueue payment job
  Worker->>DB: Lock payment row
  Worker->>Gateway: Charge payment
  Gateway-->>Worker: Success/Failure/Timeout
  Worker->>DB: Commit terminal state
  Gateway-->>Webhook: Duplicate/early callback
  Webhook->>DB: Upsert event and reconcile state
```

## Tests

```bash
npm test
```

Useful variants:

```bash
npm run test:unit
npm run test:integration
```

Coverage now includes:
- state machine validation
- idempotency hashing
- payment service idempotency edge cases
- Redis-backed rate limiting behavior
- circuit breaker behavior
- webhook reconciliation flow

The structure is ready for container-backed integration tests against Postgres and Redis when you point the test runner at disposable infrastructure.

### Integration Tests

Fast path:

```bash
npm run test:docker
```

That command:
- starts Postgres and Redis with `docker-compose.test.yml`
- waits for both services to accept connections
- runs Prisma generate
- runs the Prisma migration
- executes the integration tests

If you want to do it manually:

```bash
docker compose -f docker-compose.test.yml up -d postgres redis
```

Then run:

```bash
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/payments?schema=public"
export REDIS_URL="redis://localhost:6379"
npm run prisma:generate
npm run prisma:migrate
npm run test:integration
```

These tests exercise:
- database-backed idempotency
- transaction and row-lock behavior
- duplicate webhook handling
- early webhook reconciliation
- worker-driven terminal state updates
