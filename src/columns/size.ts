/*
 * Resizing a chart in a note like a pane (6.3). The four corners scale the
 * picture (only the width it is shown at changes); the left and right edges
 * change its width, the bottom edge its height. An edge changes the paper
 * size (`size W x H`), so the chart lays itself out again (ticks, legend and
 * labels refit, nothing stretches), and the canvas grows with the shown
 * size, so its letters keep their size on screen: the canvas has
 * previewSize px on its long side (SettingsManager.previewCanvas), and the
 * edge sets previewSize so that canvas px per shown px stay what they were.
 * Pure, with the numbers the settings use.
 */

/** The canvas: previewSize on the long side within these bounds (src/settings.ts). */
export const MIN_PREVIEW = 320;
export const MAX_PREVIEW = 1600;
/** Paper size bounds in cm (src/settings.ts). */
export const MIN_CM = 1;
export const MAX_CM = 100;
/** Narrowest chart in a note (px). */
export const MIN_SHOWN = 200;
/** Lowest and highest chart a bottom edge drags to (px). */
export const MIN_SHOWN_H = 100;
export const MAX_SHOWN_H = 1600;
/** A width within this many px of half the note snaps to half. */
export const SNAP_PX = 14;
/** A bottom edge within this many px of the end of a block of the text beside the chart snaps to it. */
export const SNAP_TEXT_PX = 9;
/** Text a column chart leaves beside it (px). */
export const MIN_TEXT_BESIDE = 240;
/** Room between a column chart and its text (px). */
export const COLUMN_GAP = 24;

/**
 * The setting Charts as columns from stored data: its own key, else the key it had before (textBeside, Text beside
 * narrow charts), so a person who switched that off keeps it off; on when neither is stored.
 */
export function columnsSetting(stored: { chartColumns?: unknown; columnsChosen?: unknown } | null | undefined): boolean {
    // 6.3.1: off unless the person switched it on. 6.3.0 had it on by default and saved that default with every other
    // setting, so a stored on counts only when the toggle set it (columnsChosen).
    return stored?.chartColumns === true && stored.columnsChosen === true;
}

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w' | 's';
export type Side = 'left' | 'center' | 'right';

export const HANDLES: readonly Handle[] = ['nw', 'ne', 'sw', 'se', 'e', 'w', 's'];

/** A corner handle scales the picture; an edge lays the chart out again. */
export const isCorner = (h: Handle): boolean => h.length === 2;

/** A chart against a side of the note shows handles on its free side only. */
export function handleShown(h: Handle, align: Side): boolean {
    if (align === 'left') return !h.includes('w');
    if (align === 'right') return !h.includes('e');
    return true;
}

/** What a resize starts from. */
export interface SizeStart {
    /** Paper in cm. */
    wCm: number;
    hCm: number;
    /** The canvas in px (previewCanvas). */
    canvasW: number;
    canvasH: number;
    /** The width the chart is shown at (px). */
    shownW: number;
    /** Room in the note (px). */
    avail: number;
    align: Side;
}

