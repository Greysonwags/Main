import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, Check, CircleAlert, Copy, Flag, FlagOff, Loader, PencilLine, RefreshCw, Send, Sparkles, Trash2 } from 'lucide-react';
import { platformLabel, TONES, toneLabel } from '../../data/businesses';
import { dateTime, duration, plural } from '../../lib/format';
import { checkDraft, countWords } from '../../lib/rules';
import { findMentions, tagFor } from '../../lib/tagging';
import type { DraftError } from '../../services/replies';
import { publishReply } from '../../services/reviews';
import { useStore } from '../../state/store';
import { useToast } from '../../state/toasts';
import { useWriter } from '../../state/writer';
import type { Review, Tone } from '../../types';
import { Button, cx, PlatformMark, Segmented, Stars } from '../ui/primitives';
import { StatusBadge, TagBadge } from './ReviewRow';

const FLAG_REASONS = ['Spam or advertising', 'Wrong business', 'Not a real customer', 'Hateful or abusive'];

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The review with staff and service names marked. */
function ReviewText({ review }: { review: Review }) {
  const { profile } = useStore();
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of findMentions(review.text, profile)) {
    parts.push(review.text.slice(at, m.start));
    parts.push(
      <mark key={m.start} className="rounded-[3px] bg-gold-wash px-0.5 text-inherit">
        {review.text.slice(m.start, m.end)}
      </mark>,
    );
    at = m.end;
  }
  parts.push(review.text.slice(at));
  return <blockquote className="text-[16px] leading-relaxed text-ink">{parts}</blockquote>;
}

