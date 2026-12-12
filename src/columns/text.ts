/*
 * Charts as columns (6.3), the part that reads the note's text. A chart
 * aligned left or right with room beside it is a column: blocks of its
 * section sit beside it (src/columns/plan.ts chooses which). Two lines say
 * where a person put the bounds, both Obsidian comments that Reading view
 * hides: `%% column end %%` after the column's last block (6.3) and, since
 * 6.3.6, `%% column start %%` before its first one, above the chart's block.
 * Dragging a bound writes its line; back on the place the column takes by
 * itself the line goes. Pure: the layout in Reading view and Live Preview
 * (src/columns/reading.ts, live.ts), the AI tools and the tests share it.
 */

/** The line that ends a column where the person put the end. */
export const COLUMN_END = '%% column end %%';
/** The line that starts a column where the person put the start (above the chart's block). */
export const COLUMN_START = '%% column start %%';

const END_LINE = /^\s*%%\s*column end\s*%%\s*$/i;
const START_LINE = /^\s*%%\s*column start\s*%%\s*$/i;
const BLANK = /^\s*$/;
/** A thematic break: three or more -, * or _ (spaces between allowed). */
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const HEADING = /^ {0,3}#{1,6}(?:\s|$)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const MATH = /^\s*\$\$/;
const QUOTE = /^\s*>/;

export type BlockKind = 'text' | 'rule' | 'chart' | 'start' | 'end';

/** A block of the note: 0-based first and last line (inclusive). */
export interface NoteBlock {
    start: number;
    end: number;
    kind: BlockKind;
}

export function isColumnEnd(line: string): boolean {
    return END_LINE.test(line);
}

export function isColumnStart(line: string): boolean {
    return START_LINE.test(line);
}

/**
 * The blocks of the note from line `from` (0-based) on, the way Markdown
 * splits them: paragraphs, lists and tables up to a blank line, a heading on
 * its own, fenced code and $$ math whole (a fence whose language is one of
 * `chartTags` is a chart), quotes and callouts up to a blank line, rules and
 * the lines of a column's bounds on their own. A `---` right under a line of text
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
        if (END_LINE.test(line) || START_LINE.test(line)) {
            out.push({ start: i, end: i, kind: END_LINE.test(line) ? 'end' : 'start' });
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
            if (BLANK.test(next) || END_LINE.test(next) || START_LINE.test(next) || HEADING.test(next) || FENCE.test(next)) break;
            if (quote !== QUOTE.test(next) && quote) break;
            j++;
        }
        out.push({ start: i, end: j - 1, kind: 'text' });
        i = j;
    }
    return out;
}
