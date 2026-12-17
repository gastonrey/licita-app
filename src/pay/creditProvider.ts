// CreditPaymentProvider — production payment mode ('credits'): priced calls
// are paid from a prepaid credit balance funded by Creem card checkouts.
// There is no per-call payment proof protocol (no x402/USDC); this provider
// only resolves the endpoint price. The middleware handles balance debits.
import type { PaymentProvider, PaymentRequirement, PaymentVerification } from '../domain/types.js';
import { resolvePrice } from './prices.js';

export class CreditPaymentProvider implements PaymentProvider {
  readonly name = 'credits';
  private readonly prices?: Record<string, string>;

  constructor(opts: { prices?: Record<string, string> } = {}) {
    this.prices = opts.prices;
  }

  price(endpoint: string): string {
    return resolvePrice(this.prices, endpoint);
  }

  requiredResponse(_endpoint: string): PaymentRequirement {
    throw new Error('Per-call payment proofs are disabled in credits mode; buy prepaid credits via Creem.');
  }

  async verify(_proof: string, _endpoint: string): Promise<PaymentVerification> {
    return { ok: false, reason: 'credits_only' };
  }
}
