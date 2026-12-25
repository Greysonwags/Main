import { buildReply, type ReplyRequest } from '../lib/replyEngine';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Drafts a reply. Swap the body for a call to your own server, which holds the
 * Anthropic API key and calls Claude (see the comment at the top of App.tsx):
 *
 *   const res = await fetch('/api/replies/draft', {
 *     method: 'POST',
 *     headers: { 'Content-Type': 'application/json' },
 *     body: JSON.stringify(request),
 *   });
 *   if (!res.ok) throw new Error('Could not draft a reply');
 *   return (await res.json()).text;
 */
export async function draftReply(request: ReplyRequest): Promise<string> {
  await pause(650);
  return buildReply(request);
}
