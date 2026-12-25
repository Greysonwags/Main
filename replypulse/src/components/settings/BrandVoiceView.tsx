import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, CircleAlert, Loader, Sparkles } from 'lucide-react';
import { TONES } from '../../data/businesses';
import { buildReply } from '../../lib/replyEngine';
import { checkDraft } from '../../lib/rules';
import { useStore } from '../../state/store';
import { useWriter } from '../../state/writer';
import type { BusinessSettings, Rating } from '../../types';
import { Button, cx, Field, Segmented, Stars } from '../ui/primitives';
import { AutoPilotCard } from './AutoPilotCard';
import { RulesEditor } from './RulesEditor';

export function Panel({ title, intro, action, children }: { title: string; intro?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-panel p-4 shadow-lift sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-semibold">{title}</h2>
          {intro && <p className="mt-0.5 text-body">{intro}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function NumberField({
  label,
  hint,
  value,
  max,
  prefix,
  suffix,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  max: number;
  prefix?: string;
  suffix?: string;
  onChange: (n: number) => void;
}) {
  // Keep what is typed, so the box can be empty while the owner edits it.
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <span className="relative block">
          {prefix && <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-mute">{prefix}</span>}
          <input
            id={id}
            inputMode="numeric"
            value={typed ?? value.toLocaleString('en-US')}
            onChange={(e) => {
              const clean = e.target.value.replace(/[^\d]/g, '').slice(0, 7);
              setTyped(clean);
              onChange(Math.min(max, Number(clean)));
            }}
            onBlur={() => setTyped(null)}
            className={cx('field tabular-nums', prefix && 'pl-6', suffix && 'pr-7')}
          />
          {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-mute">{suffix}</span>}
        </span>
      )}
    </Field>
  );
}

/** Shows how the current settings change a real reply, as they are typed. */
function LivePreview() {
  const { profile, workspace } = useStore();
  const [rating, setRating] = useState<'1' | '3' | '5'>('1');
  const { settings } = workspace;
  const review = profile.reviews.find((r) => String(r.rating) === rating && !r.context.mistaken)!;
  const { live, draft } = useWriter();
  /** What Claude's version was written for. Any change to it brings the template back. */
  const key = JSON.stringify([rating, settings]);
  const [written, setWritten] = useState({ key: '', text: '' });
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController>(null);
  const fromClaude = live && written.key === key;
  const text = fromClaude ? written.text : buildReply({ review, settings, tone: settings.defaultTone, variant: 0 });

  useEffect(() => {
    setProblem('');
    return () => request.current?.abort();
  }, [key]);

  const askClaude = async () => {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setProblem('');
    try {
      const full = { ...review, createdAt: 0, status: 'needs_reply' as const, reply: undefined };
      const answer = await draft({ review: full, settings, category: profile.category, tone: settings.defaultTone, variant: 0 }, { signal: controller.signal });
      if (!controller.signal.aborted) setWritten({ key, text: answer.text });
    } catch (error) {
      if (!controller.signal.aborted) setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const checks = checkDraft(text, review, settings);
  return (
    <Panel title="Live preview" intro={live ? 'A template that updates as you type. Ask Claude for the real thing.' : 'Updates as you change anything on this page.'}>
      <Segmented
        label="Sample review"
        value={rating}
        onChange={setRating}
        className="mb-3 grid-cols-3"
        options={[
          { id: '1', label: 'Complaint' },
          { id: '3', label: 'Mixed' },
          { id: '5', label: 'Praise' },
        ]}
      />
      <div className="rounded-md bg-wash p-3">
        <p className="flex items-center gap-2 font-medium">
          {review.author} <Stars rating={review.rating as Rating} size={12} />
        </p>
        <p className="mt-1 line-clamp-3 text-body">{review.text}</p>
      </div>
      {live && (
        <div className="mt-3 flex min-h-9 items-center justify-between gap-2">
          <span className="text-[13px] text-body">{fromClaude ? 'Written by Claude' : 'Template'}</span>
          <Button disabled={busy} onClick={askClaude}>
            {busy ? <Loader size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {busy ? 'Claude is writing' : fromClaude ? 'Write another' : 'Write it with Claude'}
          </Button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-urgent">
          {problem}
        </p>
      )}
      <p className="mt-3 rounded-md border border-line p-3.5 text-[15px] leading-relaxed whitespace-pre-line">{text}</p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {checks.map((c) => (
          <li key={c.id} className={cx('inline-flex items-center gap-1', c.ok ? 'text-body' : 'font-medium text-urgent')}>
            {c.ok ? <Check size={14} className="text-good" aria-label="Passed:" /> : <CircleAlert size={14} aria-label="Not met:" />}
            {c.label}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function BrandVoiceView() {
  const { workspace, dispatch, saved, profile } = useStore();
  const { settings } = workspace;
  const set = (patch: Partial<BusinessSettings>) => dispatch({ type: 'settings', patch });
  const text = (key: 'businessName' | 'ownerName' | 'ownerTitle' | 'phone' | 'email', label: string, type = 'text', hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} type={type} autoComplete="off" value={settings[key]} onChange={(e) => set({ [key]: e.target.value })} className="field" />}
    </Field>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-[20px] leading-7 font-semibold tracking-tight">Brand voice</h1>
          <p className={cx('text-[13px]', saved ? 'text-mute' : 'text-wait')}>{saved ? 'Changes save as you type' : "This browser won't save changes"}</p>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="grid min-w-0 gap-4">
            <Panel title="Business details">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">{text('businessName', 'Business name')}</div>
                {text('ownerName', 'Sign-off name')}
                {text('ownerTitle', 'Title')}
                {text('phone', 'Escalation phone', 'tel', 'Goes into replies to 1–2 star reviews')}
                {text('email', 'Escalation email', 'email', 'Goes into replies to 3 star reviews')}
              </div>
            </Panel>
            <Panel title="Default tone" intro="Every new draft starts here. You can switch tone on any review.">
              <Segmented label="Default tone" value={settings.defaultTone} onChange={(defaultTone) => set({ defaultTone })} options={TONES} className="grid-cols-2" />
            </Panel>
            <RulesEditor />
            <AutoPilotCard />
            <Panel title="Revenue assumptions" intro="These drive the revenue estimate. Use your own numbers.">
              <div key={profile.id} className="grid gap-4 sm:grid-cols-3">
                <NumberField label="Customer value" hint="What one customer is worth to you" prefix="$" max={1_000_000} value={settings.customerValue} onChange={(customerValue) => set({ customerValue })} />
                <NumberField label="Win-back rate" hint="Complaints you turn around" suffix="%" max={100} value={settings.winBackRate} onChange={(winBackRate) => set({ winBackRate })} />
                <NumberField label="Referral rate" hint="Fans who send someone" suffix="%" max={100} value={settings.referralRate} onChange={(referralRate) => set({ referralRate })} />
              </div>
            </Panel>
          </div>
          <div className="min-w-0 lg:sticky lg:top-5">
            <LivePreview key={profile.id} />
          </div>
        </div>
      </div>
    </div>
  );
}
