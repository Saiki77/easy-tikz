/*
 * Columns in Reading view (6.3). Reading view draws a note as sibling
 * sections (one per block), and draws only the sections near the screen:
 * it measures each section as the distance to the next one and stands in
 * for the others with their last height. So nothing here floats: the
 * chart's own section takes no height (the chart sits at its side, placed
 * absolutely), the sections beside it get a transparent side border (a
 * margin would lose to themes that set margins with the important flag, as Minimal
 * does, see columns.css), and the last of
 * them a bottom padding when the text is shorter than the chart. Every
 * height then is the height in the flow, sections that leave and come back
 * look the same, and a chart that stands alone starts below the column.
 *
 * The column ends by itself at the first section that starts below the
 * chart, at a rule, at the next chart, or at the `%% column end %%` line
 * (src/columns/text.ts); a drag of the end may go past that line, down to
 * the rule or the next chart, and back onto the automatic end. The layout runs again when sections are drawn or
 * replaced, when the note or a chart changes size, and after scrolling
 * brings sections back. Reading view's renderer (its sections with their
 * lines) is internal: without it, charts stand alone as before.
 */
import { App, MarkdownView } from 'obsidian';
import { ColumnBoundary, ColumnGeometry, EndSnaps } from './boundary';
import { autoCount, columnText, endAfterDrop, isColumnEnd } from './text';
import { COLUMN_GAP } from './size';

/** A chart that may be a column (an InlineChart in a note). */
export interface ColumnChart {
    /** The block's element: the code block processor's container. */
    readonly el: HTMLElement;
    /** The chart with its slider strip and rows. */
    wrapper(): HTMLElement;
    /** The side the chart is aligned to when it may be a column now (setting on, room beside it), else null. */
    side(): 'left' | 'right' | null;
    /** The fence languages of chart blocks (a chart block stops a column). */
    chartTags(): ReadonlySet<string>;
    /** Write the column end after line `rel` below the block's closing fence, or remove it (null). One write. */
    writeEnd(rel: number | null): void;
    /** End this column: the chart is centred and the end line goes. One write. */
    close(): void;
    /** The layout made the chart a column on this side, or none (null). */
    laid(side: 'left' | 'right' | null): void;
}

/** The charts in notes by their block element, for the Live Preview layout (src/columns/live.ts). */
export const columnCharts = new WeakMap<HTMLElement, ColumnChart>();

/** Reading view's renderer and its sections (internal: read defensively). */
interface PreviewSection {
    el: HTMLElement;
    /** False while the section's content is not drawn yet (its element is empty). */
    rendered?: boolean;
    start?: { line: number };
    end?: { line: number };
    height?: number;
}

interface PreviewRenderer {
    sections?: PreviewSection[];
    sizerEl?: HTMLElement;
    previewEl?: HTMLElement;
    lastText?: string | null;
    /** Measures a section's height in the flow (the distance to the next one), as the renderer keeps it. */
    measureSection?(section: PreviewSection): void;
}

/** The renderer of the Reading view a chart is drawn in, when its block is a section of the note itself (not an embed). */
function rendererOf(app: App, el: HTMLElement): PreviewRenderer | null {
    let found: PreviewRenderer | null = null;
    app.workspace.iterateAllLeaves((leaf) => {
        if (found || !(leaf.view instanceof MarkdownView)) return;
        const renderer = (leaf.view.previewMode as unknown as { renderer?: PreviewRenderer }).renderer;
        const sizer = renderer?.sizerEl;
        if (renderer && sizer && el.parentElement?.parentElement === sizer && Array.isArray(renderer.sections)) found = renderer;
    });
    return found;
}

const engines = new WeakMap<object, ReadingColumns>();

/** The column layout of the Reading view `chart` is drawn in, or null (not in a Reading view, an embed, or no renderer). */
export function readingColumnsFor(app: App, chart: ColumnChart): ReadingColumns | null {
    const renderer = rendererOf(app, chart.el);
    if (!renderer || !renderer.sizerEl) return null;
    let engine = engines.get(renderer);
    if (!engine) {
        engine = new ReadingColumns(renderer, () => engines.delete(renderer));
        engines.set(renderer, engine);
    }
    engine.add(chart);
    return engine;
}

