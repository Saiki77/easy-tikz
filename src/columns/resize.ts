/*
 * The resize handles of a chart in a note (6.3), like the edges of a pane:
 * four corners scale the picture, the left and right edges change its
 * width, the bottom edge its height (src/columns/size.ts has the numbers).
 * A drag draws draft frames, one per animation frame, and ends with a full
 * drawing and one write of the block; Escape puts the chart back. A
 * double-click goes back to the chart's natural width. The handles are
 * focusable: arrow keys resize in 10 px steps and write once the keys
 * pause. Their events stop here, so Live Preview never moves its cursor.
 * They are for a mouse, a pen and the keyboard: a finger scrolls the note
 * (6.3.9).
 */
import { t } from '../i18n';
import { uniqueId } from '../ui/kit';
import { HANDLES, Handle, SizeNow, SizeStart, Side, handleShown, isCorner, keyStep, readoutParts, resized, resizedLevel } from './size';

export type Placement = 'beside' | 'alone' | 'tooWide';

export interface ResizeHost {
    /** The element the handles, the readout and the guide go into (it holds the chart box). */
    readonly stage: HTMLElement;
    align(): Side;
    /** Where a resize starts from, measured now; null when the chart is not on the page. */
    start(): SizeStart | null;
    /** A frame of a resize: show the chart at `now` (draft quality). */
    frame(now: SizeNow, h: Handle): void;
    /** The resize ended: draw in full and write the block once. */
    commit(start: SizeStart, now: SizeNow, h: Handle): void;
    /** Escape: back to `start`. */
    cancel(start: SizeStart): void;
    /** Double-click: the chart's natural width. */
    natural(): void;
    /** The heights of the picture at which its bottom is level with the end of a block of the text beside it. */
    ends(): number[];
    /** How the chart sits in the note at shown width `w`. */
    placement(w: number, avail: number): Placement;
}

/** Keys pause this long before a keyboard resize is written. */
const KEY_WRITE_MS = 700;

const LABEL: Record<Handle, 'corner' | 'right' | 'left' | 'bottom'> = { nw: 'corner', ne: 'corner', sw: 'corner', se: 'corner', e: 'right', w: 'left', s: 'bottom' };

export class ResizeHandles {
    private readonly handles = new Map<Handle, HTMLElement>();
    private readonly readout: HTMLElement;
    private readonly guide: HTMLElement;
    private drag: { h: Handle; id: number; x: number; y: number; start: SizeStart; ends: number[]; now: SizeNow | null; raf: number | null; el: HTMLElement } | null = null;
    private keys: { h: Handle; start: SizeStart; dx: number; dy: number; now: SizeNow | null; timer: number | null } | null = null;

    constructor(private readonly host: ResizeHost) {
        const stage = host.stage;
        this.readout = stage.createDiv({ cls: 'etz-resize-readout', attr: { 'aria-live': 'polite' } });
        this.guide = stage.createDiv({ cls: 'etz-resize-guide' });
        this.guide.createSpan({ text: t('plugin.chart.resize.half') });
        for (const h of HANDLES) {
            const el = stage.createDiv({
                cls: ['etz-resize-handle', `etz-resize-${h}`].concat(isCorner(h) ? ['etz-resize-corner'] : []),
                attr: { tabindex: '0', role: 'separator', 'aria-orientation': h === 's' ? 'horizontal' : 'vertical', 'data-etz-handle': h },
            });
            // aria-labelledby, not aria-label: Obsidian shows a tooltip for every [aria-label] element.
            const name = el.createSpan({ cls: 'etz-sr-only', text: t(`plugin.chart.resize.${LABEL[h]}`) });
            name.id = uniqueId(`resize-${h}`);
            el.setAttr('aria-labelledby', name.id);
            this.handles.set(h, el);
            this.wire(h, el);
        }
        this.sync();
    }

    /** Handles on the free sides only (after the alignment changed). */
    sync() {
        const align = this.host.align();
        for (const [h, el] of this.handles) el.toggleClass('tikz-hidden', !handleShown(h, align));
    }

    /** A resize is under way (a drag, or arrow keys not yet written). */
    busy(): boolean {
        return !!this.drag || !!this.keys;
    }

    /** Focus a handle (after the block was written and drawn again). */
    focus(h: Handle) {
        this.handles.get(h)?.focus({ preventScroll: true });
    }

    destroy() {
        if (this.drag?.raf) window.cancelAnimationFrame(this.drag.raf);
        if (this.keys?.timer) window.clearTimeout(this.keys.timer);
        this.drag = null;
        this.keys = null;
    }

