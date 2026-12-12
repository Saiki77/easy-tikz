/*
 * 6.3 for AI apps: how a chart sits in its note, the `layout` option of
 * add_chart and update_chart. Alignment, width and rows are fields of the
 * block (displayAlign, displayWidth, textBelow), written through the
 * printer as the plugin writes them; the column end is the line
 * `%% column end %%` after a paragraph (src/columns/plan.ts places it).
 *
 * An AI app cannot measure the note, so widths are judged against a note
 * NOTE_PX wide: Obsidian's readable line length. Pure: no Obsidian, so
 * the AI tests run it in Node. What it reports is English (the tools run
 * inside inEnglish).
 */
import { SettingsManager } from '../settings';
import { Data, clone } from '../chartdata';
import { MIN_TEXT_BESIDE, Side, columnFits } from '../columns/size';
import { ROWS_KEY, ROW_LINE, rowsOf } from '../text/rows';

/** The width of a note an AI app writes for (px): Obsidian's readable line length. */
export const NOTE_PX = 700;
/** "half": half of that note. */
export const HALF_PX = NOTE_PX / 2;
/** Narrowest and widest chart in a note (px), as the plugin clamps displayWidth (main.ts). */
export const MIN_WIDTH = 200;
export const MAX_WIDTH = 2000;
/** The widest chart that still leaves room for text beside it in a NOTE_PX note. */
export const MAX_COLUMN_PX = NOTE_PX - MIN_TEXT_BESIDE;
/** Rows under one chart, and characters per row, from an AI app. */
export const MAX_ROWS = 20;
export const MAX_ROW_CHARS = 2000;

/** A mistake in the layout argument: the tool answers with its message. */
export class LayoutError extends Error {}

/** The layout argument, checked. */
export interface Layout {
    align?: Side;
    /** px, or 'auto': the chart's own width (displayWidth goes). */
    width?: number | 'auto';
    rows?: string[];
    columnEndAfter?: string;
    columnEnd?: 'auto';
}

const KEYS = ['align', 'width', 'rows', 'columnEndAfter', 'columnEnd'];

/** The `layout` argument of add_chart and update_chart, checked; null when it is left out. */
export function readLayout(value: unknown): Layout | null {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'object' || Array.isArray(value)) throw new LayoutError('"layout" must be an object such as {"align": "right", "width": "half"}.');
    const given = value as Record<string, unknown>;
    const unknown = Object.keys(given).filter((k) => !KEYS.includes(k));
    if (unknown.length) throw new LayoutError(`"layout" has no ${unknown.map((k) => JSON.stringify(k)).join(', ')}. Its keys: ${KEYS.join(', ')}.`);
    if (!Object.keys(given).length) throw new LayoutError(`"layout" is empty. Its keys: ${KEYS.join(', ')}.`);
    const out: Layout = {};
    if (given.align !== undefined) {
        const a = typeof given.align === 'string' ? given.align.trim().toLowerCase() : '';
        const align = a === 'centre' ? 'center' : a;
        if (align !== 'left' && align !== 'center' && align !== 'right') throw new LayoutError(`"layout.align" must be "left", "center" or "right"; got ${JSON.stringify(given.align)}.`);
        out.align = align;
    }
    if (given.width !== undefined) out.width = readWidth(given.width);
    if (given.rows !== undefined) out.rows = readRows(given.rows);
    if (given.columnEndAfter !== undefined && given.columnEnd !== undefined) throw new LayoutError('Give "layout.columnEndAfter" (where the column ends) or "layout.columnEnd": "auto" (it ends by itself), not both.');
    if (given.columnEndAfter !== undefined) {
        const want = typeof given.columnEndAfter === 'string' ? given.columnEndAfter.trim() : '';
        if (!want || want.includes('\n') || want.length > 200) throw new LayoutError('"layout.columnEndAfter" takes one whole line of the note after the chart, or a heading\'s text: at most 200 characters, no line breaks.');
        out.columnEndAfter = want;
    }
    if (given.columnEnd !== undefined) {
        if (given.columnEnd !== 'auto') throw new LayoutError(`"layout.columnEnd" takes only "auto" (the lines of the column go and it chooses its text by itself); got ${JSON.stringify(given.columnEnd)}. To end it after a paragraph, give "columnEndAfter".`);
        out.columnEnd = 'auto';
    }
    return out;
}

