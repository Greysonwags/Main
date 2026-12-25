import { Check, ChevronsUpDown, FlaskConical, Inbox, RotateCcw, SlidersHorizontal, Sparkles, TriangleAlert, Users } from 'lucide-react';
import { BUSINESSES } from '../data/businesses';
import { plural } from '../lib/format';
import { useStore } from '../state/store';
import { useToast } from '../state/toasts';
import { useWriter } from '../state/writer';
import type { BusinessId, Workspace } from '../types';
import { cx, Popover, Toggle } from './ui/primitives';

export type View = 'inbox' | 'leads' | 'brand-voice';

const NAV: { id: View; label: string; icon: typeof Inbox }[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'leads', label: 'Leads', icon: Users },
  { id: 'brand-voice', label: 'Brand voice', icon: SlidersHorizontal },
];

function Monogram({ name, size = 'size-7' }: { name: string; size?: string }) {
  const letters = name
    .replace(/^the\s+/i, '')
    .split(/\s+/)
    .filter((w) => /^\w/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
  return <span className={cx('grid shrink-0 place-items-center rounded-md bg-accent-wash text-[13px] font-semibold text-accent', size)}>{letters || '?'}</span>;
}

const waiting = (ws: Workspace) => ws.reviews.filter((r) => r.status === 'needs_reply').length;

function BusinessSwitcher() {
  const { state, profile, workspace, dispatch } = useStore();
  const nameOf = (id: BusinessId) => state.workspaces[id].settings.businessName || 'Unnamed business';
  return (
    <Popover
      label={`Switch business. Current: ${nameOf(profile.id)}`}
      width="w-80"
      triggerClass="flex h-10 max-w-64 items-center gap-2 rounded-md border border-line bg-panel pr-2 pl-1.5 shadow-lift hover:bg-wash"
      trigger={
        <>
          <Monogram name={workspace.settings.businessName} />
          <span className="truncate font-semibold">{nameOf(profile.id)}</span>
          <ChevronsUpDown size={14} className="shrink-0 text-mute" />
        </>
      }
    >
      {(close) =>
        BUSINESSES.map((b) => {
          const count = waiting(state.workspaces[b.id]);
          return (
            <button
              key={b.id}
              data-item
              className="flex w-full items-center gap-2.5 rounded-md p-2 text-left hover:bg-wash focus-visible:bg-wash"
              onClick={() => {
                dispatch({ type: 'switch', id: b.id });
                close();
              }}
            >
              <Monogram name={nameOf(b.id)} size="size-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{nameOf(b.id)}</span>
                <span className="block text-[13px] text-mute">
                  {b.category}, {count ? `${plural(count, 'review')} waiting` : 'all caught up'}
                </span>
              </span>
              {b.id === profile.id && <Check size={16} className="text-accent" aria-label="Selected" />}
            </button>
          );
        })
      }
    </Popover>
  );
}

function DemoMenu() {
  const { workspace, profile, dispatch } = useStore();
  const writer = useWriter();
  const notify = useToast();
  const left = {
    positive: profile.incoming.positive.length - workspace.arrived.positive,
    negative: profile.incoming.negative.length - workspace.arrived.negative,
  };
  const arrive = (kind: 'positive' | 'negative') => {
    const seed = profile.incoming[kind][workspace.arrived[kind]];
    dispatch({ type: 'arrive', kind, at: Date.now() });
    notify(`New ${seed.rating}-star review from ${seed.author}`);
  };
  const item = 'flex w-full items-start gap-2.5 rounded-md p-2 text-left hover:bg-wash focus-visible:bg-wash disabled:cursor-not-allowed disabled:text-mute';

  return (
    <Popover
      label="Demo controls"
      align="right"
      triggerClass="flex h-10 items-center gap-1.5 rounded-md border border-line bg-panel px-2.5 font-medium shadow-lift hover:bg-wash"
      trigger={
        <>
          <FlaskConical size={15} className="text-mute" />
          Demo
        </>
      }
    >
      {(close) => {
        const run = (fn: () => void) => () => {
          fn();
          close();
        };
        return (
          <>
            <p className="px-2 pt-1 pb-2 text-[13px] text-mute">Nothing is posted to Google, Yelp or Facebook.</p>
            <div className="mb-1.5 flex items-start gap-3 rounded-md bg-wash p-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium">Write drafts with Claude</p>
                <p className="text-[13px] text-body">
                  {writer.checking ? 'Connecting' : !writer.available ? writer.reason : writer.live ? 'Reviews you draft for are sent to Claude.' : 'Off. Drafts come from templates.'}
                </p>
              </div>
              {writer.available && <Toggle checked={writer.live} label="Write drafts with Claude" onChange={(on) => dispatch({ type: 'preferTemplates', on: !on })} />}
            </div>
            <button data-item className={item} disabled={!left.positive} onClick={run(() => arrive('positive'))}>
              <Sparkles size={16} className="mt-0.5 text-gold" />
              <span>
                <span className="block font-medium">Receive a five-star review</span>
                <span className="block text-[13px] text-mute">{left.positive ? `${left.positive} left, posts itself if auto-pilot is on` : 'Used up. Reset to replay'}</span>
              </span>
            </button>
            <button data-item className={item} disabled={!left.negative} onClick={run(() => arrive('negative'))}>
              <TriangleAlert size={16} className="mt-0.5 text-urgent" />
              <span>
                <span className="block font-medium">Receive a complaint</span>
                <span className="block text-[13px] text-mute">{left.negative ? `${left.negative} left, lands as High Priority` : 'Used up. Reset to replay'}</span>
              </span>
            </button>
            <hr className="my-1.5 border-line" />
            <button
              data-item
              className={item}
              onClick={run(() => {
                dispatch({ type: 'resetBusiness', at: Date.now() });
                notify(`${profile.settings.businessName} is back to its starting data`);
              })}
            >
              <RotateCcw size={16} className="mt-0.5 text-mute" />
              <span className="font-medium">Reset this business</span>
            </button>
            <button
              data-item
              className={item}
              onClick={run(() => {
                dispatch({ type: 'resetAll', at: Date.now() });
                notify('All three businesses are back to their starting data');
              })}
            >
              <RotateCcw size={16} className="mt-0.5 text-mute" />
              <span className="font-medium">Reset all three</span>
            </button>
          </>
        );
      }}
    </Popover>
  );
}

export function TopBar({ view }: { view: View }) {
  const { metrics, saved } = useStore();
  const { live, checking } = useWriter();
  return (
    <header className="shrink-0 border-b border-line bg-panel">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2 sm:gap-x-4 sm:px-5">
        <a href="#inbox" className="flex items-center gap-2 text-[16px] font-semibold tracking-tight" aria-label="ReplyPulse, go to inbox">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <path d="M6 1h14a5 5 0 0 1 5 5v9a5 5 0 0 1-5 5h-6l-5 5v-5H6a5 5 0 0 1-5-5V6a5 5 0 0 1 5-5Z" fill="var(--color-accent)" />
            <path d="M5 11h4l2.5-5 3.5 9 2.2-4H21" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="max-sm:sr-only">ReplyPulse</span>
        </a>
        <BusinessSwitcher />
        <div className="ml-auto flex items-center gap-2 lg:order-3">
          {!saved && <span className="text-[13px] text-wait max-md:hidden">Changes can't be saved in this browser</span>}
          <span className="text-[13px] text-mute max-sm:sr-only">{checking ? 'Connecting to Claude' : live ? 'Claude is on' : 'Template drafts'}</span>
          <DemoMenu />
        </div>
        <nav aria-label="Main" className="flex gap-1 max-lg:-mx-1 max-lg:w-full lg:order-2">
          {NAV.map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={view === id ? 'page' : undefined}
              className={cx(
                'flex h-9 items-center gap-1.5 rounded-md px-2.5 font-medium whitespace-nowrap pointer-coarse:h-11',
                view === id ? 'bg-ink/[0.07] text-ink' : 'text-body hover:bg-ink/[0.04] hover:text-ink',
              )}
            >
              <Icon size={16} className={view === id ? 'text-ink' : 'text-mute'} />
              {label}
              {id === 'inbox' && metrics.unreplied > 0 && <span className="rounded bg-ink px-1.5 text-[13px] leading-5 text-white tabular-nums">{metrics.unreplied}</span>}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
