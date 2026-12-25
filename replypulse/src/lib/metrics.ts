import type { BusinessProfile, Rating, Workspace } from '../types';
import { deriveLeads } from './leads';

const HOUR = 3_600_000;

export interface Metrics {
  rating: number;
  ratingDelta: number;
  /** How many reviews at each star level, 1 to 5. */
  distribution: { rating: Rating; count: number }[];
  total: number;
  unreplied: number;
  unrepliedUrgent: number;
  responseHours: number | null;
  responseDelta: number | null;
  value: { total: number; won: number; wonCount: number; protected: number; protectedCount: number; referral: number; referralCount: number };
  leadCount: number;
}

export function computeMetrics(ws: Workspace, profile: BusinessProfile): Metrics {
  const real = ws.reviews.filter((r) => r.status !== 'flagged');
  const rating = real.length ? real.reduce((sum, r) => sum + r.rating, 0) / real.length : 0;
  const waiting = real.filter((r) => r.status === 'needs_reply');
  const waits = real.flatMap((r) => (r.reply ? [(r.reply.postedAt - r.createdAt) / HOUR] : []));
  const responseHours = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null;

  const { customerValue, winBackRate, referralRate } = ws.settings;
  const leads = deriveLeads(ws);
  const wonCount = leads.filter((l) => l.state.stage === 'won').length;
  // Leads that have a public reply but are not decided yet count at the owner's own odds.
  const open = leads.filter((l) => l.review.reply && (l.state.stage === 'new' || l.state.stage === 'in_progress'));
  const protectedCount = open.filter((l) => l.type === 'recovery').length;
  const referralCount = open.filter((l) => l.type === 'referral').length;
  const won = wonCount * customerValue;
  const protectedValue = protectedCount * customerValue * (winBackRate / 100);
  const referral = referralCount * customerValue * (referralRate / 100);

  return {
    rating,
    ratingDelta: rating - profile.previousPeriod.rating,
    distribution: ([1, 2, 3, 4, 5] as Rating[]).map((r) => ({ rating: r, count: real.filter((x) => x.rating === r).length })),
    total: real.length,
    unreplied: waiting.length,
    unrepliedUrgent: waiting.filter((r) => r.rating <= 3).length,
    responseHours,
    responseDelta: responseHours === null ? null : responseHours - profile.previousPeriod.responseHours,
    value: { total: won + protectedValue + referral, won, wonCount, protected: protectedValue, protectedCount, referral, referralCount },
    leadCount: leads.filter((l) => l.state.stage !== 'closed').length,
  };
}
