/*
 * 6.3.1: the controls around a chart in a note (the + beside a side and the
 * resize handles) stand outside the chart's edges. In Live Preview the code
 * block's box cuts what it draws outside (Obsidian gives every block widget
 * `contain: paint` with the important flag): columns.css lets it draw a
 * margin beyond its box (overflow-clip-margin). Where the note still leaves
 * too little room (a narrow pane, a chart as wide as the text), the + moves
 * nearer the chart or just inside its edge, and the handles move in.
 */

/** How far outside the chart's edge the + stands: from the edge to the +'s far side, px (columns.css). */
export const PLUS_OUT = 38;
/** The + is this wide, px. */
export const PLUS_SIZE = 22;
/** The resize handles reach this far past the chart's edge, px. */
export const HANDLE_OUT = 8;

/** Where the + of one side goes: outside at `offset` px from the edge to its far side, or inside the edge. */
export type PlusPlace = { side: 'out'; offset: number } | { side: 'in' };

/** The + for `room` px free between the chart's edge and the edge that would cut it. */
export function plusPlace(room: number): PlusPlace {
    if (room >= PLUS_OUT + 2) return { side: 'out', offset: PLUS_OUT };
    // Nearer the chart while a gap of 4 px is left between them, else inside.
    if (room >= PLUS_SIZE + 6) return { side: 'out', offset: Math.floor(room - 2) };
    return { side: 'in' };
}

/** The handles of a side move in when less room than they reach is free beyond the edge. */
export function handlesIn(room: number): boolean {
    return room < HANDLE_OUT;
}

/** A length in px from a computed overflow-clip-margin ("40px", "content-box 40px"); 0 when there is none. */
export function clipMarginPx(value: string): number {
    const m = /(-?\d+(?:\.\d+)?)px/.exec(value);
    return m ? Number(m[1]) : 0;
}

/**
 * The left and right edges (client px) beyond which the ancestors of `el`
 * cut what it draws: each ancestor that hides its overflow or contains its
 * paint, at its padding box (a paint containment or `overflow: clip` widened
 * by its overflow-clip-margin).
 */
export function clipEdges(el: HTMLElement): { left: number; right: number } {
    const win = el.ownerDocument.defaultView;
    let left = -Infinity;
    let right = Infinity;
    if (!win) return { left, right };
    for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
        const s = win.getComputedStyle(p);
        const paint = /paint|strict|content/.test(s.contain);
        if (s.overflowX === 'visible' && !paint) continue;
        const b = p.getBoundingClientRect();
        const margin = s.overflowX === 'visible' || s.overflowX === 'clip' ? clipMarginPx(s.getPropertyValue('overflow-clip-margin')) : 0;
        left = Math.max(left, b.left + p.clientLeft - margin);
        right = Math.min(right, b.left + p.clientLeft + p.clientWidth + margin);
    }
    return { left, right };
}
