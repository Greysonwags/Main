import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { interpretRule } from '../../lib/rules';
import { useStore } from '../../state/store';
import { useToast } from '../../state/toasts';
import { useWriter } from '../../state/writer';
import type { VoiceRule } from '../../types';
import { Button, cx, Toggle } from '../ui/primitives';
import { Panel } from './BrandVoiceView';

const IDEAS = ['Never admit fault publicly', 'Keep replies under 60 words', 'No exclamation marks', 'Always say "Ask for me by name."'];

export function RulesEditor() {
  const { workspace, profile, dispatch } = useStore();
  const notify = useToast();
  const { live } = useWriter();
  const [text, setText] = useState('');
  const { rules } = workspace.settings;
  const save = (next: VoiceRule[]) => dispatch({ type: 'rules', rules: next });
  const has = (value: string) => rules.some((r) => r.text.toLowerCase() === value.trim().toLowerCase());

  const add = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (has(clean)) {
      notify('That rule is already on the list', { kind: 'problem' });
      return;
    }
    save([...rules, { id: `rule-${Date.now()}`, text: clean, enabled: true }]);
    setText('');
  };

  const privacyOff = profile.vertical === 'clinic' && !rules.some((r) => r.enabled && interpretRule(r.text)?.key === 'privacySafe');

  return (
    <Panel title="Voice rules" intro="Drafts follow these, and replies are checked against them before they post.">
      <ul className="divide-y divide-line border-y border-line">
        {rules.map((rule) => (
          <li key={rule.id} className="flex items-center gap-3 py-2.5">
            <Toggle checked={rule.enabled} label={rule.text} onChange={(enabled) => save(rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)))} />
            <div className="min-w-0 flex-1">
              <p className={cx('break-words', !rule.enabled && 'text-mute')}>{rule.text}</p>
              {!interpretRule(rule.text) && <p className="text-[13px] text-wait">{live ? "Claude follows this, but it can't be checked automatically. Read the draft." : "Templates can't apply this rule. Claude can."}</p>}
            </div>
            <Button variant="quiet" className="px-2" aria-label={`Delete rule: ${rule.text}`} onClick={() => save(rules.filter((r) => r.id !== rule.id))}>
              <Trash2 size={15} />
            </Button>
          </li>
        ))}
        {rules.length === 0 && <li className="py-4 text-body">No rules yet. Add one below.</li>}
      </ul>
      {privacyOff && (
        <p className="mt-3 rounded-md bg-urgent-wash p-3 text-urgent">
          Patient privacy is off. Drafts may now confirm that a reviewer is a patient, which can break HIPAA rules.
        </p>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(text);
        }}
      >
        <input id="new-rule" aria-label="New rule" placeholder="Write a rule in plain English" value={text} maxLength={160} onChange={(e) => setText(e.target.value)} className="field" />
        <Button type="submit" disabled={!text.trim()}>
          <Plus size={15} /> Add
        </Button>
      </form>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {IDEAS.filter((idea) => !has(idea)).map((idea) => (
          <button key={idea} type="button" onClick={() => add(idea)} className="rounded-md border border-line px-2 py-1 text-[13px] text-body hover:border-edge hover:bg-wash hover:text-ink pointer-coarse:py-2.5">
            {idea}
          </button>
        ))}
      </div>
    </Panel>
  );
}
