/*
 * Columns in Live Preview (6.3). CodeMirror stacks its lines and block
 * widgets and keeps a map of their heights for clicks, the cursor and
 * scrolling, so a CSS float would break it. Nothing floats here either: the
 * chart moves out of its block's widget (which then takes no height, and
 * which Obsidian clips) into a layer of this plugin in the editor's
 * scroller, placed where the widget is, at the side of the note; the lines
 * of the column get a transparent side border through line decorations
 * (Obsidian sets the margins of the editor's lines), and a spacer widget
 * after the column's last line fills up to the chart's bottom when the text
 * is shorter. Every line is a real line where CodeMirror measures it, so a
 * click on the text beside the chart puts the cursor on the clicked line,
 * and the chart's own events never reach the editor.
 *
 * Which lines are in a column is measured (src/columns/text.ts decides): a
 * view plugin reads the charts drawn in the editor, the blocks after each
 * one and their tops, once per update, in CodeMirror's measure phase; when
 * the column has to change, a state field takes the new columns (a
 * transaction after the measure, never during it). The spacer's height is
 * set on its element at once and CodeMirror measures it again in the same
 * frame. Typing maps the column through the change (a new line in the
 * column is in it at once); the measure then decides where it ends.
 */
import { EditorState, Extension, Range, RangeSet, StateEffect, StateField, Text } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, PluginValue, ViewPlugin, ViewUpdate, WidgetType } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { chartFences } from '../text/fences';
import { ColumnBoundary, EndSnaps } from './boundary';
import { END_GAP, columnCharts } from './reading';
import { autoCount, columnText, endAfterDrop, isColumnEnd, NoteBlock } from './text';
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
    /** The end of the chart block's closing fence line. */
    close: number;
    /** The end of the column's last line. */
    end: number;
    side: 'left' | 'right';
    /** Chart width plus the gap: the side margin of the column's lines (px). */
    margin: number;
}

const setColumns = StateEffect.define<LiveColumn[]>();

/** The note's lines, once per version of the document. */
const linesOf = new WeakMap<Text, string[]>();

function noteLines(doc: Text): string[] {
    let lines = linesOf.get(doc);
    if (!lines) linesOf.set(doc, (lines = doc.toString().split('\n')));
    return lines;
}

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

