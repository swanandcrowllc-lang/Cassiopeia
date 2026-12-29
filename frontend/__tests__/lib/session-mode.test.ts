/**
 * Finished assessments must never start a new terminal session, and must not
 * be opened automatically.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const { live, get } = vi.hoisted(() => ({ live: vi.fn(), get: vi.fn() }));
vi.mock('@/lib/tauri-api', () => ({
  api: { terminal: { checkAssessmentSessionLive: live }, assessments: { get } },
}));

import { useSessionMode } from '@/lib/hooks/use-session-mode';
import { assessmentToReopen } from '@/lib/assessment-display';
import type { Assessment, AssessmentStatus } from '@/lib/types';

type Props = { id: string | null; status?: AssessmentStatus };
function run(initial: Props) {
  const seen: string[] = [];
  const hook = renderHook(
    (p: Props) => {
      const mode = useSessionMode(p.id, p.status);
      seen.push(`${p.id}:${mode}`);
      return mode;
    },
    { initialProps: initial },
  );
  return { ...hook, seen };
}

describe('useSessionMode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    live.mockResolvedValue(false);
    get.mockResolvedValue({ status: 'completed' });
  });

  it('never goes live for a finished assessment whose status loads late', async () => {
    const { result, rerender, seen } = run({ id: 'a' });
    expect(result.current).toBe('loading');
    await waitFor(() => expect(result.current).toBe('transcript'));
    rerender({ id: 'a', status: 'completed' });
    await act(async () => {});
    expect(result.current).toBe('transcript');
    expect(seen).not.toContain('a:live');
  });

  it('does not reuse the previous answer when switching assessments', async () => {
    const { result, rerender, seen } = run({ id: 'a', status: 'running' });
    await waitFor(() => expect(result.current).toBe('live'));
    rerender({ id: 'b', status: 'completed' });
    expect(result.current).toBe('loading');
    await waitFor(() => expect(result.current).toBe('transcript'));
    expect(seen).not.toContain('b:live');
  });

  it('waits when the status cannot be read, then follows it', async () => {
    get.mockRejectedValue(new Error('offline'));
    const { result, rerender } = run({ id: 'a' });
    await act(async () => {});
    expect(result.current).toBe('loading');
    rerender({ id: 'a', status: 'running' });
    await waitFor(() => expect(result.current).toBe('live'));
  });

  it('reattaches to a running session', async () => {
    live.mockResolvedValue(true);
    const { result } = run({ id: 'a', status: 'running' });
    await waitFor(() => expect(result.current).toBe('reattach'));
  });

  it('resumes a finished assessment once it is set back to running', async () => {
    const { result, rerender } = run({ id: 'a', status: 'completed' });
    await waitFor(() => expect(result.current).toBe('transcript'));
    rerender({ id: 'a', status: 'running' });
    await waitFor(() => expect(result.current).toBe('live'));
  });
});

describe('assessmentToReopen', () => {
  const a = (id: string, status: string, updated_at: string) =>
    ({ id, status, updated_at }) as unknown as Assessment;

  it('picks the newest unfinished assessment', () => {
    expect(
      assessmentToReopen([
        a('old', 'running', '2026-01-01'),
        a('new', 'incomplete', '2026-02-01'),
        a('done', 'completed', '2026-03-01'),
      ])?.id,
    ).toBe('new');
  });

  it('picks nothing when all are finished', () => {
    expect(assessmentToReopen([a('x', 'completed', '2026-01-01'), a('y', 'failed', '2026-01-02')])).toBeUndefined();
    expect(assessmentToReopen([])).toBeUndefined();
  });
});