function readWidth(v: unknown): number | 'auto' {
    const why = `"layout.width" is a width in px from ${MIN_WIDTH} to ${MAX_WIDTH}, "half" (${HALF_PX} px: half of a ${NOTE_PX} px note), "full" (${NOTE_PX} px) or "auto" (the chart's own width); got ${JSON.stringify(v)}.`;
    if (typeof v === 'string') {
        const w = v.trim().toLowerCase();
        if (w === 'half') return HALF_PX;
        if (w === 'full') return NOTE_PX;
        if (w === 'auto') return 'auto';
        const px = /^(\d+(?:\.\d+)?)\s*(?:px)?$/.exec(w);
        if (!px) throw new LayoutError(why);
        v = Number(px[1]);
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new LayoutError(why);
    const px = Math.round(v);
    if (px < MIN_WIDTH || px > MAX_WIDTH) throw new LayoutError(why);
    return px;
}

function readRows(v: unknown): string[] {
    if (!Array.isArray(v) || v.some((r) => typeof r !== 'string')) throw new LayoutError('"layout.rows" must be a list of Markdown texts, one per row, such as ["The range is $R = 10.2$ m."] ([] removes the rows).');
    const rows = (v as string[]).map((r) => r.replace(/\r\n?/g, '\n').replace(/\s+$/, ''));
    const problems = rowProblems(rows, 'layout.rows');
    if (problems.length) throw new LayoutError(`${problems.join('\n')}`);
    return rows;
}

/** A line that opens a code block (in a quote too): its language's plugin would run it in the note. */
const CODE_FENCE = /^\s*(?:>\s*)*(`{3,}|~{3,})/;
/** Dataview's inline JavaScript, `$= ...`, which runs when the note shows it. */
const INLINE_JS = /`\s*\$=/;
const ROW_START = /^\s*text below:\s*$/i;

/**
 * Problems of rows under a chart from an AI app: rows are Markdown the note
 * shows, so they hold no code blocks (a dataviewjs block would run) and no
 * inline JavaScript queries; a line `text below:` would start another row.
 */
export function rowProblems(rows: unknown, where = ROWS_KEY): string[] {
    if (rows === undefined) return [];
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== 'string')) return [`"${where}" must be a list of texts, one per row under the chart`];
    const out: string[] = [];
    if (rows.length > MAX_ROWS) out.push(`"${where}" has ${rows.length} rows (at most ${MAX_ROWS})`);
    (rows as string[]).forEach((row, i) => {
        const at = `${where}[${i}]`;
        if (row.length > MAX_ROW_CHARS) out.push(`${at} is ${row.length} characters long (at most ${MAX_ROW_CHARS})`);
        row.split(/\r\n?|\n/).forEach((line, k) => {
            const fence = CODE_FENCE.exec(line);
            if (fence) out.push(`${at} line ${k + 1} opens a code block (${fence[1].slice(0, 3)}): rows from AI apps hold no code blocks, since a code block's plugin runs it in the note; write code as \`inline code\``);
            else if (INLINE_JS.test(line)) out.push(`${at} line ${k + 1} holds an inline query (\`$= ...\`), which runs JavaScript when the note shows it; rows from AI apps may not hold one`);
            if (ROW_START.test(line)) out.push(`${at} line ${k + 1} is "${ROW_LINE}", which starts another row: give that text as a row of its own`);
        });
    });
    return out;
}

/** Problems of the fields that place a chart in its note: alignment, width, the canvas and the rows. */
export function displayProblems(data: Data): string[] {
    const out: string[] = [];
    const align = data.displayAlign;
    if (align !== undefined && align !== 'left' && align !== 'center' && align !== 'right') out.push(`"displayAlign": ${JSON.stringify(align)} is not valid here (allowed: "left", "center", "right")`);
    for (const key of ['displayWidth', 'previewSize']) {
        const v = data[key];
        if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v))) out.push(`"${key}": ${JSON.stringify(v)} is not valid here: a number of px`);
    }
    out.push(...rowProblems(data[ROWS_KEY]));
    return out;
}

/** The block's fields a layout sets (undefined removes one). */
export function layoutPatch(layout: Layout): Data {
    const patch: Data = {};
    if (layout.align !== undefined) patch.displayAlign = layout.align === 'center' ? undefined : layout.align;
    if (layout.width !== undefined) patch.displayWidth = layout.width === 'auto' ? undefined : layout.width;
    if (layout.rows !== undefined) patch[ROWS_KEY] = layout.rows.length ? layout.rows : undefined;
    return patch;
}

/** The chart with a patch of its fields (undefined removes a field); the fields keep their order. */
export function withPatch(data: Data, patch: Data): Data {
    const out: Data = { ...data };
    for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete out[k];
        else out[k] = v;
    }
    return out;
}

/** The fields of the note's layout that update_chart keeps when the new chart leaves them out. */
export const KEPT_KEYS = ['displayAlign', 'displayWidth', 'previewSize', ROWS_KEY];

