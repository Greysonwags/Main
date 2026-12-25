import { useEffect, useRef } from 'react';
import { platformLabel } from '../data/businesses';
import { buildReply } from '../lib/replyEngine';
import { checkDraft } from '../lib/rules';
import type { AppState, BusinessId } from '../types';
import { useStore } from './store';
import { useToast } from './toasts';

/** How long a queued review waits, so the owner can see it and step in. */
export const AUTOPILOT_DELAY_MS = 3500;

/**
 * Posts replies to queued five-star reviews. In production this belongs on the
 * server, triggered by a new-review webhook, so it runs with the app closed.
 */
export function useAutoPilot() {
  const { state, dispatch } = useStore();
  const notify = useToast();
  const latest = useRef<AppState>(state);
  latest.current = state;
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const queued = new Set<string>();
    for (const id of Object.keys(state.workspaces) as BusinessId[]) {
      const waiting = state.workspaces[id].reviews.filter((r) => r.autoQueued && r.status === 'needs_reply');
      waiting.forEach((review, position) => {
        queued.add(review.id);
        if (timers.current.has(review.id)) return;
        const timer = setTimeout(
          () => {
            timers.current.delete(review.id);
            const { settings, reviews } = latest.current.workspaces[id];
            const current = reviews.find((r) => r.id === review.id);
            if (!current?.autoQueued || current.status !== 'needs_reply') return;
            const text = buildReply({ review: current, settings, tone: settings.defaultTone, variant: position });
            if (checkDraft(text, current, settings).some((c) => !c.ok)) {
              dispatch({ type: 'unqueue', businessId: id, reviewId: review.id });
              notify(`Auto-pilot held the reply to ${current.author} because it broke a voice rule`, { kind: 'problem' });
              return;
            }
            dispatch({ type: 'post', businessId: id, reviewId: review.id, text, by: 'autopilot', at: Date.now() });
            notify(`Auto-pilot replied to ${current.author} on ${platformLabel(current.platform)}`, {
              action: { label: 'Undo', run: () => dispatch({ type: 'reopen', businessId: id, reviewId: review.id }) },
            });
          },
          AUTOPILOT_DELAY_MS + position * 900,
        );
        timers.current.set(review.id, timer);
      });
    }
    for (const [reviewId, timer] of timers.current) {
      if (!queued.has(reviewId)) {
        clearTimeout(timer);
        timers.current.delete(reviewId);
      }
    }
  }, [state.workspaces, dispatch, notify]);

  useEffect(() => {
    const running = timers.current;
    return () => {
      running.forEach(clearTimeout);
      running.clear();
    };
  }, []);
}
