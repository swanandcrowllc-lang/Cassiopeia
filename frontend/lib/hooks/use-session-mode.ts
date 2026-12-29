'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/tauri-api';
import type { AssessmentStatus } from '@/lib/types';

/**
 *  loading    — not decided yet. Callers must NOT mount a terminal: mounting
 *               one starts a CLI session in the container.
 *  live       — start (or resume) a session.
 *  reattach   — a session is already running in the container.
 *  transcript — the assessment is finished: read-only, no session.
 */
export type SessionMode = 'loading' | 'live' | 'reattach' | 'transcript';

/** How an assessment's terminal pane should open. */
export function useSessionMode(
  assessmentId: string | null | undefined,
  status: AssessmentStatus | undefined,
): SessionMode {
  // The decision is stored with the id it was made for, so switching
  // assessments reads as 'loading' instead of reusing the previous answer.
  const [decision, setDecision] = useState<{ id: string; mode: SessionMode } | null>(null);

  useEffect(() => {
    if (!assessmentId) return;
    let cancelled = false;
    (async () => {
      // Covers both brains (`assess-<id>` and `codex-assess-<id>`).
      const alive = await api.terminal.checkAssessmentSessionLive(assessmentId).catch(() => false);
      let mode: SessionMode = 'reattach';
      if (!alive) {
        // The parent loads the assessment separately and it may not be here
        // yet. An unknown status must not count as unfinished.
        const known =
          status ??
          (await api.assessments
            .get(assessmentId)
            .then((a) => a?.status)
            .catch(() => undefined));
        if (!known) return; // stay on 'loading'; runs again when status arrives
        mode = known === 'completed' || known === 'failed' ? 'transcript' : 'live';
      }
      if (!cancelled) setDecision({ id: assessmentId, mode });
    })();
    return () => {
      cancelled = true;
    };
  }, [assessmentId, status]);

  if (!assessmentId) return 'live';
  return decision?.id === assessmentId ? decision.mode : 'loading';
}
