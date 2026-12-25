import type { BusinessSettings, Review, VoiceRule } from '../types';

/**
 * Turns plain-English voice rules into switches the demo reply engine and the
 * pre-post check both understand. A rule that matches nothing here is still
 * sent to Claude, but neither the templates nor the check can apply it.
 */
export interface RuleEffects {
  phoneOnNegative: boolean;
  noRefunds: boolean;
  thankLocal: boolean;
  privacySafe: boolean;
  noFault: boolean;
  inviteBack: boolean;
  noExclamation: boolean;
  noEmoji: boolean;
  maxWords: number | null;
  /** Phrases that must appear, from rules like: Always say "..." */
  required: string[];
  /** Phrases that must not appear, from rules like: Never say "..." */
  banned: string[];
}

const NEGATED = /\b(no|never|don['’]t|do not|avoid|without)\b/i;
const QUOTED = /["“]([^"”]+)["”]/;

type Effect =
  | { key: Exclude<keyof RuleEffects, 'maxWords' | 'required' | 'banned'> }
  | { key: 'maxWords'; value: number }
  | { key: 'required' | 'banned'; value: string };

export function interpretRule(text: string): Effect | null {
  const quoted = text.match(QUOTED)?.[1].trim();
  const negated = NEGATED.test(text);
  if (quoted) return { key: negated ? 'banned' : 'required', value: quoted };

  const words = text.match(/\b(?:under|below|max(?:imum)?|at most|fewer than|less than)\s+(?:of\s+)?(\d+)\s+words/i);
  if (words) return { key: 'maxWords', value: Number(words[1]) };

  if (/privacy|hipaa|\bpatients?\b/i.test(text)) return { key: 'privacySafe' };
  if (negated && /refund|discount|compensat|free (meal|food|work|service)|billing/i.test(text)) return { key: 'noRefunds' };
  if (negated && /fault|liab|blame/i.test(text)) return { key: 'noFault' };
  if (negated && /exclamation/i.test(text)) return { key: 'noExclamation' };
  if (negated && /emoji/i.test(text)) return { key: 'noEmoji' };
  if (!negated && /phone|call/i.test(text)) return { key: 'phoneOnNegative' };
  if (!negated && /\blocal\b/i.test(text)) return { key: 'thankLocal' };
  if (!negated && /invite|come back|return soon/i.test(text)) return { key: 'inviteBack' };
  return null;
}

export function ruleEffects(rules: VoiceRule[]): RuleEffects {
  const out: RuleEffects = {
    phoneOnNegative: false,
    noRefunds: false,
    thankLocal: false,
    privacySafe: false,
    noFault: false,
    inviteBack: false,
    noExclamation: false,
    noEmoji: false,
    maxWords: null,
    required: [],
    banned: [],
  };
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const effect = interpretRule(rule.text);
    if (!effect) continue;
    if (effect.key === 'maxWords') out.maxWords = Math.min(out.maxWords ?? Infinity, effect.value);
    else if (effect.key === 'required' || effect.key === 'banned') out[effect.key].push(effect.value);
    else out[effect.key] = true;
  }
  return out;
}

export interface VoiceCheck {
  id: string;
  label: string;
  ok: boolean;
}

const REFUND_TALK =
  /\b(refunds?|refunded|reimburse\w*|discount\w*|money back|compensat\w*|free of charge|no charge|waive\w*|(free|complimentary) (meal|dinner|dessert|round|drink|service|repair|visit)|on the house)\b|\$\s?\d/i;

const CONFIRMS_PATIENT =
  /\byour (?:\w+ )?(appointments?|visits?|treatments?|cleanings?|crowns?|fillings?|tooth|teeth|gums|root canal|procedure|records?|chart|insurance|bill|x-rays?|smile)\b|\b(as (a|our) patient|patient of ours|being (a|our) patient|you came in|you were (seen|here)|we saw you|seeing you|see you again|having you back)\b/i;

const EMOJI = /\p{Extended_Pictographic}/u;

const digits = (s: string) => s.replace(/\D/g, '');
export const countWords = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Checks the text that is actually in the box, including the owner's edits. */
export function checkDraft(text: string, review: Pick<Review, 'rating' | 'context'>, settings: BusinessSettings): VoiceCheck[] {
  const { rating } = review;
  // Spam and misdirected reviews need neither a phone number nor a thank-you.
  const genuine = !review.context.mistaken;
  const fx = ruleEffects(settings.rules);
  const lower = text.toLowerCase();
  const checks: VoiceCheck[] = [];
  const add = (id: string, label: string, ok: boolean) => checks.push({ id, label, ok });

  if (fx.phoneOnNegative && genuine && rating <= 2) {
    const phone = digits(settings.phone);
    add('phone', 'Phone number included', phone.length > 0 && digits(text).includes(phone));
  }
  if (fx.privacySafe) add('privacy', 'Does not confirm a patient', !CONFIRMS_PATIENT.test(text));
  if (fx.noRefunds) add('refund', 'No refund or billing talk', !REFUND_TALK.test(text));
  if (fx.thankLocal && genuine) add('local', 'Mentions being local', /\blocal\b/i.test(text));
  if (fx.noExclamation) add('exclaim', 'No exclamation marks', !text.includes('!'));
  if (fx.noEmoji) add('emoji', 'No emoji', !EMOJI.test(text));
  if (fx.maxWords !== null) add('words', `Under ${fx.maxWords} words`, countWords(text) <= fx.maxWords);
  for (const phrase of fx.required) add(`req-${phrase}`, `Includes “${phrase}”`, lower.includes(phrase.toLowerCase()));
  for (const phrase of fx.banned) add(`ban-${phrase}`, `Avoids “${phrase}”`, !lower.includes(phrase.toLowerCase()));
  const signer = settings.ownerName.trim();
  if (signer) add('signed', `Signed by ${signer}`, lower.includes(signer.toLowerCase()));
  return checks;
}
