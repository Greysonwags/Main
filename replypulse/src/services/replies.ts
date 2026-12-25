import { buildReply } from '../lib/replyEngine';
import { buildPrompt, type LiveDraftRequest } from '../lib/prompt';
import { checkDraft } from '../lib/rules';
import type { BusinessSettings, DraftSource, Review, Tone } from '../types';

/**
 * Who writes the drafts. Three possibilities, tried in this order:
 *   page       the app is open as a Claude artifact and asks Claude through
 *              the viewer's own Claude account
 *   server     the app is served by server/index.ts, which holds an API key
 *   templates  neither is available, so lib/replyEngine.ts writes the reply
 */
export type Writer = { kind: 'page'; sample: Sample } | { kind: 'server' } | { kind: 'templates'; reason: string };

/** The part of the artifact `sample` capability this app uses. */
type Sample = (input: string, options?: { cache?: boolean; signal?: AbortSignal; onText?: (update: { text: string }) => void }) => Promise<{ text: string; truncated: boolean }>;

declare global {
  interface Window {
    claude?: { use?: (name: 'sample') => Promise<Sample | null> };
  }
}

export class DraftError extends Error {
  readonly cancelled: boolean;
  /** Claude will not become available in this view, so stop offering it. */
  readonly permanent: boolean;
  constructor(message: string, { cancelled = false, permanent = false } = {}) {
    super(message);
    this.cancelled = cancelled;
    this.permanent = permanent;
  }
}

export async function findWriter(): Promise<Writer> {
  if (window.claude?.use) {
    const sample = await window.claude.use('sample').catch(() => null);
    return sample ? { kind: 'page', sample } : { kind: 'templates', reason: 'Claude is not available in this view.' };
  }
  if (!location.protocol.startsWith('http')) return { kind: 'templates', reason: 'This copy runs offline. Start it with npm start to use Claude.' };
  try {
    const res = await fetch('/api/status', { signal: AbortSignal.timeout(10_000) });
    const status = (await res.json()) as { live: boolean; reason?: string };
    return status.live ? { kind: 'server' } : { kind: 'templates', reason: status.reason ?? 'Claude is not connected.' };
  } catch {
    return { kind: 'templates', reason: 'The ReplyPulse server is not running. Start it with npm start.' };
  }
}

export interface DraftRequest {
  review: Review;
  settings: BusinessSettings;
  category: string;
  tone: Tone;
  variant: number;
  previous?: string;
}

export interface DraftProgress {
  signal?: AbortSignal;
  /** The reply so far, where the route can stream it. */
  onText?: (text: string) => void;
  /** Claude's first try broke these rules and is being rewritten. */
  onFixing?: (failed: string[]) => void;
}

function pageProblem(error: unknown): DraftError {
  switch ((error as { code?: string } | null)?.code) {
    case 'cancelled':
      return new DraftError('Cancelled', { cancelled: true });
    case 'not_granted':
      return new DraftError('Claude was not given permission on this page. Reload to be asked again.', { permanent: true });
    case 'sampling_disabled':
    case 'not_declared':
    case 'capability_disabled':
    case 'capability_removed':
      return new DraftError('Claude is not available on this account.', { permanent: true });
    case 'rate_limited':
      return new DraftError('You have hit a usage limit. Wait a little and try again.');
    case 'session_expired':
      return new DraftError('Your Claude sign-in has expired. Sign in again and reload.');
    case 'refused':
      return new DraftError('Claude declined to answer this review. Write this one yourself.');
    default:
      return new DraftError('Claude could not finish the reply. Try again.');
  }
}

async function askPage(sample: Sample, request: LiveDraftRequest, progress: DraftProgress): Promise<string> {
  const { system, user } = buildPrompt(request);
  try {
    const answer = await sample(`${system}\n\n${user}`, {
      cache: false,
      signal: progress.signal,
      onText: ({ text }) => progress.onText?.(text),
    });
    if (answer.truncated) throw { code: 'truncated' };
    return answer.text.trim();
  } catch (error) {
    throw pageProblem(error);
  }
}

async function askServer(request: LiveDraftRequest, { signal }: DraftProgress): Promise<string> {
  let res: Response;
  try {
    res = await fetch('/api/replies/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal });
  } catch {
    if (signal?.aborted) throw new DraftError('Cancelled', { cancelled: true });
    throw new DraftError('The ReplyPulse server stopped answering. Check that npm start is still running.');
  }
  const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (signal?.aborted) throw new DraftError('Cancelled', { cancelled: true });
  if (!res.ok || !body.text) throw new DraftError(body.error ?? 'Claude could not finish the reply. Try again.');
  return body.text;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function draftReply(writer: Writer, request: DraftRequest, progress: DraftProgress = {}): Promise<{ text: string; source: DraftSource }> {
  const { review, settings, tone, variant } = request;
  if (writer.kind === 'templates') {
    await pause(650);
    return { text: buildReply({ review, settings, tone, variant }), source: 'template' };
  }

  const live: LiveDraftRequest = {
    review: { author: review.author, platform: review.platform, rating: review.rating, text: review.text, flagReason: review.flagReason },
    settings: {
      businessName: settings.businessName,
      ownerName: settings.ownerName,
      ownerTitle: settings.ownerTitle,
      phone: settings.phone,
      email: settings.email,
      rules: settings.rules,
    },
    category: request.category,
    tone,
    previous: request.previous?.trim() || undefined,
  };
  const ask = (r: LiveDraftRequest) => (writer.kind === 'page' ? askPage(writer.sample, r, progress) : askServer(r, progress));
  const failures = (text: string) => checkDraft(text, review, settings).filter((c) => !c.ok).map((c) => c.label);

  const first = await ask(live);
  const failed = failures(first);
  if (!failed.length) return { text: first, source: 'claude' };

  // One rewrite, then the owner decides. The first draft survives if this fails.
  progress.onFixing?.(failed);
  try {
    const second = await ask({ ...live, previous: first, corrections: failed });
    return { text: failures(second).length <= failed.length ? second : first, source: 'claude' };
  } catch (error) {
    if (error instanceof DraftError && error.cancelled) throw error;
    return { text: first, source: 'claude' };
  }
}
