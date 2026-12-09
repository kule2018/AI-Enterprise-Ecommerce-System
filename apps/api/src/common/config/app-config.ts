import { registerAs } from '@nestjs/config';

const bool = (v: string | undefined, fallback: boolean): boolean => {
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
};

const int = (v: string | undefined, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const appConfig = registerAs('app', () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: int(process.env.API_PORT, 3000),
  prefix: process.env.API_PREFIX ?? '/api',
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
  rateLimitPerMinute: int(process.env.API_RATE_LIMIT_PER_MINUTE, 1200),
  circuitFailureThreshold: int(process.env.CIRCUIT_FAILURE_THRESHOLD, 5),
  circuitCooldownMs: int(process.env.CIRCUIT_COOLDOWN_MS, 30_000),
  currency: process.env.DEFAULT_CURRENCY ?? 'CNY',
  isProd: (process.env.NODE_ENV ?? 'development') === 'production',
}));

export const databaseConfig = registerAs('database', () => ({
  type: (process.env.DB_TYPE ?? 'sqljs') as 'sqljs' | 'mysql',
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: int(process.env.DB_PORT, 3306),
  username: process.env.DB_USERNAME ?? 'root',
  password: process.env.DB_PASSWORD ?? 'root',
  database: process.env.DB_DATABASE ?? 'ecommerce',
  synchronize: bool(process.env.DB_SYNCHRONIZE, true),
  logging: bool(process.env.DB_LOGGING, false),
  sqliteFile: process.env.SQLITE_FILE ?? 'data/ecommerce.sqlite',
}));

export const redisConfig = registerAs('redis', () => ({
  mode: (process.env.REDIS_MODE ?? 'memory') as 'memory' | 'redis',
  host: process.env.REDIS_HOST ?? '127.0.0.1',
  port: int(process.env.REDIS_PORT, 6379),
  password: process.env.REDIS_PASSWORD || undefined,
  db: int(process.env.REDIS_DB, 0),
}));

export const mqConfig = registerAs('mq', () => ({
  mode: (process.env.MQ_MODE ?? 'memory') as 'memory' | 'kafka',
  topics: {
    order: 'ecommerce.order.events',
    inventory: 'ecommerce.inventory.events',
    payment: 'ecommerce.payment.events',
    ai: 'ecommerce.ai.events',
  },
}));

export const jwtConfig = registerAs('jwt', () => ({
  secret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me-32-chars-minimum',
  accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '2h',
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  refreshSecret:
    process.env.JWT_REFRESH_SECRET ?? 'dev-only-refresh-secret-32-chars-minimum',
}));

export const tradeConfig = registerAs('trade', () => ({
  payTimeoutMs: int(process.env.ORDER_PAY_TIMEOUT_MS, 15 * 60 * 1000),
  stockReserveTtlMs: int(process.env.ORDER_STOCK_RESERVE_TTL_MS, 30 * 60 * 1000),
  paymentMock: bool(process.env.PAYMENT_MOCK, true),
}));

export const aiConfig = registerAs('ai', () => ({
  agentPort: int(process.env.AI_AGENT_PORT, 3100),
  gatewayBaseUrl: process.env.AI_GATEWAY_BASE_URL ?? 'http://127.0.0.1:3000/api',
  internalToken: process.env.AI_INTERNAL_TOKEN ?? 'dev-internal-agent-token',
  provider: process.env.AI_PROVIDER ?? 'mock',
  providerBaseUrl: process.env.AI_PROVIDER_BASE_URL ?? '',
  providerApiKey: process.env.AI_PROVIDER_API_KEY ?? '',
  providerModel: process.env.AI_PROVIDER_MODEL ?? 'gpt-4o-mini',
  maxSteps: int(process.env.AI_MAX_STEPS, 12),
  sseEnabled: bool(process.env.AI_SSE_ENABLED, true),
}));

export const configurations = [
  appConfig,
  databaseConfig,
  redisConfig,
  mqConfig,
  jwtConfig,
  tradeConfig,
  aiConfig,
];