/** What one chart's column is now. */
interface Laid {
    side: 'left' | 'right';
    /** Sections beside the chart, the last one padded. */
    sections: HTMLElement[];
    pad: number;
    chartW: number;
}

/** A drag (or arrow keys) chose where the column ends: this many sections, until the note is drawn again. */
interface Chosen {
    count: number;
    text: string | null;
    timer: number | null;
}

/** A drag or arrow keys move the end: where the column ends by itself, and where it ended before (section counts). */
interface Gesture {
    auto: number;
    now: number;
}

/** The end line sits this far under the column's last line of text (px). */
export const END_GAP = 12;

const SIDE_CLASSES = ['etz-col-text', 'etz-col-left', 'etz-col-right', 'etz-col-last'];

export class ReadingColumns {
    private readonly charts = new Set<ColumnChart>();
    private readonly boundaries = new Map<ColumnChart, ColumnBoundary>();
    private readonly laid = new Map<ColumnChart, Laid>();
    private readonly chosen = new Map<ColumnChart, Chosen>();
    private readonly gestures = new Map<ColumnChart, Gesture>();
    /** Sections of charts that left the page, cleared at the next layout unless a chart keeps them. */
    private readonly stale = new Set<HTMLElement>();
    private readonly mutations: MutationObserver;
    private readonly sizes: ResizeObserver;
    private raf: number | null = null;
    private idle: number | null = null;
    private hoverRaf: number | null = null;
    private pointerY: number | null = null;
    private readonly scroller: HTMLElement | null;

    constructor(
        private readonly renderer: PreviewRenderer,
        private readonly dispose: () => void
    ) {
        const sizer = renderer.sizerEl as HTMLElement;
        const win = sizer.ownerDocument.defaultView ?? window;
        this.mutations = new win.MutationObserver(() => this.schedule());
        this.mutations.observe(sizer, { childList: true });
        this.sizes = new win.ResizeObserver(() => this.schedule());
        this.sizes.observe(sizer);
        this.scroller = renderer.previewEl ?? sizer.parentElement;
        this.scroller?.addEventListener('mousemove', this.onMove);
        this.scroller?.addEventListener('mouseleave', this.onLeave);
        this.scroller?.addEventListener('scroll', this.onScroll, { passive: true });
    }

    add(chart: ColumnChart) {
        if (this.charts.has(chart)) return;
        if (this.idle !== null) window.clearTimeout(this.idle);
        this.idle = null;
        this.charts.add(chart);
        this.sizes.observe(chart.wrapper());
        this.schedule();
    }

    /** The chart left the page (unloaded): its column goes. */
    remove(chart: ColumnChart) {
        if (!this.charts.delete(chart)) return;
        this.sizes.unobserve(chart.wrapper());
        this.boundaries.get(chart)?.el.remove();
        this.boundaries.delete(chart);
        const c = this.chosen.get(chart);
        if (c?.timer) window.clearTimeout(c.timer);
        this.chosen.delete(chart);
        this.gestures.delete(chart);
        // Its sections go back to the flow at the next layout, unless the chart drawn in its place (after a write) keeps them.
        const laid = this.laid.get(chart);
        this.laid.delete(chart);
        if (laid) for (const el of laid.sections) this.stale.add(el);
        if (this.charts.size) {
            this.schedule();
            return;
        }
        // The last chart left: after a write its block is drawn again in a moment, and its chart comes back here.
        if (this.idle !== null) window.clearTimeout(this.idle);
        this.idle = window.setTimeout(() => {
            this.idle = null;
            if (this.charts.size) return;
            for (const el of this.stale) this.clear(el);
            this.stale.clear();
            this.destroy();
        }, 250);
    }

    /** Lay the columns out again soon (the chart changed size, the setting changed). */
    schedule() {
        if (this.raf !== null) return;
        this.raf = window.requestAnimationFrame(() => {
            this.raf = null;
            this.layout();
        });
    }

    /** Lay the columns out now. */
    layout() {
        for (const chart of this.charts) this.layChart(chart);
        if (!this.stale.size) return;
        const kept = new Set<HTMLElement>();
        for (const laid of this.laid.values()) for (const el of laid.sections) kept.add(el);
        for (const el of this.stale) if (!kept.has(el)) this.clear(el);
        this.stale.clear();
    }

