/*
 * 6.3: dragging labels into place in the editor's preview (2D). The
 * renderer marks what can move with `data-etz-place` (its key: `title`,
 * `x axis name`, `y axis name`, `legend`, `label of P1`, `label 2 of P1`)
 * and, for a label already put in place, `data-etz-auto` (the box where the
 * chart would put it). Hovering such a label shows a dashed ring around it;
 * dragging moves it with the pointer and shows a faint box at the chart's
 * own spot; letting go writes one place line (the label's centre in the
 * chart's numbers) as one edit with undo; a double click on a label put in
 * place gives it back to the chart. Escape cancels a drag.
 *
 * The drawing moves by an SVG transform until the next render replaces it,
 * so the label never jumps back between the release and the new picture.
 */
import type { RenderLayout } from '../renderer';
import type { DragLayerHandle, LayerBox } from './dragLayer';
import { Place, roundPlace } from '../places';

/** What the controller needs from the editor. */
export interface PlaceHost {
    /** The chart SVG on screen (2D), or null. */
    svg(): SVGElement | null;
    /** Its layout (plot rectangle and view), or null. */
    layout(): RenderLayout | null;
    /** The SVG's on-screen box: CSS px per viewBox unit and the client position of the viewBox origin. */
    screen(): { s: number; ox: number; oy: number } | null;
    overlay(): DragLayerHandle | null;
    /** Decimals of about one screen pixel of the view (what a place line keeps). */
    decimals(): number;
    /** CSS px a press moves before it drags. */
    threshold(): number;
    /** The chart holds a place for `key`. */
    placed(key: string): boolean;
    /** Put label `key` at `at` (null: give it back to the chart): one edit with undo. */
    commit(key: string, at: Place | null): void;
    /** The cursor over the chart: over a label, dragging one, or the chart's own. */
    cursor(kind: 'over' | 'dragging' | null): void;
    /** Escape cancels the drag while it runs (and closes nothing); returns the release. */
    trapEscape(onEscape: () => void): () => void;
}

interface Press {
    pointerId: number;
    startX: number;
    startY: number;
    key: string;
    /** The box of the label at the press (viewBox units). */
    box: LayerBox;
    /** Where the chart would put it (viewBox units): its box at the press, or data-etz-auto when it was put in place. */
    auto: LayerBox | null;
    moved: boolean;
    /** The drag so far, in viewBox units. */
    dx: number;
    dy: number;
    release: (() => void) | null;
}

const PLACE_ATTR = 'data-etz-place';
const AUTO_ATTR = 'data-etz-auto';
const MOVED_ATTR = 'data-etz-moved-from';

export class PlaceDrag {
    private press: Press | null = null;
    private hovered: string | null = null;

    constructor(private readonly host: PlaceHost) {}

    /** A label drag is running (a press on a label, moved or not). */
    active(): boolean {
        return this.press !== null;
    }

    /** The key of the label under `target`, or null. */
    keyAt(target: EventTarget | null): string | null {
        const svg = this.host.svg();
        if (!svg || !target || (target as Node).nodeType !== 1) return null;
        const hit = (target as Element).closest(`[${PLACE_ATTR}]`);
        if (!hit || !svg.contains(hit)) return null;
        const key = hit.getAttribute(PLACE_ATTR);
        return key && this.elements(key).length ? key : null;
    }

    /** A pointer without a button over the chart: the ring around the label under it. True when there is one. */
    hover(target: EventTarget | null): boolean {
        if (this.press) return true;
        const key = this.keyAt(target);
        if (key !== this.hovered) {
            this.hovered = key;
            this.host.overlay()?.labelRing(key ? this.boxOf(key) : null);
        }
        if (key) this.host.cursor('over');
        return key !== null;
    }

    /** The pointer left the chart. */
    leave(): void {
        if (this.press || !this.hovered) return;
        this.hovered = null;
        this.host.overlay()?.labelRing(null);
        this.host.cursor(null);
    }

