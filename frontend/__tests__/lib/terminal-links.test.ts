import { describe, it, expect } from 'vitest';
import { findSplitLinks } from '@/components/terminal/terminal-links';
import {
  NARROW_OUTPUT_PROMPT,
  TMUX_MOUSE_SETUP,
  tmuxAttach,
} from '@/components/terminal/tmux-setup';

const COLS = 40;
const screen = (...rows: string[]) => {
  const padded = rows.map((r) => r.padEnd(COLS));
  return (row: number) => padded[row];
};
const split = (s: string) => s.match(new RegExp(`.{1,${COLS}}`, 'g')) as string[];

describe('findSplitLinks', () => {
  const url =
    'https://claude.com/cai/oauth/authorize?code=true&client_id=abc&redirect_uri=https%3A%2F%2Fplatform.example%2Fcb&state=XyZ_123-9';
  const rows = split(url);
  const getRow = screen('Use the url below to sign in', '', ...rows, '', 'Paste code here >');

  it('returns the whole link from any of its rows', () => {
    expect(rows.length).toBeGreaterThan(3);
    rows.forEach((_, i) => {
      expect(findSplitLinks(getRow, COLS, 2 + i)).toEqual([
        {
          text: url,
          start: { row: 2, col: 0 },
          end: { row: 1 + rows.length, col: (url.length - 1) % COLS },
        },
      ]);
    });
  });

  it('finds nothing on the rows around it', () => {
    for (const row of [0, 1, 2 + rows.length, 3 + rows.length]) {
      expect(findSplitLinks(getRow, COLS, row)).toEqual([]);
    }
  });

  it('leaves single-row links to the addon', () => {
    expect(findSplitLinks(screen('see https://example.com/a', 'next'), COLS, 0)).toEqual([]);
  });

  it('does not run two links together', () => {
    const a = 'https://example.com/'.padEnd(COLS, 'a');
    const getRow2 = screen(a, 'https://example.org/b');
    expect(findSplitLinks(getRow2, COLS, 0)).toEqual([]);
    expect(findSplitLinks(getRow2, COLS, 1)).toEqual([]);
  });

  it('starts mid-row and drops trailing punctuation', () => {
    const text = 'Docs: https://example.com/' + 'p'.repeat(30) + '.';
    const [link] = findSplitLinks(screen(...split(text)), COLS, 1);
    expect(link.text).toBe('https://example.com/' + 'p'.repeat(30));
    expect(link.start).toEqual({ row: 0, col: 6 });
  });
});

describe('TMUX_MOUSE_SETUP', () => {
  it('keeps the wheel but turns off drags that open panes', () => {
    expect(TMUX_MOUSE_SETUP).toContain('tmux set -g mouse on');
    expect(TMUX_MOUSE_SETUP).toContain('unbind -q -T root C-MouseDrag1Pane ');
    expect(TMUX_MOUSE_SETUP.trimEnd().endsWith(';')).toBe(true);
  });
});

describe('session launch', () => {
  it('disconnects leftover clients when attaching', () => {
    expect(tmuxAttach('assess-1')).toBe('exec tmux attach -d -t assess-1');
  });

  it('keeps the prompt safe inside nested shell quotes', () => {
    expect(NARROW_OUTPUT_PROMPT).not.toMatch(/['"`$\\\n!]/);
  });
});
