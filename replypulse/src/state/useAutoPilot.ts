import { useEffect, useRef } from 'react';
import { BUSINESSES, platformLabel } from '../data/businesses';
import { checkDraft } from '../lib/rules';
import type { BusinessId } from '../types';
import { useStore } from './store';
import { useToast } from './toasts';
import { useWriter } from './writer';

/** A queued review waits this long, so the owner can see it and step in. */
const HOLD_MS = 2500;

/**
 * Answers queued five-star reviews one at a time. In production this belongs on
 * the server, triggered by a new-review webhook, so it runs with the app closed.
 */
export function useAutoPilot() {
  const { state, dispatch } = useStore();
  const { draft } = useWriter();
  const notify = useToast();
  const latest = useRef({ state, draft });
  latest.current = { state, draft };
  const started = useRef(new Set<string>());
  const line = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    /** Null once the owner has answered it, flagged it, or switched auto-pilot off. */
    const stillQueued = (businessId: BusinessId, reviewId: string) => {
      const ws = latest.current.state.workspaces[businessId];
      const review = ws.reviews.find((r) => r.id === reviewId);
      return review?.autoQueued && review.status === 'needs_reply' ? { review, settings: ws.settings } : null;
    };

    const answer = async (businessId: BusinessId, reviewId: string) => {
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
      const before = stillQueued(businessId, reviewId);
      if (!before) return;
      const { author, platform } = before.review;
      const hold = (why: string) => {
        dispatch({ type: 'unqueue', businessId, reviewId });
        notify(`Auto-pilot left ${author} for you. ${why}`, { kind: 'problem' });
      };
      try {
        const { text } = await latest.current.draft({
          review: before.review,
          settings: before.settings,
          category: BUSINESSES.find((b) => b.id === businessId)!.category,
          tone: before.settings.defaultTone,
          variant: 0,
        });
        const now = stillQueued(businessId, reviewId);
        if (!now) return;
        const broken = checkDraft(text, now.review, now.settings).find((c) => !c.ok);
        if (broken) return hold(`The reply failed a voice check: ${broken.label}.`);
        dispatch({ type: 'post', businessId, reviewId, text, by: 'autopilot', at: Date.now() });
        notify(`Auto-pilot replied to ${author} on ${platformLabel(platform)}`, {
          action: { label: 'Undo', run: () => dispatch({ type: 'reopen', businessId, reviewId }) },
        });
      } catch (error) {
        if (stillQueued(businessId, reviewId)) hold((error as Error).message);
      }
    };

    for (const id of Object.keys(state.workspaces) as BusinessId[]) {
      for (const review of state.workspaces[id].reviews) {
        if (!review.autoQueued || review.status !== 'needs_reply' || started.current.has(review.id)) continue;
        started.current.add(review.id);
        line.current = line.current.then(() => answer(id, review.id)).finally(() => started.current.delete(review.id));
      }
    }
  }, [state.workspaces, dispatch, notify]);
}
