/*
 * Columns in Live Preview (6.3). CodeMirror stacks its lines and block
 * widgets and keeps a map of their heights for clicks, the cursor and
 * scrolling, so a CSS float across lines would break it. The chart moves
 * out of its block's widget (which then takes no height, and which Obsidian
 * clips) into a layer of this plugin in the editor's scroller, at the side
 * of the note, its top level with the column's first line; the lines of the
 * column get a transparent side border through line decorations (Obsidian
 * sets the margins of the editor's lines), and a spacer widget after the
 * column's last line fills up to the chart's bottom when the text is
 * shorter. Where a long paragraph goes on under the chart, the lines that
 * start below the chart's foot have no border, and the one line that crosses
 * it has a float inside it, as high as the rest of the chart. Every line is a
 * real line where CodeMirror measures it, so a click on the text beside the
 * chart puts the cursor on the clicked line, and the chart's own events
 * never reach the editor.
 *
 * Which lines are in a column is the plan's choice (src/columns/plan.ts),
 * from the blocks' heights beside the chart: a view plugin reads them from
 * the height map once per update, in CodeMirror's measure phase. The height
 * of a line that was beside the chart once is kept by its text; another one
 * is estimated, and measured when it gets there. When the column has to
 * change, a state field takes the new columns (a transaction after the
 * measure, never during it). The spacer's height is set on its element at
 * once and CodeMirror measures it again in the same frame. Typing maps the
 * column through the change; the measure then decides about its blocks, and
 * an empty line the person just opened under the text stays beside the chart.
 */
import { EditorState, Extension, Range, RangeSet, StateEffect, StateField, Text } from '@codemirror/state';
import { BlockInfo, BlockType, Decoration, DecorationSet, EditorView, PluginValue, ViewPlugin, ViewUpdate, WidgetType } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { chartFences } from '../text/fences';
import { ColumnBoundary, EdgeSnaps } from './boundary';
import { blockTraits, boundsOf, dragPlan, Edge, linesFor, PlanBlock, planColumn, PlanInput, REACH_UP, Run, sameRun, Section, sectionAround, sharedBelow, SLACK_LINES, textEnds, writtenBounds } from './plan';
import { END_GAP, columnCharts, glide } from './reading';
import { blocksFrom, isColumnEnd, isColumnStart, NoteBlock } from './text';
import { COLUMN_GAP } from './size';

/** What the plugin tells the editor's column layout. */
export interface LiveColumnsHost {
    /** The setting Charts as columns is on. */
    enabled(): boolean;
    /** The fence languages of chart blocks. */
    tags(): ReadonlySet<string>;
}

/** One column: positions are mapped through every change of the document. */
interface LiveColumn {
    id: number;
    /** The start of the chart block's opening fence line, the end of its closing one. */
    open: number;
    close: number;
    /** The start of the column's first line, the end of its last one (the chart's block may be between them, or after both). */
    start: number;
    end: number;
    /** The text goes on under the chart: the last line beside it (its start), and how far its float reaches down in it (null: all of it is beside). */
    flow: { at: number; h: number | null } | null;
    /** With text above and below the chart's block: the empty line after the block (its start), which takes no height, or null. */
    gap: number | null;
    side: 'left' | 'right';
    /** Chart width plus the gap: the side margin of the column's lines (px). */
    margin: number;
}

const setColumns = StateEffect.define<LiveColumn[]>();

/** The note's lines and blocks, once per version of the document (and set of chart languages). */
const notes = new WeakMap<Text, { key: string; lines: string[]; blocks: NoteBlock[] }>();

function noteOf(doc: Text, tags: ReadonlySet<string>): { lines: string[]; blocks: NoteBlock[] } {
    const key = Array.from(tags).join(' ');
    let note = notes.get(doc);
    if (note?.key !== key) {
        const lines = doc.toString().split('\n');
        note = { key, lines, blocks: blocksFrom(lines, 0, tags) };
        notes.set(doc, note);
    }
    return note;
}

/** Heights of lines beside a chart by width and text, as measured there (px). */
const narrowHeights = new Map<string, number>();
const MAX_HEIGHTS = 4000;

/** Heights of the spacers by column id, set on their elements by the measure (px). */
const spacerHeights = new Map<number, number>();
const spacerEls = new Map<number, Set<HTMLElement>>();
let nextId = 1;

class Spacer extends WidgetType {
    constructor(readonly id: number) {
        super();
    }

    eq(other: Spacer): boolean {
        return other.id === this.id;
    }

    toDOM(): HTMLElement {
        const el = createDiv({ cls: 'etz-col-spacer' });
        el.setCssProps({ '--etz-col-spacer': `${spacerHeights.get(this.id) ?? 0}px` });
        let set = spacerEls.get(this.id);
        if (!set) spacerEls.set(this.id, (set = new Set()));
        set.add(el);
        return el;
    }

    destroy(dom: HTMLElement) {
        spacerEls.get(this.id)?.delete(dom);
    }

