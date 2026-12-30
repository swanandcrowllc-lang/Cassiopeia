/**
 * Make xterm measure symbols the way tmux does.
 *
 * By default xterm uses 2010-era character widths, where symbols such as ✅
 * and ⚠️ take one column. tmux and Claude Code give them two. Each one then
 * shifted the rest of its row, so borders and text spilled over the edge and
 * repeated on neighbouring rows. The plain Unicode 11 addon isn't enough: it
 * still gets ⚠️ and similar emoji sequences wrong.
 *
 * The terminal must be created with `allowProposedApi: true`, and this must
 * run before anything is written to it.
 */
import type { Terminal } from '@xterm/xterm';

export async function applyTmuxCharacterWidths(term: Terminal): Promise<void> {
  try {
    const { UnicodeGraphemesAddon } = await import('@xterm/addon-unicode-graphemes');
    term.loadAddon(new UnicodeGraphemesAddon());
  } catch (err) {
    // A misaligned terminal is better than none.
    console.warn('Terminal: could not load character widths', err);
  }
}
