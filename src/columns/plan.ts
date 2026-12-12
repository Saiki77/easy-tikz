/*
 * Which text sits beside a chart when the column chooses by itself. The
 * rule of 6.3 took every block that started above the chart's bottom, from
 * the chart's block down: a heading of the next section came up beside the
 * chart, a paragraph with one line beside it was narrow to its end, and text
 * above the chart was never used. The rule here:
 *
 * - The column stays in the chart's section: a heading, a rule or another
 *   chart bounds it on both sides.
 * - Text below the chart's block comes first. Where the section has too
 *   little of it, the text above joins and the chart moves up beside it. A
 *   short paragraph between that text and the chart's block may then go on
 *   under the chart.
 * - Two charts share the text between them: when the second one has no other
 *   text, the first one takes what is above it.
 * - Blocks stay whole. A block joins when it fits beside the chart or has
 *   MIN_LINES lines there. A long paragraph or list goes on under the chart
 *   at the note's full width.
 * - What belongs together stays together: a paragraph that ends with a colon
 *   and the block after it.
 *
 * Among the runs of blocks around the chart the one with the least waste
 * wins (blank room beside the chart, text that sticks out below it), with a
 * small bonus for the run the column has now, so it does not jump while a
 * person types. The second half of the file is for the bounds a person
 * chooses: where a drag of the start or the end can go, which of the two
 * lines it needs, and the note with them. Pure: Reading view, Live Preview
 * and the tests share it.
 */
import { blocksFrom, COLUMN_END, COLUMN_START, NoteBlock } from './text';

/** A block starts beside the chart with at least this many lines, unless all of it fits. */
export const MIN_LINES = 3;
/** Text may stick out this many lines below the chart before it goes on at full width. */
export const SLACK_LINES = 2;

/** What each choice costs, in lines of text. */
const COST_UP = 2;
const COST_SKIP = 1.5;
const COST_FLOW = 1.5;
const COST_SPLIT = 4;
const COST_SHARED = 8;
const BONUS_STAY = 1.5;

/** A block as the rule sees it, measured at the width beside the chart. */
export interface PlanBlock {
    /** Its height (px), without the space after it. */
    height: number;
    /** The space between it and the next block (px). */
    space: number;
    /** Its text can go on under the chart (a paragraph, a list); a table, a formula or a callout cannot. */
    flows: boolean;
    /** It belongs to the block after it (a heading, a paragraph that ends with a colon). */
    leads: boolean;
    /** Its height across the note (px), for a drag of the start; its height beside the chart when left out. */
    wide?: number;
}

/** A run of blocks beside the chart: how many above its block, how many below. */
export interface Run {
    above: number;
    below: number;
    /** Blocks right above the chart's block that are not in the run: they come after the chart (only with none below). */
    skip: number;
}

export interface PlanInput {
    /** The section's blocks above the chart, the nearest first. */
    above: readonly PlanBlock[];
    /** The section's blocks below the chart, the nearest first. */
    below: readonly PlanBlock[];
    /** The chart's height (px): the picture, without the controls under it. Text that ends above it leaves blank room. */
    chart: number;
    /** The chart's height with the controls (px): text may end beside them. The same as `chart` when left out. */
    full?: number;
    /** One line of text (px). */
    line: number;
    /** The run the column has now. */
    now?: Run | null;
    /** A start or an end the person chose: blocks above the chart's block up to the start (those skipped among them), blocks below, blocks skipped. */
    fixed?: { above?: number; below?: number; skip?: number } | null;
    /** The text below is all the next chart has (see sharedBelow). */
    shared?: boolean;
    /** Paragraphs never go on under the chart (they stay narrow to their end). */
    whole?: boolean;
}

export interface Plan extends Run {
    /** The last block goes on under the chart at full width. */
    flows: boolean;
    /** Where the text ends when all of it stays narrow (px from the column's top). */
    textEnd: number;
}