    get estimatedHeight(): number {
        return spacerHeights.get(this.id) ?? 0;
    }

    ignoreEvent(): boolean {
        return false;
    }
}

/** Every line of a column is inside the document, and its block is too. */
const within = (c: LiveColumn, length: number) => c.start <= c.end && c.open <= c.close && Math.max(c.end, c.close) <= length;

function decorate(state: EditorState, columns: readonly LiveColumn[]): DecorationSet {
    const doc = state.doc;
    const out: Range<Decoration>[] = [];
    const quiet = (n: number, is: (line: string) => boolean) => {
        if (n >= 1 && n <= doc.lines && is(doc.line(n).text)) out.push(Decoration.line({ class: 'etz-col-end-line' }).range(doc.line(n).from));
    };
    for (const c of columns) {
        if (!within(c, doc.length)) continue;
        const first = doc.lineAt(c.start).number;
        const last = doc.lineAt(c.end).number;
        for (let n = first; n <= last; n++) {
            const line = doc.line(n);
            if (line.from >= c.open && line.from <= c.close) continue;
            if (c.flow && line.from > c.flow.at) break;
            if (line.from === c.gap && !line.length) continue;
            const crosses = c.flow && line.from === c.flow.at && c.flow.h !== null;
            out.push(
                (crosses
                    ? Decoration.line({ class: `etz-col-line-flow etz-col-line-flow-${c.side}`, attributes: { style: `--etz-col-side: ${c.margin}px; --etz-col-float: ${c.flow?.h ?? 0}px` } })
                    : Decoration.line({ class: `etz-col-line etz-col-line-${c.side}`, attributes: { style: `--etz-col-side: ${c.margin}px` } })
                ).range(line.from)
            );
        }
        if (!c.flow) out.push(Decoration.widget({ widget: new Spacer(c.id), block: true, side: 1 }).range(doc.line(last).to));
        if (c.gap !== null && c.gap <= doc.length && !doc.lineAt(c.gap).length) out.push(Decoration.line({ class: 'etz-col-gap-line' }).range(doc.lineAt(c.gap).from));
        // The lines of the bounds the person chose: quiet, right above and below the column (or the chart's block, when it comes first).
        const top = Math.min(first, doc.lineAt(c.open).number);
        for (const n of [top - 1, top - 2]) quiet(n, isColumnStart);
        for (const n of [last + 1, last + 2]) quiet(n, isColumnEnd);
    }
    return RangeSet.of(out, true);
}

interface FieldValue {
    columns: LiveColumn[];
    decorations: DecorationSet;
}

