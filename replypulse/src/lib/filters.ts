import type { Platform, Rating, Review, ReviewStatus } from '../types';

export type SortKey = 'attention' | 'newest' | 'oldest' | 'lowest' | 'highest';

export interface Filters {
  search: string;
  platform: 'all' | Platform;
  status: 'all' | ReviewStatus;
  rating: 'all' | `${Rating}`;
  sort: SortKey;
}

export const NO_FILTERS: Filters = { search: '', platform: 'all', status: 'all', rating: 'all', sort: 'attention' };

/** Everything except status, so the status tabs can show their own counts. */
export function matchesExceptStatus(r: Review, f: Filters): boolean {
  if (f.platform !== 'all' && r.platform !== f.platform) return false;
  if (f.rating !== 'all' && r.rating !== Number(f.rating)) return false;
  const words = f.search.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = `${r.author} ${r.text} ${r.reply?.text ?? ''}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

const ATTENTION: Record<ReviewStatus, number> = { needs_reply: 0, replied: 1, flagged: 2 };

const SORTS: Record<SortKey, (a: Review, b: Review) => number> = {
  attention: (a, b) =>
    ATTENTION[a.status] - ATTENTION[b.status] ||
    (a.status === 'needs_reply' ? Number(a.rating > 3) - Number(b.rating > 3) : 0) ||
    b.createdAt - a.createdAt,
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  lowest: (a, b) => a.rating - b.rating || b.createdAt - a.createdAt,
  highest: (a, b) => b.rating - a.rating || b.createdAt - a.createdAt,
};

export function applyFilters(reviews: Review[], f: Filters): Review[] {
  return reviews.filter((r) => (f.status === 'all' || r.status === f.status) && matchesExceptStatus(r, f)).sort(SORTS[f.sort]);
}