/** Running sums: `sums[n]` is the height of the first `n` blocks with the spaces after them. */
function sums(blocks: readonly PlanBlock[]): number[] {
    const out = [0];
    for (const b of blocks) out.push(out[out.length - 1] + b.height + b.space);
    return out;
}

/** How many of the blocks come into question: the ones that start within `limit` px of the chart. */
export function reach(blocks: readonly PlanBlock[], limit: number): number {
    const at = sums(blocks);
    let n = 0;
    while (n < blocks.length && at[n] < limit) n++;
    return n;
}

/** How far above its block a chart looks for text, in heights of the chart. */
export const REACH_UP = 2;

export function sameRun(a: Run | null | undefined, b: Run | null | undefined): boolean {
    return !!a && !!b && a.above === b.above && a.below === b.below && a.skip === b.skip;
}

const counts = (n: number) => Array.from({ length: n + 1 }, (_, i) => i);

/** The run of blocks beside the chart, or null when the section has no text. */
export function planColumn(input: PlanInput): Plan | null {
    const { above, below, chart, line, now, fixed } = input;
    const full = Math.max(chart, input.full ?? chart);
    let best: Plan | null = null;
    let least = Infinity;
    const chosen = fixed?.above !== undefined && fixed?.below !== undefined;
    const ups = fixed?.above !== undefined ? [Math.min(above.length, fixed.above)] : counts(reach(above, REACH_UP * full));
    const downs = fixed?.below !== undefined ? [Math.min(below.length, fixed.below)] : counts(reach(below, full));
    const upTo = sums(above);
    const downTo = sums(below);
    for (const up of ups) {
        for (const down of downs) {
            // Up to `up` blocks above, without the nearest ones when nothing below is in the run.
            for (let skip = 0; skip === 0 || (!down && skip < up); skip++) {
                if (fixed && skip !== (fixed.skip ?? 0)) continue;
                const taken = up - skip;
                if (taken + down === 0) continue;
                const last = down ? below[down - 1] : above[skip];
                const top = down ? upTo[up] + downTo[down - 1] : upTo[up] - upTo[skip + 1];
                const textEnd = top + last.height;
                const over = Math.max(0, textEnd - full);
                const beside = chart - top;
                const flows = !input.whole && last.flows && over > SLACK_LINES * line && beside >= MIN_LINES * line;
                // A stub: one or two lines of a longer block at the chart's foot.
                if (!chosen && taken + down > 1 && over > SLACK_LINES * line && beside < MIN_LINES * line) continue;
                let cost = Math.max(0, chart - textEnd) + (flows ? COST_FLOW * line : over);
                if (taken) cost += COST_UP * line;
                cost += skip * COST_SKIP * line;
                if (down && input.shared) cost += COST_SHARED * line;
                // A colon right above the chart announces the chart: it never comes after it.
                if (skip && above[0].leads) cost += 2 * COST_SPLIT * line;
                const next = down ? below[down] : skip ? above[skip - 1] : below[0];
                if (last.leads && next && (down || skip)) cost += COST_SPLIT * line;
                if (taken && up < above.length && above[up].leads) cost += COST_SPLIT * line;
                if (sameRun(now, { above: taken, below: down, skip })) cost -= BONUS_STAY * line;
                if (cost < least - 0.5) {
                    least = cost;
                    best = { above: taken, below: down, skip, flows, textEnd };
                }
            }
        }
    }
    return best;
}

