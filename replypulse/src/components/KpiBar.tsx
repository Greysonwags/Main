import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { duration, money, plural } from '../lib/format';
import { useStore } from '../state/store';
import type { Rating } from '../types';
import { cx, Popover } from './ui/primitives';

function Card({ label, value, children, extra, tint }: { label: string; value: ReactNode; children: ReactNode; extra?: ReactNode; tint?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col px-4 py-3 sm:px-5', tint ?? 'bg-panel')}>
      <div className="flex min-h-6 items-center justify-between gap-2 font-medium text-body">{label}{extra}</div>
      <div className="mt-0.5 text-[26px] leading-9 font-semibold tracking-tight tabular-nums">{value}</div>
      <div className="mt-0.5 text-[13px] text-body">{children}</div>
    </div>
  );
}

function Trend({ delta, flatUnder, better, children }: { delta: number; flatUnder: number; better: 'up' | 'down'; children: ReactNode }) {
  if (Math.abs(delta) < flatUnder) return <>Same as the prior 30 days</>;
  const good = better === 'up' ? delta >= 0 : delta <= 0;
  const Icon = delta >= 0 ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <span className={cx('inline-flex items-center gap-0.5 font-medium', good ? 'text-good' : 'text-urgent')}>
        <Icon size={13} strokeWidth={2.5} aria-label={delta >= 0 ? 'Up' : 'Down'} />
        {children}
      </span>
      vs. prior 30 days
    </span>
  );
}

/** Five small bars, one per star level. Each one filters the inbox. */
function Distribution({ rows, onPick }: { rows: { rating: Rating; count: number }[]; onPick: (rating: Rating) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="flex items-end gap-0.5" role="group" aria-label="Reviews by star rating">
      {rows.map(({ rating, count }) => (
        <button
          key={rating}
          type="button"
          title={`${rating} star: ${plural(count, 'review')}`}
          aria-label={`Show ${rating}-star reviews, ${count} in total`}
          onClick={() => onPick(rating)}
          className="group flex h-6 w-3.5 items-end"
        >
          <span className="block w-full rounded-t-[3px] bg-[#8ea6e6] group-hover:bg-accent" style={{ height: `${Math.max(8, (count / max) * 100)}%` }} />
        </button>
      ))}
    </div>
  );
}

export function KpiBar({ onPickRating, onPickUnreplied }: { onPickRating: (rating: Rating) => void; onPickUnreplied: () => void }) {
  const { metrics: m, workspace } = useStore();
  const { settings } = workspace;
  const urgent = m.unrepliedUrgent > 0;

  return (
    <section aria-label="Key numbers" className="grid shrink-0 grid-cols-2 gap-px border-b border-line bg-line lg:grid-cols-4">
      <Card label="Average rating" value={m.rating.toFixed(1)} extra={<Distribution rows={m.distribution} onPick={onPickRating} />}>
        <Trend delta={m.ratingDelta} flatUnder={0.05} better="up">
          {Math.abs(m.ratingDelta).toFixed(1)}
        </Trend>
      </Card>

      <Card
        label="Unreplied reviews"
        tint={m.unreplied === 0 ? undefined : urgent ? 'bg-urgent-wash' : 'bg-wait-wash'}
        value={<span className={m.unreplied === 0 ? undefined : urgent ? 'text-urgent' : 'text-wait'}>{m.unreplied}</span>}
        extra={
          m.unreplied > 0 && (
            <button type="button" onClick={onPickUnreplied} className="rounded font-medium text-ink underline decoration-ink/30 underline-offset-2 hover:decoration-ink">
              Show
            </button>
          )
        }
      >
        {m.unreplied === 0 ? (
          <span className="inline-flex items-center gap-1 font-medium text-good">
            <CircleCheck size={13} /> All caught up
          </span>
        ) : (
          <span className={cx('inline-flex items-center gap-1 font-medium', urgent ? 'text-urgent' : 'text-wait')}>
            <TriangleAlert size={13} /> {urgent ? `${m.unrepliedUrgent} high priority` : 'None are complaints'}
          </span>
        )}
      </Card>

      <Card label="Average response time" value={m.responseHours === null ? 'None yet' : duration(m.responseHours)}>
        {m.responseDelta === null ? 'Post a reply to start the clock' : (
          <Trend delta={m.responseDelta} flatUnder={0.5} better="down">
            {duration(Math.abs(m.responseDelta))}
          </Trend>
        )}
      </Card>

      <Card
        label="Estimated revenue saved"
        value={money(m.value.total)}
        extra={
          <Popover
            align="right"
            width="w-80"
            label="How this estimate works"
            triggerClass="grid size-6 place-items-center rounded text-mute hover:bg-ink/5 hover:text-ink"
            trigger={<Info size={15} />}
          >
            {() => (
              <div className="p-2">
                <p className="font-semibold">An estimate, not a measured result</p>
                <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 tabular-nums">
                  <dt className="text-body">{m.value.wonCount} won × {money(settings.customerValue)}</dt>
                  <dd className="text-right font-medium">{money(m.value.won)}</dd>
                  <dt className="text-body">{plural(m.value.protectedCount, 'complaint')} answered × {settings.winBackRate}% won back</dt>
                  <dd className="text-right font-medium">{money(m.value.protected)}</dd>
                  <dt className="text-body">{plural(m.value.referralCount, 'fan')} thanked × {settings.referralRate}% refer</dt>
                  <dd className="text-right font-medium">{money(m.value.referral)}</dd>
                </dl>
                <p className="mt-2.5 border-t border-line pt-2.5 text-[13px] text-body">
                  Customer value and both rates are assumptions you set in{' '}
                  <a href="#brand-voice" className="font-medium text-accent underline underline-offset-2">
                    Brand voice
                  </a>
                  .
                </p>
              </div>
            )}
          </Popover>
        }
      >
        {plural(m.leadCount, 'lead')} captured from reviews
      </Card>
    </section>
  );
}