export function ReplyStudio({ review, onNext }: { review: Review; onNext?: () => void }) {
  const { profile, workspace, dispatch } = useStore();
  const notify = useToast();
  const writer = useWriter();
  const { settings } = workspace;
  const draft = workspace.drafts[review.id];
  const [tone, setTone] = useState<Tone>(draft?.tone ?? settings.defaultTone);
  const [busy, setBusy] = useState<'drafting' | 'posting' | null>(null);
  const [flagging, setFlagging] = useState(false);
  /** How much of a fresh draft is on screen while it types itself out. */
  const [shown, setShown] = useState<number | null>(null);
  /** What Claude has written so far, and what it is doing. */
  const [progress, setProgress] = useState({ text: '', note: '' });
  const [problem, setProblem] = useState('');
  const request = useRef<AbortController>(null);
  const alive = useRef(true);
  const editor = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);

  const text = draft?.text ?? '';
  useEffect(() => {
    if (shown === null) return;
    if (shown >= text.length) {
      setShown(null);
      return;
    }
    const id = setTimeout(() => setShown(shown + 7), 14);
    return () => clearTimeout(id);
  }, [shown, text]);

  // Grow the editor to fit the reply so nothing hides behind a scrollbar.
  useEffect(() => {
    const el = editor.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(200, el.scrollHeight + 2)}px`;
  }, [text, shown, busy, review.status]);

  const write = async (nextTone: Tone, useTemplate = false) => {
    if (busy) return;
    const variant = draft ? draft.variant + 1 : 0;
    const withClaude = writer.live && !useTemplate;
    const controller = new AbortController();
    request.current = controller;
    let streamed = false;
    setBusy('drafting');
    setProblem('');
    setProgress({ text: '', note: withClaude ? 'Claude is reading the review' : `Writing a ${toneLabel(nextTone).toLowerCase()} reply` });
    try {
      const fresh = await writer.draft(
        { review, settings, category: profile.category, tone: nextTone, variant, previous: draft?.text },
        {
          useTemplate,
          signal: controller.signal,
          onText: (soFar) => {
            streamed = true;
            setProgress((p) => ({ ...p, text: soFar }));
          },
          onFixing: (failed) => setProgress((p) => ({ ...p, note: `Rewriting to meet: ${failed.join(', ')}` })),
        },
      );
      if (!alive.current || controller.signal.aborted) return;
      dispatch({ type: 'draft', reviewId: review.id, draft: { text: fresh.text, source: fresh.source, tone: nextTone, variant, edited: false } });
      if (!streamed && !reducedMotion()) setShown(0);
    } catch (error) {
      if (alive.current && !(error as DraftError).cancelled) setProblem((error as DraftError).message);
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const changeTone = (nextTone: Tone) => {
    setTone(nextTone);
    // Rewrite at once unless that would throw away the owner's own edits.
    if (draft && !draft.edited) void write(nextTone);
  };

  const edit = (value: string) =>
    dispatch({ type: 'draft', reviewId: review.id, draft: { text: value, source: draft?.source, tone: draft?.tone ?? tone, variant: draft?.variant ?? 0, edited: value.trim() !== '' } });

  const post = async () => {
    if (busy || shown !== null || !text.trim()) return;
    const businessId = profile.id;
    setBusy('posting');
    try {
      await publishReply(review, text);
      dispatch({ type: 'post', businessId, reviewId: review.id, text: text.trim(), by: 'owner', at: Date.now() });
      notify(`Reply to ${review.author} posted on ${platformLabel(review.platform)}`, {
        action: { label: 'Undo', run: () => dispatch({ type: 'reopen', businessId, reviewId: review.id }) },
      });
    } catch {
      notify('The reply did not post. Your draft is still here.', { kind: 'problem' });
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const remove = () => {
    dispatch({ type: 'remove', reviewId: review.id });
    notify(`Removed the review from ${review.author}`, { action: { label: 'Undo', run: () => dispatch({ type: 'add', businessId: profile.id, review }) } });
  };

  const copy = async (value: string, what: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(`${what} copied`);
    } catch {
      notify('Your browser blocked copying. Select the text and copy it by hand.', { kind: 'problem' });
    }
  };

  const gold = tagFor(review, profile) === 'testimonial_gold';
  const named = [...new Set(findMentions(review.text, profile).map((m) => m.term))];

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
      <article className="rounded-lg border border-line bg-panel p-4 shadow-lift sm:p-5">
        <header className="mb-3 flex items-start gap-3">
          <PlatformMark platform={review.platform} size={36} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] leading-6 font-semibold">{review.author}</h2>
            <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-mute">
              <Stars rating={review.rating} size={14} />
              {platformLabel(review.platform)}, {dateTime(review.createdAt)}
            </p>
          </div>
          {review.pasted && (
            <Button variant="quiet" onClick={remove}>
              <Trash2 size={15} /> Remove
            </Button>
          )}
          {review.status === 'flagged' ? (
            <Button variant="quiet" onClick={() => dispatch({ type: 'unflag', reviewId: review.id })}>
              <FlagOff size={15} /> Remove flag
            </Button>
          ) : (
            <Button variant="quiet" aria-expanded={flagging} onClick={() => setFlagging(!flagging)}>
              <Flag size={15} /> Flag
            </Button>
          )}
        </header>
        {flagging && review.status !== 'flagged' && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md bg-wash p-2.5">
            <span className="mr-1 font-medium">What's wrong with it?</span>
            {FLAG_REASONS.map((reason) => (
              <Button
                key={reason}
                className="min-h-8 px-2.5"
                onClick={() => {
                  dispatch({ type: 'flag', reviewId: review.id, reason });
                  setFlagging(false);
                }}
              >
                {reason}
              </Button>
            ))}
          </div>
        )}
        <ReviewText review={review} />
        <footer className="mt-3.5 flex flex-wrap items-center gap-2">
          <StatusBadge review={review} />
          <TagBadge review={review} />
          {review.flagReason && <span className="text-[13px] text-body">{review.flagReason}</span>}
          {gold && (
            <>
              <span className="text-[13px] text-body">Names {named.join(', ')}</span>
              <Button variant="quiet" className="ml-auto min-h-8 px-2" onClick={() => copy(`“${review.text}” ${review.author}, ${platformLabel(review.platform)}`, 'Quote')}>
                <Copy size={14} /> Copy quote
              </Button>
            </>
          )}
        </footer>
        {gold && profile.vertical === 'clinic' && <p className="mt-2 text-[13px] text-body">Get the patient's written consent before you use this quote in marketing.</p>}
      </article>

      {review.status === 'replied' && review.reply ? (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4 shadow-lift sm:p-5">
          <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[15px] font-semibold">Your reply</h3>
            {review.reply.by === 'autopilot' && (
              <span className="inline-flex items-center gap-1 text-[13px] text-body">
                <Bot size={14} /> Posted by auto-pilot
              </span>
            )}
            <span className="ml-auto text-[13px] text-mute">
              {dateTime(review.reply.postedAt)}, {duration((review.reply.postedAt - review.createdAt) / 3_600_000)} after the review
            </span>
          </div>
          <p className="leading-relaxed whitespace-pre-line">{review.reply.text}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => dispatch({ type: 'reopen', businessId: profile.id, reviewId: review.id })}>
              <PencilLine size={15} /> Edit reply
            </Button>
            {onNext && (
              <Button variant="primary" onClick={onNext}>
                Next review <ArrowRight size={15} />
              </Button>
            )}
          </div>
        </section>
      ) : (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4 shadow-lift sm:p-5">
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="text-[15px] font-semibold">Write a reply</h3>
            {draft?.source && busy !== 'drafting' && (
              <span className="text-[13px] text-body">
                {draft.source === 'claude' ? 'Written by Claude' : 'Written from a template'}
                {draft.edited && ', edited by you'}
              </span>
            )}
          </div>
          <Segmented label="Tone" value={tone} onChange={changeTone} options={TONES} className="grid-cols-2" />

          {problem && !busy && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-urgent-wash p-3 text-urgent">
              <CircleAlert size={16} className="shrink-0" />
              <span className="min-w-48 flex-1">{problem}</span>
              {writer.live && <Button onClick={() => write(tone)}>Try again</Button>}
              <Button onClick={() => write(tone, true)}>Use a template</Button>
            </div>
          )}

          {!draft && !busy ? (
            <div className="mt-3 rounded-lg border border-dashed border-edge px-5 py-7 text-center">
              <Button variant="primary" className="min-h-11 px-5 text-[15px]" onClick={() => write(tone)}>
                <Sparkles size={17} /> Draft reply
              </Button>
              <p className="mt-2.5 text-body">
                {writer.checking ? 'Connecting to Claude.' : writer.live ? 'Claude reads the review and follows' : 'Written from a template using'}{' '}
                {!writer.checking && `${plural(settings.rules.filter((r) => r.enabled).length, 'voice rule')}.`}{' '}
                <button type="button" className="rounded font-medium text-accent underline underline-offset-2" onClick={() => edit(' ')}>
                  Write it yourself
                </button>
              </p>
            </div>
          ) : (
            <>
              {busy === 'drafting' ? (
                <div className="mt-3 flex min-h-50 flex-col rounded-lg border border-line bg-wash p-3.5">
                  <div className="flex items-center gap-2 text-body">
                    <Loader size={16} className="shrink-0 animate-spin" />
                    <span role="status" className="flex-1">
                      {progress.note}
                    </span>
                    <Button className="min-h-8 px-2.5" onClick={() => request.current?.abort()}>
                      Stop
                    </Button>
                  </div>
                  {progress.text && <p className="mt-3 text-[15px] leading-relaxed whitespace-pre-line">{progress.text}</p>}
                </div>
              ) : (
                <textarea
                  ref={editor}
                  id="reply-editor"
                  aria-label={`Reply to ${review.author}`}
                  value={shown === null ? text : text.slice(0, shown)}
                  readOnly={shown !== null || busy === 'posting'}
                  onChange={(e) => edit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void post();
                    }
                  }}
                  className="field mt-3 block resize-none p-3.5 text-[15px] leading-relaxed"
                />
              )}
              <Composer
                review={review}
                text={shown === null && busy !== 'drafting' ? text : ''}
                settling={shown !== null || busy === 'drafting'}
                posting={busy === 'posting'}
                toneChanged={Boolean(draft?.edited && draft.tone !== tone)}
                toneName={toneLabel(tone)}
                onPost={post}
                onRegenerate={() => write(tone)}
                onCopy={() => copy(text, 'Reply')}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Composer({
  review,
  text,
  settling,
  posting,
  toneChanged,
  toneName,
  onPost,
  onRegenerate,
  onCopy,
}: {
  review: Review;
  text: string;
  settling: boolean;
  posting: boolean;
  toneChanged: boolean;
  toneName: string;
  onPost: () => void;
  onRegenerate: () => void;
  onCopy: () => void;
}) {
  const { workspace } = useStore();
  const checks = text.trim() ? checkDraft(text, review, workspace.settings) : [];
  const failing = checks.filter((c) => !c.ok).length;
  const ready = !settling && !posting && text.trim() !== '';

  return (
    <>
      <div className="mt-2.5 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-[13px]" aria-live="polite">
        {checks.map((c) => (
          <span key={c.id} className={cx('inline-flex items-center gap-1', c.ok ? 'text-body' : 'font-medium text-urgent')}>
            {c.ok ? <Check size={14} className="text-good" aria-label="Passed:" /> : <CircleAlert size={14} aria-label="Not met:" />}
            {c.label}
          </span>
        ))}
        {text.trim() && <span className="ml-auto text-mute tabular-nums">{plural(countWords(text), 'word')}</span>}
      </div>
      {toneChanged && <p className="mt-2 text-[13px] text-body">You edited this draft, so it was kept. Regenerate to rewrite it as {toneName.toLowerCase()}.</p>}
      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
        <Button variant="primary" disabled={!ready} onClick={onPost}>
          {posting ? <Loader size={15} className="animate-spin" /> : <Send size={15} />}
          {posting ? 'Posting' : failing ? 'Post anyway' : 'Approve & Post'}
        </Button>
        <Button disabled={settling || posting} onClick={onRegenerate}>
          <RefreshCw size={15} /> Regenerate
        </Button>
        <Button variant="quiet" disabled={!ready} onClick={onCopy}>
          <Copy size={15} /> Copy
        </Button>
        <span className="ml-auto text-[13px] text-mute max-sm:hidden pointer-coarse:hidden">Ctrl or ⌘ + Enter to post</span>
      </div>
    </>
  );
}
