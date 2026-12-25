import { describe, expect, it } from 'vitest';
import { BUSINESSES, TONES } from '../data/businesses';
import { deriveLeads } from './leads';
import { computeMetrics } from './metrics';
import { buildReply, firstName } from './replyEngine';
import { checkDraft, interpretRule } from './rules';
import { seedState, seedWorkspace, shiftClock } from './storage';
import { findMentions, tagFor } from './tagging';

const NOW = 1_800_000_000_000;
const everyReview = BUSINESSES.flatMap((b) => [...b.reviews, ...b.incoming.positive, ...b.incoming.negative].map((review) => ({ b, review })));

describe('reply engine', () => {
  it('writes a clean draft that passes the voice check for every review, tone and variant', () => {
    for (const { b, review } of everyReview) {
      for (const tone of TONES) {
        for (let variant = 0; variant < 9; variant++) {
          const text = buildReply({ review, settings: b.settings, tone: tone.id, variant });
          const where = `${review.id}/${tone.id}/${variant}:\n${text}`;
          expect(text, where).not.toMatch(/[{}]|undefined| {2}|\.\.|\s[.,]|\n\n[a-z]/);
          expect(text, where).toContain(b.settings.ownerName);
          const failed = checkDraft(text, review, b.settings).filter((c) => !c.ok);
          expect(failed, where).toEqual([]);
        }
      }
    }
  });

  it('gives nine different drafts before repeating', () => {
    const b = BUSINESSES[0];
    const drafts = Array.from({ length: 9 }, (_, variant) => buildReply({ review: b.reviews[0], settings: b.settings, tone: 'direct', variant }));
    expect(new Set(drafts).size).toBe(9);
  });

  it('mentions the reviewer and what they said', () => {
    const b = BUSINESSES[0];
    const text = buildReply({ review: b.reviews[0], settings: b.settings, tone: 'direct', variant: 0 });
    expect(text).toContain('Brian');
    expect(text).toContain('nails left in your driveway');
  });

  it('drops the phone number when the rule is off, and care details when privacy is on', () => {
    const apex = BUSINESSES[0];
    const rules = apex.settings.rules.map((r) => (r.id === 'phone' ? { ...r, enabled: false } : r));
    expect(buildReply({ review: apex.reviews[0], settings: { ...apex.settings, rules }, tone: 'warm', variant: 0 })).not.toContain('555-0148');

    const dental = BUSINESSES[1];
    const safe = buildReply({ review: dental.reviews[1], settings: dental.settings, tone: 'warm', variant: 0 });
    expect(safe).not.toMatch(/root canal|Reyes/);
    const open = { ...dental.settings, rules: [] };
    expect(buildReply({ review: dental.reviews[1], settings: open, tone: 'warm', variant: 0 })).toContain('Dr. Reyes');
  });

  it('skips handles and initials when greeting', () => {
    expect(firstName('Linda H.')).toBe('Linda');
    expect(firstName('T. Rowland')).toBeNull();
    expect(firstName('Foodie_Critic_88')).toBeNull();
    expect(firstName('SmileDeals4U')).toBeNull();
  });
});

describe('voice rules', () => {
  it('understands the common ones', () => {
    expect(interpretRule('Never offer refunds publicly')).toEqual({ key: 'noRefunds' });
    expect(interpretRule('Always thank them for supporting a local business')).toEqual({ key: 'thankLocal' });
    expect(interpretRule('Keep replies under 60 words')).toEqual({ key: 'maxWords', value: 60 });
    expect(interpretRule('Never say "policy"')).toEqual({ key: 'banned', value: 'policy' });
    expect(interpretRule('Sound like a friendly neighbor')).toBeNull();
  });

  it('catches risky edits', () => {
    const [apex, dental] = BUSINESSES;
    const bad = (text: string, s = apex.settings) => checkDraft(text, { rating: 1, context: {} }, s).filter((c) => !c.ok).map((c) => c.id);
    expect(bad("We'll refund you. Mike Brennan")).toEqual(['phone', 'refund', 'local']);
    expect(bad('Sorry about your appointment. (312) 555-0172 Dr. Anita Patel', dental.settings)).toEqual(['privacy']);
  });
});

describe('tags, leads and metrics', () => {
  it('tags by stars and by who or what is named', () => {
    const [apex] = BUSINESSES;
    const review = (rating: 1 | 3 | 5, text: string) => ({ rating, text, status: 'needs_reply' as const });
    expect(tagFor(review(3, 'ok'), apex)).toBe('high_priority');
    expect(tagFor(review(5, 'Carlos was great'), apex)).toBe('testimonial_gold');
    expect(tagFor(review(5, 'Great'), apex)).toBeNull();
    expect(findMentions('New gutters and gutter guards', apex).map((m) => m.term)).toEqual(['gutters', 'gutter guards']);
  });

  it('counts replies, response time and value live', () => {
    const [apex] = BUSINESSES;
    const ws = seedWorkspace(apex, NOW);
    const before = computeMetrics(ws, apex);
    expect(before.unreplied).toBe(5);
    expect(before.unrepliedUrgent).toBe(3);
    ws.reviews[0] = { ...ws.reviews[0], status: 'replied', reply: { text: 'x', postedAt: NOW, by: 'owner' } };
    const after = computeMetrics(ws, apex);
    expect(after.unreplied).toBe(4);
    expect(after.responseHours!).toBeLessThan(before.responseHours!);
    expect(after.value.total - before.value.total).toBe(9000 * 0.25);
  });

  it('never turns a flagged review into a lead', () => {
    for (const b of BUSINESSES) expect(deriveLeads(seedWorkspace(b, NOW)).some((l) => l.review.status === 'flagged')).toBe(false);
  });

  it('keeps review ages steady when the demo is reopened later', () => {
    const later = NOW + 7 * 86_400_000;
    const moved = shiftClock(seedState(NOW), later);
    expect(later - moved.workspaces.apex.reviews[0].createdAt).toBe(3 * 3_600_000);
  });
});