    private destroy() {
        if (this.raf !== null) window.cancelAnimationFrame(this.raf);
        if (this.idle !== null) window.clearTimeout(this.idle);
        if (this.hoverRaf !== null) window.cancelAnimationFrame(this.hoverRaf);
        this.mutations.disconnect();
        this.sizes.disconnect();
        this.scroller?.removeEventListener('mousemove', this.onMove);
        this.scroller?.removeEventListener('mouseleave', this.onLeave);
        this.scroller?.removeEventListener('scroll', this.onScroll);
        this.dispose();
    }

    private lines(): string[] {
        return (this.renderer.lastText ?? '').split('\n');
    }

    /**
     * The chart's section and the sections that may sit beside it, up to a rule or the next chart (the end line's own
     * section left out); `ends` is how many of them come before the end line, or -1 when the column ends by itself.
     */
    private candidates(chart: ColumnChart): { section: PreviewSection; close: number; list: PreviewSection[]; ends: number } | null {
        const sections = this.renderer.sections ?? [];
        const host = chart.el.parentElement;
        const at = sections.findIndex((s) => s.el === host);
        if (at < 0) return null;
        const section = sections[at];
        const close = section.end?.line;
        if (typeof close !== 'number') return null;
        const lines = this.lines();
        const text = columnText(lines, close, chart.chartTags());
        const limit = text.stop ? text.stop.start : Infinity;
        const list: PreviewSection[] = [];
        let ends = -1;
        for (let i = at + 1; i < sections.length; i++) {
            const s = sections[i];
            const line = s.start?.line;
            if (typeof line !== 'number' || line <= close) continue;
            if (line >= limit) break;
            if (isColumnEnd(lines[line] ?? '')) continue;
            if (ends < 0 && text.endLine >= 0 && line > text.endLine) ends = list.length;
            list.push(s);
        }
        if (ends < 0 && text.endLine >= 0) ends = list.length;
        return { section, close, list, ends };
    }

    private layChart(chart: ColumnChart) {
        // A chart Reading view keeps off the page for now (far above): its column stays as it was.
        if (!chart.el.isConnected) return;
        const side = chart.side();
        const found = side ? this.candidates(chart) : null;
        // An end line right under the chart (written by hand) leaves no text beside it.
        if (!side || !found || !found.list.length || found.ends === 0) {
            this.unlay(chart);
            this.boundary(chart).place(null);
            return;
        }
        const chartW = chart.wrapper().offsetWidth;
        const chosen = this.chosen.get(chart);
        if (chosen && chosen.text !== null && chosen.text !== this.renderer.lastText) this.forget(chart);
        const pick = this.chosen.get(chart);
        const all = found.list.map((s) => s.el);
        let count: number;
        if (pick) count = Math.max(1, Math.min(all.length, pick.count));
        else if (found.ends > 0) count = found.ends;
        else count = this.autoCount(chart, side, found.list, chartW);
        this.apply(chart, side, all.slice(0, count), all, chartW, found.ends > 0);
        // The renderer keeps each section's height for the sections it leaves off the page: give it the new ones now,
        // so the room it keeps for them is right when they leave (scrolling stays steady).
        for (const s of [found.section, ...found.list]) {
            if (!s.el.isConnected) continue;
            try {
                this.renderer.measureSection?.(s);
            } catch {
                // Internal: without it the renderer measures them again by itself later.
            }
        }
    }

