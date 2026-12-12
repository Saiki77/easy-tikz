/*
 * Columns in Reading view (6.3). Reading view draws a note as sibling
 * sections (one per block), and draws only the sections near the screen:
 * it measures each section as the distance to the next one and stands in
 * for the others with their last height. So nothing here floats across
 * sections: the chart's own section takes no height (the chart sits at its
 * side, placed absolutely, from the column's first block down), the
 * sections beside it get a transparent side border (a margin would lose to
 * themes that set margins with the important flag, as Minimal does, see
 * columns.css), and the last of them a bottom padding when the text is
 * shorter than the chart, or, when a long paragraph goes on under the
 * chart, a float of its own as high as the rest of the chart. Every height
 * then is the height in the flow, sections that leave and come back look
 * the same, and what comes after starts below the column.
 *
 * Which blocks are in the column is the plan's choice (src/columns/plan.ts),
 * from their heights beside the chart. Those are measured once per section
 * and width and kept, so a layout that changes nothing also moves nothing.
 * The layout runs again when sections are drawn or replaced, when the note
 * or a chart changes size, and after scrolling brings sections back. Reading
 * view's renderer (its sections with their lines) is internal: without it,
 * charts stand alone as before.
 */
import { App, MarkdownView } from 'obsidian';
import { ColumnBoundary, EdgeSnaps } from './boundary';
import { blockTraits, boundsOf, ColumnBounds, dragPlan, Edge, linesFor, Plan, PlanBlock, planColumn, PlanInput, REACH_UP, Run, sameRun, Section, sectionAround, sharedBelow, SLACK_LINES, textEnds, writtenBounds } from './plan';
import { blocksFrom, NoteBlock } from './text';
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
    /** The picture's height with its rows, without the controls under it (px): what the text is measured against. */
    height(): number;
    /** The chart is being resized: its column keeps the blocks it has. */
    busy(): boolean;
    /** Write the lines of the column's bounds. One write. */
    writeBounds(bounds: ColumnBounds): void;
    /** End this column: the chart is centred and the lines of its bounds go. One write. */
    close(): void;
    /** The layout made the chart a column, or none (null). */
    laid(column: LaidColumn | null): void;
}

/** What a chart knows of its column: its side, its top (px from the block element), and the heights that end where a block of the text does. */
export interface LaidColumn {
    side: 'left' | 'right';
    top: number;
    ends: number[];
}

/** How long the chart takes to its new place when the column starts at another block (ms). */
const GLIDE_MS = 180;

/** The chart's place changed by `dy` px: it glides there instead of jumping. */
export function glide(el: HTMLElement, dy: number) {
    const win = el.ownerDocument.defaultView ?? window;
    if (Math.abs(dy) < 2 || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ transform: `translateY(${-dy}px)` }, { transform: 'none' }], { duration: GLIDE_MS, easing: 'ease-out' });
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

/** A block of the note with the sections that draw it. */
interface Unit {
    block: NoteBlock;
    sections: PreviewSection[];
}

/** A chart's section of the note, its blocks with the sections that draw them. */
interface Found {
    host: PreviewSection;
    open: number;
    close: number;
    section: Section;
    above: Unit[];
    below: Unit[];
    /** The text below is all the next chart has. */
    shared: boolean;
}

/** What one chart's column is now. */
interface Laid {
    side: 'left' | 'right';
    run: Run;
    /** Every section of the column's blocks, in order. */
    members: HTMLElement[];
    /** Its last section, for the lines it holds. */
    last: PreviewSection;
    top: number;
}

/** A section's size beside the chart, as last measured. */
interface Size {
    /** The width of the text beside the chart (px). */
    w: number;
    height: number;
    /** From its bottom to the next section (px). */
    space: number;
    /** Its height as the layout left it: another height means its content changed. */
    shown: number;
    /** Its height across the note, when it was seen there. */
    wide?: number;
}

/** A drag (or arrow keys) chose the column's blocks, until the note is drawn again. */
interface Chosen {
    run: Run;
    text: string | null;
    timer: number | null;
}

/** A drag or arrow keys move a bound: the columns at its places, and the column before. */
interface Gesture {
    edge: Edge;
    runs: Run[];
    at: number;
    was: Run;
    input: PlanInput;
}

