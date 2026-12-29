// Regression: MCP get_renewals must treat `limit` as an alias for `size`.
// The MCP SDK applies zod defaults to tool arguments BEFORE run() executes, so
// a `.default(20)` on `size` in the tool input schema pre-fills size=20 and
// silently defeats the alias (production 2026-12-29: limit=2 returned 20 rows).

import { beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Db } from '../../src/db/client.js';
import type { AppConfig } from '../../src/config.js';
import { buildMcpServer } from '../../src/mcp/server.js';
import { DevPaymentProvider } from '../../src/pay/devProvider.js';
import { makeTestConfig } from './testconfig.js';

const SECRET = 'mcp-renewals-alias-secret';
const config: AppConfig = makeTestConfig({ payHmacSecret: SECRET, operatorKey: 'op' });

interface ToolCallResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

describe('MCP get_renewals limit/size aliases', () => {
  let client: Client;
  let provider: DevPaymentProvider;
  let queries: Array<{ text: string; values: unknown[] }>;

  beforeAll(async () => {
    queries = [];
    const db = {
      query: async (text: string, values: unknown[] = []) => {
        queries.push({ text, values });
        return { rows: [] };
      },
    } as unknown as Db;
    provider = new DevPaymentProvider({ secret: SECRET, db });
    const server = buildMcpServer(provider, db, config);
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-client', version: '0.0.1' });
    await Promise.all([client.connect(clientT), server.connect(serverT)]);
  });

  /** size/offset are the last two bind params pushed by limitOffset(). */
  function lastSizeOffset(): { size: unknown; offset: unknown } {
    const call = [...queries].reverse().find((q) => /LIMIT \$\d+ OFFSET \$\d+/.test(q.text));
    expect(call).toBeDefined();
    return {
      size: call!.values[call!.values.length - 2],
      offset: call!.values[call!.values.length - 1],
    };
  }

  async function callRenewals(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    queries.length = 0;
    const { token } = provider.createToken('GET /v1/renewals');
    const res = (await client.callTool({
      name: 'get_renewals',
      arguments: { ...args, payment_token: token },
    })) as ToolCallResult;
    expect(res.isError).toBeFalsy();
    return JSON.parse(res.content[0].text) as Record<string, unknown>;
  }

  it('limit=2 maps to size=2 (not the schema default 20)', async () => {
    const body = await callRenewals({ limit: 2 });
    expect(body.meta).toMatchObject({ price_usd: '0.25', paid: true });
    expect(lastSizeOffset()).toEqual({ size: 2, offset: 0 });
  });

  it('size=3 is honored and an explicit size wins over limit (same rule as REST)', async () => {
    await callRenewals({ size: 3 });
    expect(lastSizeOffset()).toEqual({ size: 3, offset: 0 });
    await callRenewals({ size: 3, limit: 2 });
    expect(lastSizeOffset()).toEqual({ size: 3, offset: 0 });
    await callRenewals({ limit: 2, page: 2 });
    expect(lastSizeOffset()).toEqual({ size: 2, offset: 2 });
  });

  it('neither size nor limit falls back to the default size=20', async () => {
    await callRenewals({});
    expect(lastSizeOffset()).toEqual({ size: 20, offset: 0 });
  });
});
