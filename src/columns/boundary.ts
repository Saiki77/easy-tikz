/*
 * The boundary of a column (6.3), shown while the pointer is over the
 * column: a dotted line where it starts, a dashed line between the text and
 * the chart, and a × above the dividing line ("End this column": the chart
 * is centred again). Where the column starts and ends:
 *
 * - By itself (no line in the note): a small grip at that end of the
 *   dividing line; dragging it chooses another place, written on release
 *   only when the column would not take it by itself.
 * - Where the person put it (`%% column start %%`, `%% column end %%`): the
 *   start's grip is filled; the end has its line with the "Column ends"
 *   handle. A double-click gives the place back to the column.
 *
 * All snap between blocks: the layout (src/columns/reading.ts or live.ts)
 * gives the places once, when the drag starts, and lays the column out at
 * the chosen one as the pointer moves; releasing writes once. Arrow keys
 * move the bound one block. Drawn inside the chart's block element, from
 * the column's top and over the note's width; events stay here.
 */
import { setIcon } from 'obsidian';
import { t } from '../i18n';
import { Edge } from './plan';
import { COLUMN_GAP } from './size';

/** Where the column's parts are, in px from the column's top left. */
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
    /** The note has a `%% column end %%` line for this column (false: it ends by itself). */
    explicit: boolean;
    /** The start: 'set' by a `%% column start %%` line, 'auto' by the column itself, 'none' without text above to drag it to. */
    start: 'set' | 'auto' | 'none';
}

/** Where a drag of a bound may go, measured when it starts. */
export interface EdgeSnaps {
    /** Where the bound's line would be at each place (px from `origin`), from the top down. */
    at: number[];
    /** The place the bound has now. */
    now: number;
    /** The place the column takes by itself (-1: none of them). */
    auto: number;
    /** The client y the places count from now (the page may scroll during the drag); the column's top when left out. */
    origin?(): number;
}

export interface BoundaryHost {
    /** A drag of a bound starts: where it may go, or null. */
    snaps(edge: Edge): EdgeSnaps | null;
    /** During the drag: the bound is at place `i`. */
    dragTo(edge: Edge, i: number): void;
    /** The drag ended there: write the lines it needs, or none. Once. */
    drop(edge: Edge, i: number): void;
    /** Escape during the drag: the column as before. */
    cancel(): void;
    /** Arrow keys: the bound one block down (+1) or up (-1). */
    step(edge: Edge, delta: number): void;
    /** Double-click: the column chooses this bound by itself again (its line goes). */
    automatic(edge: Edge): void;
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
    private readonly handleLabel: HTMLElement;
    private readonly grip: HTMLButtonElement;
    private readonly startGrip: HTMLButtonElement;
    private readonly close: HTMLButtonElement;
    private geometry: ColumnGeometry | null = null;
    private drag: { id: number; edge: Edge; from: HTMLButtonElement; snaps: EdgeSnaps; at: number; grab: number; moved: boolean } | null = null;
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
        this.handleLabel = this.handle.createSpan({ text: t('plugin.columns.ends') });
        this.handle.setAttr('title', t('plugin.columns.endsHint'));
        // The automatic end: a grip at the bottom of the dividing line. A native
        // tooltip, as on the handle: Obsidian's own would stay over the text while the grip is dragged.
        this.grip = this.el.createEl('button', { cls: 'etz-col-end-grip', attr: { type: 'button', title: t('plugin.columns.grip') } });
        setIcon(this.grip, 'grip-horizontal');
        this.startGrip = this.el.createEl('button', { cls: ['etz-col-end-grip', 'etz-col-start-grip'], attr: { type: 'button', title: t('plugin.columns.startGrip') } });
        setIcon(this.startGrip, 'grip-horizontal');
        this.close = this.el.createEl('button', { cls: 'etz-col-close', text: '×', attr: { type: 'button', 'aria-label': t('plugin.columns.close'), 'data-tooltip-position': 'top' } });
        const buttons = [this.startGrip, this.handle, this.grip, this.close];
        for (const b of buttons) for (const type of KEEP) b.addEventListener(type, (e) => e.stopPropagation());
        this.close.addEventListener('click', () => this.host.close());
        this.handle.addEventListener('dblclick', (e) => {
            e.preventDefault();
            if (this.geometry?.explicit && !this.drag) this.host.automatic('end');
        });
        this.startGrip.addEventListener('dblclick', (e) => {
            e.preventDefault();
            if (this.geometry?.start === 'set' && !this.drag) this.host.automatic('start');
        });
        for (const b of [this.startGrip, this.handle, this.grip]) {
            const edge: Edge = b === this.startGrip ? 'start' : 'end';
            b.addEventListener('pointerdown', (e) => this.down(edge, b, e));
            b.addEventListener('pointermove', (e) => this.move(e));
            b.addEventListener('pointerup', (e) => this.up(e, false));
            b.addEventListener('pointercancel', (e) => this.up(e, true));
            b.addEventListener('keydown', (e) => this.key(edge, e));
        }
        for (const b of buttons) {
            b.addEventListener('focus', () => this.show());
            b.addEventListener('blur', () => this.show());
            // On the buttons themselves the boundary stays, wherever the column's area ends.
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
        const was = this.geometry;
        this.geometry = g;
        this.el.toggleClass('tikz-hidden', !g);
        if (!g) return;
        const right = g.side === 'right';
        const line = right ? g.width - g.chartW - COLUMN_GAP / 2 : g.chartW + COLUMN_GAP / 2;
        const textL = right ? 0 : line;
        const textR = right ? line : g.width;
        const d = this.drag?.edge === 'end' && this.drag.moved ? this.drag : null;
        const endY = d ? d.snaps.at[d.at] : g.textEnd;
        const bottom = Math.max(g.bottom, endY);
        this.el.setCssProps({
            '--etz-col-line': `${line}px`,
            '--etz-col-text-left': `${textL}px`,
            '--etz-col-text-width': `${Math.max(0, textR - textL)}px`,
            '--etz-col-bottom': `${bottom}px`,
            '--etz-col-end': `${endY}px`,
            // The grip sits at the bottom end of the dividing line, and follows the end while it is dragged.
            '--etz-col-grip': `${d && d.from === this.grip ? endY : bottom}px`,
        });
        // The end line was written or removed: the keyboard stays on the end, now the handle or the grip.
        if (was && was.explicit !== g.explicit && !this.drag) {
            const doc = this.el.ownerDocument;
            const from = g.explicit ? this.grip : this.handle;
            const to = g.explicit ? this.handle : this.grip;
            if (doc.activeElement === from) window.requestAnimationFrame(() => to.focus({ preventScroll: true }));
        }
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
        const g = this.geometry;
        const d = this.drag;
        const doc = this.el.ownerDocument;
        const focused = [this.startGrip, this.handle, this.grip, this.close].some((b) => b === doc.activeElement);
        const explicit = !!g && g.explicit;
        const ending = d?.edge === 'end';
        this.el.toggleClass('is-shown', !!g && (this.hovered || this.onButton || !!d || focused));
        this.el.toggleClass('is-dragging', !!d);
        // An end line only where the person put the end, or where a drag would put it (dotted on the automatic end).
        this.el.toggleClass('shows-end', explicit || ending);
        this.el.toggleClass('is-at-auto', ending && d.at === d.snaps.auto);
        this.el.toggleClass('shows-handle', ending ? d.from === this.handle : explicit);
        this.el.toggleClass('shows-grip', ending ? d.from === this.grip : !!g && !explicit);
        this.el.toggleClass('shows-start', !!g && g.start !== 'none');
        this.el.toggleClass('is-start-set', d?.edge === 'start' ? d.at !== d.snaps.auto : g?.start === 'set');
        this.grip.toggleClass('is-dragged', d?.from === this.grip);
        this.startGrip.toggleClass('is-dragged', d?.from === this.startGrip);
        this.handleLabel.setText(t(ending && d.at === d.snaps.auto ? 'plugin.columns.auto' : 'plugin.columns.ends'));
    }

