import type { BusinessProfile, Review } from '../types';

export interface Mention {
  start: number;
  end: number;
  term: string;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds staff and service names in a review, longest match first. */
export function findMentions(text: string, profile: Pick<BusinessProfile, 'staff' | 'services'>): Mention[] {
  const terms = [...profile.staff, ...profile.services].sort((a, b) => b.length - a.length);
  const found: Mention[] = [];
  for (const term of terms) {
    const stem = escapeRegExp(term.replace(/s$/, ''));
    for (const m of text.matchAll(new RegExp(`(?<!\\w)${stem}s?(?!\\w)`, 'gi'))) {
      const start = m.index;
      const end = start + m[0].length;
      if (!found.some((f) => start < f.end && end > f.start)) found.push({ start, end, term });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

export type Tag = 'high_priority' | 'testimonial_gold' | null;

/** 1–3 stars is High Priority. 4–5 stars naming a person or service is Testimonial Gold. */
export function tagFor(review: Pick<Review, 'rating' | 'text' | 'status'>, profile: BusinessProfile): Tag {
  if (review.status === 'flagged') return null;
  if (review.rating <= 3) return 'high_priority';
  return findMentions(review.text, profile).length > 0 ? 'testimonial_gold' : null;
}