/** The end line sits this far under the column's last line of text (px). */
export const END_GAP = 12;

const SIDE_CLASSES = ['etz-col-text', 'etz-col-left', 'etz-col-right', 'etz-col-last', 'etz-col-flow', 'etz-col-flow-left', 'etz-col-flow-right'];
/** A section never drawn yet is taken for a line of text (px). */
const UNSEEN = 40;

export class ReadingColumns {
    private readonly charts = new Set<ColumnChart>();
    private readonly boundaries = new Map<ColumnChart, ColumnBoundary>();
    private readonly laid = new Map<ColumnChart, Laid>();
    private readonly chosen = new Map<ColumnChart, Chosen>();
    private readonly gestures = new Map<ColumnChart, Gesture>();
    private readonly seen = new WeakMap<PreviewSection, Size>();
    /** The chart whose column a section is in. */
    private readonly owner = new WeakMap<HTMLElement, ColumnChart>();
    private noteKey: string | null = null;
    private noteLines: string[] = [];
    private noteBlocks: NoteBlock[] = [];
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
        if (laid) for (const el of laid.members) this.stale.add(el);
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

    /** Lay the columns out now, from the top of the note down: a column takes its text before the next chart looks for some. */
    layout() {
        const line = (c: ColumnChart) => this.hostOf(c)?.start?.line ?? Infinity;
        for (const chart of Array.from(this.charts).sort((a, b) => line(a) - line(b))) this.layChart(chart);
        if (!this.stale.size) return;
        const kept = new Set<HTMLElement>();
        for (const laid of this.laid.values()) for (const el of laid.members) kept.add(el);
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

    private hostOf(chart: ColumnChart): PreviewSection | undefined {
        const host = chart.el.parentElement;
        return this.renderer.sections?.find((s) => s.el === host);
    }

    /** The note's lines and blocks, read once per text. A loose list is one section here, so its items are one block. */
    private read(chart: ColumnChart, sections: PreviewSection[]): { lines: string[]; blocks: NoteBlock[] } {
        const text = this.renderer.lastText ?? '';
        const key = `${sections.length} ${text}`;
        if (this.noteKey === key) return { lines: this.noteLines, blocks: this.noteBlocks };
        const lines = text.split('\n');
        const spans = sections.map((s) => [s.start?.line ?? -1, s.end?.line ?? -1]).filter(([a, b]) => a >= 0 && b > a);
        const blocks: NoteBlock[] = [];
        for (const b of blocksFrom(lines, 0, chart.chartTags())) {
            const before = blocks[blocks.length - 1];
            if (b.kind === 'text' && before?.kind === 'text' && spans.some(([from, to]) => from <= before.start && before.start < b.start && b.start <= to)) before.end = b.end;
            else blocks.push({ ...b });
        }
        this.noteKey = key;
        this.noteLines = lines;
        this.noteBlocks = blocks;
        return { lines, blocks };
    }

    /** The chart's block and the text around it in its section, without what a column of a chart before it holds. */
    private find(chart: ColumnChart): Found | null {
        // Not Obsidian's own: the note's title is a section at line 0, the backlinks one at its end.
        const sections = (this.renderer.sections ?? []).filter((s) => !s.el.hasClass('mod-header') && !s.el.hasClass('mod-footer'));
        const host = this.hostOf(chart);
        const open = host?.start?.line;
        const close = host?.end?.line;
        if (!host || typeof open !== 'number' || typeof close !== 'number') return null;
        const { lines, blocks } = this.read(chart, sections);
        let used = -1;
        for (const [other, laid] of this.laid) {
            if (other === chart) continue;
            const at = this.hostOf(other)?.start?.line ?? Infinity;
            if (at < open) used = Math.max(used, laid.last.end?.line ?? -1);
        }
        const section = sectionAround(lines, open, close, chart.chartTags(), used, blocks);
        const unit = (block: NoteBlock): Unit => ({
            block,
            sections: sections.filter((s) => {
                const line = s.start?.line;
                return typeof line === 'number' && line >= block.start && line <= block.end;
            }),
        });
        return { host, open, close, section, above: section.above.map(unit), below: section.below.map(unit), shared: sharedBelow(section, lines, chart.chartTags(), blocks) };
    }

    /**
     * The blocks' heights beside the chart, as far as the column may reach (all of them for a drag). A section
     * measured before at this width, and unchanged since, keeps its height; the others are narrowed and measured
     * together. One Reading view keeps off the page has its height as last seen, narrowed.
     */
    private measure(chart: ColumnChart, side: 'left' | 'right', found: Found, all: boolean): PlanInput {
        const chartW = chart.wrapper().offsetWidth;
        const full = chart.wrapper().offsetHeight;
        const width = chart.el.clientWidth;
        const w = Math.round(width - chartW - COLUMN_GAP);
        const ratio = width / Math.max(1, w);
        const drawn = (s: PreviewSection) => s.el.isConnected && s.rendered !== false;
        const known = (s: PreviewSection): Size | undefined => {
            const size = this.seen.get(s);
            if (!size || size.w !== w) return undefined;
            return !drawn(s) || Math.abs(s.el.getBoundingClientRect().height - size.shown) < 1 ? size : undefined;
        };
        const guess = (s: PreviewSection) => known(s)?.height ?? (s.height && s.height > 0 ? s.height * ratio : UNSEEN);
        const near = (units: Unit[], limit: number, least: number): Unit[] => {
            let sum = 0;
            let n = 0;
            while (n < units.length && (all || n < least || sum < limit)) sum += units[n++].sections.reduce((h, s) => h + guess(s), 0);
            return units.slice(0, n);
        };
        const { start, end } = found.section;
        const above = near(found.above, REACH_UP * full, start ?? 0);
        const below = near(found.below, full, end ?? 0);
        const fresh = [...above, ...below].flatMap((u) => u.sections).filter((s) => drawn(s) && !known(s));
        const wide = new Map(fresh.filter((s) => !s.el.hasClass('etz-col-text')).map((s) => [s, s.el.getBoundingClientRect().height]));
        for (const s of fresh) this.style(s.el, side, chartW, false, 0);
        for (const s of fresh) {
            const box = s.el.getBoundingClientRect();
            const next = s.el.nextElementSibling;
            const space = next ? Math.max(0, next.getBoundingClientRect().top - box.bottom) : 2 * END_GAP;
            this.seen.set(s, { w, height: box.height, space, shown: box.height, wide: wide.get(s) ?? this.seen.get(s)?.wide });
        }
        const { lines } = this.read(chart, this.renderer.sections ?? []);
        const block = (u: Unit): PlanBlock => {
            const sizes = u.sections.map((s) => this.seen.get(s) ?? { height: guess(s), space: 16, wide: s.height });
            const last = sizes[sizes.length - 1];
            const sum = (h: (z: (typeof sizes)[number]) => number) => sizes.reduce((y, z) => y + h(z) + z.space, 0) - (last?.space ?? 0);
            return { height: sum((z) => z.height), space: last?.space ?? 0, wide: sum((z) => z.wide ?? z.height / ratio), ...blockTraits(lines, u.block) };
        };
        const line = parseFloat(getComputedStyle(chart.el).lineHeight) || 24;
        return { above: above.map(block), below: below.map(block), chart: Math.min(full, chart.height()), full, line, shared: found.shared };
    }

    private layChart(chart: ColumnChart) {
        // A chart Reading view keeps off the page for now (far above): its column stays as it was.
        if (!chart.el.isConnected) return;
        const side = chart.side();
        const found = side ? this.find(chart) : null;
        if (!side || !found || (!found.above.length && !found.below.length)) {
            this.unlay(chart);
            this.boundary(chart).place(null);
            return;
        }
        const chosen = this.chosen.get(chart);
        if (chosen && chosen.text !== null && chosen.text !== this.renderer.lastText) this.forget(chart);
        chart.el.addClass('etz-col-host', `etz-col-host-${side}`);
        const input = this.measure(chart, side, found, false);
        const now = this.runNow(chart, found);
        const pick = this.chosen.get(chart)?.run ?? (chart.busy() ? now : null);
        const plan = planColumn({ ...input, now, fixed: pick ? { above: pick.above + pick.skip, below: pick.below, skip: pick.skip } : writtenBounds(found.section) });
        // Sections narrowed to measure them, and not in the column: back to the flow (a later chart that has them lays them out next).
        const measured = [...found.above.slice(0, input.above.length), ...found.below.slice(0, input.below.length)].flatMap((u) => u.sections);
        if (!plan) {
            for (const s of measured) if (!this.laidEl(s.el)) this.clear(s.el);
            this.unlay(chart);
            this.boundary(chart).place(null);
            return;
        }
        this.apply(chart, side, found, plan, input, measured);
        // The renderer keeps each section's height for the sections it leaves off the page: give it the new ones now,
        // so the room it keeps for them is right when they leave (scrolling stays steady).
        const sections = this.renderer.sections ?? [];
        for (const s of [found.host, ...measured]) {
            if (!s.el.isConnected) continue;
            const size = this.seen.get(s);
            if (size) {
                size.shown = s.el.getBoundingClientRect().height;
                if (!s.el.hasClass('etz-col-text') && !s.el.hasClass('etz-col-flow')) size.wide = size.shown;
            }
            // Its height is the distance to the next section: only with that one on the page.
            const next = sections[sections.indexOf(s) + 1];
            if (next && !next.el.isConnected) continue;
            try {
                this.renderer.measureSection?.(s);
            } catch {
                // Internal: without it the renderer measures them again by itself later.
            }
        }
    }

    /** The column's blocks now, found again by their sections (a write above the chart moves the counts). */
    private runNow(chart: ColumnChart, found: Found): Run | null {
        const laid = this.laid.get(chart);
        if (!laid) return null;
        const inn = (u: Unit) => u.sections.some((s) => laid.members.includes(s.el));
        const above = found.above.filter(inn).length;
        const below = found.below.filter(inn).length;
        return above + below ? { above, below, skip: above ? found.above.findIndex(inn) : 0 } : null;
    }

    private laidEl(el: HTMLElement): boolean {
        const chart = this.owner.get(el);
        return !!chart && !!this.laid.get(chart)?.members.includes(el);
    }

    /** The plan's blocks beside the chart: narrowed, the last one padded down to the chart's bottom or going on under it. */
    private apply(chart: ColumnChart, side: 'left' | 'right', found: Found, plan: Plan, input: PlanInput, measured: PreviewSection[]) {
        const before = this.laid.get(chart);
        const oldY = before ? chart.wrapper().getBoundingClientRect().top : 0;
        const units = [...found.above.slice(plan.skip, plan.skip + plan.above).reverse(), ...found.below.slice(0, plan.below)];
        const sections = units.flatMap((u) => u.sections);
        const members = sections.map((s) => s.el);
        if (!members.length) {
            this.unlay(chart);
            this.boundary(chart).place(null);
            return;
        }
        chart.el.removeClass('etz-col-host-left', 'etz-col-host-right');
        chart.el.addClass('etz-col-host', `etz-col-host-${side}`);
        for (const el of [...(before?.members ?? []), ...measured.map((s) => s.el)]) {
            if (members.includes(el)) continue;
            const other = this.owner.get(el);
            if (!other || other === chart || !this.laidEl(el)) this.clear(el);
        }
        const chartW = chart.wrapper().offsetWidth;
        const chartH = input.full ?? input.chart;
        const last = members[members.length - 1];
        for (const el of members) {
            this.style(el, side, chartW, el === last && !plan.flows, 0);
            this.owner.set(el, chart);
        }
        const first = members[0];
        const y = (el: HTMLElement) => el.getBoundingClientRect().top - first.getBoundingClientRect().top;
        let textEnd = last.isConnected && first.isConnected ? y(last) + last.getBoundingClientRect().height : plan.textEnd;
        if (plan.flows) {
            // The last block's sections one by one: beside the chart, across its foot, or under it at the note's width.
            for (const s of units[units.length - 1].sections) {
                if (!s.el.isConnected || !first.isConnected) continue;
                const top = y(s.el);
                if (top >= chartH - 4) this.clear(s.el);
                else if (top + s.el.getBoundingClientRect().height > chartH + SLACK_LINES * input.line) this.flow(s.el, side, chartW, chartH - top + 4);
            }
            textEnd = chartH;
        } else {
            const pad = Math.max(0, Math.round(chartH - textEnd));
            if (pad) last.setCssProps({ '--etz-col-pad': `${pad}px` });
        }
        // The padding keeps the last paragraph's own margin inside: no more room than down to the chart's bottom.
        if (!plan.flows && last.isConnected && first.isConnected) {
            const past = Math.round(y(last) + last.getBoundingClientRect().height - chartH);
            const pad = Math.max(0, Math.round(chartH - textEnd));
            if (pad && past > 0) last.setCssProps({ '--etz-col-pad': `${Math.max(0, pad - past)}px` });
        }
        this.settle(chart, found.host.el);
        // From the chart's own place to the column's top, with the paddings in place.
        const top = first.isConnected ? Math.round(first.getBoundingClientRect().top - chart.el.getBoundingClientRect().top) : (before?.top ?? 0);
        chart.el.setCssProps({ '--etz-col-top': `${top}px` });
        const run: Run = { above: plan.above, below: plan.below, skip: plan.skip };
        if (before && before.members[0] !== first && !chart.busy()) glide(chart.wrapper(), chart.wrapper().getBoundingClientRect().top - oldY);
        this.laid.set(chart, { side, run, members, last: sections[sections.length - 1], top });
        chart.laid({ side, top, ends: textEnds(run, input) });
        // The end line halfway between the column's text and the block after it (as the paragraphs' spacing leaves it).
        const gap = this.seen.get(sections[sections.length - 1])?.space ?? 2 * END_GAP;
        const endY = textEnd + Math.max(6, Math.min(END_GAP, gap / 2));
        this.boundary(chart).place({
            side,
            width: chart.el.clientWidth,
            chartW,
            textEnd: endY,
            bottom: Math.max(chartH, endY),
            explicit: found.section.end !== null,
            start: found.section.start !== null ? 'set' : found.above.length ? 'auto' : 'none',
        });
    }

    /**
     * The chart's section has no height, so the margins around it fall together through it. Where Reading view starts
     * the page with it, the next section's margin would go: the chart's block takes that margin on itself, which
     * changes nothing else (margins that fall together count once).
     */
    private settle(chart: ColumnChart, host: HTMLElement) {
        const prev = host.previousElementSibling;
        const next = host.nextElementSibling;
        if (!prev || !next || prev.hasClass('markdown-preview-pusher')) return;
        chart.el.setCssProps({ '--etz-col-gap': '0px' });
        const gap = next.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
        chart.el.setCssProps({ '--etz-col-gap': `${Math.max(0, gap)}px` });
    }

    /** A section that crosses the chart's foot: beside it for `height` px, then across the note. */
    private flow(el: HTMLElement, side: 'left' | 'right', chartW: number, height: number) {
        this.clear(el);
        el.addClass('etz-col-flow', `etz-col-flow-${side}`);
        el.setCssProps({ '--etz-col-side': `${chartW + COLUMN_GAP}px`, '--etz-col-float': `${Math.round(height)}px` });
    }

    private style(el: HTMLElement, side: 'left' | 'right', chartW: number, last: boolean, pad: number) {
        el.removeClass('etz-col-flow', 'etz-col-flow-left', 'etz-col-flow-right');
        el.addClass('etz-col-text');
        el.toggleClass('etz-col-left', side === 'left');
        el.toggleClass('etz-col-right', side === 'right');
        el.toggleClass('etz-col-last', last);
        el.setCssProps({ '--etz-col-side': `${chartW + COLUMN_GAP}px`, '--etz-col-pad': `${pad}px` });
    }

    private clear(el: HTMLElement) {
        el.removeClass(...SIDE_CLASSES);
        el.setCssProps({ '--etz-col-side': '', '--etz-col-pad': '', '--etz-col-float': '' });
    }

    /** No column for this chart: everything goes back to the flow. */
    private unlay(chart: ColumnChart) {
        if (chart.el.hasClass('etz-col-host')) chart.laid(null);
        chart.el.removeClass('etz-col-host', 'etz-col-host-left', 'etz-col-host-right');
        chart.el.setCssProps({ '--etz-col-top': '', '--etz-col-gap': '' });
        const members = this.laid.get(chart)?.members ?? [];
        this.laid.delete(chart);
        for (const el of members) if (this.owner.get(el) === chart || !this.laidEl(el)) this.clear(el);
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
            snaps: (edge) => this.snaps(chart, edge),
            dragTo: (edge, i) => {
                const g = this.gestures.get(chart);
                if (!g) return;
                g.at = i;
                this.choose(chart, g.runs[i]);
            },
            drop: (_edge, i) => this.write(chart, i),
            cancel: () => {
                this.gestures.delete(chart);
                this.forget(chart);
                this.layout();
            },
            step: (edge, delta) => this.step(chart, edge, delta),
            automatic: (edge) => this.automatic(chart, edge),
            close: () => chart.close(),
        });
        this.boundaries.set(chart, b);
        return b;
    }

    /**
     * A drag of a bound starts (or the first of its arrow keys): the places it can go to, from the blocks' heights
     * (src/columns/plan.ts), and the column as it was, for the drop.
     */
    private snaps(chart: ColumnChart, edge: Edge): EdgeSnaps | null {
        const side = chart.side();
        const found = side ? this.find(chart) : null;
        if (!side || !found) return null;
        // Sections far away are not on the page: a start can go up as far as they are.
        const here = found.above.findIndex((u) => !u.sections.every((s) => s.el.isConnected));
        if (here >= 0) found.above = found.above.slice(0, Math.max(here, found.section.start ?? 0));
        const input = this.measure(chart, side, found, true);
        this.layout();
        const was = this.runNow(chart, found);
        if (!was) return null;
        const places = dragPlan(edge, was, input, found.section);
        if (places.now < 0) return null;
        this.gestures.set(chart, { edge, runs: places.runs, at: places.now, was, input });
        if (edge === 'end') return { at: places.at.map((y) => y + END_GAP), now: places.now, auto: places.auto };
        const top = found.above[found.above.length - 1]?.sections[0]?.el;
        return { at: places.at, now: places.now, auto: places.auto, origin: () => (top ?? chart.el).getBoundingClientRect().top };
    }

    /** The column holds `run` (during a drag, or after arrow keys). */
    private choose(chart: ColumnChart, run: Run, text: string | null = null) {
        const c = this.chosen.get(chart);
        if (c?.timer) window.clearTimeout(c.timer);
        this.chosen.set(chart, { run, text, timer: null });
        this.layout();
    }

    /** A bound was let go at place `i`: the lines the column needs for it, in one write; the choice holds until the note is drawn again. */
    private write(chart: ColumnChart, i: number) {
        const g = this.gestures.get(chart);
        this.gestures.delete(chart);
        const found = this.find(chart);
        const run = g?.runs[i];
        const need = g && found && run && !sameRun(run, g.was) ? linesFor(g.edge, run, g.input, found.section) : null;
        if (!found || !run || !need || (!need.start && !need.end && !writtenBounds(found.section))) {
            this.forget(chart);
            this.layout();
            return;
        }
        this.choose(chart, run, this.renderer.lastText ?? '');
        chart.writeBounds(boundsOf(run, need, found.section, found.open, found.close));
    }

    /** Arrow keys on a grip or the handle: one place further or back; written once the keys pause. */
    private step(chart: ColumnChart, edge: Edge, delta: number) {
        if (this.gestures.get(chart)?.edge !== edge && !this.snaps(chart, edge)) return;
        const g = this.gestures.get(chart);
        if (!g) return;
        g.at = Math.max(0, Math.min(g.runs.length - 1, g.at + delta));
        this.choose(chart, g.runs[g.at]);
        const c = this.chosen.get(chart);
        if (c) c.timer = window.setTimeout(() => this.write(chart, g.at), 600);
    }

    /** The column chooses this bound by itself again: its line goes, the other bound's stays. */
    private automatic(chart: ColumnChart, edge: Edge) {
        const found = this.find(chart);
        const run = found && this.runNow(chart, found);
        this.gestures.delete(chart);
        this.forget(chart);
        if (!found || !run) return;
        const { start, end } = found.section;
        // An end above the chart needs its start line: without it both go.
        const keep = { start: edge !== 'start' && start !== null && !run.skip, end: edge !== 'end' && end !== null && !run.skip };
        chart.writeBounds(boundsOf(run, keep, found.section, found.open, found.close));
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
                const span = chart.el.isConnected ? b.span(b.el.getBoundingClientRect().top) : null;
                b.hover(y !== null && !!span && y >= span.top - 34 && y <= span.bottom + 24);
            }
        });
    }
}
