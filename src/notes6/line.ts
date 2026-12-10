/*
 * 6.3.3: where the dotted line of a formula with a chart goes (the setting
 * Highlight formulas in notes; formula.css draws it as a background of
 * MathJax's mjx-math, src/ui/formulaHover.ts measures the formula). Before,
 * the line sat on the bottom edge of that box: 9 to 10 px under an inline
 * formula (the box is the font's whole line), on the ink of a block formula,
 * through the lower part of an inline \dfrac. Now every formula has it
 * LINE_DROP under its baseline, as a text underline, so the formulas of one
 * text line have their lines at one height; a formula that reaches lower (a
 * fraction, a subscript, an integral) has it LINE_GAP under its lowest ink.
 * In em of the formula's font, so a zoom keeps it. Pure: no DOM.
 */

/** The line under the baseline, in em of the formula (brackets and descenders end 0.2 to 0.25 em under it). */
export const LINE_DROP = 0.36;
/** The line under the lowest ink of a formula that reaches lower, in em. With the drop above: ink down to 0.26 em under the baseline (brackets: 0.25) keeps the common height. */
export const LINE_GAP = 0.1;
/** The line's own height (formula.css), px. */
export const LINE_HEIGHT = 1.5;

/**
 * 6.3.3: the highlight (the setting Formula highlight style, Highlight): a
 * tint behind the formula in place of the line. It covers the band of a
 * line of text with brackets and a superscript (FILL_UP above the baseline, FILL_DOWN below),
 * so plain formulas of one text line have highlights of one height, and
 * reaches as far as the ink of a taller formula (a vector, a fraction),
 * FILL_PAD beyond it on each side. In em of the formula's font.
 */
export const FILL_UP = 0.9;
export const FILL_DOWN = 0.25;
export const FILL_PAD = 0.12;

/** A formula as it is measured, in px: MathJax's box (top, bottom, its bottom padding), the baseline, the lowest ink, the font size. */
export interface LineMeasure {
    top: number;
    bottom: number;
    base: number;
    ink: number;
    size: number;
    pad: number;
}

/** The measure of a formula with its highest ink (px), for the highlight. */
export interface FillMeasure extends LineMeasure {
    inkTop: number;
}

/**
 * Where the highlight goes, in em of the formula: `top` from the top of
 * MathJax's box down to the highlight (negative: it starts above the box),
 * and `bottom` from the bottom of the box up to its lower edge (negative:
 * it ends below the box).
 */
export function fillBox(m: FillMeasure): { top: number; bottom: number } {
    const top = Math.min(m.base - FILL_UP * m.size, m.inkTop) - FILL_PAD * m.size;
    const bottom = Math.max(m.base + FILL_DOWN * m.size, m.ink) + FILL_PAD * m.size;
    return { top: (top - m.top) / m.size, bottom: (m.bottom - bottom) / m.size };
}

/**
 * Where the dotted line goes, in em of the formula: `y` from the top of
 * MathJax's box to the line, and `room`, the bottom padding the box needs
 * when the line lies below it (`deep`; formula.css gives the room back, so
 * the formula takes no more room in its line).
 */
export function lineUnder(m: LineMeasure): { y: number; room: number; deep: boolean } {
    const at = Math.max(m.base + LINE_DROP * m.size, m.ink + LINE_GAP * m.size);
    const below = at + LINE_HEIGHT - m.bottom;
    return { y: (at - m.top) / m.size, room: (m.pad + Math.max(0, below)) / m.size, deep: below > 0 };
}

/** The colour of the highlight a user gets first with Custom (a marker's yellow). */
export const DEFAULT_MARK_COLOUR = '#f2c200';

/** A stored highlight colour as #rrggbb, or '' (the theme's accent) for anything else. */
export function markColour(value: unknown): string {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toLowerCase() : '';
}