const HEADING = /^ {0,3}#{1,6}(?:\s|$)/;
/** A chart block's line that aligns it to a side, in text and in JSON. */
const ALIGNED = /^\s*(?:set\s+displayAlign\s*=|"displayAlign"\s*:)\s*"(?:left|right)"/;
const FIXED = /^\s*(?:\$\$|`{3,}|~{3,}|>|<|!\[|\|)/;
const TABLE = /^\s*\|?\s*:?-{2,}:?\s*(?:\||$)/;

/** The text around a chart block that may sit beside it. */
export interface Section {
    /** Blocks above the chart in its section, the nearest first. */
    above: NoteBlock[];
    /** Blocks below the chart in its section. */
    below: NoteBlock[];
    /** How many blocks above the column reaches up to when a start line says so, else null. */
    start: number | null;
    /** How many blocks below the column has when an end line says so, else null. */
    end: number | null;
    /** An end line above the chart (after a start line): this many blocks right above the chart come after the column. */
    skip: number;
    /** The chart block that ends the section below, or null. */
    next: NoteBlock | null;
}

/**
 * The section around the chart block on lines `open` to `close` (0-based,
 * its fences). A chart with nothing above it in its section and a heading
 * right under it opens that heading's section: the heading sits beside it.
 * Blocks that a column of an earlier chart holds (up to line `used`) are not
 * in it. `all` is the note's blocks when the caller has them.
 */
export function sectionAround(lines: readonly string[], open: number, close: number, chartTags: ReadonlySet<string>, used = -1, all: readonly NoteBlock[] = blocksFrom(lines, 0, chartTags)): Section {
    const heading = (b: NoteBlock) => b.kind === 'text' && HEADING.test(lines[b.start]);
    const above: NoteBlock[] = [];
    const below: NoteBlock[] = [];
    let start: number | null = null;
    let end: number | null = null;
    let skip = 0;
    let next: NoteBlock | null = null;
    let bounded = false;
    const before = all.filter((b) => b.end < open).reverse();
    for (const [i, b] of before.entries()) {
        if (b.start <= used) {
            bounded = true;
            break;
        }
        if (b.kind === 'start') {
            if (start === null) start = above.length;
            continue;
        }
        if (b.kind === 'end') {
            // This chart's own end line when a start line comes before it, else the one of the chart above.
            const first = before.slice(i + 1).find((x) => x.kind !== 'text' || heading(x));
            if (start !== null || skip || first?.kind !== 'start') break;
            skip = above.length;
            end = 0;
            continue;
        }
        if (b.kind !== 'text') break;
        if (heading(b)) {
            bounded = true;
            break;
        }
        above.push(b);
    }
    const after = all.filter((b) => b.start > close);
    const opens = !above.length && !bounded && !!after.length && heading(after[0]);
    const stops = (b: NoteBlock) => b.kind === 'rule' || b.kind === 'chart' || b.kind === 'start';
    for (const [i, b] of after.entries()) {
        if (stops(b)) {
            if (b.kind === 'chart') next = b;
            break;
        }
        if (b.kind === 'end') {
            if (end === null) end = below.length;
            continue;
        }
        if (heading(b) && !(opens && i === 0)) {
            // An end line the person put further down takes the headings on the way with it.
            const first = end === null ? after.slice(i).find((x) => x.kind !== 'text') : undefined;
            if (first?.kind !== 'end') break;
        }
        below.push(b);
    }
    return { above, below, start, end, skip, next };
}

/**
 * The text below the chart of `s` is all the text the next chart has in its
 * section, and this chart has text above it. Read from the note alone (the
 * next block's alignment), so it is the same before that chart is drawn.
 */
export function sharedBelow(s: Section, lines: readonly string[], chartTags: ReadonlySet<string>, all: readonly NoteBlock[]): boolean {
    if (!s.next || !s.above.length || !s.below.length) return false;
    if (!lines.slice(s.next.start, s.next.end).some((l) => ALIGNED.test(l))) return false;
    return !sectionAround(lines, s.next.start, s.next.end, chartTags, -1, all).below.length;
}

/** The bounds the note's lines give a column, for the plan; null when it chooses both by itself. */
export function writtenBounds(s: Section): PlanInput['fixed'] {
    if (s.start === null && s.end === null) return null;
    return { ...(s.start !== null ? { above: s.start } : {}), ...(s.end !== null ? { below: s.end } : {}), skip: s.skip };
}

/** What the rule needs to know of a block besides its size. */
export function blockTraits(lines: readonly string[], b: NoteBlock): { flows: boolean; leads: boolean } {
    const first = lines[b.start] ?? '';
    const head = HEADING.test(first);
    const table = b.end > b.start && TABLE.test(lines[b.start + 1] ?? '');
    return { flows: !head && !table && !FIXED.test(first), leads: head || /[:：]\s*$/.test(lines[b.end] ?? '') };
}

/** The heights of the chart at which its bottom is level with the end of a block, for the column that starts where `run` does. */
export function textEnds(run: Run, input: PlanInput): number[] {
    const { above, below } = input;
    const up = run.above + run.skip;
    const upTo = sums(above);
    if (run.skip) return [upTo[up] - upTo[run.skip + 1] + above[run.skip].height];
    const downTo = sums(below);
    return [...(up ? [upTo[up] - above[0].space] : []), ...below.map((b, i) => upTo[up] + downTo[i] + b.height)];
}

/** The two bounds of a column a person can drag. */
export type Edge = 'start' | 'end';

/** Where a drag of a bound can go, from the top of the note down. */
export interface DragPlan {
    /** The column at each place. */
    runs: Run[];
    /** The bound's height at each place (px): an end from the column's top, a start from the top of the highest place. */
    at: number[];
    /** The column as it is now, as an index (-1: none of them). */
    now: number;
    /** Where the column puts this bound by itself, as an index (-1: none of them). */
    auto: number;
}

/** The places of `edge` for the column `now`, with the other bound where it is. */
export function dragPlan(edge: Edge, now: Run, input: PlanInput, written: Section): DragPlan {
    const { above, below } = input;
    const up = now.above + now.skip;
    const runs: Run[] = [];
    const at: number[] = [];
    if (edge === 'start') {
        const lowest = now.below ? 0 : now.skip + 1;
        let y = 0;
        for (let n = above.length; n >= lowest; n--) {
            runs.push({ above: n - now.skip, below: now.below, skip: now.skip });
            at.push(y);
            if (n) y += (above[n - 1].wide ?? above[n - 1].height) + above[n - 1].space;
        }
    } else {
        for (let skip = up - 1; skip > 0; skip--) runs.push({ above: up - skip, below: 0, skip });
        for (let down = up ? 0 : 1; down <= below.length; down++) runs.push({ above: up, below: down, skip: 0 });
        const full = Math.max(input.chart, input.full ?? input.chart);
        for (const r of runs) {
            const p = planColumn({ ...input, now: null, fixed: { above: r.above + r.skip, below: r.below, skip: r.skip } });
            at.push(!p ? 0 : p.flows ? full : p.textEnd);
        }
    }
    return { runs, at, now: runs.findIndex((r) => sameRun(r, now)), auto: runs.findIndex((r) => !linesFor(edge, r, input, written)[edge]) };
}

/**
 * Which lines the column `run` needs after a drag of `edge`: none when the
 * column chooses it by itself, the dragged bound alone when the other one
 * then stays where it is (or the other one alone, when it has its line
 * already), else both.
 */
export function linesFor(edge: Edge, run: Run, input: PlanInput, written: Section): Record<Edge, boolean> {
    const gives = (fixed: PlanInput['fixed']) => sameRun(planColumn({ ...input, now: null, fixed }), run);
    if (gives(null)) return { start: false, end: false };
    const other = edge === 'start' ? written.end !== null : written.start !== null;
    const single: Edge = other ? (edge === 'start' ? 'end' : 'start') : edge;
    if (!run.skip && gives(single === 'start' ? { above: run.above } : { below: run.below })) return { start: single === 'start', end: single === 'end' };
    return { start: true, end: true };
}

/**
 * A column's lines for the note, counted from the chart's block, which the
 * same write may change: `start` is how many lines above the opening fence
 * the column's first block starts (0: at the chart); `end` how many lines
 * below the closing fence its last block ends (0: right under the chart),
 * or, below zero, above the opening fence. null: no such line.
 */
export interface ColumnBounds {
    start: number | null;
    end: number | null;
}

/** The lines that hold `run` with the bounds `need`, for the chart block on lines `open` to `close`. */
export function boundsOf(run: Run, need: Record<Edge, boolean>, s: Section, open: number, close: number): ColumnBounds {
    const up = run.above + run.skip;
    const end = run.below ? s.below[run.below - 1].end - close : run.skip ? s.above[run.skip].end - open : 0;
    return { start: need.start ? (up ? open - s.above[up - 1].start : 0) : null, end: need.end ? end : null };
}

/**
 * The lines of the bounds that belong to the chart block on lines `open` to
 * `close` (0-based): the ones that count, and every one to take out when they
 * change (left-over ones too).
 */
export function boundLines(lines: readonly string[], open: number, close: number, chartTags: ReadonlySet<string>): { start: number | null; end: number | null; all: Set<number> } {
    const blocks = blocksFrom(lines, 0, chartTags);
    const all = new Set<number>();
    let start: number | null = null;
    let end: number | null = null;
    for (const b of blocks.filter((x) => x.start > close)) {
        if (b.kind === 'rule' || b.kind === 'chart' || b.kind === 'start') break;
        if (b.kind !== 'end') continue;
        end ??= b.start;
        all.add(b.start);
    }
    const ends: number[] = [];
    for (const b of blocks.filter((x) => x.end < open).reverse()) {
        if (b.kind === 'rule' || b.kind === 'chart') break;
        if (b.kind === 'end') ends.push(b.start);
        if (b.kind !== 'start') continue;
        // An end line above the chart is this column's only when its start line comes before it.
        start = b.start;
        if (ends.length) end = ends[0];
        for (const n of [...ends, b.start]) all.add(n);
        break;
    }
    return { start, end, all };
}

/** The bounds as the note's lines have them, to write them again with one changed. */
export function keptBounds(s: Section, open: number, close: number): ColumnBounds {
    const start = s.start === null ? null : s.start ? open - s.above[s.start - 1].start : 0;
    const end = s.end === null ? null : s.end ? s.below[s.end - 1].end - close : s.skip ? s.above[s.skip].end - open : 0;
    return { start, end };
}

/**
 * The note's lines with the bounds of the column of the chart block on
 * lines `open` to `close` (0-based, its fences) as `want` says. The lines
 * the column had go first; blank lines keep each line a block of its own.
 */
export function placeBounds(lines: readonly string[], open: number, close: number, want: ColumnBounds, chartTags: ReadonlySet<string>): string[] {
    const own = boundLines(lines, open, close, chartTags).all;
    const blank = (l: { text: string } | undefined) => !l || !l.text.trim();
    const out = lines.map((text, at) => ({ text, at }));
    for (let i = out.length - 1; i >= 0; i--) {
        if (!out[i] || !own.has(out[i].at)) continue;
        const gap = i > 0 && blank(out[i - 1]) && blank(out[i + 1]);
        out.splice(gap ? i - 1 : i, gap ? 2 : 1);
    }
    const added = (texts: string[]) => texts.map((text) => ({ text, at: -1 }));
    if (want.end !== null) {
        const i = out.findIndex((l) => l.at === (want.end !== null && want.end < 0 ? open : close) + (want.end ?? 0));
        if (i >= 0) out.splice(i + 1, 0, ...added(i + 1 < out.length && !blank(out[i + 1]) ? ['', COLUMN_END, ''] : ['', COLUMN_END]));
    }
    if (want.start !== null) {
        const i = out.findIndex((l) => l.at === open - (want.start ?? 0));
        if (i >= 0) out.splice(i, 0, ...added(blank(out[i - 1]) ? [COLUMN_START, ''] : ['', COLUMN_START, '']));
    }
    return out.map((l) => l.text);
}