    private wire(h: Handle, el: HTMLElement) {
        // Live Preview would move its cursor into the block; the chart box would open the editor.
        for (const type of ['mousedown', 'click', 'touchstart']) el.addEventListener(type, (e) => e.stopPropagation());
        el.addEventListener('pointerdown', (e) => this.down(h, el, e));
        el.addEventListener('pointermove', (e) => this.move(e));
        el.addEventListener('pointerup', (e) => this.up(e));
        el.addEventListener('pointercancel', (e) => this.up(e, true));
        el.addEventListener('lostpointercapture', (e) => {
            if (this.drag && this.drag.id === e.pointerId) this.up(e);
        });
        el.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.host.natural();
        });
        el.addEventListener('keydown', (e) => this.key(h, e));
        el.addEventListener('blur', () => this.writeKeys());
    }

    private down(h: Handle, el: HTMLElement, e: PointerEvent) {
        e.stopPropagation();
        // 6.3.9: a finger scrolls the note: it cannot see the handles, and a swipe from an edge wrote a new size.
        if (e.pointerType === 'touch' || e.button !== 0 || this.drag) return;
        const start = this.host.start();
        if (!start) return;
        e.preventDefault();
        this.writeKeys();
        el.setPointerCapture(e.pointerId);
        this.drag = { h, id: e.pointerId, x: e.clientX, y: e.clientY, start, ends: this.host.ends(), now: null, raf: null, el };
        this.host.stage.addClass('etz-resizing');
        this.show(start, resized(start, h, 0, 0));
        el.ownerDocument.addEventListener('keydown', this.escape, true);
    }

    private move(e: PointerEvent) {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        e.stopPropagation();
        d.now = resizedLevel(d.start, d.h, e.clientX - d.x, e.clientY - d.y, d.ends);
        // One frame per animation frame, whatever the pointer sends.
        if (d.raf === null) {
            d.raf = window.requestAnimationFrame(() => {
                d.raf = null;
                if (this.drag !== d || !d.now) return;
                this.host.frame(d.now, d.h);
                this.show(d.start, d.now);
            });
        }
    }

    private up(e: PointerEvent, cancel = false) {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        e.stopPropagation();
        this.end(d, cancel);
    }

    private end(d: NonNullable<ResizeHandles['drag']>, cancel: boolean) {
        this.drag = null;
        if (d.raf !== null) window.cancelAnimationFrame(d.raf);
        d.el.ownerDocument.removeEventListener('keydown', this.escape, true);
        if (d.el.hasPointerCapture(d.id)) d.el.releasePointerCapture(d.id);
        this.hide();
        const now = d.now;
        if (cancel || !now) {
            if (now) this.host.cancel(d.start);
            return;
        }
        this.host.commit(d.start, now, d.h);
    }

    /** Escape during a drag: the chart goes back to where it was. */
    private readonly escape = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !this.drag) return;
        e.preventDefault();
        e.stopPropagation();
        this.end(this.drag, true);
    };

    private key(h: Handle, e: KeyboardEvent) {
        e.stopPropagation();
        if (e.key === 'Escape' && this.keys) {
            e.preventDefault();
            const k = this.keys;
            this.keys = null;
            if (k.timer !== null) window.clearTimeout(k.timer);
            this.hide();
            this.host.cancel(k.start);
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            this.writeKeys();
            return;
        }
        const step = keyStep(h, e.key, this.host.align());
        if (!step) return;
        e.preventDefault();
        if (this.keys && this.keys.h !== h) this.writeKeys();
        if (!this.keys) {
            const start = this.host.start();
            if (!start) return;
            this.keys = { h, start, dx: 0, dy: 0, now: null, timer: null };
            this.host.stage.addClass('etz-resizing');
        }
        const k = this.keys;
        k.dx += step.dx;
        k.dy += step.dy;
        k.now = resized(k.start, h, k.dx, k.dy);
        this.host.frame(k.now, h);
        this.show(k.start, k.now);
        if (k.timer !== null) window.clearTimeout(k.timer);
        k.timer = window.setTimeout(() => this.writeKeys(), KEY_WRITE_MS);
    }

    /** Arrow keys paused, or the handle lost the focus: write what they did. */
    private writeKeys() {
        const k = this.keys;
        if (!k) return;
        this.keys = null;
        if (k.timer !== null) window.clearTimeout(k.timer);
        this.hide();
        if (k.now) this.host.commit(k.start, k.now, k.h);
    }

    private show(start: SizeStart, now: SizeNow) {
        const { cm, percent } = readoutParts(now, start.avail);
        const place = this.host.placement(now.shownW, start.avail);
        this.readout.setText(t('plugin.chart.resize.readout', { size: cm, percent, place: t(now.level ? 'plugin.chart.resize.level' : `plugin.chart.resize.${place}`) }));
        this.guide.toggleClass('is-on', now.snapped);
        const h = this.drag?.h ?? this.keys?.h ?? 'e';
        this.guide.toggleClass('is-left', h.includes('w'));
    }

    private hide() {
        this.host.stage.removeClass('etz-resizing');
        this.guide.removeClass('is-on');
    }
}
