import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { Terminal } from '@xterm/xterm';
import { applyTmuxCharacterWidths } from '@/components/terminal/terminal-unicode';

/** The column the cursor ends on, i.e. how wide xterm thinks `text` is. */
async function width(text: string): Promise<number> {
  const term = new Terminal({ cols: 40, rows: 4, allowProposedApi: true });
  await applyTmuxCharacterWidths(term);
  await new Promise<void>((done) => term.write(text, done));
  const x = term.buffer.active.cursorX;
  term.dispose();
  return x;
}

describe('applyTmuxCharacterWidths', () => {
  it.each(['✅', '❌', '⚠️', '🔍'])('gives %s two columns, as tmux does', async (s) => {
    expect(await width(s)).toBe(2);
  });

  it.each(['a', '─', '│', '●', '✳', '⎿', '❯'])('keeps %s at one column', async (s) => {
    expect(await width(s)).toBe(1);
  });
});

describe('live terminals', () => {
  it.each(['terminal-view', 'codex-terminal-view'])('%s keeps the column on a line feed', (name) => {
    const file = path.resolve(__dirname, `../../components/terminal/${name}.tsx`);
    expect(readFileSync(file, 'utf-8')).not.toMatch(/convertEol\s*:/);
  });
});
