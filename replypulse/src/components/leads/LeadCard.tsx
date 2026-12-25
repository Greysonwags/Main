import { useState } from 'react';
import { ArrowUpRight, ChevronDown, HeartHandshake, LifeBuoy } from 'lucide-react';
import { STAGES, type Lead } from '../../lib/leads';
import { timeAgo } from '../../lib/format';
import { useStore } from '../../state/store';
import type { LeadStage } from '../../types';
import { Badge, cx, PlatformMark, Select, Stars } from '../ui/primitives';

export function LeadCard({ lead, onMove, onOpenReview }: { lead: Lead; onMove: (stage: LeadStage) => void; onOpenReview: () => void }) {
  const { profile, dispatch, now } = useStore();
  const { review, type, state } = lead;
  const [open, setOpen] = useState(false);
  const actions = profile.leadActions[type];
  const doneCount = actions.filter((a) => state.done[a.id]).length;
  const nextUp = actions.find((a) => !state.done[a.id]);
  const shown = open ? actions : nextUp ? [nextUp] : [];

  const toggle = (id: string) => {
    const done = { ...state.done, [id]: !state.done[id] };
    // The first step taken moves a new lead along by itself.
    const stage = state.stage === 'new' && done[id] ? 'in_progress' : state.stage;
    dispatch({ type: 'lead', reviewId: review.id, patch: { done, stage } });
  };

  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', review.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className="min-w-0 rounded-md border border-line bg-panel p-3 shadow-lift lg:cursor-grab lg:active:cursor-grabbing"
    >
      <div className="flex items-center gap-2">
        <PlatformMark platform={review.platform} size={18} />
        <span className="min-w-0 truncate font-semibold">{review.author}</span>
        <Stars rating={review.rating} size={12} />
        <button
          type="button"
          aria-label={`Open the review from ${review.author}`}
          title="Open review"
          onClick={onOpenReview}
          className="-m-1 ml-auto grid size-7 shrink-0 place-items-center rounded text-mute hover:bg-wash hover:text-ink pointer-coarse:size-10"
        >
          <ArrowUpRight size={16} />
        </button>
      </div>
      <p className="mt-1.5 line-clamp-2 text-body">{review.text}</p>
      <div className="mt-2 flex items-center gap-2">
        {type === 'recovery' ? (
          <Badge tone="urgent" icon={<LifeBuoy size={12} />}>Win back</Badge>
        ) : (
          <Badge tone="good" icon={<HeartHandshake size={12} />}>Referral</Badge>
        )}
        <span className="text-[13px] text-mute">{timeAgo(review.createdAt, now)}</span>
      </div>

      <div className="mt-2.5 border-t border-line pt-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-2 rounded py-1 text-left text-[13px] text-body hover:text-ink pointer-coarse:py-2.5"
        >
          <span className="flex gap-0.5" aria-hidden="true">
            {actions.map((a) => (
              <span key={a.id} className={cx('h-1.5 w-4 rounded-full', state.done[a.id] ? 'bg-good' : 'bg-line')} />
            ))}
          </span>
          {doneCount} of {actions.length} done
          <ChevronDown size={14} className={cx('ml-auto transition-transform', open && 'rotate-180')} />
        </button>
        {shown.map((action) => (
          <label key={action.id} className="flex cursor-pointer items-start gap-2 rounded py-1 pointer-coarse:py-2">
            <input type="checkbox" checked={Boolean(state.done[action.id])} onChange={() => toggle(action.id)} className="mt-[3px] size-4 shrink-0 accent-accent" />
            <span className={state.done[action.id] ? 'text-mute line-through' : undefined}>{action.label}</span>
          </label>
        ))}
        {open ? (
          <div className="mt-1.5 grid gap-2">
            <textarea
              aria-label={`Notes on ${review.author}`}
              rows={2}
              placeholder="Phone, email or notes"
              value={state.note}
              onChange={(e) => dispatch({ type: 'lead', reviewId: review.id, patch: { note: e.target.value } })}
              className="field resize-y"
            />
            <Select label={`Stage for ${review.author}`} value={state.stage} onChange={onMove} options={STAGES} />
          </div>
        ) : (
          state.note && <p className="mt-1 rounded bg-wash px-2 py-1.5 text-[13px] text-body">{state.note}</p>
        )}
      </div>
    </li>
  );
}
