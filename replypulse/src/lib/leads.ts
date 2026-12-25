import type { LeadStage, LeadState, LeadType, Review, Workspace } from '../types';

export const STAGES: { id: LeadStage; label: string; hint: string }[] = [
  { id: 'new', label: 'New', hint: 'Nothing done yet' },
  { id: 'in_progress', label: 'In progress', hint: 'You have been in touch' },
  { id: 'won', label: 'Won', hint: 'Customer kept or gained' },
  { id: 'closed', label: 'Closed', hint: 'No further action' },
];

export interface Lead {
  review: Review;
  type: LeadType;
  state: LeadState;
}

export const EMPTY_LEAD: LeadState = { stage: 'new', done: {}, note: '' };

export function leadType(review: Pick<Review, 'rating' | 'status'>): LeadType | null {
  if (review.status === 'flagged') return null;
  if (review.rating <= 3) return 'recovery';
  if (review.rating === 5) return 'referral';
  return null;
}

export function deriveLeads(ws: Pick<Workspace, 'reviews' | 'leads'>): Lead[] {
  return ws.reviews
    .flatMap((review) => {
      const type = leadType(review);
      return type ? [{ review, type, state: ws.leads[review.id] ?? EMPTY_LEAD }] : [];
    })
    .sort((a, b) => a.review.rating - b.review.rating || b.review.createdAt - a.review.createdAt);
}
