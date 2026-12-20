// Shared valid dev-mode AppConfig for unit/smoke tests. Keeps the AppConfig
// literals in one place so required-field additions don't fan out edits.
import type { AppConfig } from '../../src/config.js';

export function makeTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 0,
    logLevel: 'error',
    nodeEnv: 'test',
    pg: { host: '', port: 0, user: '', password: '', database: '' },
    paymentsMode: 'dev',
    payHmacSecret: 'test-secret',
    researchPriceUsd: '0.50',
    x402: { facilitatorUrl: 'https://facilitator.test', network: 'eip155:84532' },
    operatorKey: 'test-operator-key',
    baseUrl: '',
    notifyEmail: 'ops@licita.test',
    resendApiKey: '',
    resendFrom: 'Licita <operator@licita.test>',
    demoAutoReplyEnabled: true,
    trustProxy: false,
    rateLimitMaxKeys: 1000,
    rateLimitDenyIps: [],
    ingestMonths: 24,
    ingestOnBoot: false,
    ingestCronHour: 4,
    placsp: { enabled: false, maxPages: 5, delayMs: 500, schedule: false },
    national: { enabled: false, schedule: false, lookbackDays: 14, delayMs: 500 },
creem: { enabled: false, apiKey: '', webhookSecret: '', productId: '', priceCents: 2900 },
    scheduledGenerationEvents: true,
    digestEnabled: false,
    digestCron: '0 9 * * 1',
    digestFromEmail: '',
    digestBcc: '',
    trialEnabled: false,
    metaPixelId: '',
    metaCapiAccessToken: '',
    xPixelId: '',
    xConversionEventId: '',
    calendarBookingUrl: '',
    ...overrides,
  };
}
