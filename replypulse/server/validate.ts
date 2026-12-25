import type { LiveDraftRequest } from '../src/lib/prompt.ts';

const TONES = ['professional', 'warm', 'direct', 'casual'];
const PLATFORMS = ['google', 'yelp', 'facebook'];

const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Returns only the known fields, or null if anything is missing, mistyped or too long. */
export function parseDraftRequest(body: unknown): LiveDraftRequest | null {
  if (!isObject(body) || !isObject(body.review) || !isObject(body.settings)) return null;
  const { review: r, settings: s } = body;
  if (!isText(r.author, 120) || !isText(r.text, 6000) || !r.text.trim()) return null;
  if (!PLATFORMS.includes(r.platform as string) || ![1, 2, 3, 4, 5].includes(r.rating as number)) return null;
  if (r.flagReason !== undefined && !isText(r.flagReason, 300)) return null;
  for (const key of ['businessName', 'ownerName', 'ownerTitle', 'phone', 'email']) if (!isText(s[key], 200)) return null;
  if (!Array.isArray(s.rules) || s.rules.length > 50) return null;
  if (!s.rules.every((x) => isObject(x) && isText(x.id, 100) && isText(x.text, 300) && typeof x.enabled === 'boolean')) return null;
  if (!isText(body.category, 100) || !TONES.includes(body.tone as string)) return null;
  if (body.previous !== undefined && !isText(body.previous, 8000)) return null;
  if (body.corrections !== undefined && !(Array.isArray(body.corrections) && body.corrections.length <= 60 && body.corrections.every((c) => isText(c, 400)))) return null;
  return {
    review: { author: r.author, platform: r.platform, rating: r.rating, text: r.text, flagReason: r.flagReason },
    settings: { businessName: s.businessName, ownerName: s.ownerName, ownerTitle: s.ownerTitle, phone: s.phone, email: s.email, rules: s.rules },
    category: body.category,
    tone: body.tone,
    previous: body.previous,
    corrections: body.corrections,
  } as LiveDraftRequest;
}
