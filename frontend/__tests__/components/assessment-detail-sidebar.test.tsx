/**
 * Completing an assessment ends its in-container terminal session. The session
 * runs in tmux, so without this it outlives both the assessment and the app.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const { complete, killAssessmentSessions, toast } = vi.hoisted(() => ({
  complete: vi.fn(),
  killAssessmentSessions: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/tauri-api', () => ({
  api: { assessments: { complete }, terminal: { killAssessmentSessions } },
  isTauri: () => true,
}));
vi.mock('@/lib/deployment-mode', () => ({ isLocalMode: () => true }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/components/assessments/cost-panel', () => ({ CostPanel: () => null }));
vi.mock('@/components/assessments/baseline-reuse-panel', () => ({ BaselineReusePanel: () => null }));
vi.mock('@/components/assessments/tool-provenance-panel', () => ({ ToolProvenancePanel: () => null }));

import { AssessmentDetailSidebar } from '@/components/terminal/assessment-detail-sidebar';
import type { Assessment } from '@/lib/types';

const assessment = {
  id: 'a1',
  name: 'Test',
  status: 'running',
  created_at: '2026-12-29T00:00:00Z',
} as unknown as Assessment;

function clickComplete() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(['live-assessment-sessions'], ['a1', 'a2']);
  render(
    <QueryClientProvider client={queryClient}>
      <AssessmentDetailSidebar assessment={assessment} findingsBySeverity={{}} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /complete assessment/i }));
  return queryClient;
}

describe('completing an assessment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    killAssessmentSessions.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it('ends its session after completing, and only its own', async () => {
    complete.mockResolvedValue({ mode: 'local', pushed: 0, failed: 0 });
    const queryClient = clickComplete();
    await waitFor(() => expect(killAssessmentSessions).toHaveBeenCalledWith('a1'));
    expect(killAssessmentSessions).toHaveBeenCalledTimes(1);
    expect(complete.mock.invocationCallOrder[0]).toBeLessThan(
      killAssessmentSessions.mock.invocationCallOrder[0],
    );
    await waitFor(() =>
      expect(queryClient.getQueryData(['live-assessment-sessions'])).toEqual(['a2']),
    );
  });

  it('keeps the session when completing fails', async () => {
    complete.mockRejectedValue(new Error('engine down'));
    clickComplete();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(killAssessmentSessions).not.toHaveBeenCalled();
  });

  it('keeps the session when a dashboard push partly failed', async () => {
    complete.mockResolvedValue({ mode: 'cloud', pushed: 1, failed: 2 });
    clickComplete();
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(killAssessmentSessions).not.toHaveBeenCalled();
  });

  it('keeps the session when the user cancels', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    clickComplete();
    expect(complete).not.toHaveBeenCalled();
    expect(killAssessmentSessions).not.toHaveBeenCalled();
  });

  it('still reports success when the session cannot be closed', async () => {
    complete.mockResolvedValue({ mode: 'local', pushed: 0, failed: 0 });
    killAssessmentSessions.mockRejectedValue(new Error('no docker'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    clickComplete();
    await waitFor(() => expect(killAssessmentSessions).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
