import { useState } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { PLATFORMS } from '../../data/businesses';
import { useStore } from '../../state/store';
import { useWriter } from '../../state/writer';
import type { Platform, Rating, Review } from '../../types';
import { Button, Field, Segmented } from '../ui/primitives';

const STARS = (['1', '2', '3', '4', '5'] as const).map((id) => ({ id, label: `${id} star${id === '1' ? '' : 's'}` }));

/** Lets the owner answer any review, before the platforms are connected. */
export function AddReview({ onAdded, onCancel }: { onAdded: (id: string) => void; onCancel: () => void }) {
  const { dispatch, profile, workspace } = useStore();
  const { live, checking } = useWriter();
  const [author, setAuthor] = useState('');
  const [platform, setPlatform] = useState<Platform>('google');
  const [stars, setStars] = useState<(typeof STARS)[number]['id'] | ''>('');
  const [text, setText] = useState('');
  const ready = author.trim() && stars && text.trim();

  const add = () => {
    if (!ready) return;
    const review: Review = {
      id: `pasted-${Date.now()}`,
      author: author.trim(),
      platform,
      rating: Number(stars) as Rating,
      text: text.trim(),
      createdAt: Date.now(),
      status: 'needs_reply',
      pasted: true,
      context: {},
    };
    dispatch({ type: 'add', businessId: profile.id, review });
    onAdded(review.id);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
      <form
        className="grid gap-4 rounded-lg border border-line bg-panel p-4 shadow-lift sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div>
          <h2 className="text-[17px] leading-6 font-semibold">Paste a review</h2>
          <p className="mt-0.5 text-body">
            Copy one from any listing. The reply goes out as {workspace.settings.businessName || 'this business'}, so set its name in{' '}
            <a href="#brand-voice" className="rounded font-medium text-accent underline underline-offset-2">
              Brand voice
            </a>{' '}
            first.
          </p>
        </div>
        <Field label="Review">
          {(id) => <textarea id={id} rows={6} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} className="field block resize-y p-3 text-[15px] leading-relaxed" />}
        </Field>
        <Field label="Reviewer's name">
          {(id) => <input id={id} autoComplete="off" maxLength={80} value={author} onChange={(e) => setAuthor(e.target.value)} className="field" />}
        </Field>
        <div>
          <p className="mb-1 font-medium">Rating</p>
          <Segmented label="Rating" value={stars} onChange={setStars} options={STARS} className="grid-cols-3" />
        </div>
        <div>
          <p className="mb-1 font-medium">Where it was posted</p>
          <Segmented label="Where it was posted" value={platform} onChange={setPlatform} options={PLATFORMS} className="grid-cols-3" />
        </div>
        {!live && !checking && <p className="rounded-md bg-wait-wash p-3 text-wait">Claude is off, so the reply will be a general template that can't mention what this review says.</p>}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={!ready}>
            <ClipboardPaste size={15} /> Add review
          </Button>
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