/** The fields of KEPT_KEYS that `old` has and `data` leaves out. */
export function keptLayout(old: Data | null, data: Data): Data {
    const kept: Data = {};
    if (!old) return kept;
    for (const k of KEPT_KEYS) if (old[k] !== undefined && data[k] === undefined) kept[k] = old[k];
    return kept;
}

// ------------------------------------------------------------- placement

/** The chart's alignment in the note. */
export function alignOf(data: Data): Side {
    return data.displayAlign === 'left' || data.displayAlign === 'right' ? data.displayAlign : 'center';
}

/** The width the chart asks for in a note (px): its displayWidth, else its canvas width (previewSize on the paper's long side). */
export function widthOf(data: Data): { px: number; own: boolean } {
    const w = data.displayWidth;
    if (typeof w === 'number' && Number.isFinite(w)) return { px: Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, w))), own: false };
    let px = 760;
    try {
        px = SettingsManager.fromJSON(clone(data)).previewCanvas().width;
    } catch {
        // A chart that does not load keeps the default canvas.
    }
    return { px: Math.max(MIN_WIDTH, px), own: true };
}

/** How the chart sits in a note NOTE_PX wide: a column (text beside it) or alone, and why. */
export interface Placement {
    align: Side;
    width: { px: number; own: boolean };
    /** The width it is shown at (the note caps it). */
    shown: number;
    column: boolean;
    /** Text beside it (px), when it is aligned to a side. */
    room: number;
}

export function placement(data: Data): Placement {
    const align = alignOf(data);
    const width = widthOf(data);
    const shown = Math.min(width.px, NOTE_PX);
    return { align, width, shown, column: columnFits(align, shown, NOTE_PX), room: Math.max(0, NOTE_PX - shown) };
}

/** Why an aligned chart stands alone, with the fix; '' when it is a column or centred. */
export function aloneWhy(p: Placement): string {
    if (p.align === 'center' || p.column) return '';
    const width = p.width.own ? `its own width, ${p.width.px} px` : `${p.width.px} px wide`;
    return `aligned ${p.align} at ${width}, it leaves ${p.room} px of a ${NOTE_PX} px note beside it, and text beside a chart needs ${MIN_TEXT_BESIDE} px, so it stands alone and the text follows below it. A width of at most ${MAX_COLUMN_PX} px (layout "width": "half", or set displayWidth = ${HALF_PX}) makes it a column`;
}

/** check_chart's note for a chart aligned to a side that would not be a column. */
export function columnNotes(data: Data): string[] {
    const why = aloneWhy(placement(data));
    return why ? [`not a column: ${why}`] : [];
}

/**
 * Where a chart is in its note, for the summary: its block's prefix (a callout's `> `, an indent), the lines of its
 * column's end and start (1-based, 0: none), and whether the user switched the setting Charts as columns off (no chart is a column then).
 */
export interface InNote {
    prefix: string;
    endLine: number;
    startLine?: number;
    off?: boolean;
}

/** One line on how the chart sits in the note: alignment, width, rows, column, column end. */
export function layoutSummary(data: Data, where?: InNote): string {
    const p = placement(data);
    const rows = rowsOf(data)?.length ?? 0;
    const parts = [p.align === 'center' ? 'centred' : `aligned ${p.align}`, p.width.own ? `own width ${p.width.px} px` : `width ${p.width.px} px`, rows === 1 ? '1 row' : `${rows || 'no'} rows`];
    const nested = !!where && where.prefix !== '';
    if (where?.off) {
        // The setting decides before the note's width does: the chart aligns, the text follows below it.
        parts.push(p.align === 'center' || nested ? 'stands alone' : 'stands alone: the setting Charts as columns is off, so an aligned chart only aligns');
        if (where.startLine) parts.push(`%% column start %% at line ${where.startLine} (does nothing while Charts as columns is off)`);
        if (where.endLine > 0) parts.push(`%% column end %% at line ${where.endLine} (does nothing while Charts as columns is off)`);
        return parts.join(', ');
    }
    if (nested) parts.push('in a callout, quote or list: never a column');
    else if (p.align === 'center') parts.push('stands alone');
    else if (p.column) parts.push(`a column: ${p.room} px of text beside it in a ${NOTE_PX} px note`);
    else parts.push(`stands alone: ${p.room} px beside it in a ${NOTE_PX} px note, text needs ${MIN_TEXT_BESIDE} (width at most ${MAX_COLUMN_PX} px makes it a column)`);
    if (where?.startLine) parts.push(`%% column start %% at line ${where.startLine}`);
    if (where && where.endLine > 0) parts.push(`%% column end %% at line ${where.endLine}`);
    else if (where && !nested && p.align !== 'center' && p.column) parts.push('the column ends by itself');
    return parts.join(', ');
}