const columnsField = StateField.define<FieldValue>({
    create: () => ({ columns: [], decorations: Decoration.none }),
    update(value, tr) {
        let columns = value.columns;
        let changed = false;
        for (const e of tr.effects) {
            if (e.is(setColumns)) {
                columns = e.value;
                changed = true;
            }
        }
        if (tr.docChanged && !changed) {
            const doc = tr.newDoc;
            // Text typed at a bound is in the column's line there; a line opened after the last one is the measure's to judge.
            columns = columns.map((c) => ({
                ...c,
                open: tr.changes.mapPos(c.open, 1),
                close: tr.changes.mapPos(c.close, 1),
                start: doc.lineAt(tr.changes.mapPos(c.start, 1)).from,
                end: doc.lineAt(tr.changes.mapPos(c.end, -1)).to,
                flow: c.flow && { ...c.flow, at: doc.lineAt(tr.changes.mapPos(c.flow.at, 1)).from },
                gap: c.gap === null ? null : doc.lineAt(tr.changes.mapPos(c.gap, 1)).from,
            }));
            changed = true;
        }
        // Off when the editor leaves Live Preview (Source mode shows the blocks as lines).
        if (!tr.state.field(editorLivePreviewField, false) && columns.length) {
            columns = [];
            changed = true;
        }
        return changed ? { columns, decorations: decorate(tr.state, columns) } : value;
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
});

/** A chart drawn in the editor that may be a column, with its block's fence (1-based lines). */
interface DrawnChart {
    el: HTMLElement;
    wrapper: HTMLElement;
    first: number;
    last: number;
    side: 'left' | 'right';
}

/** The text around a chart, measured for the plan. */
interface Around {
    section: Section;
    input: PlanInput;
    /** The column as it is now. */
    now: Run | null;
    was: LiveColumn | null;
    /** The chart is in the layer already: its block takes no height. */
    hosted: boolean;
    margin: number;
    /** Where a block starts and ends on screen (client px), without the spacer. */
    top(b: NoteBlock): number;
    bottom(b: NoteBlock): number;
    /** The lines (or widgets) of a block with their heights beside the chart. */
    rows(b: NoteBlock): Row[];
}

/** A line of text or a block widget (a formula, a table: several lines) of the note. */
interface Row {
    from: number;
    to: number;
    /** Its height beside the chart (px). */
    narrow: number;
    /** A line of a list, or a widget: no float goes into it. */
    solid: boolean;
}

/** The block is a widget in place of its text (a formula, a table, an embed), not a line. */
function replaced(type: BlockInfo['type']): boolean {
    return typeof type === 'number' ? type === BlockType.WidgetRange : type.some((part) => part.type === BlockType.WidgetRange);
}

/** What the measure found for one chart. */
interface Measured {
    column: LiveColumn | null;
    el: HTMLElement;
    wrapper: HTMLElement;
    /** Where the column is in the layer (px): the note's left edge, the column's first line. */
    left: number;
    top: number;
    /** From the block's own place to the column's top (px). */
    lift: number;
    /** How many blocks above the chart the column reaches up to. */
    up: number;
    chartW: number;
    chartH: number;
    textEnd: number;
    width: number;
    ends: number[];
    /** The bounds the note's lines give the column. */
    explicit: boolean;
    start: 'set' | 'auto' | 'none';
}

/** A drag of a bound (or arrow keys): the column's blocks, for the chart whose block closes at `close`. */
interface Chosen {
    close: number;
    run: Run;
}

/** A drag or arrow keys move a bound: the columns at its places, and the column before. */
interface Gesture {
    el: HTMLElement;
    edge: Edge;
    runs: Run[];
    at: number;
    was: Run;
    around: Around;
}

function sameColumn(a: LiveColumn | undefined, b: LiveColumn): boolean {
    const flow = !a?.flow || !b.flow ? !a?.flow === !b.flow : a.flow.at === b.flow.at && (a.flow.h === null) === (b.flow.h === null) && Math.abs((a.flow.h ?? 0) - (b.flow.h ?? 0)) < 1;
    return !!a && flow && a.id === b.id && a.open === b.open && a.close === b.close && a.start === b.start && a.end === b.end && a.gap === b.gap && a.side === b.side && Math.abs(a.margin - b.margin) < 1;
}

class ColumnsView implements PluginValue {
    private readonly sizes: ResizeObserver;
    private readonly watched = new Set<HTMLElement>();
    private readonly boundaries = new Map<HTMLElement, ColumnBoundary>();
    /** The layer the column charts are drawn in, and the place of each chart in it (by its block element). */
    private readonly layer: HTMLElement;
    private readonly slots = new Map<HTMLElement, HTMLElement>();
    /** Where each chart's column starts: how many blocks above its own, and its top in the layer (px). */
    private readonly starts = new Map<HTMLElement, { up: number; top: number }>();
    private chosen: Chosen | null = null;
    private gesture: Gesture | null = null;
    private dispatching = false;
    private pointerY: number | null = null;
    private hoverRaf: number | null = null;
    private stepTimer: number | null = null;
    private readonly onEvent = () => this.request();
    /** The key of the measure that puts the column classes on the block widgets. */
    private readonly widgetsKey = {};
    /** Destroyed: measures requested before still run, and must do nothing. */
    private dead = false;

    constructor(
        private readonly view: EditorView,
        private readonly host: LiveColumnsHost
    ) {
        const win = view.dom.ownerDocument.defaultView ?? window;
        this.sizes = new win.ResizeObserver(() => this.request());
        this.layer = view.scrollDOM.createDiv({ cls: 'etz-col-overlay' });
        view.dom.addEventListener('etz-columns', this.onEvent);
        view.scrollDOM.addEventListener('mousemove', this.onMove);
        view.scrollDOM.addEventListener('mouseleave', this.onLeave);
        view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
        this.request();
    }

    update(u: ViewUpdate) {
        if (u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged || u.heightChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(setColumns)))) this.request();
        // Any update may draw a block widget anew (a selection, the focus, a widget Obsidian replaces): its classes
        // follow the columns of the state, after CodeMirror has drawn (plugins update before the DOM does).
        this.view.requestMeasure({
            key: this.widgetsKey,
            read: () => null,
            // The editor may have dropped this extension meanwhile (the plugin turned off or loaded again).
            write: () => {
                if (!this.dead) this.narrowWidgets(this.view.state.field(columnsField, false)?.columns ?? []);
            },
        });
    }

    destroy() {
        this.dead = true;
        this.sizes.disconnect();
        this.view.dom.removeEventListener('etz-columns', this.onEvent);
        this.view.scrollDOM.removeEventListener('mousemove', this.onMove);
        this.view.scrollDOM.removeEventListener('mouseleave', this.onLeave);
        this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
        if (this.hoverRaf !== null) window.cancelAnimationFrame(this.hoverRaf);
        if (this.stepTimer !== null) window.clearTimeout(this.stepTimer);
        for (const b of this.boundaries.values()) b.el.remove();
        // The charts go back into their blocks, and the block widgets of the note lose their column classes.
        for (const [el, slot] of this.slots) this.release(el, slot);
        this.narrowWidgets([]);
        this.layer.remove();
    }

    /** A chart that is no column (any more): back into its block's element, in the flow. */
    private release(el: HTMLElement, slot: HTMLElement) {
        const wrapper = slot.querySelector(':scope > .etz-inline');
        if (wrapper) el.appendChild(wrapper);
        // A block that left the page may come back with the same element: its chart is in it then, still without height.
        if (el.isConnected) this.flat(el);
        this.boundaries.get(el)?.el.remove();
        this.boundaries.delete(el);
        slot.remove();
        this.slots.delete(el);
        this.starts.delete(el);
        if (el.isConnected) columnCharts.get(el)?.laid(null);
    }

    /** The chart's block takes its height again. */
    private flat(el: HTMLElement) {
        el.removeClass('etz-col-host', 'etz-col-host-left', 'etz-col-host-right');
        el.setCssProps({ '--etz-col-top': '' });
    }

    request() {
        this.view.requestMeasure({
            key: this,
            read: (v) => (this.dead || !v.state.field(columnsField, false) ? null : { measured: this.read(v), kept: this.kept(v) }),
            write: (m, v) => {
                if (m && !this.dead) this.write(m.measured, m.kept, v);
            },
        });
    }

    /**
     * Columns whose chart CodeMirror does not draw now (its block is out of the editor's viewport) stay as they
     * are: their lines keep their room, so scrolling never changes the height of what is above the screen. So does
     * one whose block is back on the page while Obsidian still draws the chart in it.
     */
    private kept(view: EditorView): LiveColumn[] {
        if (!this.host.enabled() || !view.state.field(editorLivePreviewField, false)) return [];
        const { from, to } = view.viewport;
        const doc = view.state.doc;
        const at = (el: HTMLElement) => {
            try {
                return view.posAtDOM(el);
            } catch {
                return -1;
            }
        };
        const drawn = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.etz-chart-block'), at);
        return view.state.field(columnsField).columns.filter((c) => {
            if (c.close > doc.length || c.end > doc.length) return false;
            const line = doc.lineAt(c.close);
            if (!/^\s*(`{3,}|~{3,})\s*$/.test(line.text)) return false;
            if (c.close < from || c.close > to + 1) return true;
            return replaced(view.lineBlockAt(c.open).type) && !drawn.some((pos) => pos >= c.open && pos <= c.close);
        });
    }

    /** The charts drawn in the editor that may be columns, each with its block's fence, from the top down. */
    private charts(view: EditorView): DrawnChart[] {
        if (!this.host.enabled() || !view.state.field(editorLivePreviewField, false)) return [];
        const blocks = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.etz-chart-block')).filter((el) => columnCharts.get(el)?.wrapper().hasClass('etz-col-fit'));
        if (!blocks.length) return [];
        const doc = view.state.doc;
        const fences = chartFences(doc.lines, (n) => doc.line(n).text, this.host.tags());
        const out: DrawnChart[] = [];
        for (const el of blocks) {
            const wrapper = columnCharts.get(el)?.wrapper();
            // Only a block of the note itself (not in a callout or a quote): its widget sits right in the content.
            if (!wrapper || el.closest('.cm-embed-block')?.parentElement !== view.contentDOM) continue;
            let pos: number;
            try {
                pos = view.posAtDOM(el);
            } catch {
                continue;
            }
            const line = doc.lineAt(pos).number;
            const fence = fences.find((f) => f.first <= line && line <= f.last);
            if (!fence || !fence.closed) continue;
            const side = wrapper.hasClass('align-left') ? 'left' : wrapper.hasClass('align-right') ? 'right' : null;
            if (side) out.push({ el, wrapper, first: fence.first, last: fence.last, side });
        }
        return out.sort((a, b) => a.first - b.first);
    }

    /**
     * The text around a chart, measured: how high each block is beside the chart, as far as the column may reach
     * (all of them for a drag), without the lines up to `used`, which a column above holds.
     */
    private around(view: EditorView, chart: DrawnChart, used: number, all = false): Around {
        const doc = view.state.doc;
        const { lines, blocks } = noteOf(doc, this.host.tags());
        const section = sectionAround(lines, chart.first - 1, chart.last - 1, this.host.tags(), used, blocks);
        const columns = view.state.field(columnsField).columns.filter((c) => within(c, doc.length));
        const was = columns.find((c) => c.close === doc.line(chart.last).to) ?? null;
        const hosted = !!was && chart.wrapper.parentElement === this.slots.get(chart.el);
        const full = chart.wrapper.offsetHeight;
        const margin = chart.wrapper.offsetWidth + COLUMN_GAP;
        const width = chart.el.getBoundingClientRect().width;
        const text = Math.max(1, width - margin);
        const ratio = width / text;
        const line = view.defaultLineHeight;
        // The spacers sit in the last line's block (CodeMirror counts block widgets of a line in its block): without them.
        const spacer = (from: number, to: number) => columns.reduce((h, c) => h + (!c.flow && c.end >= from && c.end <= to ? spacerHeights.get(c.id) ?? 0 : 0), 0);
        const beside = (c: LiveColumn, from: number) => from >= c.start && from <= c.end && !(from >= c.open && from <= c.close) && !(c.flow && from > c.flow.at);
        const rows = (b: NoteBlock): Row[] => {
            const out: Row[] = [];
            for (let n = b.start + 1; n <= b.end + 1; ) {
                const at = view.lineBlockAt(doc.line(n).from);
                const raw = Math.max(0, at.height - spacer(at.from, at.to));
                const past = Math.max(n + 1, doc.lineAt(Math.min(doc.length, at.to)).number + 1);
                const source = doc.sliceString(at.from, at.to);
                const widget = past > n + 1 || replaced(at.type);
                const key = `${Math.round(text)} ${line.toFixed(1)} ${source}`;
                const here = columns.find((c) => beside(c, at.from));
                const floats = !!here?.flow && here.flow.at === at.from && here.flow.h !== null;
                let narrow: number;
                if (here && !floats && Math.abs(here.margin - margin) < 1) {
                    narrow = raw;
                    if (narrowHeights.size >= MAX_HEIGHTS) narrowHeights.clear();
                    narrowHeights.set(key, raw);
                } else {
                    const kept = narrowHeights.get(key);
                    if (kept !== undefined) narrow = kept;
                    else if (widget) narrow = raw;
                    else if (here) {
                        // Narrowed for another width, or partly beside the chart: by the share of its lines there.
                        const part = floats ? Math.min(raw, here.flow?.h ?? 0) : raw;
                        narrow = Math.ceil((part * Math.max(0.1, (width - here.margin) / text) + (raw - part) * ratio) / line - 0.2) * line;
                    } else if (raw < 1.6 * line) narrow = raw * Math.max(1, Math.ceil((source.length * view.defaultCharacterWidth) / text));
                    else narrow = Math.ceil((raw / line) * ratio - 0.2) * line;
                }
                out.push({ from: at.from, to: at.to, narrow, solid: widget || /^\s*(?:[-*+]|\d+[.)])\s/.test(source) });
                n = past;
            }
            return out;
        };
        const top = (b: NoteBlock) => view.lineBlockAt(doc.line(b.start + 1).from).top + view.documentTop;
        const bottom = (b: NoteBlock) => {
            const at = view.lineBlockAt(doc.line(b.end + 1).from);
            return at.bottom + view.documentTop - spacer(at.from, at.to);
        };
        const measured = (list: readonly NoteBlock[], limit: number, least: number): PlanBlock[] => {
            const out: PlanBlock[] = [];
            let sum = 0;
            for (const [i, b] of list.entries()) {
                if (!all && i >= least && sum >= limit) break;
                // The blank lines after it (those on both sides of the chart's block are one space here).
                let blanks = 0;
                while (b.end + 1 + blanks < lines.length && !lines[b.end + 1 + blanks].trim()) blanks++;
                const height = rows(b).reduce((h, r) => h + r.narrow, 0);
                const raw = bottom(b) - top(b);
                const wide = columns.some((c) => beside(c, doc.line(b.start + 1).from)) ? Math.max(line, Math.round(raw / line / ratio) * line) : raw;
                out.push({ height, space: Math.max(blanks ? line : 0, blanks * line), wide, ...blockTraits(lines, b) });
                sum += height + blanks * line;
            }
            return out;
        };
        const input: PlanInput = {
            above: measured(section.above, REACH_UP * full, section.start ?? 0),
            below: measured(section.below, full, section.end ?? 0),
            chart: Math.min(full, columnCharts.get(chart.el)?.height() ?? full),
            full,
            line,
            shared: sharedBelow(section, lines, this.host.tags(), blocks),
        };
        let now: Run | null = null;
        if (was) {
            const inn = (b: NoteBlock) => doc.line(b.start + 1).from >= was.start && doc.line(b.start + 1).from <= was.end;
            const above = section.above.filter(inn).length;
            const below = section.below.filter(inn).length;
            if (above + below) now = { above, below, skip: above ? section.above.findIndex(inn) : 0 };
        }
        return { section, input, now, was, hosted, margin, top, bottom, rows };
    }

    private read(view: EditorView): Measured[] {
        const doc = view.state.doc;
        const out: Measured[] = [];
        const base = this.layer.getBoundingClientRect();
        const charts = this.charts(view);
        const kept = this.kept(view);
        for (const chart of charts) {
            if (!this.watched.has(chart.wrapper)) {
                this.watched.add(chart.wrapper);
                this.sizes.observe(chart.wrapper);
            }
            const open = doc.line(chart.first).from;
            const close = doc.line(chart.last).to;
            // The text columns above this one hold: those measured before it, and those off the screen.
            const taken = [...out.map((m) => m.column), ...kept].filter((c): c is LiveColumn => !!c && c.close < open);
            const used = taken.reduce((n, c) => Math.max(n, doc.lineAt(c.end).number - 1), -1);
            const a = this.around(view, chart, used);
            const { section, input, was } = a;
            const box = chart.el.getBoundingClientRect();
            const explicit = section.end !== null;
            const start = section.start !== null ? 'set' : section.above.length ? 'auto' : 'none';
            const place = { el: chart.el, wrapper: chart.wrapper, left: box.left - base.left, chartW: chart.wrapper.offsetWidth, chartH: chart.wrapper.offsetHeight, width: box.width, explicit, start } as const;
            const pick = this.chosen && this.chosen.close === close ? this.chosen.run : columnCharts.get(chart.el)?.busy() ? a.now : null;
            const plan = planColumn({ ...input, now: a.now, fixed: pick ? { above: pick.above + pick.skip, below: pick.below, skip: pick.skip } : writtenBounds(section) });
            if (!plan) {
                out.push({ column: null, ...place, top: 0, lift: 0, up: 0, textEnd: 0, ends: [] });
                continue;
            }
            const first = plan.above ? section.above[plan.above + plan.skip - 1] : section.below[0];
            const last = plan.below ? section.below[plan.below - 1] : section.above[plan.skip];
            const from = doc.line(first.start + 1).from;
            let end = doc.line(last.end + 1).to;
            const same = !!was && (a.hosted || box.height < 1) && was.start === from && sameRun(a.now, plan);
            // A chart still in the flow: the text after its block moves up by the block's height.
            const top = a.top(first) - (a.hosted || plan.above ? 0 : box.height);
            let textEnd = same && !plan.flows && !was.flow ? a.bottom(last) - top : plan.textEnd;
            const flow = plan.flows ? this.flowAt(a, last, same ? a.top(last) - top : plan.textEnd - a.rows(last).reduce((h, r) => h + r.narrow, 0), place.chartH) : null;
            if (flow) textEnd = place.chartH;
            else {
                // The empty lines down to the cursor, opened under the text to go on writing: beside the chart while there is room.
                const head = doc.lineAt(view.state.selection.main.head);
                let blank = head.number - (last.end + 1);
                for (let n = last.end + 2; n <= head.number && blank > 0; n++) if (doc.line(n).text.trim()) blank = 0;
                if (blank > 0 && view.hasFocus && textEnd + (blank + 1) * input.line <= place.chartH) {
                    end = head.to;
                    textEnd += blank * input.line;
                }
            }
            // Two empty lines between the text above and below the chart's block: one is enough, unless the cursor is on it.
            const before = chart.first === 1 || !doc.line(chart.first - 1).text.trim();
            const after = plan.below && before && chart.last < doc.lines ? doc.line(chart.last + 1) : null;
            const { ranges } = view.state.selection;
            const gap = after && !after.length && !ranges.some((r) => r.from <= after.to && r.to >= after.from) ? after.from : null;
            const column: LiveColumn = { id: was?.id ?? nextId++, open, close, start: from, end, side: chart.side, margin: a.margin, flow, gap };
            out.push({ column, ...place, top: top - base.top, lift: top - box.top, up: plan.above + plan.skip, textEnd, ends: textEnds(plan, input) });
        }
        return out;
    }

    /**
     * Where the column's last block goes on under the chart: the lines before are beside it, the ones after are not.
     * `y` is the block's top from the column's, `foot` the chart's bottom.
     */
    private flowAt(a: Around, last: NoteBlock, y: number, foot: number): LiveColumn['flow'] {
        let beside: number | null = null;
        for (const row of a.rows(last)) {
            if (y >= foot - 4) return beside === null ? null : { at: beside, h: null };
            if (!row.solid && y + row.narrow > foot + SLACK_LINES * a.input.line) return { at: row.from, h: Math.round(foot - y + 4) };
            beside = row.from;
            y += row.narrow;
        }
        return null;
    }

    private write(measured: Measured[], kept: LiveColumn[], view: EditorView) {
        const current = [...view.state.field(columnsField).columns].sort((a, b) => a.close - b.close);
        const drawn = new Set(measured.map((m) => m.column?.close));
        const next = [...measured.map((m) => m.column).filter((c): c is LiveColumn => !!c), ...kept.filter((c) => !drawn.has(c.close))].sort((a, b) => a.close - b.close);
        const same = next.length === current.length && next.every((c, i) => sameColumn(current[i], c));
        // A column chart sits in the layer, where its block is; its block element then takes no height.
        const columns = new Set<HTMLElement>();
        for (const m of measured) {
            if (!m.column) continue;
            columns.add(m.el);
            let slot = this.slots.get(m.el);
            if (!slot) {
                slot = this.layer.createDiv({ cls: ['etz-col-slot', 'etz-col-host'] });
                this.slots.set(m.el, slot);
            }
            slot.removeClass(m.column.side === 'left' ? 'etz-col-host-right' : 'etz-col-host-left');
            slot.addClass(`etz-col-host-${m.column.side}`);
            slot.setCssProps({ '--etz-slot-left': `${m.left}px`, '--etz-slot-top': `${m.top}px`, '--etz-slot-width': `${m.width}px` });
            if (m.wrapper.parentElement !== slot) slot.prepend(m.wrapper);
            m.el.addClass('etz-col-host', `etz-col-host-${m.column.side}`);
            // The column starts at another block now: the chart glides there.
            const at = this.starts.get(m.el);
            if (at && at.up !== m.up && !columnCharts.get(m.el)?.busy()) glide(m.wrapper, m.top - at.top);
            this.starts.set(m.el, { up: m.up, top: m.top });
            columnCharts.get(m.el)?.laid({ side: m.column.side, top: Math.round(m.lift), ends: m.ends });
        }
        // Charts that are no columns now, or whose block left the editor.
        for (const [el, slot] of Array.from(this.slots)) if (!columns.has(el)) this.release(el, slot);
        for (const el of Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.etz-chart-block.etz-col-host'))) if (!columns.has(el)) this.flat(el);
        // The columns the lines get in this frame (the dispatch below): the block widgets in the same frame.
        this.narrowWidgets(next);
        for (const el of Array.from(this.watched)) {
            if (!el.isConnected) {
                this.sizes.unobserve(el);
                this.watched.delete(el);
            }
        }
        // Spacers: on their elements at once; CodeMirror measures them again in this frame.
        let spacers = false;
        for (const m of measured) {
            if (!m.column) continue;
            const h = m.column.flow ? 0 : Math.max(0, Math.round(m.chartH - m.textEnd));
            if (spacerHeights.get(m.column.id) !== h) {
                spacerHeights.set(m.column.id, h);
                for (const el of spacerEls.get(m.column.id) ?? []) el.setCssProps({ '--etz-col-spacer': `${h}px` });
                spacers = true;
            }
            this.boundary(m).place({ side: m.column.side, width: m.width, chartW: m.chartW, textEnd: m.textEnd + END_GAP, bottom: Math.max(m.chartH, m.textEnd + END_GAP), explicit: m.explicit, start: m.start });
        }
        for (const m of measured) if (!m.column) this.boundaries.get(m.el)?.place(null);
        if (spacers) view.requestMeasure();
        if (!same && !this.dispatching) {
            this.dispatching = true;
            // Never during the measure: right after it, before the frame is painted.
            queueMicrotask(() => {
                this.dispatching = false;
                if (!view.dom.isConnected) return;
                view.dispatch({ effects: setColumns.of(next) });
            });
        }
    }

    /**
     * Block widgets in a column (a $$ formula, a table, a callout, an embed) take no line decorations: they get the
     * side border as classes on their element (CodeMirror leaves a widget's element to its widget), from the same
     * columns as the lines, so a widget is in a column exactly when the lines around it are. Run after every
     * update: CodeMirror may draw a widget anew (scrolling it back, the cursor leaving it) without a new measure.
     */
    private narrowWidgets(columns: readonly LiveColumn[]) {
        const view = this.view;
        const length = view.state.doc.length;
        const ranges = columns.filter((c) => within(c, length));
        for (const child of Array.from(view.contentDOM.children)) {
            if (!child.instanceOf(HTMLElement) || child.hasClass('cm-line') || child.hasClass('etz-col-spacer')) continue;
            let pos = -1;
            if (ranges.length) {
                try {
                    pos = view.posAtDOM(child);
                } catch {
                    pos = -1;
                }
            }
            const c = pos < 0 ? undefined : ranges.find((r) => pos >= r.start && pos <= r.end && !(pos >= r.open && pos <= r.close) && !(r.flow && pos > r.flow.at));
            if (!c && !child.hasClass('etz-col-block')) continue;
            child.toggleClass('etz-col-block', !!c);
            child.toggleClass('etz-col-block-left', c?.side === 'left');
            child.toggleClass('etz-col-block-right', c?.side === 'right');
            child.setCssProps({ '--etz-col-side': c ? `${c.margin}px` : '' });
        }
    }

    private boundary(m: Measured): ColumnBoundary {
        const el = m.el;
        const slot = this.slots.get(el) ?? el;
        let b = this.boundaries.get(el);
        if (b && b.el.parentElement === slot) return b;
        b?.el.remove();
        b = new ColumnBoundary(slot, {
            snaps: (edge) => this.snaps(el, edge),
            dragTo: (_edge, i) => this.choose(el, i),
            drop: (_edge, i) => this.drop(el, i),
            cancel: () => {
                this.chosen = null;
                this.gesture = null;
                this.request();
            },
            step: (edge, delta) => this.step(el, edge, delta),
            automatic: (edge) => this.automatic(el, edge),
            close: () => columnCharts.get(el)?.close(),
        });
        this.boundaries.set(el, b);
        return b;
    }

    /** The text around the chart that `el` draws, all of its section (for a drag), and the chart's fence. */
    private look(el: HTMLElement): { chart: DrawnChart; around: Around } | null {
        const view = this.view;
        const chart = this.charts(view).find((c) => c.el === el);
        if (!chart) return null;
        const doc = view.state.doc;
        const open = doc.line(chart.first).from;
        const used = view.state.field(columnsField).columns.reduce((n, c) => (within(c, doc.length) && c.close < open ? Math.max(n, doc.lineAt(c.end).number - 1) : n), -1);
        return { chart, around: this.around(view, chart, used, true) };
    }

    /**
     * A drag of a bound starts (or the first of its arrow keys): the places it can go to, from the blocks' heights
     * (src/columns/plan.ts), and the column as it was, for the drop.
     */
    private snaps(el: HTMLElement, edge: Edge): EdgeSnaps | null {
        const look = this.look(el);
        if (!look?.around.now) return null;
        const { around } = look;
        const was = look.around.now;
        const places = dragPlan(edge, was, around.input, around.section);
        if (places.now < 0) return null;
        this.gesture = { el, edge, runs: places.runs, at: places.now, was, around };
        if (edge === 'end') return { at: places.at.map((y) => y + END_GAP), now: places.now, auto: places.auto };
        const top = around.section.above[around.section.above.length - 1];
        return { at: places.at, now: places.now, auto: places.auto, origin: () => (top ? around.top(top) : el.getBoundingClientRect().top) };
    }

    /** The bound goes to place `i` of the drag: the layout follows in the next measure. */
    private choose(el: HTMLElement, i: number) {
        const g = this.gesture;
        const close = this.closeOf(el);
        if (!g || g.el !== el || close === null) return;
        g.at = i;
        this.chosen = { close, run: g.runs[i] };
        this.request();
    }

    private closeOf(el: HTMLElement): number | null {
        const chart = this.charts(this.view).find((c) => c.el === el);
        return chart ? this.view.state.doc.line(chart.last).to : null;
    }

    /** A bound was let go at place `i`: the lines the column needs for it, in one write (none when it takes the place by itself). */
    private drop(el: HTMLElement, i: number) {
        const g = this.gesture;
        this.gesture = null;
        const look = this.look(el);
        const run = g?.el === el ? g.runs[i] : undefined;
        const section = look?.around.section;
        const need = g && run && section && !sameRun(run, g.was) ? linesFor(g.edge, run, g.around.input, section) : null;
        if (!look || !run || !section || !need || (!need.start && !need.end && !writtenBounds(section))) {
            this.chosen = null;
            this.request();
            return;
        }
        const { chart } = look;
        const close = this.view.state.doc.line(chart.last).to;
        this.chosen = { close, run };
        this.request();
        // The chart writes the lines into its block's note (one write); the note drawn again holds them.
        columnCharts.get(el)?.writeBounds(boundsOf(run, need, section, chart.first - 1, chart.last - 1));
        window.setTimeout(() => {
            if (this.chosen?.close === close) this.chosen = null;
            this.request();
        }, 1500);
    }

    /** Arrow keys on a grip or the handle: one place further or back; written once the keys pause. */
    private step(el: HTMLElement, edge: Edge, delta: number) {
        if ((this.gesture?.el !== el || this.gesture.edge !== edge) && !this.snaps(el, edge)) return;
        const g = this.gesture;
        if (!g) return;
        this.choose(el, Math.max(0, Math.min(g.runs.length - 1, g.at + delta)));
        if (this.stepTimer !== null) window.clearTimeout(this.stepTimer);
        this.stepTimer = window.setTimeout(() => {
            this.stepTimer = null;
            this.drop(el, g.at);
        }, 600);
    }

    /** The column chooses this bound by itself again: its line goes, the other bound's stays. */
    private automatic(el: HTMLElement, edge: Edge) {
        this.gesture = null;
        this.chosen = null;
        const look = this.look(el);
        const run = look?.around.now;
        if (!look || !run) return;
        const { section } = look.around;
        // An end above the chart needs its start line: without it both go.
        const keep = { start: edge !== 'start' && section.start !== null && !run.skip, end: edge !== 'end' && section.end !== null && !run.skip };
        columnCharts.get(el)?.writeBounds(boundsOf(run, keep, section, look.chart.first - 1, look.chart.last - 1));
    }

    private readonly onMove = (e: MouseEvent) => {
        this.pointerY = e.clientY;
        this.hoverSoon();
    };

    private readonly onLeave = () => {
        this.pointerY = null;
        this.hoverSoon();
    };

    private readonly onScroll = () => this.hoverSoon();

    private hoverSoon() {
        if (this.hoverRaf !== null) return;
        this.hoverRaf = window.requestAnimationFrame(() => {
            this.hoverRaf = null;
            const y = this.pointerY;
            for (const [el, b] of this.boundaries) {
                const span = el.isConnected && b.el.parentElement ? b.span(b.el.parentElement.getBoundingClientRect().top) : null;
                b.hover(y !== null && !!span && y >= span.top - 34 && y <= span.bottom + 24);
            }
        });
    }
}

/** The editor extension: the columns' state field and the plugin that measures them. */
export function liveColumns(host: LiveColumnsHost): Extension {
    return [columnsField, ViewPlugin.define((view) => new ColumnsView(view, host))];
}
