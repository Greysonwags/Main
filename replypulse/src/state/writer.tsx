import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DraftError, draftReply, findWriter, type DraftProgress, type DraftRequest, type Writer } from '../services/replies';
import type { DraftSource } from '../types';
import { useStore } from './store';

interface WriterValue {
  /** True once drafts come from Claude. */
  live: boolean;
  /** Claude is reachable, even if the owner switched to templates. */
  available: boolean;
  checking: boolean;
  /** Why Claude is not writing, in plain words. */
  reason: string;
  draft: (request: DraftRequest, progress?: DraftProgress & { useTemplate?: boolean }) => Promise<{ text: string; source: DraftSource }>;
}

const TEMPLATES: Writer = { kind: 'templates', reason: '' };
const WriterContext = createContext<WriterValue | null>(null);

export function WriterProvider({ children }: { children: ReactNode }) {
  const { state } = useStore();
  const [writer, setWriter] = useState<Writer | null>(null);

  useEffect(() => {
    let current = true;
    void findWriter().then((found) => current && setWriter(found));
    return () => {
      current = false;
    };
  }, []);

  const available = writer !== null && writer.kind !== 'templates';
  const live = available && !state.preferTemplates;

  const draft = useCallback<WriterValue['draft']>(
    async (request, { useTemplate, ...progress } = {}) => {
      const chosen = useTemplate || state.preferTemplates ? TEMPLATES : (writer ?? (await findWriter()));
      try {
        return await draftReply(chosen, request, progress);
      } catch (error) {
        const problem = error instanceof DraftError ? error : new DraftError('The draft did not work. Try again.');
        if (problem.permanent) setWriter({ kind: 'templates', reason: problem.message });
        throw problem;
      }
    },
    [writer, state.preferTemplates],
  );

  const value = useMemo(
    () => ({ live, available, checking: writer === null, reason: writer?.kind === 'templates' ? writer.reason : '', draft }),
    [live, available, writer, draft],
  );
  return <WriterContext.Provider value={value}>{children}</WriterContext.Provider>;
}

export function useWriter(): WriterValue {
  const value = useContext(WriterContext);
  if (!value) throw new Error('useWriter must be used inside WriterProvider');
  return value;
}
