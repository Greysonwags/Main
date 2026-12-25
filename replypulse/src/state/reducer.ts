import { getProfile } from '../data/businesses';
import { EMPTY_LEAD } from '../lib/leads';
import { seedState, seedToReview, seedWorkspace } from '../lib/storage';
import type { AppState, BusinessId, BusinessSettings, Draft, LeadState, Review, VoiceRule, Workspace } from '../types';

export type Action =
  | { type: 'switch'; id: BusinessId }
  | { type: 'draft'; reviewId: string; draft: Draft }
  | { type: 'post'; businessId: BusinessId; reviewId: string; text: string; by: 'owner' | 'autopilot'; at: number }
  | { type: 'reopen'; businessId: BusinessId; reviewId: string }
  | { type: 'flag'; reviewId: string; reason: string }
  | { type: 'unflag'; reviewId: string }
  | { type: 'arrive'; kind: 'positive' | 'negative'; at: number }
  | { type: 'add'; businessId: BusinessId; review: Review }
  | { type: 'remove'; reviewId: string }
  | { type: 'preferTemplates'; on: boolean }
  | { type: 'queueFiveStar' }
  | { type: 'unqueue'; businessId: BusinessId; reviewId: string }
  | { type: 'settings'; patch: Partial<BusinessSettings> }
  | { type: 'rules'; rules: VoiceRule[] }
  | { type: 'lead'; reviewId: string; patch: Partial<LeadState> }
  | { type: 'resetBusiness'; at: number }
  | { type: 'resetAll'; at: number };

function editWorkspace(state: AppState, id: BusinessId, fn: (ws: Workspace) => Workspace): AppState {
  return { ...state, workspaces: { ...state.workspaces, [id]: fn(state.workspaces[id]) } };
}

const editReview = (ws: Workspace, id: string, fn: (r: Review) => Review): Workspace => ({
  ...ws,
  reviews: ws.reviews.map((r) => (r.id === id ? fn(r) : r)),
});

function editLead(ws: Workspace, id: string, patch: Partial<LeadState>): Workspace {
  return { ...ws, leads: { ...ws.leads, [id]: { ...(ws.leads[id] ?? EMPTY_LEAD), ...patch } } };
}

/** Posting a public reply ticks the first follow-up step and starts the lead. */
function markReplied(ws: Workspace, id: string, replied: boolean): Workspace {
  const lead = ws.leads[id] ?? EMPTY_LEAD;
  const done = { ...lead.done, reply: replied };
  const othersDone = Object.entries(done).some(([k, v]) => k !== 'reply' && v);
  let stage = lead.stage;
  if (replied && stage === 'new') stage = 'in_progress';
  if (!replied && stage === 'in_progress' && !othersDone) stage = 'new';
  return editLead(ws, id, { done, stage });
}

export function reducer(state: AppState, action: Action): AppState {
  const active = state.activeBusinessId;
  switch (action.type) {
    case 'switch':
      return { ...state, activeBusinessId: action.id };

    case 'draft':
      return editWorkspace(state, active, (ws) => ({ ...ws, drafts: { ...ws.drafts, [action.reviewId]: action.draft } }));

    case 'post': {
      const review = state.workspaces[action.businessId].reviews.find((r) => r.id === action.reviewId);
      if (!review || review.status === 'replied') return state;
      return editWorkspace(state, action.businessId, (ws) => {
        const next = editReview(ws, action.reviewId, ({ flagReason: _, autoQueued: __, ...r }) => ({
          ...r,
          status: 'replied',
          reply: { text: action.text, postedAt: action.at, by: action.by },
        }));
        return markReplied(next, action.reviewId, true);
      });
    }

    case 'reopen':
      return editWorkspace(state, action.businessId, (ws) => {
        const reply = ws.reviews.find((r) => r.id === action.reviewId)?.reply;
        if (!reply) return ws;
        const next = editReview(ws, action.reviewId, ({ reply: _, ...r }) => ({ ...r, status: 'needs_reply' }));
        const draft: Draft = ws.drafts[action.reviewId] ?? { text: '', tone: ws.settings.defaultTone, variant: 0, edited: true };
        return markReplied(
          { ...next, drafts: { ...next.drafts, [action.reviewId]: { ...draft, text: reply.text, edited: true } } },
          action.reviewId,
          false,
        );
      });

    case 'flag':
      return editWorkspace(state, active, (ws) =>
        editReview(ws, action.reviewId, ({ autoQueued: _, ...r }) => ({ ...r, status: 'flagged', flagReason: action.reason })),
      );

    case 'unflag':
      return editWorkspace(state, active, (ws) =>
        editReview(ws, action.reviewId, ({ flagReason: _, ...r }) => ({ ...r, status: r.reply ? 'replied' : 'needs_reply' })),
      );

    case 'arrive':
      return editWorkspace(state, active, (ws) => {
        const seed = getProfile(active).incoming[action.kind][ws.arrived[action.kind]];
        if (!seed) return ws;
        const review = seedToReview(seed, action.at);
        if (review.rating === 5 && ws.settings.autoReplyFiveStar) review.autoQueued = true;
        return {
          ...ws,
          reviews: [review, ...ws.reviews],
          arrived: { ...ws.arrived, [action.kind]: ws.arrived[action.kind] + 1 },
        };
      });

    case 'add':
      return editWorkspace(state, action.businessId, (ws) => ({ ...ws, reviews: [action.review, ...ws.reviews] }));

    case 'remove':
      return editWorkspace(state, active, (ws) => {
        const { [action.reviewId]: _draft, ...drafts } = ws.drafts;
        const { [action.reviewId]: _lead, ...leads } = ws.leads;
        return { ...ws, drafts, leads, reviews: ws.reviews.filter((r) => r.id !== action.reviewId) };
      });

    case 'preferTemplates':
      return { ...state, preferTemplates: action.on };

    case 'queueFiveStar':
      return editWorkspace(state, active, (ws) => ({
        ...ws,
        reviews: ws.reviews.map((r) => (r.rating === 5 && r.status === 'needs_reply' ? { ...r, autoQueued: true } : r)),
      }));

    case 'unqueue':
      return editWorkspace(state, action.businessId, (ws) => editReview(ws, action.reviewId, ({ autoQueued: _, ...r }) => r));

    case 'settings':
      return editWorkspace(state, active, (ws) => ({
        ...ws,
        settings: { ...ws.settings, ...action.patch },
        // Turning auto-pilot off cancels anything still waiting to post.
        reviews: action.patch.autoReplyFiveStar === false ? ws.reviews.map(({ autoQueued: _, ...r }) => r) : ws.reviews,
      }));

    case 'rules':
      return editWorkspace(state, active, (ws) => ({ ...ws, settings: { ...ws.settings, rules: action.rules } }));

    case 'lead':
      return editWorkspace(state, active, (ws) => editLead(ws, action.reviewId, action.patch));

    case 'resetBusiness':
      return editWorkspace(state, active, () => seedWorkspace(getProfile(active), action.at));

    case 'resetAll':
      return { ...seedState(action.at), activeBusinessId: active, preferTemplates: state.preferTemplates };
  }
}
