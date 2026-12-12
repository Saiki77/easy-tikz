/*
 * The tools of the Easy Graphs Charts and TikZ AI server, and the Model Context Protocol (MCP)
 * around them. Any AI app that speaks MCP, or any agent that can send an
 * HTTP request, gets the guide, the examples, the plugin's own checks, a
 * picture of the chart, and a way to put the chart into a note.
 *
 * Nothing here touches Obsidian: the vault, the open note, pictures and
 * notices come through a ChartHost (src/ai/vaultHost.ts in the plugin, a
 * fake one in tests/ai.test.ts). The HTTP side is src/ai/server.ts.
 *
 * What the server answers is English, whatever language the person reads:
 * every tool runs inside inEnglish (src/i18n) up to its first await, and
 * what a tool computes after one is computed inside inEnglish again. Only
 * the notice about a change, which the person reads, is in their language.
 */
import { guideWithWords } from '../text/words';
import { chartLanguage, guideWithLanguage, isFullText, wordsToFull } from '../text/full';
import GUIDE from '../../docs/ai.md';
import { Data, Report, blocksOf, check, examples, fenced, minimize, parseJson, tikzOf, withSliders } from './charttool';
import { LINE_BREAK, TextProblem, isChartText, parseChartText } from '../text/parse';
import { printChartText, writeChartText } from '../text/print';
import { inEnglish, t } from '../i18n';
import { boundLines, keptBounds, placeBounds, sectionAround } from '../columns/plan'; // 6.3
import { blocksFrom } from '../columns/text'; // 6.3
import { HALF_PX, Layout, LayoutError, MAX_WIDTH, MIN_WIDTH, NOTE_PX, keptLayout, layoutPatch, layoutSummary, readLayout, withPatch } from './layout'; // 6.3

export const SERVER_NAME = 'easy-tikz';

/** MCP versions this server speaks, newest first. A client asking for another one gets the newest. */
export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/** What the server tells an AI app when it connects (MCP `instructions`). */
export const INSTRUCTIONS = [
    'Easy Graphs Charts and TikZ draws charts in Obsidian notes from `easy-tikz` code blocks: a few lines of text per chart, one line per object, written the way the math reads (function plots, tangents, areas between curves, feasible regions and linear programs, level curves, 3D, live sliders).',
    // 6.0 AI
    'Version 6 adds: let names for vectors, matrices, complex numbers and lists, sums; sets on an axis and chords; steps (`then`) that play; vector fields with moving particles, rest points, solutions of systems in 2D and 3D (the Lorenz attractor, turning and traced); a matrix that moves the grid, eigenvectors, the unit square; orbits, cobwebs, bifurcation diagrams, Newton\'s method, fractals and coloured planes, Fourier circles; GeoGebra input lines and commands; a Python block (NumPy, matplotlib-style drawing, frame(t)).',
    'Before your first chart, read the guide with get_guide (the sections "Rules that prevent most mistakes" and "The text syntax" at least; a 6.0 topic by name, such as get_guide "Python" or "GeoGebra").',
    'Then: start from get_example, run check_chart until it reports no problems and its computed values match the request, look at it with render_chart, and put it into the note with add_chart (it refuses charts with problems).',
    'Never write easy-tikz blocks into notes by hand while these tools are available. The plugin does not differentiate or integrate: slopes and areas in labels are formulas you work out.',
    // 6.3 AI
    'Version 6.3 adds layout in the note: charts as columns beside the text, Markdown rows under a chart, resizing, labels placed by hand and the extrema of 3D surfaces. add_chart and update_chart take "layout" (align, width, rows, where the column ends) and write it for you; read get_guide "Layout".',
].join('\n');

export interface NoteInfo {
    path: string;
    headings: string[];
}

/** What the tools need from Obsidian. */
export interface ChartHost {
    /** Plugin version, for serverInfo. */
    version: string;
    /** The Markdown note open in the editor, or null. */
    activeNote(): NoteInfo | null;
    /**
     * A note given as a path or a name: the path of an existing note, or the
     * path a new one gets. Throws (with a message for the AI) for a path
     * outside the vault, a hidden folder or a file that is not Markdown.
     */
    resolveNote(note: string): { path: string; exists: boolean };
    read(path: string): Promise<string>;
    /** Replace a note's text through `update` (old text, '' for a new note); creates the note and its folders when missing. */
    write(path: string, update: (old: string) => string): Promise<void>;
    /** The chart as a PNG (base64), drawn as the note would draw it; null when it cannot be drawn here. */
    renderPng?(chart: Data): Promise<string | null>;
    /** How new blocks are written (the user's setting); text when left out. */
    blockFormat?(): 'text' | 'json';
    /** 6.3: the fence languages of chart blocks, which end a column (the user's setting); easy-tikz when left out. */
    chartTags?(): ReadonlySet<string>;
    /** 6.3: the setting Charts as columns (on when left out; 6.3.1: off by default in the plugin): off, no chart is a column and end lines do nothing. */
    columnsOn?(): boolean;
    /**
     * Tell the user what an AI app changed: `message` is a whole sentence in
     * the user's language that names the note (`path`, for a link to it).
     */
    notify(message: string, path: string): void;
}

export type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

export interface ToolResult {
    content: Content[];
    isError?: boolean;
}

interface ToolDef {
    name: string;
    title: string;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations?: Record<string, unknown>;
    run(args: Record<string, unknown>, host: ChartHost): Promise<ToolResult>;
}

/** A mistake in the arguments: becomes a tool result with isError, which the AI reads and fixes. */
class ToolError extends Error {}

