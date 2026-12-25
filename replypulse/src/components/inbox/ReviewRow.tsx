import { Bot, CircleCheck, Flag, Quote, TriangleAlert } from 'lucide-react';
import { timeAgo } from '../../lib/format';
import { tagFor } from '../../lib/tagging';
import { useStore } from '../../state/store';
import type { Review } from '../../types';
import { Badge, cx, PlatformMark, Stars } from '../ui/primitives';

export function TagBadge({ review }: { review: Review }) {
  const { profile } = useStore();
  const tag = tagFor(review, profile);
  if (tag === 'high_priority') return <Badge tone="urgent" icon={<TriangleAlert size={12} />}>High Priority</Badge>;
  if (tag === 'testimonial_gold') return <Badge tone="gold" icon={<Quote size={12} />}>Testimonial Gold</Badge>;
  return null;
}

export function StatusBadge({ review }: { review: Review }) {
  if (review.autoQueued) return <Badge tone="plain" icon={<Bot size={12} />}>Auto-pilot is replying</Badge>;
  if (review.status === 'replied') return <Badge tone="good" icon={<CircleCheck size={12} />}>Replied</Badge>;
  if (review.status === 'flagged') return <Badge tone="plain" icon={<Flag size={12} />}>Flagged</Badge>;
  return <Badge tone="wait">Needs reply</Badge>;
}

export function ReviewRow({ review, selected, onSelect }: { review: Review; selected: boolean; onSelect: () => void }) {
  const { now } = useStore();
  const settled = review.status !== 'needs_reply';
  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className={cx('block w-full px-4 py-3 text-left -outline-offset-2 transition-colors sm:px-5 lg:px-4', selected ? 'bg-accent-wash' : 'hover:bg-wash')}
      >
        <span className="flex items-center gap-2">
          <PlatformMark platform={review.platform} />
          <span className="truncate font-semibold">{review.author}</span>
          <Stars rating={review.rating} />
          <span className="ml-auto shrink-0 text-[13px] text-mute">{timeAgo(review.createdAt, now)}</span>
        </span>
        <span className={cx('mt-1.5 line-clamp-2', settled ? 'text-mute' : 'text-body')}>{review.text}</span>
        <span className="mt-2 flex flex-wrap gap-1.5">
          <StatusBadge review={review} />
          <TagBadge review={review} />
        </span>
      </button>
    </li>
  );
}
