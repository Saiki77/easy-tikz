/*
 * The boundary of a column (6.3), shown while the pointer is over the
 * column: a dotted line where it starts, a dashed line between the text and
 * the chart, the line where it ends with the "Column ends" handle, and a ×
 * at the top of the dividing line ("End this column": the chart is centred
 * again). The handle snaps between blocks: the layout (src/columns/reading.ts
 * or live.ts) measures where the column would end after each block once,
 * when the drag starts, and lays the column out at the chosen block as the
 * pointer moves; releasing writes the end line once. Arrow keys move the end
 * one block. Drawn inside the chart's block element, which sits at the
 * column's top and spans the note's width; events stay here.
 */
import { t } from '../i18n';
import { COLUMN_GAP } from './size';

/** Where the column's parts are, in px from the top left of the chart's block element. */
export interface ColumnGeometry {
    side: 'left' | 'right';
    /** Width of the block element (the note's text width). */
    width: number;
    /** Width of the chart. */
    chartW: number;
    /** Where the column's text ends. */
    textEnd: number;
    /** The column's bottom: the chart's or the text's, whichever is lower. */
    bottom: number;
}

export interface BoundaryHost {
    /** A drag of the end starts: where the end line would be after each block that may sit beside the chart, or null. */
    snaps(): number[] | null;
    /** During the drag: the column ends after block `i`. */
    dragTo(i: number): void;
    /** The drag ended there: write the end line (once). */
    drop(i: number): void;
    /** Escape during the drag: the column as before. */
    cancel(): void;
    /** Arrow keys on the handle: the end one block down (+1) or up (-1). */
    step(delta: number): void;
    /** ×: end this column (the chart stands alone, centred). */
    close(): void;
}

const KEEP = ['mousedown', 'click', 'dblclick', 'touchstart'];

export class ColumnBoundary {
    readonly el: HTMLElement;
    private readonly start: HTMLElement;
    private readonly divider: HTMLElement;
    private readonly end: HTMLElement;
    private readonly handle: HTMLButtonElement;
    private readonly close: HTMLButtonElement;
    private geometry: ColumnGeometry | null = null;
    private drag: { id: number; snaps: number[]; at: number; top: number } | null = null;
    private hovered = false;
    private onButton = false;

    constructor(
        parent: HTMLElement,
        private readonly host: BoundaryHost
    ) {
        this.el = parent.createDiv({ cls: 'etz-col-layer' });
        this.start = this.el.createDiv({ cls: 'etz-col-start' });
        this.divider = this.el.createDiv({ cls: 'etz-col-divider' });
        this.end = this.el.createDiv({ cls: 'etz-col-end' });
        this.handle = this.el.createEl('button', { cls: 'etz-col-handle', attr: { type: 'button' } });
        this.handle.createSpan({ cls: 'etz-col-grip', text: '⋯', attr: { 'aria-hidden': 'true' } });
        this.handle.createSpan({ text: t('plugin.columns.ends') });
        this.handle.setAttr('title', t('plugin.columns.endsHint'));
        this.close = this.el.createEl('button', { cls: 'etz-col-close', text: '×', attr: { type: 'button', 'aria-label': t('plugin.columns.close'), 'data-tooltip-position': 'top' } });
        for (const b of [this.handle, this.close]) for (const type of KEEP) b.addEventListener(type, (e) => e.stopPropagation());
        this.close.addEventListener('click', () => this.host.close());
        this.handle.addEventListener('pointerdown', (e) => this.down(e));
        this.handle.addEventListener('pointermove', (e) => this.move(e));
        this.handle.addEventListener('pointerup', (e) => this.up(e, false));
        this.handle.addEventListener('pointercancel', (e) => this.up(e, true));
        this.handle.addEventListener('keydown', (e) => this.key(e));
        this.handle.addEventListener('focus', () => this.show());
        this.handle.addEventListener('blur', () => this.show());
        this.close.addEventListener('focus', () => this.show());
        this.close.addEventListener('blur', () => this.show());
        // On the buttons themselves the boundary stays, wherever the column's area ends.
        for (const b of [this.handle, this.close]) {
            b.addEventListener('pointerenter', () => {
                this.onButton = true;
                this.show();
            });
            b.addEventListener('pointerleave', () => {
                this.onButton = false;
                this.show();
            });
        }
    }