    /** How many sections sit beside the chart when the column ends by itself: those that start above the chart's bottom. */
    private autoCount(chart: ColumnChart, side: 'left' | 'right', list: PreviewSection[], chartW: number): number {
        chart.el.addClass('etz-col-host', `etz-col-host-${side}`);
        // Measured from the chart's top each time: the browser may scroll to keep what is on screen in place while
        // sections above it change height (scroll anchoring), and the chart sits above all of these sections.
        const top = () => chart.el.getBoundingClientRect().top;
        const height = chart.wrapper().offsetHeight;
        const width = chart.el.clientWidth;
        // A section Reading view keeps off the page for now, or has not drawn yet: its height as last measured
        // (across the note), narrowed, or a line of text when it has none.
        const narrow = width / Math.max(1, width - chartW - COLUMN_GAP);
        const tops: number[] = [];
        let below = 0;
        // Section by section, the ones before beside the chart: a section's top depends only on those above it.
        for (const s of list) {
            this.style(s.el, side, chartW, false, 0);
            if (s.el.isConnected && s.rendered !== false) {
                const r = s.el.getBoundingClientRect();
                const at = top();
                tops.push(r.top - at);
                below = r.bottom - at;
            } else {
                tops.push(below);
                below += s.height && s.height > 0 ? s.height * narrow : 40;
            }
            if (tops.length > 1 && tops[tops.length - 1] >= height - 4) break;
        }
        return Math.max(1, autoCount(tops, height));
    }

    /** Sections `list` beside the chart, the last one padded down to the chart's bottom. */
    private apply(chart: ColumnChart, side: 'left' | 'right', list: HTMLElement[], all: HTMLElement[], chartW: number, explicit: boolean) {
        const before = this.laid.get(chart);
        chart.el.removeClass('etz-col-host-left', 'etz-col-host-right');
        chart.el.addClass('etz-col-host', `etz-col-host-${side}`);
        for (const el of [...(before?.sections ?? []), ...all]) if (!list.includes(el)) this.clear(el);
        list.forEach((el, i) => this.style(el, side, chartW, i === list.length - 1, 0));
        const last = list[list.length - 1];
        const top = chart.el.getBoundingClientRect().top;
        const chartBottom = chart.wrapper().offsetHeight;
        const textEnd = last.isConnected ? last.getBoundingClientRect().bottom - top : chartBottom;
        const pad = Math.max(0, Math.round(chartBottom - textEnd));
        if (pad) last.setCssProps({ '--etz-col-pad': `${pad}px` });
        this.laid.set(chart, { side, sections: list, pad, chartW });
        chart.laid(side);
        const width = chart.el.clientWidth;
        // The end line halfway between the column's text and the block after it (as the paragraphs' spacing leaves it).
        const next = last.isConnected ? last.nextElementSibling : null;
        // The chart's top again: the padding may have made the browser scroll to keep what is on screen in place.
        const gap = next instanceof HTMLElement ? next.getBoundingClientRect().top - chart.el.getBoundingClientRect().top - pad - textEnd : 2 * END_GAP;
        const endY = textEnd + Math.max(6, Math.min(END_GAP * 2, gap / 2));
        const g: ColumnGeometry = { side, width, chartW, textEnd: endY, bottom: Math.max(chartBottom, endY), explicit };
        this.boundary(chart).place(g);
    }

    private style(el: HTMLElement, side: 'left' | 'right', chartW: number, last: boolean, pad: number) {
        el.addClass('etz-col-text');
        el.toggleClass('etz-col-left', side === 'left');
        el.toggleClass('etz-col-right', side === 'right');
        el.toggleClass('etz-col-last', last);
        el.setCssProps({ '--etz-col-side': `${chartW + COLUMN_GAP}px`, '--etz-col-pad': `${pad}px` });
    }

    private clear(el: HTMLElement) {
        el.removeClass(...SIDE_CLASSES);
        el.setCssProps({ '--etz-col-side': '', '--etz-col-pad': '' });
    }

    /** No column for this chart: everything goes back to the flow. */
    private unlay(chart: ColumnChart) {
        if (chart.el.hasClass('etz-col-host')) chart.laid(null);
        chart.el.removeClass('etz-col-host', 'etz-col-host-left', 'etz-col-host-right');
        for (const el of this.laid.get(chart)?.sections ?? []) this.clear(el);
        this.laid.delete(chart);
    }

    private forget(chart: ColumnChart) {
        const c = this.chosen.get(chart);
        if (c?.timer) window.clearTimeout(c.timer);
        this.chosen.delete(chart);
    }