const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });

const CHART_SCHEMA = {
    description: 'The chart: the text of an easy-tikz block, one line per object (see get_guide), or its JSON object. A fenced block is fine too.',
    anyOf: [{ type: 'string' }, { type: 'object' }],
};
const SLIDERS_SCHEMA = {
    type: 'object',
    description: 'Optional slider values to use instead of the saved ones, such as {"a": 2}: check the ends of each range.',
    additionalProperties: { type: 'number' },
};
const NOTE_SCHEMA = {
    type: 'string',
    description: 'The note: a vault path such as "Courses/Linear Programming.md", or a note name. Left out: the note open in Obsidian.',
};
/** 6.3: how the chart sits in the note, written into its block (and the column end line) for the AI app. */
const LAYOUT_SCHEMA = {
    type: 'object',
    description: `Optional (6.3): how the chart sits in the note, written for you (get_guide "Layout"). A chart aligned left or right that leaves 240 px of a ${NOTE_PX} px note beside it is a column: text of its section sits beside it, the text after its block first, and the text above it where there is too little after it.`,
    properties: {
        align: { type: 'string', enum: ['left', 'center', 'right'], description: '"left" or "right": the chart at that side, the text after it beside it when there is room; "center": it stands alone.' },
        width: {
            anyOf: [
                { type: 'number', minimum: MIN_WIDTH, maximum: MAX_WIDTH },
                { type: 'string', enum: ['half', 'full', 'auto'] },
            ],
            description: `Width in the note in px (${MIN_WIDTH} to ${MAX_WIDTH}; the note caps it), "half" (${HALF_PX}: half of a ${NOTE_PX} px note, room for a column), "full" (${NOTE_PX}) or "auto" (the chart's own width). It scales the picture; the chart line \`size W x H\` changes its shape.`,
        },
        rows: { type: 'array', items: { type: 'string' }, description: 'Rows of Markdown under the chart, in its column and at its width, such as ["The range is $R = 10.2$ m."]. They replace the rows it has; [] removes them. No code blocks.' },
        columnEndAfter: { type: 'string', description: 'A whole line of the note after the chart, or a heading\'s text: the column ends after the paragraph that holds it (writes or moves the %% column end %% line). An error when none matches.' },
        columnEnd: { type: 'string', enum: ['auto'], description: '"auto": the lines %% column start %% and %% column end %% of this chart go, and the column chooses its text by itself (whole paragraphs of the chart\'s section, as tall as the chart and its rows).' },
    },
    additionalProperties: false,
};

/** Problems of a chart's text, one line each with where they are. */
function problemsText(problems: TextProblem[]): string {
    const head = problems.length === 1 ? '1 problem in the text: fix it, then check again.' : `${problems.length} problems in the text: fix them, then check again.`;
    return [head, ...problems.map((p) => `PROBLEM line ${p.line}, column ${p.column}: ${p.message}`)].join('\n');
}

/** A chart argument: its chart, and its text when it came as text (written into notes as given). */
interface ChartInput {
    data: Data;
    text: string | null;
}

