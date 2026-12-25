import { useEffect, useState } from 'react';
import { Check, CircleAlert, Play, RotateCcw } from 'lucide-react';
import { platformLabel, toneLabel } from '../../data/businesses';
import { plural } from '../../lib/format';
import { buildReply } from '../../lib/replyEngine';
import { checkDraft } from '../../lib/rules';
import { useStore } from '../../state/store';
import { Button, cx, Stars, Toggle } from '../ui/primitives';
import { Panel } from './BrandVoiceView';

export function AutoPilotCard() {
  const { profile, workspace, dispatch } = useStore();
  const { settings, reviews } = workspace;
  /** 0 is idle. 1 to 4 are the steps below, and 4 stays on screen. */
  const [step, setStep] = useState(0);
  const sample = profile.incoming.positive[0];
  const text = buildReply({ review: sample, settings, tone: settings.defaultTone, variant: 1 });
  const checks = checkDraft(text, sample, settings);
  const failed = checks.filter((c) => !c.ok);
  const waiting = reviews.filter((r) => r.rating === 5 && r.status === 'needs_reply' && !r.autoQueued).length;

  useEffect(() => {
    if (step === 0 || step === 4) return;
    const id = setTimeout(() => setStep(step + 1), 1100);
    return () => clearTimeout(id);
  }, [step]);

  // A new business starts with a fresh preview.
  useEffect(() => setStep(0), [profile.id]);

  const steps = [
    `A five-star review arrives on ${platformLabel(sample.platform)}`,
    `A ${toneLabel(settings.defaultTone).toLowerCase()} reply is written`,
    failed.length ? `Voice check finds a problem: ${failed[0].label}` : `Passes ${plural(checks.length, 'voice check')}`,
    failed.length ? 'Held for you to look at' : 'Posted, and you can undo it',
  ];

  return (
    <Panel
      title="Auto-pilot for five-star reviews"
      intro="Thanks happy customers for you. Anything under five stars always waits for you."
      action={<Toggle checked={settings.autoReplyFiveStar} label="Auto-pilot for five-star reviews" onChange={(autoReplyFiveStar) => dispatch({ type: 'settings', patch: { autoReplyFiveStar } })} />}
    >
      {settings.autoReplyFiveStar && waiting > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-accent-wash p-3">
          <span>{waiting === 1 ? '1 five-star review is' : `${waiting} five-star reviews are`} still waiting from before.</span>
          <Button onClick={() => dispatch({ type: 'queueFiveStar' })}>{waiting === 1 ? 'Reply to it' : 'Reply to all'}</Button>
        </div>
      )}
      <div className="grid gap-4 rounded-md border border-line p-3.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <ol className="grid gap-2.5">
            {steps.map((label, i) => {
              const done = step > i;
              const problem = failed.length > 0 && i >= 2 && done;
              return (
                <li key={i} className={cx('flex gap-2 transition-colors', done ? 'text-ink' : 'text-mute')}>
                  <span className={cx('mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full', !done ? 'border border-edge' : problem ? 'bg-urgent text-white' : 'bg-good text-white')}>
                    {done && (problem ? <CircleAlert size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />)}
                  </span>
                  {label}
                </li>
              );
            })}
          </ol>
          <Button className="mt-3.5" disabled={step > 0 && step < 4} onClick={() => setStep(1)}>
            {step === 4 ? <RotateCcw size={14} /> : <Play size={14} />}
            {step === 0 ? 'Play preview' : step === 4 ? 'Play again' : 'Playing'}
          </Button>
        </div>
        <div className="min-w-0 rounded-md bg-wash p-3">
          <p className="flex items-center gap-2 font-medium">
            {sample.author} <Stars rating={5} size={12} />
          </p>
          <p className="mt-1 text-body">{sample.text}</p>
          {step === 0 || step >= 2 ? (
            <p className="animate-rise mt-2.5 border-t border-line pt-2.5 whitespace-pre-line">{text}</p>
          ) : (
            <p className="mt-2.5 border-t border-line pt-2.5 text-mute">Writing a reply</p>
          )}
        </div>
      </div>
    </Panel>
  );
}
