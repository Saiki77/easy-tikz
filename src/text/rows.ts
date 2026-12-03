/*
 * Rows under a chart (6.3): Markdown that a note shows under the chart, in
 * the chart's column and at its width. In a text block a line `text below:`
 * starts a row, and every line after it up to the next `text below:` or the
 * end of the block belongs to that row; the chart's own lines end at the
 * first `text below:`. A JSON block keeps them as "textBelow": ["...", ...].
 *
 * The rows are cut off before anything reads the chart's lines (the chart
 * words, Full LaTeX, the parser), so their Markdown never reads as chart
 * lines, and they are printed after the chart's lines again. Pure.
 */
/** Every line break an editor knows (as LINE_BREAK in parse.ts, which reads the rows through this file). */
const LINE_BREAK = /\r\n?|\n/;

type Data = Record<string, unknown>;

/** The line that starts a row. */
export const ROW_LINE = 'text below:';

const ROW_START = /^\s*text below:\s*$/;

/** The chart key that holds the rows. */
export const ROWS_KEY = 'textBelow';

/** A line that would close the code block the rows sit in: three or more backticks or tildes at its start. */
const FENCE = /^(\s*)(`{3,})/;

export interface SplitRows {
    /** The chart's own lines. */
    chart: string;
    /** The rows, or null when the block has none (no `text below:` line). */
    rows: string[] | null;
    /** 0-based index of the first `text below:` line, or -1. */
    at: number;
}

/** The chart's lines and the rows of a block body. */
export function splitRows(text: string): SplitRows {
    const lines = text.split(LINE_BREAK);
    const at = lines.findIndex((l) => ROW_START.test(l));
    if (at < 0) return { chart: text, rows: null, at: -1 };
    const rows: string[] = [];
    let row: string[] | null = null;
    for (const line of lines.slice(at)) {
        if (ROW_START.test(line)) {
            if (row) rows.push(row.join('\n'));
            row = [];
        } else row?.push(line);
    }
    if (row) rows.push(row.join('\n'));
    return { chart: lines.slice(0, at).join('\n'), rows, at };
}

/** The rows of a chart, when it holds a list of texts. */
export function rowsOf(data: Data): string[] | null {
    const rows = data[ROWS_KEY];
    return Array.isArray(rows) && rows.every((r) => typeof r === 'string') ? (rows as string[]) : null;
}

/** The chart without its rows (when they are a list of texts; anything else stays a field of its own). */
export function withoutRows(data: Data): Data {
    if (!rowsOf(data)) return data;
    const out: Data = { ...data };
    delete out[ROWS_KEY];
    return out;
}

/** The lines a block writes for its rows: `text below:`, then the row's own lines. */
export function rowLines(rows: readonly string[]): string[] {
    const out: string[] = [];
    for (const row of rows) {
        out.push(ROW_LINE);
        if (row !== '') out.push(...safeRow(row).split(LINE_BREAK));
    }
    return out;
}

/** The chart's lines with its rows after them. */
export function withRows(chart: string, data: Data): string {
    const rows = rowsOf(data);
    if (!rows || !rows.length) return chart;
    return [chart.replace(/\s+$/, ''), ...rowLines(rows)].join('\n');
}

/**
 * A row as a block can hold it: a code fence of backticks in the row (```)
 * would close the block it sits in, so it becomes the same fence of tildes.
 */
export function safeRow(row: string): string {
    return row
        .split(LINE_BREAK)
        .map((line) => line.replace(FENCE, (_m, lead: string, ticks: string) => lead + '~'.repeat(ticks.length)))
        .join('\n');
}