/** The chart argument: text lines, a JSON object or string, or a fenced easy-tikz block of either. */
function chartArg(value: unknown): ChartInput {
    if (value && typeof value === 'object' && !Array.isArray(value)) return { data: value as Data, text: null };
    if (typeof value === 'string') {
        const blocks = blocksOf(value);
        const source = blocks.length ? blocks[0].text : value;
        if (!isChartText(source)) {
            const parsed = parseJson(source);
            if (parsed.ok) return { data: parsed.data, text: null };
            throw new ToolError(`"chart" is not valid JSON: ${parsed.message}`);
        }
        if (!source.trim()) throw new ToolError('"chart" is empty: write one line per object, such as f(x) = x^2 (see get_guide).');
        // Written into the note as given: one kind of line break, and no line that would end the code block.
        const lines = source.split(LINE_BREAK);
        const fence = lines.findIndex((l) => /^\s*(`{3,}|~{3,})/.test(l));
        if (fence >= 0) throw new ToolError(`"chart" line ${fence + 1} starts with ${/~/.test(lines[fence]) ? '~~~' : '```'}: send the lines of one block, without fences inside it.`);
        const normalized = lines.join('\n');
        const parsed = parseChartText(normalized);
        if (parsed.problems.length) throw new ToolError(problemsText(parsed.problems));
        return { data: parsed.data, text: normalized.replace(/^(\s*\n)+/, '').replace(/\s+$/, '') };
    }
    throw new ToolError('"chart" is required: the text of an easy-tikz block, one line per object (see get_guide).');
}

/**
 * The block a chart gets in a note: text or JSON, as the user chose, and
 * text in their chart language (words, or Full LaTeX): the AI's own lines
 * when they are in it, else written in it (words become Full LaTeX line by
 * line, comments kept).
 */
function blockFor(input: ChartInput, host: ChartHost, laidOut = false): string {
    const format = host.blockFormat ? host.blockFormat() : 'text';
    if (format === 'json') return fenced(input.data);
    const full = chartLanguage() === 'full';
    let body: string;
    if (input.text !== null && isFullText(input.text) === full) body = input.text;
    else if (input.text !== null && full) body = wordsToFull(input.text);
    else return '```easy-tikz\n' + printChartText(input.data) + '\n```';
    // 6.3: a layout changed the chart: the AI's lines as written, with the lines of the layout.
    if (laidOut) body = writeChartText(body, input.data);
    return '```easy-tikz\n' + body + '\n```';
}

function slidersArg(value: unknown): Record<string, number> {
    if (value === undefined || value === null) return {};
    if (typeof value !== 'object' || Array.isArray(value)) throw new ToolError('"sliders" must be an object such as {"a": 2}.');
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(value as Data)) out[k] = Number(v);
    return out;
}

function stringArg(args: Record<string, unknown>, key: string): string | undefined {
    const v = args[key];
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string') throw new ToolError(`"${key}" must be a string.`);
    return v;
}

/** The report of check_chart as text: a head line, problems, notes, then what the chart computes. */
export function reportText(r: Report): string {
    const head = r.errors.length ? `${r.errors.length} problem${r.errors.length > 1 ? 's' : ''}: fix them, then check again.` : 'OK: renders without problems.';
    const out = [head];
    for (const e of r.errors) out.push(`PROBLEM ${e}`);
    for (const e of r.infos) out.push(`NOTE ${e}`);
    if (r.lines.length) out.push('', 'What the chart shows:', ...r.lines);
    return out.join('\n');
}

function notePath(host: ChartHost, note: string | undefined): { path: string; exists: boolean } {
    if (note) return host.resolveNote(note);
    const active = host.activeNote();
    if (!active) throw new ToolError('No note is open in Obsidian. Give "note": a path such as "Charts/Demand.md" or a note name.');
    return { path: active.path, exists: true };
}

/**
 * Lines of the note that are code or frontmatter (0-based): `after` and
 * `replace` never match there, so a chart cannot land inside a code block
 * or the note's properties.
 */
function shieldedLines(lines: string[]): Set<number> {
    const out = new Set<number>();
    let i = 0;
    if (lines.length && lines[0].trim() === '---') {
        const close = lines.findIndex((l, k) => k > 0 && (l.trim() === '---' || l.trim() === '...'));
        const last = close < 0 ? lines.length - 1 : close;
        for (let k = 0; k <= last; k++) out.add(k);
        i = last + 1;
    }
    let fence: string | null = null;
    for (; i < lines.length; i++) {
        const m = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(lines[i]);
        if (fence) {
            out.add(i);
            if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
        } else if (m) {
            fence = m[1];
            out.add(i);
        }
    }
    return out;
}

/**
 * A note's text with a chart block put in: in place of a placeholder line
 * (`replace`: the whole line, once), right below a line (`after`: the whole
 * line, or a heading's text without its #), or at the end. Only whole lines
 * outside code blocks and frontmatter match, and the answer names line
 * numbers, never the text of the note.
 */
export function insertBlock(old: string, block: string, opts: { after?: string; replace?: string }): { text: string; line: number; below?: number } {
    const lines = old.length ? old.split('\n') : [];
    const shielded = shieldedLines(lines);
    const free = (k: number) => !shielded.has(k);
    if (opts.replace !== undefined) {
        const want = opts.replace.trim();
        if (!want || want.includes('\n') || want.length > 200) throw new ToolError('"replace" takes one placeholder line of the note, such as "(chart goes here)", at most 200 characters.');
        const hits = lines.map((l, k) => (free(k) && l.trim() === want ? k : -1)).filter((k) => k >= 0);
        if (hits.length !== 1) throw new ToolError(`"replace": the note needs exactly one line that is just ${JSON.stringify(want)} (outside code blocks and frontmatter). Use "after" with a heading instead, or leave both out to add the chart at the end.`);
        const k = hits[0];
        const indent = /^\s*/.exec(lines[k])?.[0] ?? '';
        const out = [...lines.slice(0, k), ...block.split('\n').map((l) => indent + l), ...lines.slice(k + 1)];
        return { text: out.join('\n'), line: k + 1 };
    }
    if (opts.after !== undefined) {
        const want = opts.after.trim();
        const heading = (l: string) => /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(l.trim())?.[1] ?? null;
        let i = lines.findIndex((l, k) => free(k) && want !== '' && l.trim() === want);
        if (i < 0) i = lines.findIndex((l, k) => free(k) && want !== '' && heading(l)?.toLowerCase() === want.replace(/^#+\s*/, '').toLowerCase());
        if (i < 0) throw new ToolError(`"after": no heading and no whole line of the note is ${JSON.stringify(want)} (outside code blocks and frontmatter). active_note lists the headings.`);
        const before = lines.slice(0, i + 1);
        const rest = lines.slice(i + 1);
        // Right below that line, with a blank line on both sides of the block.
        const out = [...before, '', ...block.split('\n'), ...(rest.length && rest[0].trim() !== '' ? [''] : []), ...rest];
        return { text: out.join('\n'), line: i + 3, below: i + 1 };
    }
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    const out = lines.length ? [...lines, '', ...block.split('\n'), ''] : [...block.split('\n'), ''];
    return { text: out.join('\n'), line: lines.length ? lines.length + 2 : 1 };
}

/**
 * The guide in parts, one per ## or ### heading. A heading inside a code
 * block (a note shown as an example, 6.3) is part of the example.
 */
function guideParts(guide: string): string[] {
    const parts: string[][] = [[]];
    let fence: string | null = null;
    for (const line of guide.split('\n')) {
        const m = /^\s*(`{3,}|~{3,})/.exec(line);
        if (fence) {
            if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !line.trim().slice(m[1].length).trim()) fence = null;
        } else if (m) fence = m[1];
        else if (/^#{2,3} /.test(line) && parts[parts.length - 1].length) parts.push([]);
        parts[parts.length - 1].push(line);
    }
    return parts.map((p) => p.join('\n'));
}

/** 6.3: the fence languages of chart blocks (a chart block ends a column). */
function tagsOf(host: ChartHost): ReadonlySet<string> {
    return host.chartTags ? host.chartTags() : new Set(['easy-tikz']);
}

/** 6.3: the user switched Charts as columns off. */
function columnsOff(host: ChartHost): boolean {
    return host.columnsOn ? !host.columnsOn() : false;
}

/**
 * 6.3: the note's lines with the column end of the chart block on lines
 * `open` to `close` (0-based, its fences) placed as the layout says: after
 * the block of the note (a paragraph, a list, a heading) that holds the
 * line `columnEndAfter` names, or none (`columnEnd: "auto"`), with the
 * plugin's own placeBounds ("auto" takes the start line out too). Only lines of the text a column can hold
 * match: after the chart, up to the next rule or chart block, outside code.
 * null when the layout says nothing about the column end.
 */
function placeEnd(lines: string[], open: number, close: number, prefix: string, layout: Layout | null, tags: ReadonlySet<string>): string[] | null {
    if (!layout || (layout.columnEndAfter === undefined && layout.columnEnd === undefined)) return null;
    if (prefix !== '') throw new ToolError('The chart is in a callout, a quote or a list: such a chart is never a column, so it has no column end. Leave "columnEndAfter" and "columnEnd" out.');
    if (layout.columnEnd === 'auto') return placeBounds(lines, open, close, { start: null, end: null }, tags);
    const want = layout.columnEndAfter ?? '';
    const shielded = shieldedLines(lines);
    const heading = (l: string) => /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(l.trim())?.[1] ?? null;
    const candidates: Array<{ line: number; end: number }> = [];
    for (const b of blocksFrom(lines, close + 1, tags)) {
        if (b.kind === 'rule' || b.kind === 'chart') break;
        if (b.kind !== 'text') continue;
        for (let k = b.start; k <= b.end; k++) if (!shielded.has(k)) candidates.push({ line: k, end: b.end });
    }
    const hit = candidates.find((c) => lines[c.line].trim() === want) ?? candidates.find((c) => heading(lines[c.line])?.toLowerCase() === want.replace(/^#+\s*/, '').toLowerCase());
    if (!hit) throw new ToolError(`"layout.columnEndAfter": no heading and no whole line of the text after the chart is ${JSON.stringify(want)}. A column holds the text after its chart up to the next --- line or chart block; code blocks never match. list_charts shows where the charts are.`);
    // A start line the user put stays, unless its column ended above the chart.
    const section = sectionAround(lines, open, close, tags);
    return placeBounds(lines, open, close, { start: section.skip ? null : keptBounds(section, open, close).start, end: hit.end - close }, tags);
}

/** 6.3: the lines of the column's start and end of the `n`-th chart block of the note, 1-based; 0 when there is none. */
function linesOfColumn(lines: readonly string[], n: number, tags: ReadonlySet<string>): { startLine: number; endLine: number } {
    const block = blocksOf(lines.join('\n'))[n];
    if (!block?.end || block.prefix) return { startLine: 0, endLine: 0 };
    const b = boundLines(lines, block.line - 1, block.end - 1, tags);
    return { startLine: (b.start ?? -1) + 1, endLine: (b.end ?? -1) + 1 };
}

/** Files AI agents read as instructions: a chart never goes there, whatever the note argument says. */
const INSTRUCTION_FILES = new Set(['agents.md', 'claude.md', 'claude.local.md', 'gemini.md', 'codex.md', 'copilot-instructions.md', 'cursor.md', 'warp.md', 'conventions.md']);

function writable(path: string): void {
    const base = (path.split('/').pop() || '').toLowerCase();
    if (INSTRUCTION_FILES.has(base)) throw new ToolError(`${path} holds instructions for AI agents; Easy Graphs Charts and TikZ does not write charts there. Choose another note.`);
}

/** Check a chart and refuse it when the check reports problems. */
function checked(chart: Data): Report {
    const r = check(chart);
    if (r.errors.length) throw new ToolError(`Not written: the chart has problems.\n\n${reportText(r)}`);
    return r;
}

function chartsIn(textOfNote: string) {
    return blocksOf(textOfNote).filter((b) => b.line > 0);
}

const TOOLS: ToolDef[] = [
    {
        name: 'get_guide',
        title: 'Read the Easy Graphs Charts and TikZ guide',
        description: 'How Easy Graphs Charts and TikZ charts are written: the workflow, the rules that prevent most mistakes, every line and field, formulas, labels and recipes. Read it before the first chart. Give "section" (words of a heading, such as "Rules", "points", "Linear algebra", "Python" or "GeoGebra") for one part; a main section comes with its subsections.',
        inputSchema: { type: 'object', properties: { section: { type: 'string', description: 'Optional: words from a heading of the guide.' } } },
        annotations: { readOnlyHint: true },
        async run(args) {
            const section = stringArg(args, 'section');
            const guide = guideWithLanguage(guideWithWords(GUIDE));
            if (!section) return text(guide);
            const parts = guideParts(guide);
            const want = section.toLowerCase();
            const head = (p: string) => p.split('\n')[0] || '';
            // 6.0 AI: a ## section comes with its ### subsections (The text syntax holds the lines of version 6).
            const hit: string[] = [];
            parts.forEach((p, i) => {
                if (!head(p).toLowerCase().includes(want) || hit.includes(p)) return;
                if (!head(p).startsWith('## ')) {
                    // A subsection of a section that matched already is in it.
                    let j = i - 1;
                    while (j >= 0 && !head(parts[j]).startsWith('## ')) j--;
                    if (j >= 0 && head(parts[j]).toLowerCase().includes(want)) return;
                    hit.push(p);
                    return;
                }
                let end = i + 1;
                while (end < parts.length && !head(parts[end]).startsWith('## ')) end++;
                hit.push(parts.slice(i, end).join('\n'));
            });
            if (!hit.length) {
                const heads = parts.map(head).filter((h) => h.startsWith('#'));
                throw new ToolError(`No section matches "${section}". Sections: ${heads.map((h) => h.replace(/^#+ /, '')).join('; ')}`);
            }
            return text(hit.join('\n\n'));
        },
    },
    {
        name: 'list_examples',
        title: 'List example charts',
        // 6.0 F2: and the examples of version 6
        description: 'Ready-made charts to start from: id, title and what each shows (linear program, areas between curves, tangent, level curves, market surplus, 3D; since 6.0 vectors, sums, sets, systems, a matrix that moves the grid, fractals, orbits, cobwebs, Fourier circles, GeoGebra and Python charts; and the finished chart of every guide and Showcase page).',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        async run() {
            return text(examples().map((e) => `${e.id}: ${e.title}. ${e.about}`).join('\n'));
        },
    },
    {
        name: 'get_example',
        title: 'Get an example chart',
        description: 'One example chart as an easy-tikz block in text (what the plugin fills in left out), to adapt. "format": "json" gives it as JSON.',
        inputSchema: {
            type: 'object',
            properties: {
                id: { type: 'string', description: 'An id from list_examples, such as "lp" or "tangent".' },
                format: { type: 'string', enum: ['text', 'json'], description: 'Optional: "json" for a JSON block. Default "text".' },
            },
            required: ['id'],
        },
        annotations: { readOnlyHint: true },
        async run(args) {
            const id = stringArg(args, 'id');
            const e = examples().find((x) => x.id === id);
            if (!e) throw new ToolError(`No example "${id ?? ''}". Ids: ${examples().map((x) => x.id).join(', ')}`);
            const data = JSON.parse(JSON.stringify(e.data)) as Data;
            const block = stringArg(args, 'format') === 'json' ? fenced(minimize(data)) : '```easy-tikz\n' + printChartText(data) + '\n```';
            return text(`${e.title}: ${e.about}\n\n${block}`);
        },
    },
    {
        name: 'check_chart',
        title: 'Check a chart',
        description:
            "Check a chart with the plugin's own code. Lists problems (including fields the plugin would ignore) and what the chart computes: where regions are shaded, where curves are drawn, computed points and values, the final text and place of every label; for version 6 objects also the values of let names (a matrix with det and eigenvalues), sets on an axis as intervals, rest points and their kinds, where solutions and orbits end, eigenvalues, GeoGebra objects, what a Python script gives the chart and draws (its problems name the script line), the steps and what moves on the clock. Use \"sliders\" to check other slider values.",
        inputSchema: { type: 'object', properties: { chart: CHART_SCHEMA, sliders: SLIDERS_SCHEMA }, required: ['chart'] },
        annotations: { readOnlyHint: true },
        async run(args) {
            return text(reportText(check(chartArg(args.chart).data, slidersArg(args.sliders))));
        },
    },
    {
        name: 'render_chart',
        title: 'Show a chart',
        description:
            'A picture of the chart (PNG), drawn by the plugin as the note will show it: the last step of a chart with steps, the still frame of what moves (particles, traced curves, turning circles, frame(t) of a script), a 3D chart in its set view, coloured planes and script drawings as they look. Look at it before you add the chart: overlapping labels, a view that cuts things off, colours.',
        inputSchema: { type: 'object', properties: { chart: CHART_SCHEMA, sliders: SLIDERS_SCHEMA }, required: ['chart'] },
        annotations: { readOnlyHint: true },
        async run(args, host) {
            const chart = withSliders(chartArg(args.chart).data, slidersArg(args.sliders));
            const r = check(chart);
            if (r.errors.some((e) => e.startsWith('too large'))) return text(`Not drawn: the chart is over the limits.\n\n${reportText(r)}`, true);
            if (!host.renderPng) return text(`Pictures are not available here.\n\n${reportText(r)}`, true);
            const png = await host.renderPng(chart);
            if (!png) return text(`The chart could not be drawn.\n\n${reportText(r)}`, true);
            const summary = r.errors.length ? `${r.errors.length} problem(s): run check_chart.` : 'Renders without problems.';
            return { content: [{ type: 'image', data: png, mimeType: 'image/png' }, { type: 'text', text: summary }] };
        },
    },
    {
        name: 'add_chart',
        title: 'Add a chart to a note',
        description:
            'Check the chart and write it into a note as an easy-tikz block; Obsidian shows it at once. Refused while the check reports problems. Without "note" it goes into the note open in Obsidian. A note that does not exist is only made with "create": true. Put the chart right below a heading or line with "after" (the whole line, or the text of a heading such as "Results") or in place of a placeholder line with "replace"; otherwise it goes at the end. Lines in code blocks and frontmatter never match, and notes with instructions for AI agents (AGENTS.md, CLAUDE.md, ...) are never written. 6.3: "layout" sets how it sits in the note (aligned to a side with the text after it beside it, its width, rows under it, where its column ends).',
        inputSchema: {
            type: 'object',
            properties: {
                chart: CHART_SCHEMA,
                note: NOTE_SCHEMA,
                after: { type: 'string', description: 'Optional: a heading or whole line of the note to put the chart right below, such as "## Graphical solution" or just "Graphical solution". An error when none matches.' },
                replace: { type: 'string', description: 'Optional: a placeholder line to replace with the chart, such as "(chart goes here)": the whole line, exactly once in the note, at most 200 characters.' },
                create: { type: 'boolean', description: 'Optional: true to make the note when it does not exist yet. Without it a missing note is an error, so a misspelt name never makes a stray note.' },
                layout: LAYOUT_SCHEMA,
            },
            required: ['chart'],
        },
        annotations: { destructiveHint: true, idempotentHint: false },
        async run(args, host) {
            const input = chartArg(args.chart);
            // 6.3: the layout's fields go into the chart before it is checked.
            const layout = readLayout(args.layout);
            const patch = layout ? layoutPatch(layout) : {};
            const chart: ChartInput = { data: withPatch(input.data, patch), text: input.text };
            const r = checked(chart.data);
            const { path, exists } = notePath(host, stringArg(args, 'note'));
            writable(path);
            if (!exists && args.create !== true) {
                throw new ToolError(`There is no note ${path}. Check the name (active_note shows the open note), or pass "create": true to make it.`);
            }
            const block = blockFor(chart, host, Object.keys(patch).length > 0);
            const tags = tagsOf(host);
            let where = '';
            let laid = '';
            const replace = stringArg(args, 'replace');
            await host.write(path, (old) =>
                inEnglish(() => {
                    const done = insertBlock(old, block, { after: stringArg(args, 'after'), replace });
                    where = replace !== undefined ? ` in place of line ${done.line}` : done.below ? ` below line ${done.below}; the chart starts at line ${done.line}` : ` at line ${done.line}`;
                    if (!layout) return done.text;
                    // 6.3: the column end, counted from the new block's closing fence.
                    let lines = done.text.split('\n');
                    const blocks = blocksOf(done.text);
                    const n = blocks.findIndex((x) => x.line === done.line);
                    const b = blocks[n];
                    if (!b || !b.end) throw new ToolError('The new block was not found in the note; nothing was written.');
                    lines = placeEnd(lines, b.line - 1, b.end - 1, b.prefix, layout, tags) ?? lines;
                    laid = `\nLayout: ${layoutSummary(chart.data, { off: columnsOff(host), prefix: b.prefix, ...linesOfColumn(lines, n, tags) })}.`;
                    return lines.join('\n');
                })
            );
            // After the write: the person's language holds again for the notice.
            host.notify(t(exists ? 'problems.ai.addedChart' : 'problems.ai.madeNote', { path }), path);
            return text(`${exists ? `Added to ${path}${where}` : `Made the note ${path}`}.${laid}\n\n${reportText(r)}`);
        },
    },
    {
        name: 'list_charts',
        title: 'List the charts in a note',
        description: 'The easy-tikz charts in a note, numbered, each as the note writes it (text or JSON), whether it has problems and (6.3) how it sits in the note: aligned, width, rows, whether it is a column with text beside it, where its column ends. Use it before update_chart.',
        inputSchema: { type: 'object', properties: { note: NOTE_SCHEMA } },
        annotations: { readOnlyHint: true },
        async run(args, host) {
            const { path, exists } = notePath(host, stringArg(args, 'note'));
            if (!exists) throw new ToolError(`There is no note ${path}.`);
            const note = await host.read(path);
            const blocks = chartsIn(note);
            if (!blocks.length) return text(`${path} has no easy-tikz charts.`);
            const out = [`${path}: ${blocks.length} chart${blocks.length > 1 ? 's' : ''}.`];
            const lines = note.split('\n');
            const tags = tagsOf(host);
            // After the await: English again for the checks.
            inEnglish(() =>
                blocks.forEach((b, i) => {
                    let state: string;
                    let data: Data | null = null;
                    if (isChartText(b.text)) {
                        const parsed = parseChartText(b.text);
                        const form = isFullText(b.text) ? 'Full LaTeX' : 'text';
                        state = parsed.problems.length || check(parsed.data).errors.length ? `${form}, has problems` : `${form}, ok`;
                        data = parsed.data;
                    } else {
                        const parsed = parseJson(b.text);
                        state = parsed.ok ? (check(parsed.data).errors.length ? 'JSON, has problems' : 'JSON, ok') : `not valid JSON: ${parsed.message}`;
                        if (parsed.ok) data = parsed.data;
                    }
                    // 6.3: how it sits in the note, with the lines of its column.
                    const laid = data ? `, layout: ${layoutSummary(data, { off: columnsOff(host), prefix: b.prefix, ...linesOfColumn(lines, i, tags) })}` : '';
                    out.push('', `Chart ${i + 1} (line ${b.line}, ${state})${laid}:`, b.text.trim());
                })
            );
            return text(out.join('\n'));
        },
    },
    {
        name: 'update_chart',
        title: 'Replace a chart in a note',
        description:
            'Check the chart and put it in place of chart number "index" (from list_charts) of the note. Refused while the check reports problems. The block keeps its form: a text block takes text as given when it is in the same form (words, or Full LaTeX), and otherwise (a JSON chart, or text in the other form) rewrites only the lines whose object changed. 6.3: the chart keeps its layout in the note (alignment, width, rows) unless the new chart or "layout" sets it; with "layout" and no "chart", only the layout changes and the chart stays as written.',
        inputSchema: {
            type: 'object',
            properties: {
                index: { type: 'integer', minimum: 1, description: 'Which chart of the note, counting from 1.' },
                chart: { ...CHART_SCHEMA, description: `${CHART_SCHEMA.description} Optional with "layout": left out, the chart stays as the note writes it.` },
                note: NOTE_SCHEMA,
                layout: LAYOUT_SCHEMA,
            },
            required: ['index'],
        },
        annotations: { destructiveHint: true, idempotentHint: true },
        async run(args, host) {
            const index = Number(args.index);
            // 6.3: a layout alone changes only how the chart sits in the note.
            const layout = readLayout(args.layout);
            const given = args.chart === undefined || args.chart === null ? null : chartArg(args.chart);
            if (!given && !layout) throw new ToolError('"chart" is required: the new chart (see get_guide). Only with "layout" (how the chart sits in the note) may it be left out.');
            const patch = layout ? layoutPatch(layout) : {};
            const r = given ? checked(withPatch(given.data, patch)) : null;
            const { path, exists } = notePath(host, stringArg(args, 'note'));
            writable(path);
            if (!exists) throw new ToolError(`There is no note ${path}. Use add_chart for a new one.`);
            const tags = tagsOf(host);
            let laid = '';
            let kept = '';
            // The host may call this after an await of its own: English again inside.
            await host.write(path, (old) =>
                inEnglish(() => {
                    const blocks = chartsIn(old);
                    if (!Number.isInteger(index) || index < 1 || index > blocks.length) {
                        throw new ToolError(`"index" must be 1..${blocks.length}: the note has ${blocks.length} chart${blocks.length === 1 ? '' : 's'}.`);
                    }
                    const b = blocks[index - 1];
                    if (!b.end) throw new ToolError(`Chart ${index} has no closing fence; fix the note first.`);
                    const isText = isChartText(b.text) && !!b.text.trim();
                    // The chart as the note holds it: its layout stays, and a layout alone changes it.
                    let before: Data | null = null;
                    if (isText) {
                        const parsed = parseChartText(b.text);
                        if (!given && parsed.problems.length) throw new ToolError(`Chart ${index} has problems in its text, so its layout is not changed alone. Fix them with "chart", or give the whole chart with "layout".\n\n${problemsText(parsed.problems)}`);
                        before = parsed.data;
                    } else {
                        const parsed = parseJson(b.text);
                        if (parsed.ok) before = parsed.data;
                        else if (!given) throw new ToolError(`Chart ${index} is not valid JSON (${parsed.message}), so its layout is not changed alone. Give the whole chart with "chart".`);
                    }
                    const keep = given ? keptLayout(before, given.data) : {};
                    if (Object.keys(keep).length) kept = `\nKept its layout from the note: ${Object.keys(keep).join(', ')} (change it with "layout").`;
                    const chart = withPatch(withPatch(given ? given.data : (before as Data), keep), patch);
                    const rewrite = Object.keys(keep).length > 0 || Object.keys(patch).length > 0;
                    const lines = old.split('\n');
                    let body: string[];
                    // Text in the block's own form goes in as given; otherwise the block is rewritten in its form, line by line.
                    const same = given && given.text !== null && isFullText(given.text) === isFullText(b.text) ? given.text : null;
                    if (isText) body = (same !== null && !rewrite ? same : writeChartText(same ?? b.text.replace(/\s+$/, ''), chart)).split('\n');
                    else body = fenced(chart).split('\n').slice(1, -1);
                    lines.splice(b.line, b.end - b.line - 1, ...body.map((l) => b.prefix + l));
                    if (!layout) return lines.join('\n');
                    // 6.3: the column end, counted from the block's closing fence.
                    const close = b.line + body.length;
                    const placed = placeEnd(lines, b.line - 1, close, b.prefix, layout, tags) ?? lines;
                    // Lines above the block may have gone: the same block, wherever it is now.
                    const n = blocksOf(lines.join('\n')).findIndex((x) => x.line === b.line);
                    laid = `\nLayout: ${layoutSummary(chart, { off: columnsOff(host), prefix: b.prefix, ...linesOfColumn(placed, n, tags) })}.`;
                    return placed.join('\n');
                })
            );
            // After the write: the person's language holds again for the notice.
            host.notify(t('problems.ai.changedChart', { index, path }), path);
            if (!r) return text(`The layout of chart ${index} of ${path} changed; the chart itself is as it was.${laid}`);
            return text(`Chart ${index} of ${path} replaced.${laid}${kept}\n\n${reportText(r)}`);
        },
    },
    {
        name: 'export_latex',
        title: 'Export a chart as LaTeX',
        description:
            'The pgfplots code the plugin exports (it compiles with pdflatex). Sliders are written with their current values; a chart with steps exports its last step (every step side by side with the chart line frames); moving things are drawn still. A coloured plane or a bifurcation diagram is a PNG picture the code names: this tool gives the code only. "standalone" false gives only the tikzpicture.',
        inputSchema: { type: 'object', properties: { chart: CHART_SCHEMA, standalone: { type: 'boolean', description: 'Default true: a complete document.' } }, required: ['chart'] },
        annotations: { readOnlyHint: true },
        async run(args) {
            const code = tikzOf(chartArg(args.chart).data, args.standalone !== false);
            // 6.0 AI: where the pictures of pixel layers go.
            const pictures = Array.from(code.matchAll(/^% The picture (\S+\.png)/gm), (m) => m[1]);
            if (!pictures.length) return text(code);
            const files = Array.from(new Set(pictures)).join(', ');
            return text(`${code}\n\n(Not part of the code.) The code draws ${files} with \\addplot graphics: put ${pictures.length > 1 ? 'these PNG files' : 'that PNG file'} beside the .tex file. This tool gives the code only; in Obsidian, the editor's Copy LaTeX (action bar or Code tab) saves the PNG in the note's attachment folder.`);
        },
    },
    {
        name: 'active_note',
        title: 'The open note',
        description: 'The note open in Obsidian: its path, headings and how many charts it has.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        async run(_args, host) {
            const active = host.activeNote();
            if (!active) return text('No Markdown note is open in Obsidian.');
            const count = chartsIn(await host.read(active.path)).length;
            const heads = active.headings.length ? `\nHeadings:\n${active.headings.join('\n')}` : '\nNo headings.';
            return text(`${active.path} (${count} chart${count === 1 ? '' : 's'})${heads}`);
        },
    },
];

export function toolList(): Array<Pick<ToolDef, 'name' | 'title' | 'description' | 'inputSchema' | 'annotations'>> {
    return TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, ...(annotations ? { annotations } : {}) }));
}

