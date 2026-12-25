export type Platform = 'google' | 'yelp' | 'facebook';
export type Rating = 1 | 2 | 3 | 4 | 5;
export type ReviewStatus = 'needs_reply' | 'replied' | 'flagged';
export type Tone = 'professional' | 'warm' | 'direct' | 'casual';
export type BusinessId = 'apex' | 'lakeview' | 'skillet';
export type Vertical = 'contractor' | 'clinic' | 'restaurant';

/**
 * What the reply engine knows about a review beyond its raw text. In the demo
 * this is written by hand. In production Claude reads the review text directly
 * and none of this is needed.
 */
export interface ReviewContext {
  /** Clauses that complete "It's great to hear that ...". */
  praise?: string[];
  /** Noun phrase that completes "I'm sorry about ...". */
  issue?: string;
  /** Full sentence on how it should have gone. */
  standard?: string;
  /** Verb phrase that completes "I'd like to ...". */
  nextStep?: string;
  /** Set when the review is spam or meant for someone else: one sentence saying so. */
  mistaken?: string;
  /** Who to pass the praise on to. */
  credit?: string;
  /**
   * Wording for healthcare: full sentences that never confirm the reviewer is
   * a patient or repeat anything about their care.
   */
  privacySafe?: { praise?: string; standard?: string };
}

export interface PostedReply {
  text: string;
  postedAt: number;
  by: 'owner' | 'autopilot';
}

export interface Review {
  id: string;
  author: string;
  platform: Platform;
  rating: Rating;
  createdAt: number;
  text: string;
  status: ReviewStatus;
  flagReason?: string;
  reply?: PostedReply;
  /** Typed in by the owner rather than pulled from a platform. */
  pasted?: boolean;
  /** Waiting for auto-pilot to post its reply. */
  autoQueued?: boolean;
  context: ReviewContext;
}

export interface VoiceRule {
  id: string;
  text: string;
  enabled: boolean;
}

export interface BusinessSettings {
  businessName: string;
  ownerName: string;
  ownerTitle: string;
  phone: string;
  email: string;
  defaultTone: Tone;
  rules: VoiceRule[];
  autoReplyFiveStar: boolean;
  /** Assumptions behind the revenue estimate. The owner can edit all three. */
  customerValue: number;
  winBackRate: number;
  referralRate: number;
}

export type LeadStage = 'new' | 'in_progress' | 'won' | 'closed';
export type LeadType = 'recovery' | 'referral';

/** Stored per review. The lead itself is always derived from the review. */
export interface LeadState {
  stage: LeadStage;
  done: Record<string, boolean>;
  note: string;
}

export type DraftSource = 'claude' | 'template';

export interface Draft {
  /** Missing when the owner wrote it from scratch. */
  source?: DraftSource;
  text: string;
  tone: Tone;
  variant: number;
  edited: boolean;
}

export interface Workspace {
  settings: BusinessSettings;
  reviews: Review[];
  leads: Record<string, LeadState>;
  drafts: Record<string, Draft>;
  /** How many simulated reviews of each kind have already arrived. */
  arrived: { positive: number; negative: number };
}

export interface AppState {
  version: 1;
  activeBusinessId: BusinessId;
  savedAt: number;
  /** The owner switched Claude off for this demo. */
  preferTemplates?: boolean;
  workspaces: Record<BusinessId, Workspace>;
}

// --- Seed shapes: times are relative so the demo always looks current. ---

export interface ReviewSeed extends Omit<Review, 'createdAt' | 'reply' | 'status' | 'autoQueued'> {
  hoursAgo: number;
  status?: ReviewStatus;
  reply?: { text: string; afterHours: number };
}

export interface BusinessProfile {
  id: BusinessId;
  vertical: Vertical;
  category: string;
  /** Used to spot reviews that name a person or a service. */
  staff: string[];
  services: string[];
  /** Stored summary of the 30 days before the ones in the inbox. */
  previousPeriod: { rating: number; responseHours: number };
  leadActions: Record<LeadType, { id: string; label: string }[]>;
  settings: BusinessSettings;
  reviews: ReviewSeed[];
  incoming: { positive: ReviewSeed[]; negative: ReviewSeed[] };
  leads: Record<string, LeadState>;
}
