import { useState } from 'react';
import { deriveLeads, STAGES, type Lead } from '../../lib/leads';
import { money, plural } from '../../lib/format';
import { useStore } from '../../state/store';
import { useToast } from '../../state/toasts';
import type { LeadStage, LeadType } from '../../types';
import { cx, Segmented } from '../ui/primitives';
import { LeadCard } from './LeadCard';

export function LeadBoard({ onOpenReview }: { onOpenReview: (id: string) => void }) {
  const { workspace, dispatch } = useStore();
  const notify = useToast();
  const [type, setType] = useState<'all' | LeadType>('all');
  const [over, setOver] = useState<LeadStage | null>(null);
  const all = deriveLeads(workspace);
  const leads = all.filter((l) => type === 'all' || l.type === type);
  const count = (t: LeadType) => all.filter((l) => l.type === t).length;

  const move = (lead: Lead, stage: LeadStage) => {
    if (lead.state.stage === stage) return;
    const from = lead.state.stage;
    dispatch({ type: 'lead', reviewId: lead.review.id, patch: { stage } });
    if (stage === 'won')
      notify(`${lead.review.author} marked as won, worth ${money(workspace.settings.customerValue)}`, {
        action: { label: 'Undo', run: () => dispatch({ type: 'lead', reviewId: lead.review.id, patch: { stage: from } }) },
      });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-5 pb-4 sm:px-5">
        <div className="min-w-60 flex-1">
          <h1 className="text-[20px] leading-7 font-semibold tracking-tight">Leads from reviews</h1>
          <p className="text-body">Complaints to win back, and five-star fans to ask for referrals.</p>
        </div>
        <Segmented
          label="Lead type"
          className="w-full grid-cols-3 sm:w-auto"
          value={type}
          onChange={setType}
          options={[
            { id: 'all', label: <span className="px-1.5">All {all.length}</span> },
            { id: 'recovery', label: <span className="px-1.5">Win back {count('recovery')}</span> },
            { id: 'referral', label: <span className="px-1.5">Referral {count('referral')}</span> },
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto scroll-px-4 px-4 pb-5 sm:scroll-px-5 sm:px-5 lg:snap-none">
        <div className="grid h-full auto-cols-[minmax(280px,1fr)] grid-flow-col gap-3">
          {STAGES.map((stage) => {
            const inStage = leads.filter((l) => l.state.stage === stage.id);
            return (
              <section
                key={stage.id}
                aria-label={stage.label}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(stage.id);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const lead = all.find((l) => l.review.id === e.dataTransfer.getData('text/plain'));
                  if (lead) move(lead, stage.id);
                }}
                className={cx(
                  'flex min-h-0 min-w-0 snap-start flex-col rounded-lg border transition-colors',
                  over === stage.id ? 'border-accent bg-accent-wash' : 'border-line bg-[#eff0f2]',
                )}
              >
                <h2 className="flex shrink-0 items-baseline gap-2 px-3.5 pt-3 pb-2 font-semibold">
                  {stage.label}
                  <span className="text-[13px] font-normal text-body tabular-nums">
                    {stage.id === 'won' && inStage.length > 0 ? `${inStage.length}, ${money(inStage.length * workspace.settings.customerValue)}` : inStage.length}
                  </span>
                </h2>
                <ul className="grid min-h-24 flex-1 content-start gap-2 overflow-y-auto px-2 pb-2">
                  {inStage.map((lead) => (
                    <LeadCard key={lead.review.id} lead={lead} onMove={(s) => move(lead, s)} onOpenReview={() => onOpenReview(lead.review.id)} />
                  ))}
                  {inStage.length === 0 && <li className="px-2 py-6 text-center text-[13px] text-body">{stage.hint}</li>}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {plural(leads.length, 'lead')} shown
      </p>
    </div>
  );
}
