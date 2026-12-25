import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardPaste, MousePointerClick, Search, SearchX, X } from 'lucide-react';
import { PLATFORMS } from '../../data/businesses';
import { applyFilters, matchesExceptStatus, NO_FILTERS, type Filters } from '../../lib/filters';
import { useStore } from '../../state/store';
import { Button, cx, EmptyState, Select } from '../ui/primitives';
import { AddReview } from './AddReview';
import { ReplyStudio } from './ReplyStudio';
import { ReviewRow } from './ReviewRow';

const STATUSES: { id: Filters['status']; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'needs_reply', label: 'Needs reply' },
  { id: 'replied', label: 'Replied' },
  { id: 'flagged', label: 'Flagged' },
];

const SORTS: { id: Filters['sort']; label: string }[] = [
  { id: 'attention', label: 'Needs attention' },
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'lowest', label: 'Lowest rating' },
  { id: 'highest', label: 'Highest rating' },
];

function useIsWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

export function InboxView({
  filters,
  setFilters,
  selectedId,
  onSelect,
}: {
  filters: Filters;
  setFilters: (next: Filters) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { workspace } = useStore();
  const wide = useIsWide();
  const [adding, setAdding] = useState(false);
  const visible = applyFilters(workspace.reviews, filters);
  const base = workspace.reviews.filter((r) => matchesExceptStatus(r, filters));
  const narrowed = filters.search || filters.platform !== 'all' || filters.status !== 'all' || filters.rating !== 'all';
  const patch = (next: Partial<Filters>) => setFilters({ ...filters, ...next });

  // On a wide screen the studio is always open, so it starts on the top review
  // and stays there when that review moves down the list after a reply.
  const [openingId] = useState(visible[0]?.id);
  const find = (id?: string | null) => workspace.reviews.find((r) => r.id === id);
  const selected = find(selectedId) ?? (wide ? (find(openingId) ?? visible[0]) : undefined);
  const queue = applyFilters(workspace.reviews, { ...NO_FILTERS, status: 'needs_reply' });
  const next = queue.find((r) => r.id !== selected?.id && !r.autoQueued);

  const open = (id: string | null) => {
    setAdding(false);
    onSelect(id);
  };
  const panel = adding ? (
    <AddReview
      onCancel={() => setAdding(false)}
      onAdded={(id) => {
        setFilters({ ...NO_FILTERS, sort: filters.sort });
        open(id);
      }}
    />
  ) : (
    selected && <ReplyStudio key={selected.id} review={selected} onNext={next ? () => open(next.id) : undefined} />
  );

  return (
    <div className="min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[minmax(0,1fr)]">
      <section aria-label="Reviews" className="flex min-h-0 flex-col border-line bg-panel lg:border-r">
        <div className="grid shrink-0 gap-2.5 border-b border-line p-3 sm:px-5 lg:px-4">
          <div className="flex gap-2">
          <div className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-mute" />
            <input
              id="review-search"
              type="search"
              aria-label="Search reviews"
              placeholder="Search names, words, replies"
              value={filters.search}
              onChange={(e) => patch({ search: e.target.value })}
              className="field h-9 pl-8.5 pointer-coarse:h-11"
            />
          </div>
          <Button aria-pressed={adding} onClick={() => setAdding(true)}>
            <ClipboardPaste size={15} /> Paste a review
          </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select
              label="Platform"
              className="min-w-28 flex-1"
              value={filters.platform}
              onChange={(platform) => patch({ platform })}
              options={[{ id: 'all', label: 'All platforms' }, ...PLATFORMS]}
            />
            <Select
              label="Star rating"
              className="min-w-24 flex-1"
              value={filters.rating}
              onChange={(rating) => patch({ rating })}
              options={[
                { id: 'all', label: 'Any stars' },
                ...(['5', '4', '3', '2', '1'] as const).map((r) => ({ id: r, label: `${r} star${r === '1' ? '' : 's'}` })),
              ]}
            />
            <Select label="Sort by" className="min-w-32 flex-1" value={filters.sort} onChange={(sort) => patch({ sort })} options={SORTS} />
          </div>
          <div role="group" aria-label="Status" className="-mb-3 flex gap-4 overflow-x-auto">
            {STATUSES.map((s) => {
              const count = s.id === 'all' ? base.length : base.filter((r) => r.status === s.id).length;
              const on = filters.status === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => patch({ status: s.id })}
                  className={cx(
                    'flex h-9 shrink-0 items-center gap-1.5 border-b-2 font-medium -outline-offset-2 pointer-coarse:h-11',
                    on ? 'border-ink text-ink' : 'border-transparent text-body hover:text-ink',
                  )}
                >
                  {s.label}
                  <span className="text-[13px] font-normal text-mute tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 lg:overflow-y-auto">
          {visible.length > 0 ? (
            <ul>
              {visible.map((r) => (
                <ReviewRow key={r.id} review={r} selected={!adding && r.id === selected?.id} onSelect={() => open(r.id)} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={<SearchX size={22} />} title={narrowed ? 'No reviews match' : 'No reviews yet'}>
              {narrowed && (
                <Button className="mt-2" onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>
                  Clear filters
                </Button>
              )}
            </EmptyState>
          )}
        </div>
      </section>

      {wide ? (
        <section aria-label="Reply studio" className="min-h-0 overflow-y-auto bg-wash">
          {panel ?? <EmptyState icon={<MousePointerClick size={22} />} title="Pick a review to answer it" />}
        </section>
      ) : (
        panel && (
          <Sheet title={adding ? 'New review' : 'Reply studio'} onClose={() => open(null)}>
            {panel}
          </Sheet>
        )
      )}
    </div>
  );
}

/**
 * Slide-over used on tablets and phones. It sits beside #root, which goes inert
 * while it is open, so focus stays here and the toasts stay usable.
 */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const root = document.getElementById('root')!;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    root.inert = true;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    document.addEventListener('keydown', onKey);
    return () => {
      root.inert = false;
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-30 bg-ink/35" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="animate-slide-in ml-auto h-dvh w-full max-w-xl overflow-y-auto bg-wash pb-20 shadow-float outline-none">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel py-1.5 pr-2 pl-5">
          <h2 className="font-semibold">{title}</h2>
          <Button variant="quiet" aria-label="Close" className="px-2.5" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
