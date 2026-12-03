/*
 * Charts as columns (6.3), the part that reads and writes the note's text.
 * A chart aligned left or right with room beside it is a column: the note's
 * blocks after its block sit beside it. The column ends by itself (when the
 * next block starts below the chart), at a `---` rule, at the next chart
 * block, or at a line `%% column end %%` (an Obsidian comment, so Reading
 * view hides it) that dragging the end writes (the grip of an automatic end,
 * the "Column ends" handle of a written one; back on the automatic end the
 * line goes). Pure: the
 * layout in Reading view and Live Preview (src/columns/reading.ts, live.ts)
 * and the tests share it.
 */

/** The line that ends a column where the person put the end. */
export const COLUMN_END = '%% column end %%';

const END_LINE = /^\s*%%\s*column end\s*%%\s*$/i;
const BLANK = /^\s*$/;
/** A thematic break: three or more -, * or _ (spaces between allowed). */
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const HEADING = /^ {0,3}#{1,6}(?:\s|$)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const MATH = /^\s*\$\$/;
const QUOTE = /^\s*>/;

export type BlockKind = 'text' | 'rule' | 'chart' | 'end';

/** A block of the note: 0-based first and last line (inclusive). */
export interface NoteBlock {
    start: number;
    end: number;
    kind: BlockKind;
}

export function isColumnEnd(line: string): boolean {
    return END_LINE.test(line);
}

/**
 * The blocks of the note from line `from` (0-based) on, the way Markdown
 * splits them: paragraphs, lists and tables up to a blank line, a heading on
 * its own, fenced code and $$ math whole (a fence whose language is one of
 * `chartTags` is a chart), quotes and callouts up to a blank line, rules and
 * the column end line on their own. A `---` right under a line of text
 * underlines that line (a heading), so it stays in its block.
 */
export function blocksFrom(lines: readonly string[], from: number, chartTags: ReadonlySet<string>): NoteBlock[] {
    const out: NoteBlock[] = [];
    let i = Math.max(0, from);
    while (i < lines.length) {
        const line = lines[i];
        if (BLANK.test(line)) {
            i++;
            continue;
        }
        if (END_LINE.test(line)) {
            out.push({ start: i, end: i, kind: 'end' });
            i++;
            continue;
        }
        if (RULE.test(line)) {
            out.push({ start: i, end: i, kind: 'rule' });
            i++;
            continue;
        }
        const fence = FENCE.exec(line);
        if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
            const closing = new RegExp(`^ {0,3}\\${fence[1][0]}{${fence[1].length},}\\s*$`);
            let j = i + 1;
            while (j < lines.length && !closing.test(lines[j])) j++;
            const tag = fence[2].trim().split(/\s+/)[0] ?? '';
            out.push({ start: i, end: Math.min(j, lines.length - 1), kind: chartTags.has(tag) ? 'chart' : 'text' });
            i = j + 1;
            continue;
        }
        // $$ on a line of its own (or opening a formula that goes on below); $$x^2$$ on one line is text.
        if (MATH.test(line) && !line.trim().slice(2).includes('$$')) {
            let j = i + 1;
            while (j < lines.length && !/\$\$\s*$/.test(lines[j])) j++;
            out.push({ start: i, end: Math.min(j, lines.length - 1), kind: 'text' });
            i = j + 1;
            continue;
        }
        if (HEADING.test(line)) {
            out.push({ start: i, end: i, kind: 'text' });
            i++;
            continue;
        }
        const quote = QUOTE.test(line);
        let j = i + 1;
        while (j < lines.length) {
            const next = lines[j];
            if (BLANK.test(next) || END_LINE.test(next) || HEADING.test(next) || FENCE.test(next)) break;
            if (quote !== QUOTE.test(next) && quote) break;
            j++;
        }
        out.push({ start: i, end: j - 1, kind: 'text' });
        i = j;
    }
    return out;
}

/** What may sit beside a chart: the blocks after it up to a rule or the next chart, and the column end line among them. */
export interface ColumnText {
    /** The blocks that sit beside the chart, in order (up to the end line when there is one). */
    blocks: NoteBlock[];
    /** Every block that may sit beside the chart, up to the rule or the next chart (end lines left out): where a drag of the end can go. */
    all: NoteBlock[];
    /** The column end line (0-based), or -1: the column ends by itself. */
    endLine: number;
    /** The block that stops the column (a rule or a chart), or null at the end of the note. */
    stop: NoteBlock | null;
}

/** The text after the chart block whose closing fence is on line `close` (0-based). */
export function columnText(lines: readonly string[], close: number, chartTags: ReadonlySet<string>): ColumnText {
    const blocks: NoteBlock[] = [];
    const all: NoteBlock[] = [];
    let endLine = -1;
    for (const b of blocksFrom(lines, close + 1, chartTags)) {
        if (b.kind === 'rule' || b.kind === 'chart') return { blocks, all, endLine, stop: b };
        if (b.kind === 'end') {
            // The first end line ends the column; blocks after it are not beside the chart.
            if (endLine < 0) endLine = b.start;
            continue;
        }
        all.push(b);
        if (endLine < 0) blocks.push(b);
    }
    return { blocks, all, endLine, stop: null };
}

/**
 * What letting go of a drag of the column's end writes (6.3): `count`
 * blocks beside the chart, where the column holds `auto` blocks when it ends
 * by itself and `now` blocks before the drag (`explicit`: an end line puts
 * the end there). Back where it was, nothing is written (`'same'`); on the
 * automatic end the end line goes (`null`, or `'same'` when there is none);
 * elsewhere the end line goes after the `count`-th block.
 */
export function endAfterDrop(count: number, auto: number, now: number, explicit: boolean): 'same' | null | number {
    if (count === now) return 'same';
    if (count === auto) return explicit ? null : 'same';
    return count;
}

/**
 * How many blocks the column holds when it ends by itself: the first block
 * always, then each block that starts above the chart's bottom (`tops`: the
 * top of each block measured from the column's top, with the blocks before
 * it beside the chart).
 */
export function autoCount(tops: readonly number[], chartHeight: number): number {
    if (!tops.length) return 0;
    let n = 1;
    while (n < tops.length && tops[n] < chartHeight - 4) n++;
    return n;
}

/**
 * The note's lines with the column end of the chart block whose closing
 * fence is on line `close` (0-based) after line `after` (0-based, the last
 * line of the column's last block), or with no column end (`after` null).
 * An end line already there is moved; blank lines keep the end line a block
 * of its own.
 */
export function placeColumnEnd(lines: readonly string[], close: number, after: number | null, chartTags: ReadonlySet<string>): string[] {
    const out = lines.slice();
    let target = after;
    // Every end line of this column goes (one, normally), with a blank line next to it.
    for (;;) {
        const { endLine } = columnText(out, close, chartTags);
        if (endLine < 0) break;
        const blankBefore = endLine > 0 && BLANK.test(out[endLine - 1]);
        const blankAfter = endLine + 1 < out.length && BLANK.test(out[endLine + 1]);
        const from = blankBefore && (blankAfter || endLine + 1 >= out.length) ? endLine - 1 : endLine;
        out.splice(from, endLine - from + 1);
        if (target !== null && target >= from) target -= endLine - from + 1;
    }
    if (target === null) return out;
    target = Math.max(close, Math.min(out.length - 1, target));
    const insert = ['', COLUMN_END];
    if (target + 1 < out.length && !BLANK.test(out[target + 1])) insert.push('');
    out.splice(target + 1, 0, ...insert);
    return out;
}
