/**
 * Shell run just before attaching to an assessment's tmux session.
 *
 * `mouse on` is needed for wheel scrolling, but newer tmux also ships mouse
 * drags that create or move panes. Ctrl+click on a link with the slightest
 * movement opened an empty floating pane on top of it. The app only ever
 * shows one pane, so turn those off. `-q` and the redirect keep this quiet on
 * tmux versions without them.
 */
const PANE_DRAGS = [
  'C-MouseDrag1Pane',
  'C-MouseDrag1Empty',
  'M-MouseDrag1Pane',
  'M-MouseDrag1Border',
];

export const TMUX_MOUSE_SETUP =
  `tmux set -g mouse on 2>/dev/null; ` +
  PANE_DRAGS.map((key) => `tmux unbind -q -T root ${key} 2>/dev/null; `).join('');

/**
 * Attach, disconnecting any other client. Closing the app leaves its tmux
 * client running in the container, and tmux sizes the session to whichever
 * client was used last. The session itself is not affected.
 */
export const tmuxAttach = (session: string): string => `exec tmux attach -d -t ${session}`;

/**
 * Added to Claude's system prompt: a table wider than the terminal wraps
 * inside its cells and becomes unreadable. Passed on the command line because
 * installed builds have no project CLAUDE.md. It sits inside nested shell
 * quotes, so no quotes, dollar signs, backticks or backslashes.
 */
export const NARROW_OUTPUT_PROMPT =
  'The user reads this session in a terminal about 100 columns wide. ' +
  'Keep tables under 90 columns with only a few words per cell. ' +
  'When cells would need sentences, use a bulleted list instead. ' +
  'This is about messages in this session, not report files or recorded findings.';