/** Run a tool. Mistakes in the arguments come back as a result with isError, so the AI can fix them. */
export async function callTool(name: string, args: unknown, host: ChartHost): Promise<ToolResult> {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) return text(`Unknown tool "${name}". Tools: ${TOOLS.map((t) => t.name).join(', ')}`, true);
    try {
        // English up to the tool's first await; the tools wrap what they compute after one.
        const given = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
        return await inEnglish(() => tool.run(given, host));
    } catch (e) {
        if (e instanceof ToolError || e instanceof LayoutError) return text(e.message, true);
        return text(`The tool failed: ${e instanceof Error ? e.message : String(e)}`, true);
    }
}

// ------------------------------------------------------------- JSON-RPC

interface RpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
}

type RpcResponse = { jsonrpc: '2.0'; id: string | number | null; result: unknown } | { jsonrpc: '2.0'; id: string | number | null; error: { code: number; message: string } };

const rpcError = (id: RpcRequest['id'], code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * Answer one MCP message (or a batch). Returns null when nothing is owed:
 * for notifications and responses, which the HTTP side answers with 202.
 */
export async function handleMcp(message: unknown, host: ChartHost): Promise<RpcResponse | RpcResponse[] | null> {
    // MCP 2025-06-18 has no batches; one message per request also keeps one chart computing at a time.
    if (Array.isArray(message)) return rpcError(null, -32600, 'Batches are not supported: send one JSON-RPC message per request.');
    if (!message || typeof message !== 'object') return rpcError(null, -32600, 'Invalid request');
    const msg = message as RpcRequest;
    try {
        return await inEnglish(() => handleOne(msg, host));
    } catch (e) {
        return msg.id === undefined ? null : rpcError(msg.id, -32603, `Internal error: ${e instanceof Error ? e.message : String(e)}`);
    }
}

async function handleOne(msg: RpcRequest, host: ChartHost): Promise<RpcResponse | null> {
    if (typeof msg.method !== 'string') {
        // A response from the client has a result or an error; anything else is not a message.
        const reply = msg as { result?: unknown; error?: unknown };
        return 'result' in reply || 'error' in reply ? null : rpcError(msg.id ?? null, -32600, 'Invalid request: no method');
    }
    const isNotification = msg.id === undefined;
    const ok = (result: unknown): RpcResponse | null => (isNotification ? null : { jsonrpc: '2.0', id: msg.id ?? null, result });
    const params: Record<string, unknown> = msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params) ? msg.params : {};
    switch (msg.method) {
        case 'initialize': {
            const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
            return ok({
                protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
                capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false } },
                serverInfo: { name: SERVER_NAME, title: 'Easy Graphs Charts and TikZ', version: host.version },
                instructions: INSTRUCTIONS,
            });
        }
        case 'ping':
            return ok({});
        case 'tools/list':
            return ok({ tools: toolList() });
        case 'tools/call': {
            const name = typeof params.name === 'string' ? params.name : '';
            return ok(await callTool(name, params.arguments, host));
        }
        case 'resources/list':
            return ok({ resources: [{ uri: 'easy-tikz://guide', name: 'guide', title: 'Easy Graphs Charts and TikZ guide for AI assistants', mimeType: 'text/markdown' }] });
        case 'resources/read':
            if (params.uri !== 'easy-tikz://guide') return isNotification ? null : rpcError(msg.id, -32002, `Unknown resource ${typeof params.uri === 'string' ? params.uri : ''}`);
            return ok({ contents: [{ uri: 'easy-tikz://guide', mimeType: 'text/markdown', text: GUIDE }] });
        case 'resources/templates/list':
            return ok({ resourceTemplates: [] });
        case 'prompts/list':
            return ok({
                prompts: [
                    {
                        name: 'make_chart',
                        title: 'Make an Easy Graphs Charts and TikZ chart',
                        description: 'Describe a chart; the AI builds it with the Easy Graphs Charts and TikZ tools and puts it into the open note.',
                        arguments: [{ name: 'description', description: 'What to draw', required: true }],
                    },
                ],
            });
        case 'prompts/get': {
            if (params.name !== 'make_chart') return isNotification ? null : rpcError(msg.id, -32602, `Unknown prompt ${typeof params.name === 'string' ? params.name : ''}`);
            const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>;
            const description = typeof args.description === 'string' ? args.description : '';
            return ok({
                messages: [
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: `Make this chart with the Easy Graphs Charts and TikZ tools and put it into the note open in Obsidian: ${description}\n\nRead get_guide first if you have not, start from get_example, run check_chart until it is clean, look at render_chart, then add_chart.`,
                        },
                    },
                ],
            });
        }
        default:
            if (msg.method.startsWith('notifications/')) return null;
            return isNotification ? null : rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
    }
}
