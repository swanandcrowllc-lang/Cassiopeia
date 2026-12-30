/**
 * Clickable links that a program split over several terminal rows.
 *
 * Claude Code writes long URLs (its sign-in link is ~450 characters) as
 * separate full-width rows. xterm's web-links addon only joins rows the
 * terminal itself wrapped, so it offered just the first row — a cut-off URL
 * that fails. This provider joins them; links on a single row are left to the
 * addon.
 */
import type { ILink, ILinkProvider, Terminal } from '@xterm/xterm';

/** Enough for any real URL; bounds the work done on each hover. */
const MAX_ROWS = 40;
const URL_RE = /https?:\/\/[^\s"'<>`{}|\\^\u2500-\u257f\ufffd]+/gi;

export interface SplitLink {
  text: string;
  /** 0-based and inclusive. */
  start: { row: number; col: number };
  end: { row: number; col: number };
}

/**
 * The links covering `row` that span more than one row. `getRow` returns
 * exactly `cols` characters, one per cell, or undefined past the buffer.
 */
export function findSplitLinks(
  getRow: (row: number) => string | undefined,
  cols: number,
  row: number,
): SplitLink[] {
  // Row `r` carries on from the one above when that one is full to the last
  // cell and `r` starts with text that isn't itself a new URL.
  const continues = (r: number): boolean => {
    const above = getRow(r - 1);
    const here = getRow(r);
    if (!above || !here || above.length !== cols) return false;
    return above[cols - 1] !== ' ' && here[0] !== ' ' && !/^https?:\/\//i.test(here);
  };

  let first = row;
  while (first > 0 && row - first < MAX_ROWS && continues(first)) first--;
  let last = row;
  while (last - row < MAX_ROWS && continues(last + 1)) last++;
  if (first === last) return [];

  let joined = '';
  for (let r = first; r <= last; r++) joined += getRow(r);

  const links: SplitLink[] = [];
  for (const match of joined.matchAll(URL_RE)) {
    // Sentence punctuation after a URL isn't part of it.
    const text = match[0].replace(/[.,;:!?)\]]+$/, '');
    const from = match.index;
    const to = from + text.length - 1;
    const start = { row: first + Math.floor(from / cols), col: from % cols };
    const end = { row: first + Math.floor(to / cols), col: to % cols };
    if (start.row !== end.row && start.row <= row && row <= end.row) {
      links.push({ text, start, end });
    }
  }
  return links;
}

/** Register before the web-links addon: the first provider with a link wins. */
export function createSplitLinkProvider(
  term: Terminal,
  open: (event: MouseEvent, uri: string) => void,
): ILinkProvider {
  const getRow = (row: number): string | undefined => {
    const line = term.buffer.active.getLine(row);
    if (!line) return undefined;
    let out = '';
    for (let col = 0; col < term.cols; col++) {
      const chars = line.getCell(col)?.getChars() || ' ';
      // One character per cell keeps string positions equal to columns.
      out += chars.length === 1 ? chars : '\ufffd';
    }
    return out;
  };
  return {
    provideLinks(y, callback) {
      const links: ILink[] = findSplitLinks(getRow, term.cols, y - 1).map((link) => ({
        text: link.text,
        range: {
          start: { x: link.start.col + 1, y: link.start.row + 1 },
          end: { x: link.end.col + 1, y: link.end.row + 1 },
        },
        activate: open,
      }));
      callback(links.length ? links : undefined);
    },
  };
}