/** What a resize sets. */
export interface SizeNow {
    wCm: number;
    hCm: number;
    /** previewSize: the long side of the canvas. */
    preview: number;
    /** Shown width (px). */
    shownW: number;
    /** The width snapped to half the note. */
    snapped: boolean;
    /** The bottom edge snapped to the end of the text beside the chart (6.3.6). */
    level?: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const tenth = (v: number) => Math.round(v * 10) / 10;

/** previewSize for a canvas `canvasW` px wide on paper wCm x hCm. */
export function previewFor(canvasW: number, wCm: number, hCm: number): number {
    return Math.round(clamp((canvasW * Math.max(wCm, hCm)) / wCm, MIN_PREVIEW, MAX_PREVIEW));
}

/** The canvas of previewSize `preview` on paper wCm x hCm, as SettingsManager.previewCanvas draws it. */
export function canvasOf(preview: number, wCm: number, hCm: number): { w: number; h: number } {
    const long = clamp(Math.round(preview), MIN_PREVIEW, MAX_PREVIEW);
    const w = wCm >= hCm ? long : Math.round((long * wCm) / hCm);
    const h = wCm >= hCm ? Math.round((long * hCm) / wCm) : long;
    return { w: Math.max(140, w), h: Math.max(140, h) };
}

/** A shown width within the note, snapped to half of it when close. */
function fit(w: number, avail: number): { w: number; snapped: boolean } {
    const max = Math.max(MIN_SHOWN, avail);
    const v = clamp(w, MIN_SHOWN, max);
    if (avail > 0 && Math.abs(v - avail / 2) < SNAP_PX && avail / 2 >= MIN_SHOWN) return { w: Math.round(avail / 2), snapped: true };
    return { w: Math.round(v), snapped: false };
}

/**
 * The size after moving handle `h` by (dx, dy) px from where it was pressed.
 * A centred chart grows on both sides, so the edge under the pointer moves
 * the width twice as far.
 */
export function resized(start: SizeStart, h: Handle, dx: number, dy: number): SizeNow {
    const mult = start.align === 'center' ? 2 : 1;
    const grow = (h.includes('e') ? dx : h.includes('w') ? -dx : 0) * mult;
    const k = start.canvasW / Math.max(1, start.shownW);
    const preview0 = previewFor(start.canvasW, start.wCm, start.hCm);
    if (isCorner(h)) {
        // One to one: same paper, same canvas; the picture scales.
        const { w, snapped } = fit(start.shownW + grow, start.avail);
        return { wCm: start.wCm, hCm: start.hCm, preview: preview0, shownW: w, snapped };
    }
    if (h === 'e' || h === 'w') {
        const { w, snapped } = fit(start.shownW + grow, start.avail);
        // Same height on screen, new width: the paper's width follows, the canvas grows with it.
        const wCm = tenth(clamp((start.wCm * w) / start.shownW, MIN_CM, MAX_CM));
        return { wCm, hCm: start.hCm, preview: previewFor(k * w, wCm, start.hCm), shownW: w, snapped };
    }
    const shownH0 = (start.shownW * start.hCm) / start.wCm;
    const shownH = clamp(shownH0 + dy, MIN_SHOWN_H, MAX_SHOWN_H);
    const hCm = tenth(clamp((start.hCm * shownH) / shownH0, MIN_CM, MAX_CM));
    return { wCm: start.wCm, hCm, preview: previewFor(start.canvasW, start.wCm, hCm), shownW: start.shownW, snapped: false };
}

/**
 * A pointer move of handle `h` by (dx, dy): as `resized`, with the bottom edge level with the end of a block of the
 * text beside the chart when it comes close (`ends`: the heights of the picture where that is so).
 */
export function resizedLevel(start: SizeStart, h: Handle, dx: number, dy: number, ends: readonly number[]): SizeNow {
    const now = resized(start, h, dx, dy);
    if (h !== 's') return now;
    const from = (start.shownW * start.hCm) / start.wCm;
    const near = ends.filter((e) => e >= MIN_SHOWN_H && e <= MAX_SHOWN_H && Math.abs(e - from - dy) < SNAP_TEXT_PX);
    if (!near.length) return now;
    const end = near.reduce((a, b) => (Math.abs(b - from - dy) < Math.abs(a - from - dy) ? b : a));
    return { ...resized(start, h, dx, end - from), level: true };
}

/**
 * Arrow keys on a focused handle: the pointer move of one press. The width
 * changes 10 px per press (a centred chart grows on both sides, so 5 px per
 * side); the bottom edge takes Up and Down; a corner also takes Down to grow
 * and Up to shrink.
 */
export function keyStep(h: Handle, key: string, align: Side): { dx: number; dy: number } | null {
    if (h === 's') return key === 'ArrowDown' ? { dx: 0, dy: 10 } : key === 'ArrowUp' ? { dx: 0, dy: -10 } : null;
    const step = align === 'center' ? 5 : 10;
    const grow = h.includes('w') ? -step : step;
    if (key === 'ArrowRight') return { dx: step, dy: 0 };
    if (key === 'ArrowLeft') return { dx: -step, dy: 0 };
    if (isCorner(h) && key === 'ArrowDown') return { dx: grow, dy: 0 };
    if (isCorner(h) && key === 'ArrowUp') return { dx: -grow, dy: 0 };
    return null;
}

/**
 * The fields a resize writes: the paper and previewSize after an edge, and
 * displayWidth unless the chart is shown at its canvas width (then the
 * block needs none: that is the width it takes by itself). undefined
 * removes a field.
 */
export function sizePatch(start: SizeStart, now: SizeNow, h: Handle, hadWidth: boolean): Record<string, number | undefined> {
    const patch: Record<string, number | undefined> = {};
    if (!isCorner(h)) {
        if (now.wCm !== start.wCm) patch.size_x_cm = now.wCm;
        if (now.hCm !== start.hCm) patch.size_y_cm = now.hCm;
        patch.previewSize = now.preview;
    }
    const canvas = canvasOf(now.preview, now.wCm, now.hCm);
    const natural = Math.abs(canvas.w - now.shownW) <= 1 && now.shownW <= start.avail;
    if (natural && (hadWidth || !isCorner(h))) patch.displayWidth = undefined;
    else if (!natural) patch.displayWidth = now.shownW;
    return patch;
}

/** The chart may be a column: aligned to a side, and the note leaves room for text beside it. */
export function columnFits(align: Side, shownW: number, avail: number): boolean {
    return align !== 'center' && avail - shownW >= MIN_TEXT_BESIDE;
}

/** The readout during a drag: "9.8 × 7 cm · 56 %" and how the chart sits in the note. */
export function readoutParts(now: SizeNow, avail: number): { cm: string; percent: number } {
    const f = (v: number) => String(tenth(v));
    return { cm: `${f(now.wCm)} × ${f(now.hCm)}`, percent: avail > 0 ? Math.round((100 * now.shownW) / avail) : 100 };
}
