// Meta Conversions API CompleteRegistration. Fire-and-forget; never throws.
// Requires META_CAPI_ACCESS_TOKEN, META_PIXEL_ID, a shared event_id, and
// marketing consent. Email is SHA-256 hashed. The access token is never logged.

import { createHash } from 'node:crypto';
import type { NotifyLogger } from './notify.js';

export interface MetaCapiInput {
  pixelId: string;
  accessToken: string;
  eventId: string;
  email: string;
  eventSourceUrl?: string | null;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function sendMetaCompleteRegistration(log: NotifyLogger, input: MetaCapiInput): void {
  if (!input.accessToken || !input.pixelId || !input.eventId) return;
  const email = input.email.trim().toLowerCase();
  const payload = {
    data: [
      {
        event_name: 'CompleteRegistration',
        event_time: Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: 'website',
        event_source_url: input.eventSourceUrl || undefined,
        user_data: { em: [sha256(email)] },
      },
    ],
  };
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(input.pixelId)}/events?access_token=${encodeURIComponent(input.accessToken)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: controller.signal,
  })
    .then(async (res) => {
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        log.warn('meta capi failed', { status: res.status, body: text.slice(0, 200) });
      }
    })
    .catch((err: unknown) => {
      log.warn('meta capi error', { error: err instanceof Error ? err.message : String(err) });
    })
    .finally(() => clearTimeout(timer));
}