    private boundary(chart: ColumnChart): ColumnBoundary {
        let b = this.boundaries.get(chart);
        if (b && b.el.parentElement === chart.el) return b;
        b?.el.remove();
        b = new ColumnBoundary(chart.el, {
            snaps: () => this.snaps(chart),
            dragTo: (i) => this.choose(chart, i + 1),
            drop: (i) => this.write(chart, i + 1),
            cancel: () => {
                this.gestures.delete(chart);
                this.forget(chart);
                this.layChart(chart);
            },
            step: (delta) => this.step(chart, delta),
            automatic: () => {
                this.gestures.delete(chart);
                this.forget(chart);
                chart.writeEnd(null);
            },
            close: () => chart.close(),
        });
        this.boundaries.set(chart, b);
        return b;
    }

    /**
     * Where the end line would be after each section, with all of them beside the chart, and the automatic end among
     * them (measured once per drag; a section's top depends only on the sections above it). Remembers where the column
     * ended before, for the drop.
     */
    private snaps(chart: ColumnChart): EndSnaps | null {
        const side = chart.side();
        const found = side ? this.candidates(chart) : null;
        if (!side || !found || !found.list.length) return null;
        const now = this.laid.get(chart)?.sections.length ?? 0;
        const chartW = chart.wrapper().offsetWidth;
        const chartH = chart.wrapper().offsetHeight;
        const list = found.list.map((s) => s.el);
        list.forEach((el) => this.style(el, side, chartW, false, 0));
        const top = chart.el.getBoundingClientRect().top;
        const at: number[] = [];
        const tops: number[] = [];
        for (const el of list) {
            if (!el.isConnected) break;
            const next = el.nextElementSibling;
            const r = el.getBoundingClientRect();
            const bottom = r.bottom - top;
            const gap = next instanceof HTMLElement ? next.getBoundingClientRect().top - top - bottom : 2 * END_GAP;
            tops.push(r.top - top);
            at.push(bottom + Math.max(6, Math.min(END_GAP * 2, gap / 2)));
        }
        if (!at.length) return null;
        const auto = Math.max(1, autoCount(tops, chartH));
        this.gestures.set(chart, { auto, now: now || auto });
        return { at, auto: auto - 1 };
    }

    /** The column ends after `count` sections (during a drag, or after arrow keys). */
    private choose(chart: ColumnChart, count: number, text: string | null = null) {
        const c = this.chosen.get(chart);
        if (c?.timer) window.clearTimeout(c.timer);
        this.chosen.set(chart, { count, text, timer: null });
        this.layChart(chart);
    }

    /**
     * The end was let go after the `count`-th section: on the automatic end the end line goes (nothing is written
     * when there is none), elsewhere it is written there; back where it was, nothing. One write; the choice holds
     * until the note is drawn again.
     */
    private write(chart: ColumnChart, count: number) {
        const found = this.candidates(chart);
        const gesture = this.gestures.get(chart);
        this.gestures.delete(chart);
        if (!found || !found.list.length) return;
        const n = Math.max(1, Math.min(found.list.length, count));
        const explicit = found.ends > 0;
        const auto = gesture?.auto ?? n;
        const end = endAfterDrop(n, auto, gesture?.now ?? (explicit ? found.ends : auto), explicit);
        if (end === 'same') {
            this.forget(chart);
            this.layChart(chart);
            return;
        }
        this.choose(chart, n, this.renderer.lastText ?? '');
        if (end === null) {
            chart.writeEnd(null);
            return;
        }
        const line = found.list[n - 1].end?.line;
        if (typeof line === 'number') chart.writeEnd(line - found.close);
    }

    /** Arrow keys on the grip or the handle: one section further or back; written once the keys pause. */
    private step(chart: ColumnChart, delta: number) {
        const laid = this.laid.get(chart);
        if (!laid) return;
        const was = laid.sections.length;
        // The first key of a run: where the column ends by itself (measured with every section beside the chart).
        if (!this.gestures.has(chart) && !this.snaps(chart)) return;
        const found = this.candidates(chart);
        if (!found) return;
        const count = Math.max(1, Math.min(found.list.length, was + delta));
        this.choose(chart, count);
        const c = this.chosen.get(chart);
        if (c) c.timer = window.setTimeout(() => this.write(chart, count), 600);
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
            for (const [chart, b] of this.boundaries) {
                const span = chart.el.isConnected ? b.span(chart.el.getBoundingClientRect().top) : null;
                b.hover(y !== null && !!span && y >= span.top - 34 && y <= span.bottom + 24);
            }
        });
    }
}
