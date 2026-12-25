import { BUSINESSES } from '../data/businesses';
import type { AppState, BusinessId, BusinessProfile, Review, ReviewSeed, Workspace } from '../types';

const KEY = 'replypulse:v1';
const HOUR = 3_600_000;

export function seedToReview(seed: ReviewSeed, now: number): Review {
  const { hoursAgo, status, reply, ...rest } = seed;
  const createdAt = now - hoursAgo * HOUR;
  return {
    ...rest,
    createdAt,
    status: status ?? (reply ? 'replied' : 'needs_reply'),
    ...(reply && { reply: { text: reply.text, postedAt: createdAt + reply.afterHours * HOUR, by: 'owner' as const } }),
  };
}

export function seedWorkspace(profile: BusinessProfile, now: number): Workspace {
  return {
    settings: structuredClone(profile.settings),
    reviews: profile.reviews.map((r) => seedToReview(r, now)),
    leads: structuredClone(profile.leads),
    drafts: {},
    arrived: { positive: 0, negative: 0 },
  };
}

export function seedState(now: number): AppState {
  const workspaces = Object.fromEntries(BUSINESSES.map((b) => [b.id, seedWorkspace(b, now)])) as Record<BusinessId, Workspace>;
  return { version: 1, activeBusinessId: 'apex', savedAt: now, workspaces };
}

/**
 * Demo clock. If the demo was last open a week ago, "3 hr ago" would now read
 * "7 days ago" and wreck the response-time figure. Moving every timestamp by
 * the time away keeps it looking live. Delete this once reviews are real.
 */
export function shiftClock(state: AppState, now: number): AppState {
  const gap = now - state.savedAt;
  if (gap < 10 * 60_000) return state;
  const workspaces = Object.fromEntries(
    Object.entries(state.workspaces).map(([id, ws]) => [
      id,
      {
        ...ws,
        reviews: ws.reviews.map((r) => ({
          ...r,
          createdAt: r.createdAt + gap,
          ...(r.reply && { reply: { ...r.reply, postedAt: r.reply.postedAt + gap } }),
        })),
      },
    ]),
  ) as Record<BusinessId, Workspace>;
  return { ...state, savedAt: now, workspaces };
}

export function loadState(now = Date.now()): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as AppState;
      if (saved.version === 1 && BUSINESSES.every((b) => Array.isArray(saved.workspaces?.[b.id]?.reviews))) return shiftClock(saved, now);
    }
  } catch {
    // Storage blocked or unreadable: fall through to fresh demo data.
  }
  return seedState(now);
}

/** Returns false when the browser refuses to store (private mode, full disk). */
export function saveState(state: AppState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}