    /** Lay the boundary out, or hide it (null: no column). */
    place(g: ColumnGeometry | null) {
        this.geometry = g;
        this.el.toggleClass('tikz-hidden', !g);
        if (!g) return;
        const right = g.side === 'right';
        const line = right ? g.width - g.chartW - COLUMN_GAP / 2 : g.chartW + COLUMN_GAP / 2;
        const textL = right ? 0 : line;
        const textR = right ? line : g.width;
        const endY = this.drag ? this.drag.snaps[this.drag.at] : g.textEnd;
        this.el.setCssProps({
            '--etz-col-line': `${line}px`,
            '--etz-col-text-left': `${textL}px`,
            '--etz-col-text-width': `${Math.max(0, textR - textL)}px`,
            '--etz-col-bottom': `${Math.max(g.bottom, endY)}px`,
            '--etz-col-end': `${endY}px`,
        });
        this.show();
    }

    /** The pointer is over the column (or not). */
    hover(on: boolean) {
        if (on === this.hovered) return;
        this.hovered = on;
        this.show();
    }

    /** The column's area on screen, given the block element's box: top and bottom (px), for the hover. */
    span(top: number): { top: number; bottom: number } | null {
        const g = this.geometry;
        return g ? { top, bottom: top + Math.max(g.bottom, g.textEnd) } : null;
    }

    busy(): boolean {
        return !!this.drag;
    }

    private show() {
        const d = this.el.ownerDocument;
        const focused = d.activeElement === this.handle || d.activeElement === this.close;
        this.el.toggleClass('is-shown', !!this.geometry && (this.hovered || this.onButton || !!this.drag || focused));
        this.el.toggleClass('is-dragging', !!this.drag);
    }

    private down(e: PointerEvent) {
        e.stopPropagation();
        if (e.button !== 0 || this.drag) return;
        e.preventDefault();
        const snaps = this.host.snaps();
        if (!snaps || !snaps.length) return;
        this.handle.setPointerCapture(e.pointerId);
        const top = this.el.getBoundingClientRect().top;
        this.drag = { id: e.pointerId, snaps, at: this.nearest(snaps, e.clientY - top), top };
        this.host.dragTo(this.drag.at);
        this.handle.ownerDocument.addEventListener('keydown', this.escape, true);
        this.show();
    }

    private nearest(snaps: number[], y: number): number {
        let best = 0;
        for (let i = 1; i < snaps.length; i++) if (Math.abs(snaps[i] - y) < Math.abs(snaps[best] - y)) best = i;
        return best;
    }

    private move(e: PointerEvent) {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        e.stopPropagation();
        // The blocks above the end never move, so the snap points measured at the start stay true.
        d.top = this.el.getBoundingClientRect().top;
        const at = this.nearest(d.snaps, e.clientY - d.top);
        if (at === d.at) return;
        d.at = at;
        this.host.dragTo(at);
    }

    private up(e: PointerEvent, cancel: boolean) {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        e.stopPropagation();
        this.finish(cancel);
    }

    private finish(cancel: boolean) {
        const d = this.drag;
        if (!d) return;
        this.drag = null;
        this.handle.ownerDocument.removeEventListener('keydown', this.escape, true);
        if (this.handle.hasPointerCapture(d.id)) this.handle.releasePointerCapture(d.id);
        this.show();
        if (cancel) this.host.cancel();
        else this.host.drop(d.at);
    }

    private readonly escape = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !this.drag) return;
        e.preventDefault();
        e.stopPropagation();
        this.finish(true);
    };

    private key(e: KeyboardEvent) {
        e.stopPropagation();
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        this.host.step(e.key === 'ArrowDown' ? 1 : -1);
    }
}
