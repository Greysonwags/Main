import { readFile } from 'node:fs/promises';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { buildPrompt } from '../src/lib/prompt.ts';
import { parseDraftRequest } from './validate.ts';

const MAX_BODY_BYTES = 64 * 1024;

export interface ServerOptions {
  client: Anthropic;
  model: string | undefined;
  /** The built single-page app. */
  pagePath: string;
}

class Problem extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Turns an API failure into something the person at the screen can act on. */
export function explain(error: unknown): Problem {
  if (error instanceof Problem) return error;
  if (error instanceof Anthropic.AuthenticationError) return new Problem(502, 'Anthropic rejected the API key. Check ANTHROPIC_API_KEY in your .env file.');
  if (error instanceof Anthropic.PermissionDeniedError) return new Problem(502, 'This API key is not allowed to use that model.');
  if (error instanceof Anthropic.NotFoundError) return new Problem(502, 'Claude has no model by the name in CLAUDE_MODEL. Check your .env file.');
  if (error instanceof Anthropic.RateLimitError) return new Problem(503, 'Claude is rate limited right now. Wait a minute and try again.');
  if (error instanceof Anthropic.APIConnectionError) return new Problem(503, 'Could not reach Claude. Check the internet connection.');
  if (error instanceof Anthropic.APIError) {
    if (error.status === 402) return new Problem(502, 'The Anthropic account needs credit. Add some in the Claude Console.');
    if (error.status && error.status >= 500) return new Problem(503, 'Claude is having trouble right now. Try again shortly.');
    return new Problem(502, 'Claude did not accept the request. The server log has the details.');
  }
  // The SDK throws a plain AnthropicError before sending when it finds no credentials.
  if (error instanceof Anthropic.AnthropicError) return new Problem(502, 'No Claude credentials found. Add ANTHROPIC_API_KEY to your .env file.');
  return new Problem(500, 'Something went wrong on the ReplyPulse server.');
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  // A JSON content type forces browsers to ask before posting from other sites.
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new Problem(415, 'Send JSON.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Problem(413, 'That review is too long.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Problem(400, 'That was not valid JSON.');
  }
}

const hostnameOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Every draft spends the owner's API credit, so only this computer may ask.
 * Checking Host and Origin also stops other websites open in the same browser.
 */
function assertLocal(req: IncomingMessage) {
  const { host, origin } = req.headers;
  if (!LOCAL.has(hostnameOf(`http://${host}`)) || (origin && !LOCAL.has(hostnameOf(origin)))) throw new Problem(403, 'ReplyPulse only answers requests from this computer.');
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function createApp({ client, model, pagePath }: ServerOptions): RequestListener {
  let verified = false;

  /** A free call that proves the key and the model name both work. */
  async function status() {
    if (!model) return { live: false, reason: 'Add CLAUDE_MODEL to your .env file.' };
    if (!verified) {
      try {
        await client.models.retrieve(model, {}, { timeout: 8000, maxRetries: 0 });
        verified = true;
      } catch (error) {
        return { live: false, reason: explain(error).message };
      }
    }
    return { live: true };
  }

  async function draft(req: IncomingMessage, res: ServerResponse) {
    const input = parseDraftRequest(await readJson(req));
    if (!input) throw new Problem(400, 'The draft request is missing something or is too long.');
    if (!model) throw new Problem(502, 'Add CLAUDE_MODEL to your .env file.');

    // Stop paying for a draft nobody is waiting for.
    const gone = new AbortController();
    res.on('close', () => res.writableEnded || gone.abort());

    const { system, user } = buildPrompt(input);
    const message = await client.beta.messages.create(
      {
        model,
        max_tokens: 16000,
        output_config: { effort: 'low' },
        // If a safety check declines the request, retry it on another model.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system,
        messages: [{ role: 'user', content: user }],
      },
      { signal: gone.signal, timeout: 60_000, maxRetries: 1 },
    );
    if (message.stop_reason === 'refusal') throw new Problem(422, 'Claude declined to answer this review. Write this one yourself.');
    const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('').trim();
    if (message.stop_reason !== 'end_turn' || !text) throw new Problem(502, 'Claude did not finish the reply. Try again.');
    send(res, 200, { text });
  }

  return async (req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    try {
      assertLocal(req);
      if (path === '/api/status' && req.method === 'GET') return send(res, 200, await status());
      if (path === '/api/replies/draft' && req.method === 'POST') return await draft(req, res);
      if (path === '/' && req.method === 'GET') {
        const page = await readFile(pagePath);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(page);
      }
      throw new Problem(404, 'Not found.');
    } catch (error) {
      const problem = explain(error);
      if (!(error instanceof Problem) && !(error instanceof Anthropic.APIUserAbortError)) console.error(error);
      if (!res.headersSent && !res.destroyed) send(res, problem.status, { error: problem.message });
    }
  };
}