function decorate(state: EditorState, columns: readonly LiveColumn[]): DecorationSet {
    const doc = state.doc;
    const out: Range<Decoration>[] = [];
    for (const c of columns) {
        if (c.close > doc.length || c.end > doc.length || c.end <= c.close) continue;
        const first = doc.lineAt(c.close).number + 1;
        const last = doc.lineAt(c.end).number;
        for (let n = first; n <= last && n <= doc.lines; n++) {
            out.push(Decoration.line({ class: `etz-col-line etz-col-line-${c.side}`, attributes: { style: `--etz-col-side: ${c.margin}px` } }).range(doc.line(n).from));
        }
        out.push(Decoration.widget({ widget: new Spacer(c.id), block: true, side: 1 }).range(doc.line(last).to));
        // The end line the person dragged: a quiet line under the column.
        if (last + 1 <= doc.lines) {
            for (let n = last + 1; n <= Math.min(doc.lines, last + 2); n++) {
                if (isColumnEnd(doc.line(n).text)) out.push(Decoration.line({ class: 'etz-col-end-line' }).range(doc.line(n).from));
            }
        }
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
            columns = columns.map((c) => ({ ...c, close: tr.changes.mapPos(c.close, 1), end: tr.changes.mapPos(c.end, 1) }));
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

/** What the measure found for one chart. */
interface Measured {
    column: LiveColumn | null;
    el: HTMLElement;
    wrapper: HTMLElement;
    /** Where the block element is in the layer (px). */
    left: number;
    top: number;
    /** The chart's top in document coordinates (px), its width and its full height. */
    chartW: number;
    chartH: number;
    textEnd: number;
    width: number;
    blocks: NoteBlock[];
    close0: number;
    /** The note has a `%% column end %%` line for this column. */
    explicit: boolean;
}

/** A drag of the column end (or arrow keys): this many blocks, for the chart whose block closes at `close`. */
interface Chosen {
    close: number;
    count: number;
}

/** A drag or arrow keys move the end: where the column ends by itself, and where it ended before (block counts). */
interface Gesture {
    close: number;
    auto: number;
    now: number;
}

class ColumnsView implements PluginValue {
    private readonly sizes: ResizeObserver;
    private readonly watched = new Set<HTMLElement>();
    private readonly boundaries = new Map<HTMLElement, ColumnBoundary>();
    /** The layer the column charts are drawn in, and the place of each chart in it (by its block element). */
    private readonly layer: HTMLElement;
    private readonly slots = new Map<HTMLElement, HTMLElement>();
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
        if (u.docChanged || u.viewportChanged || u.geometryChanged || u.heightChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(setColumns)))) this.request();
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
        if (wrapper && el.isConnected) el.appendChild(wrapper);
        else wrapper?.remove();
        el.removeClass('etz-col-host', 'etz-col-host-left', 'etz-col-host-right');
        this.boundaries.get(el)?.el.remove();
        this.boundaries.delete(el);
        slot.remove();
        this.slots.delete(el);
        columnCharts.get(el)?.laid(null);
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
     * are: their lines keep their room, so scrolling never changes the height of what is above the screen.
     */
    private kept(view: EditorView): LiveColumn[] {
        if (!this.host.enabled() || !view.state.field(editorLivePreviewField, false)) return [];
        const { from, to } = view.viewport;
        const doc = view.state.doc;
        return view.state.field(columnsField).columns.filter((c) => {
            if (c.close > doc.length || c.end > doc.length) return false;
            const line = doc.lineAt(c.close);
            if (!/^\s*(`{3,}|~{3,})\s*$/.test(line.text)) return false;
            return c.close < from || c.close > to + 1;
        });
    }

    /** The charts drawn in the editor that may be columns, each with its block's fence. */
    private charts(view: EditorView): Array<{ el: HTMLElement; wrapper: HTMLElement; first: number; last: number; side: 'left' | 'right' }> {
        if (!this.host.enabled() || !view.state.field(editorLivePreviewField, false)) return [];
        const blocks = Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.etz-chart-block')).filter((el) => columnCharts.get(el)?.wrapper().hasClass('etz-col-fit'));
        if (!blocks.length) return [];
        const doc = view.state.doc;
        const fences = chartFences(doc.lines, (n) => doc.line(n).text, this.host.tags());
        const out: Array<{ el: HTMLElement; wrapper: HTMLElement; first: number; last: number; side: 'left' | 'right' }> = [];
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
        return out;
    }

    private read(view: EditorView): Measured[] {
        const doc = view.state.doc;
        const lines = noteLines(doc);
        const current = view.state.field(columnsField).columns;
        const out: Measured[] = [];
        const base = this.layer.getBoundingClientRect();
        for (const chart of this.charts(view)) {
            if (!this.watched.has(chart.wrapper)) {
                this.watched.add(chart.wrapper);
                this.sizes.observe(chart.wrapper);
            }
            const close0 = chart.last - 1;
            const closePos = doc.line(chart.last).to;
            const text = columnText(lines, close0, this.host.tags());
            // Every block a drag of the end may reach; the column holds the ones before the end line when there is one.
            const blocks = text.all;
            const explicit = text.endLine >= 0;
            const chartW = chart.wrapper.offsetWidth;
            const chartH = chart.wrapper.offsetHeight;
            const box = chart.el.getBoundingClientRect();
            const width = box.width;
            const place = { el: chart.el, wrapper: chart.wrapper, left: box.left - base.left, top: box.top - base.top };
            const was = current.find((c) => c.close === closePos) ?? null;
            // An end line right under the chart (written by hand) leaves no text beside it.
            if (!blocks.length || (explicit && !text.blocks.length)) {
                out.push({ column: null, ...place, chartW, chartH, textEnd: 0, width, blocks, close0, explicit });
                continue;
            }
            const top = box.top;
            const topOf = (b: NoteBlock) => view.lineBlockAt(doc.line(b.start + 1).from).top + view.documentTop - top;
            const bottomOf = (b: NoteBlock) => view.lineBlockAt(doc.line(b.end + 1).from).bottom + view.documentTop - top;
            let count: number;
            const pick = this.chosen && this.chosen.close === closePos ? this.chosen.count : 0;
            if (pick) count = Math.min(blocks.length, pick);
            else if (explicit) count = text.blocks.length;
            else if (!was || chart.wrapper.parentElement !== this.slots.get(chart.el)) {
                // Not a column yet: the chart is still in the flow. Guess from the text's height as it is now,
                // narrowed to the width beside the chart; the next measures correct it block by block.
                const narrow = width / Math.max(1, width - chartW - COLUMN_GAP);
                const h0 = box.height;
                const tops = blocks.map((b) => (topOf(b) - h0) * narrow);
                count = autoCount(tops, chartH);
            } else {
                const lastLine = doc.lineAt(was.end).number - 1;
                const inNow = blocks.filter((b) => b.start <= lastLine).length;
                const tops = blocks.slice(0, Math.max(1, inNow)).map(topOf);
                count = autoCount(tops, chartH);
                if (count === inNow && inNow < blocks.length) {
                    // The next block, without the spacer above it: does it start beside the chart?
                    const next = topOf(blocks[inNow]) - (spacerHeights.get(was.id) ?? 0);
                    if (next < chartH - 4) count = inNow + 1;
                }
                count = Math.max(1, count);
            }
            const last = blocks[count - 1];
            const end = doc.line(last.end + 1).to;
            const column: LiveColumn = { id: was?.id ?? nextId++, close: closePos, end, side: chart.side, margin: chartW + COLUMN_GAP };
            // The spacer sits in the last line's block (CodeMirror counts block widgets of a line in its block): without it.
            const textEnd = was && was.end === end ? bottomOf(last) - (spacerHeights.get(was.id) ?? 0) : chartH;
            out.push({ column, ...place, chartW, chartH, textEnd, width, blocks, close0, explicit });
        }
        return out;
    }

    private write(measured: Measured[], kept: LiveColumn[], view: EditorView) {
        const current = [...view.state.field(columnsField).columns].sort((a, b) => a.close - b.close);
        const drawn = new Set(measured.map((m) => m.column?.close));
        const next = [...measured.map((m) => m.column).filter((c): c is LiveColumn => !!c), ...kept.filter((c) => !drawn.has(c.close))].sort((a, b) => a.close - b.close);
        const same = next.length === current.length && next.every((c, i) => current[i] && current[i].id === c.id && current[i].close === c.close && current[i].end === c.end && current[i].side === c.side && Math.abs(current[i].margin - c.margin) < 1);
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
            columnCharts.get(m.el)?.laid(m.column.side);
        }
        // Charts that are no columns now, or whose block left the editor.
        for (const [el, slot] of Array.from(this.slots)) if (!columns.has(el)) this.release(el, slot);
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
            const was = current.find((c) => c.id === m.column?.id);
            const h = was && was.end === m.column.end ? Math.max(0, Math.round(m.chartH - m.textEnd)) : 0;
            if (spacerHeights.get(m.column.id) !== h) {
                spacerHeights.set(m.column.id, h);
                for (const el of spacerEls.get(m.column.id) ?? []) el.setCssProps({ '--etz-col-spacer': `${h}px` });
                spacers = true;
            }
            this.boundary(m).place({ side: m.column.side, width: m.width, chartW: m.chartW, textEnd: m.textEnd + END_GAP, bottom: Math.max(m.chartH, m.textEnd + END_GAP), explicit: m.explicit });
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
        const ranges = columns.filter((c) => c.close <= length && c.end <= length);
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
            const c = pos < 0 ? undefined : ranges.find((r) => pos > r.close && pos <= r.end);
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
            snaps: () => this.snaps(el),
            dragTo: (i) => this.choose(el, i + 1),
            drop: (i) => this.drop(el, i + 1),
            cancel: () => {
                this.chosen = null;
                this.gesture = null;
                this.request();
            },
            step: (delta) => this.step(el, delta),
            automatic: () => {
                this.gesture = null;
                columnCharts.get(el)?.writeEnd(null);
            },
            close: () => columnCharts.get(el)?.close(),
        });
        this.boundaries.set(el, b);
        return b;
    }

    /**
     * The chart block that `el` draws: its closing fence (0-based line and end position), every block a drag of the
     * end may reach, and how many of them the column holds now.
     */
    private blockOf(el: HTMLElement): { close0: number; closePos: number; blocks: NoteBlock[]; now: number; explicit: boolean } | null {
        const view = this.view;
        const doc = view.state.doc;
        let pos: number;
        try {
            pos = view.posAtDOM(el);
        } catch {
            return null;
        }
        const line = doc.lineAt(pos).number;
        const fence = chartFences(doc.lines, (n) => doc.line(n).text, this.host.tags()).find((f) => f.first <= line && line <= f.last);
        if (!fence || !fence.closed) return null;
        const text = columnText(noteLines(doc), fence.last - 1, this.host.tags());
        const closePos = doc.line(fence.last).to;
        const current = view.state.field(columnsField).columns.find((c) => c.close === closePos);
        const lastLine = current ? doc.lineAt(current.end).number - 1 : text.all[0]?.end ?? 0;
        const now = text.all.filter((x) => x.start <= lastLine).length;
        return { close0: fence.last - 1, closePos, blocks: text.all, now, explicit: text.endLine >= 0 };
    }

    /**
     * A drag of the end starts: every block beside the chart, then where each one ends and where the column would
     * end by itself (measured once, now; a block's top depends only on the blocks above it). Remembers where the
     * column ended before, for the drop.
     */
    private snaps(el: HTMLElement): EndSnaps | null {
        const b = this.blockOf(el);
        if (!b || !b.blocks.length) return null;
        this.choose(el, b.blocks.length);
        const view = this.view;
        const top = el.getBoundingClientRect().top;
        const lineEl = (n: number) => {
            const dom = view.domAtPos(view.state.doc.line(n + 1).from).node;
            return (dom.instanceOf(HTMLElement) ? dom : dom.parentElement)?.closest('.cm-line') ?? null;
        };
        const at: number[] = [];
        const tops: number[] = [];
        for (const block of b.blocks) {
            const first = lineEl(block.start);
            const last = lineEl(block.end);
            if (!first || !last) break;
            tops.push(first.getBoundingClientRect().top - top);
            at.push(last.getBoundingClientRect().bottom - top + END_GAP);
        }
        if (!at.length) return null;
        const chartH = columnCharts.get(el)?.wrapper().offsetHeight ?? 0;
        const auto = Math.max(1, autoCount(tops, chartH));
        this.gesture = { close: b.closePos, auto, now: b.now || auto };
        return { at, auto: auto - 1 };
    }

    /** The column ends after `count` blocks, now: the layout follows in this frame. */
    private choose(el: HTMLElement, count: number) {
        const b = this.blockOf(el);
        if (!b || !b.blocks.length) return;
        const n = Math.max(1, Math.min(b.blocks.length, count));
        this.chosen = { close: b.closePos, count: n };
        const doc = this.view.state.doc;
        const current = this.view.state.field(columnsField).columns;
        const end = doc.line(b.blocks[n - 1].end + 1).to;
        const next = current.map((c) => (c.close === b.closePos ? { ...c, end } : c));
        this.view.dispatch({ effects: setColumns.of(next) });
    }

    /**
     * The end was let go after `count` blocks: on the automatic end the end line goes (nothing is written when there
     * is none), elsewhere it is written there; back where it was, nothing. One write.
     */
    private drop(el: HTMLElement, count: number) {
        const b = this.blockOf(el);
        const gesture = this.gesture && b && this.gesture.close === b.closePos ? this.gesture : null;
        this.gesture = null;
        if (!b || !b.blocks.length) return;
        const n = Math.max(1, Math.min(b.blocks.length, count));
        const auto = gesture?.auto ?? n;
        const end = endAfterDrop(n, auto, gesture?.now ?? b.now, b.explicit);
        if (end === 'same') {
            this.chosen = null;
            this.request();
            return;
        }
        this.choose(el, n);
        // The chart writes the end line into its block's note (one write); the note drawn again holds it.
        columnCharts.get(el)?.writeEnd(end === null ? null : b.blocks[n - 1].end - b.close0);
        window.setTimeout(() => {
            if (this.chosen && this.chosen.close === b.closePos) this.chosen = null;
            this.request();
        }, 1500);
    }

    /** Arrow keys on the grip or the handle: one block further or back; written once the keys pause. */
    private step(el: HTMLElement, delta: number) {
        const b = this.blockOf(el);
        if (!b) return;
        const was = b.now;
        // The first key of a run: where the column ends by itself (measured with every block beside the chart).
        if ((!this.gesture || this.gesture.close !== b.closePos) && !this.snaps(el)) return;
        const count = Math.max(1, Math.min(b.blocks.length, was + delta));
        this.choose(el, count);
        if (this.stepTimer !== null) window.clearTimeout(this.stepTimer);
        this.stepTimer = window.setTimeout(() => {
            this.stepTimer = null;
            this.drop(el, count);
        }, 600);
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