    /** The pointer's place among the snaps, from where it took the bound. */
    private y(d: NonNullable<ColumnBoundary['drag']>, clientY: number): number {
        return clientY - (d.snaps.origin ? d.snaps.origin() : this.el.getBoundingClientRect().top) - d.grab;
    }

    private down(edge: Edge, from: HTMLButtonElement, e: PointerEvent) {
        e.stopPropagation();
        if (e.button !== 0 || this.drag) return;
        e.preventDefault();
        const snaps = this.host.snaps(edge);
        if (!snaps || !snaps.at.length) return;
        from.setPointerCapture(e.pointerId);
        const now = Math.max(0, Math.min(snaps.at.length - 1, snaps.now));
        const d = { id: e.pointerId, edge, from, snaps, at: now, grab: 0, moved: false };
        // The end's grip sits at the chart's bottom, which may be below the end of a short text: the pointer counts from
        // the place the bound has, so the column only changes when the pointer moves.
        d.grab = this.y(d, e.clientY) - snaps.at[now];
        this.drag = d;
        from.ownerDocument.addEventListener('keydown', this.escape, true);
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
        // The blocks above a bound never move with it, so the places measured at the start stay true.
        const at = this.nearest(d.snaps.at, this.y(d, e.clientY));
        if (at === d.at) return;
        d.at = at;
        d.moved = true;
        this.host.dragTo(d.edge, at);
        this.show();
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
        d.from.ownerDocument.removeEventListener('keydown', this.escape, true);
        if (d.from.hasPointerCapture(d.id)) d.from.releasePointerCapture(d.id);
        this.show();
        if (cancel || !d.moved) this.host.cancel();
        else this.host.drop(d.edge, d.at);
    }

    private readonly escape = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !this.drag) return;
        e.preventDefault();
        e.stopPropagation();
        this.finish(true);
    };

    private key(edge: Edge, e: KeyboardEvent) {
        e.stopPropagation();
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        this.host.step(edge, e.key === 'ArrowDown' ? 1 : -1);
    }
}
