import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it } from 'vitest';
import { BUSINESSES } from '../src/data/businesses';
import type { LiveDraftRequest } from '../src/lib/prompt.ts';
import { createApp } from './app.ts';

const b = BUSINESSES[0];
const { author, platform, rating, text } = b.reviews[0];
const input: LiveDraftRequest = { review: { author, platform, rating, text }, settings: b.settings, category: b.category, tone: 'warm' };

const open: Server[] = [];
afterEach(() => open.splice(0).forEach((s) => s.close()));

/** The real server and the real SDK. Only the network call to Anthropic is replaced. */
async function start(answer: (path: string, body: any) => [status: number, body: unknown], model: string | undefined = 'some-model') {
  const calls: { path: string; body: any }[] = [];
  const client = new Anthropic({
    apiKey: 'test',
    maxRetries: 0,
    fetch: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ path, body });
      const [status, json] = answer(path, body);
      return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
    },
  });
  const server = createServer(createApp({ client, model: model || undefined, pagePath: '/nowhere' })).listen(0, '127.0.0.1');
  open.push(server);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = async (body: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(`${base}/api/replies/draft`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: res.status, ...((await res.json()) as { text?: string; error?: string }) };
  };
  return { base, calls, post };
}

const message = (stop_reason: string, words = 'Hi Brian') => ({
  id: 'm',
  type: 'message',
  role: 'assistant',
  stop_reason,
  content: [{ type: 'thinking', thinking: '', signature: 'x' }, ...(words ? [{ type: 'text', text: words }] : [])],
  usage: { input_tokens: 1, output_tokens: 1 },
});
const failure = (type: string) => ({ type: 'error', error: { type, message: 'secret detail' } });

describe('drafting route', () => {
  it('sends the prompt to Claude and returns only the reply text', async () => {
    const { post, calls } = await start(() => [200, message('end_turn')]);
    expect(await post(input)).toEqual({ status: 200, text: 'Hi Brian' });
    expect(calls[0].path).toBe('/v1/messages');
    expect(calls[0].body.system).toContain(b.settings.businessName);
    expect(calls[0].body.messages[0].content).toContain(author);
  });

  it.each([
    [401, 'authentication_error', 502, /rejected the API key/],
    [402, 'billing_error', 502, /needs credit/],
    [403, 'permission_error', 502, /not allowed/],
    [404, 'not_found_error', 502, /CLAUDE_MODEL/],
    [400, 'invalid_request_error', 502, /server log/],
    [429, 'rate_limit_error', 503, /rate limited/],
    [529, 'overloaded_error', 503, /having trouble/],
  ])('explains a %i from Claude without leaking details', async (status, type, expected, words) => {
    const { post } = await start(() => [status, failure(type)]);
    const res = await post(input);
    expect(res.status).toBe(expected);
    expect(res.error).toMatch(words);
    expect(res.error).not.toContain('secret');
  });

  it('never passes on a refused, cut-off or empty reply', async () => {
    for (const [stop, words, status] of [['refusal', 'part', 422], ['max_tokens', 'part', 502], ['end_turn', '', 502]] as const) {
      const { post } = await start(() => [200, message(stop, words)]);
      const res = await post(input);
      expect(res.status).toBe(status);
      expect(res.text).toBeUndefined();
    }
  });

  it('turns away bad input before spending anything', async () => {
    const { post, calls } = await start(() => [200, message('end_turn')]);
    expect((await post('{oops')).status).toBe(400);
    expect((await post({ ...input, tone: 'rude' })).status).toBe(400);
    expect((await post({ ...input, review: { ...input.review, rating: 6 } })).status).toBe(400);
    expect((await post({ ...input, review: { ...input.review, text: 'x'.repeat(6001) } })).status).toBe(400);
    expect((await post('x'.repeat(70_000))).status).toBe(413);
    expect((await post(input, { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect(calls).toHaveLength(0);
  });

  it('answers this computer only', async () => {
    const { base, post, calls } = await start(() => [200, message('end_turn')]);
    expect((await post(input, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(input, { Origin: 'null' })).status).toBe(403);
    expect((await post(input, { Origin: 'http://localhost:5173' })).status).toBe(200);
    // A hostname that was pointed at 127.0.0.1 to get around the browser.
    const rebound = await new Promise((resolve, reject) =>
      request(`${base}/api/status`, { headers: { Host: 'evil.example' } }, (res) => resolve(res.resume().statusCode)).on('error', reject).end(),
    );
    expect(rebound).toBe(403);
    expect(calls).toHaveLength(1);
  });
});

describe('status route', () => {
  const status = async (base: string) => (await fetch(`${base}/api/status`)).json();
  it('is live once the key and model check out, and checks only once', async () => {
    const { base, calls } = await start(() => [200, { id: 'some-model', type: 'model' }]);
    expect(await status(base)).toEqual({ live: true });
    expect(await status(base)).toEqual({ live: true });
    expect(calls.map((c) => c.path)).toEqual(['/v1/models/some-model']);
  });
  it('says what to fix otherwise', async () => {
    expect(await status((await start(() => [401, failure('authentication_error')])).base)).toMatchObject({ live: false, reason: expect.stringMatching(/API key/) });
    expect(await status((await start(() => [200, {}], '')).base)).toMatchObject({ live: false, reason: expect.stringMatching(/CLAUDE_MODEL/) });
  });
});