    /** A press: on a label, it starts a label drag (true); elsewhere nothing (false). */
    down(e: PointerEvent): boolean {
        if (this.press) return true;
        const key = this.keyAt(e.target);
        if (!key) return false;
        const box = this.boxOf(key);
        if (!box) return false;
        e.preventDefault();
        this.press = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, key, box, auto: this.autoOf(key) ?? box, moved: false, dx: 0, dy: 0, release: null };
        this.hovered = key;
        this.host.overlay()?.labelRing(box);
        return true;
    }

    /** A move of the pressed pointer: the label follows once it passed the threshold. False for another pointer. */
    move(e: PointerEvent): boolean {
        const p = this.press;
        if (!p || p.pointerId !== e.pointerId) return false;
        const screen = this.host.screen();
        if (!screen) return true;
        if (!p.moved) {
            if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < this.host.threshold()) return true;
            p.moved = true;
            p.release = this.host.trapEscape(() => this.cancel());
            this.host.cursor('dragging');
            this.host.overlay()?.labelGhost(p.auto);
        }
        p.dx = (e.clientX - p.startX) / screen.s;
        p.dy = (e.clientY - p.startY) / screen.s;
        // The label stays on the chart, as the next picture draws it: what is let go is what shows.
        const keep = this.onCanvas(this.shifted(p.box, p.dx, p.dy));
        p.dx += keep.x;
        p.dy += keep.y;
        this.shift(p.key, p.dx, p.dy);
        this.host.overlay()?.labelRing(this.shifted(p.box, p.dx, p.dy));
        return true;
    }

    /** The pressed pointer let go (or the system took it): the place is written. False for another pointer. */
    up(e: PointerEvent, cancelled: boolean): boolean {
        const p = this.press;
        if (!p || p.pointerId !== e.pointerId) return false;
        if (cancelled || !p.moved) {
            this.cancel();
            return true;
        }
        const at = this.placeOf(this.shifted(p.box, p.dx, p.dy));
        this.end(false);
        if (at) this.host.commit(p.key, at);
        else this.restore(p.key);
        return true;
    }

    /** Escape, a lost pointer, a mode switch: the label goes back, nothing is written. */
    cancel(): void {
        const p = this.press;
        if (!p) return;
        this.restore(p.key);
        this.end(true);
    }

    /** A double click on a label put in place gives it back to the chart (true); elsewhere nothing (false). */
    dblclick(e: MouseEvent): boolean {
        // The pointer was captured by the chart: the event names the chart, the point names the label.
        const under = (e.target as Node | null)?.ownerDocument?.elementFromPoint(e.clientX, e.clientY) ?? null;
        const key = this.keyAt(under) ?? this.keyAt(e.target);
        if (!key || !this.host.placed(key)) return false;
        e.preventDefault();
        this.host.commit(key, null);
        return true;
    }

    /** A new picture: the drag goes on in it (moved the same way), and the ring finds its label again. */
    afterRender(): void {
        const p = this.press;
        if (p) {
            if (!this.elements(p.key).length) {
                this.end(true);
                return;
            }
            if (p.moved) this.shift(p.key, p.dx, p.dy);
            return;
        }
        if (this.hovered) {
            const box = this.boxOf(this.hovered);
            if (!box) this.hovered = null;
            this.host.overlay()?.labelRing(box);
        }
    }

    /** Forget everything (the editor closes or leaves 2D). */
    reset(): void {
        this.press?.release?.();
        this.press = null;
        this.hovered = null;
    }

    // ---------------------------------------------------------------- inside

    private end(clearRing: boolean): void {
        const p = this.press;
        p?.release?.();
        this.press = null;
        const overlay = this.host.overlay();
        overlay?.labelGhost(null);
        if (clearRing) {
            this.hovered = null;
            overlay?.labelRing(null);
            this.host.cursor(null);
        } else {
            // The label stays under the pointer: its ring follows it into the next picture (afterRender).
            this.host.cursor('over');
        }
    }

    /** Every element drawn for `key` (a label and its pill). */
    private elements(key: string): Element[] {
        const svg = this.host.svg();
        if (!svg) return [];
        return Array.from(svg.querySelectorAll(`[${PLACE_ATTR}]`)).filter((el) => el.getAttribute(PLACE_ATTR) === key);
    }

    /** The box (viewBox units) of what is drawn for `key`, as it shows on screen. */
    private boxOf(key: string): LayerBox | null {
        const screen = this.host.screen();
        if (!screen) return null;
        let box: LayerBox | null = null;
        for (const el of this.elements(key)) {
            const r = el.getBoundingClientRect();
            if (!(r.width > 0 || r.height > 0)) continue;
            const b = { x0: (r.left - screen.ox) / screen.s, y0: (r.top - screen.oy) / screen.s, x1: (r.right - screen.ox) / screen.s, y1: (r.bottom - screen.oy) / screen.s };
            box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
        }
        return box;
    }

    /** Where the chart would put `key` when it was put in place by hand (data-etz-auto), or null. */
    private autoOf(key: string): LayerBox | null {
        for (const el of this.elements(key)) {
            const v = el.getAttribute(AUTO_ATTR);
            if (!v) continue;
            const [x, y, w, h] = v.split(/\s+/).map(Number);
            if ([x, y, w, h].every(Number.isFinite)) return { x0: x, y0: y, x1: x + w, y1: y + h };
        }
        return null;
    }

    private shifted(b: LayerBox, dx: number, dy: number): LayerBox {
        return { x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy };
    }

    /**
     * The shift that keeps box `b` on the chart's canvas, a quarter of its
     * height in from the edges (at least the renderer's own margin, so the
     * new picture does not move it again).
     */
    private onCanvas(b: LayerBox): { x: number; y: number } {
        const layout = this.host.layout();
        if (!layout) return { x: 0, y: 0 };
        const e = 0.25 * Math.max(0, b.y1 - b.y0);
        const along = (lo: number, hi: number, min: number, max: number): number => {
            if (hi - lo > max - min) return (min + max) / 2 - (lo + hi) / 2;
            if (lo < min) return min - lo;
            if (hi > max) return max - hi;
            return 0;
        };
        return { x: along(b.x0, b.x1, e, layout.width - e), y: along(b.y0, b.y1, e, layout.height - e) };
    }

    /** Move what is drawn for `key` by (dx, dy) viewBox units, over the transform it was drawn with. */
    private shift(key: string, dx: number, dy: number): void {
        for (const el of this.elements(key)) {
            if (!el.hasAttribute(MOVED_ATTR)) el.setAttribute(MOVED_ATTR, el.getAttribute('transform') ?? '');
            const own = el.getAttribute(MOVED_ATTR) ?? '';
            el.setAttribute('transform', `translate(${round(dx)} ${round(dy)})${own ? ` ${own}` : ''}`);
        }
    }

    /** Back to the transform it was drawn with. */
    private restore(key: string): void {
        for (const el of this.elements(key)) {
            if (!el.hasAttribute(MOVED_ATTR)) continue;
            const own = el.getAttribute(MOVED_ATTR) ?? '';
            if (own) el.setAttribute('transform', own);
            else el.removeAttribute('transform');
            el.removeAttribute(MOVED_ATTR);
        }
    }

    /** The middle of a box (viewBox units) in the chart's numbers, rounded to about a screen pixel. */
    private placeOf(b: LayerBox): Place | null {
        const layout = this.host.layout();
        if (!layout || !(layout.plot.w > 0) || !(layout.plot.h > 0)) return null;
        const v = layout.view;
        const cx = (b.x0 + b.x1) / 2;
        const cy = (b.y0 + b.y1) / 2;
        const x = v.xmin + ((cx - layout.plot.x) / layout.plot.w) * (v.xmax - v.xmin);
        const y = v.ymax - ((cy - layout.plot.y) / layout.plot.h) * (v.ymax - v.ymin);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return roundPlace({ x, y }, this.host.decimals());
    }
}

function round(v: number): string {
    return String(Math.round(v * 100) / 100);
}
