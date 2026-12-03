/*
 * The boundary of a column (6.3), shown while the pointer is over the
 * column: a dotted line where it starts, a dashed line between the text and
 * the chart, and a × at the top of the dividing line ("End this column": the
 * chart is centred again). How the column ends:
 *
 * - By itself (no `%% column end %%` line in the note): no end line and no
 *   handle. A small grip at the bottom end of the dividing line shows when
 *   the pointer is on that spot; dragging it chooses another end, written on
 *   release only when it differs from the automatic end.
 * - Where the person put it (the line is in the note): the end line with the
 *   "Column ends" handle. Dragging the handle moves the line; letting go on
 *   the automatic end removes it, and so does a double-click on the handle.
 *
 * Both snap between blocks: the layout (src/columns/reading.ts or live.ts)
 * measures where the column would end after each block once, when the drag
 * starts, with the automatic end among them, and lays the column out at the
 * chosen block as the pointer moves; releasing writes once. Arrow keys on
 * the grip or the handle move the end one block. Drawn inside the chart's
 * block element, which sits at the column's top and spans the note's width;
 * events stay here.
 */
import { setIcon } from 'obsidian';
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
    /** The note has a `%% column end %%` line for this column (false: it ends by itself). */
    explicit: boolean;
}

/** Where a drag of the end may go, measured when it starts. */
export interface EndSnaps {
    /** Where the end line would be after each block that may sit beside the chart (px from the block element's top). */
    at: number[];
    /** The snap of the automatic end (the column ending by itself). */
    auto: number;
}

export interface BoundaryHost {
    /** A drag of the end starts: where it may go, or null. */
    snaps(): EndSnaps | null;
    /** During the drag: the column ends after block `i`. */
    dragTo(i: number): void;
    /** The drag ended there: write the end line, remove it (the automatic end), or nothing. Once. */
    drop(i: number): void;
    /** Escape during the drag: the column as before. */
    cancel(): void;
    /** Arrow keys on the grip or the handle: the end one block down (+1) or up (-1). */
    step(delta: number): void;
    /** Double-click on the handle: the column ends by itself again (the end line goes). */
    automatic(): void;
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
    private readonly close: HTMLButtonElement;
    private geometry: ColumnGeometry | null = null;
    private drag: { id: number; from: HTMLButtonElement; snaps: number[]; auto: number; at: number; top: number } | null = null;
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
        // The automatic end: a grip at the bottom of the dividing line, seen when the pointer is on it. A native
        // tooltip, as on the handle: Obsidian's own would stay over the text while the grip is dragged.
        this.grip = this.el.createEl('button', { cls: 'etz-col-end-grip', attr: { type: 'button', title: t('plugin.columns.grip') } });
        setIcon(this.grip, 'grip-horizontal');
        this.close = this.el.createEl('button', { cls: 'etz-col-close', text: '×', attr: { type: 'button', 'aria-label': t('plugin.columns.close'), 'data-tooltip-position': 'top' } });
        const buttons = [this.handle, this.grip, this.close];
        for (const b of buttons) for (const type of KEEP) b.addEventListener(type, (e) => e.stopPropagation());
        this.close.addEventListener('click', () => this.host.close());
        this.handle.addEventListener('dblclick', (e) => {
            e.preventDefault();
            if (this.geometry?.explicit && !this.drag) this.host.automatic();
        });
        for (const b of [this.handle, this.grip]) {
            b.addEventListener('pointerdown', (e) => this.down(b, e));
            b.addEventListener('pointermove', (e) => this.move(e));
            b.addEventListener('pointerup', (e) => this.up(e, false));
            b.addEventListener('pointercancel', (e) => this.up(e, true));
            b.addEventListener('keydown', (e) => this.key(e));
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
        const d = this.drag;
        const endY = d ? d.snaps[d.at] : g.textEnd;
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
        if (was && was.explicit !== g.explicit && !d) {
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
        const focused = doc.activeElement === this.handle || doc.activeElement === this.grip || doc.activeElement === this.close;
        const explicit = !!g && g.explicit;
        this.el.toggleClass('is-shown', !!g && (this.hovered || this.onButton || !!d || focused));
        this.el.toggleClass('is-dragging', !!d);
        // An end line only where the person put the end, or where a drag would put it (dotted on the automatic end).
        this.el.toggleClass('shows-end', explicit || !!d);
        this.el.toggleClass('is-at-auto', !!d && d.at === d.auto);
        this.el.toggleClass('shows-handle', d ? d.from === this.handle : explicit);
        this.el.toggleClass('shows-grip', d ? d.from === this.grip : !!g && !explicit);
        this.handleLabel.setText(t(d && d.at === d.auto ? 'plugin.columns.auto' : 'plugin.columns.ends'));
    }

    private down(from: HTMLButtonElement, e: PointerEvent) {
        e.stopPropagation();
        if (e.button !== 0 || this.drag) return;
        e.preventDefault();
        const snaps = this.host.snaps();
        if (!snaps || !snaps.at.length) return;
        from.setPointerCapture(e.pointerId);
        const top = this.el.getBoundingClientRect().top;
        const auto = Math.max(0, Math.min(snaps.at.length - 1, snaps.auto));
        this.drag = { id: e.pointerId, from, snaps: snaps.at, auto, at: this.nearest(snaps.at, e.clientY - top), top };
        this.host.dragTo(this.drag.at);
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
        // The blocks above the end never move, so the snap points measured at the start stay true.
        d.top = this.el.getBoundingClientRect().top;
        const at = this.nearest(d.snaps, e.clientY - d.top);
        if (at === d.at) return;
        d.at = at;
        this.host.dragTo(at);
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
