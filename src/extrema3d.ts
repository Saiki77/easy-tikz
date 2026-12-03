/*
 * The critical points of a surface z = f(x, y) (6.3): its minima, maxima and
 * saddle points, which `with its extrema` marks. Newton's method on the
 * gradient from a grid of starts, with numerical derivatives; the Hessian
 * says the kind. The preview (src/renderer3d.ts), the LaTeX export
 * (src/export.ts), the surface card and the AI checker all take the points
 * from surfaceExtrema, so they mark the same ones. Where a point's label
 * goes (placeLabels) is decided here too, in the preview's units, so the
 * export puts each label on the same side. Pure: no DOM, no Obsidian.
 */
import type { Function3DParameters } from './types';
import type { MathContext } from './mathcontext';
import type { SceneIssue } from './scene';
import { Lru, formatFixed } from './expr';
import { t as msg } from './i18n';

export type CriticalKind = 'min' | 'max' | 'saddle';

export interface CriticalPoint {
    x: number;
    y: number;
    z: number;
    kind: CriticalKind;
}

export interface CriticalResult {
    /** The points marked, minima first, then maxima, then saddle points, each from left to right. */
    points: CriticalPoint[];
    /** How many were found before the cap (more than points.length when it cut some). */
    found: number;
}

/** Starts per axis of the grid Newton's method runs from. */
export const CRITICAL_GRID = 13;
/** At most this many points are marked per surface; an info problem says when more were found. */
export const MAX_CRITICAL_POINTS = 40;

/** Newton steps from one start. Quadratic convergence needs far fewer; a start that has not settled by then is dropped. */
const MAX_STEPS = 60;
/** The gradient's step (central differences), as a share of the larger side of the domain. */
const GRAD_STEP = 1e-6;
/** The Hessian's step (second differences): larger, so rounding does not swamp the curvature. */
const HESS_STEP = 1e-3;
/** A Newton step may move at most this share of the larger side (keeps a start from flying off). */
const MAX_STEP = 0.25;
/** A start that wanders this share of a side outside the domain is given up. */
const OUTSIDE = 0.25;
/** Converged: the last step was shorter than this share of the larger side. */
const STEP_TOL = 1e-9;
/** Two points closer than this share of the larger side are one point. */
const SAME = 1e-5;

/** Kind order of the result: the extrema first (the cap keeps them), then the saddle points. */
const KIND_ORDER: Record<CriticalKind, number> = { min: 0, max: 1, saddle: 2 };

interface Derivs {
    f: number;
    gx: number;
    gy: number;
    fxx: number;
    fxy: number;
    fyy: number;
}

/**
 * The critical points of `f` on [x0, x1] x [y0, y1] (and, with `z`, with a
 * height in that range): Newton's method on the gradient from a grid of
 * `grid` x `grid` starts, numerical derivatives, duplicates merged, sorted
 * into minimum (det H > 0, fxx > 0), maximum (det H > 0, fxx < 0) and saddle
 * point (det H < 0). Degenerate points (det H about 0: a plane, a flat
 * valley, x^4 + y^4 at 0) are left out, and so is anything next to a pole or
 * a NaN. At most `max` points (MAX_CRITICAL_POINTS) are returned.
 */
export function criticalPoints(
    f: (x: number, y: number) => number,
    xr: [number, number],
    yr: [number, number],
    opts: { z?: [number, number]; grid?: number; max?: number } = {}
): CriticalResult {
    const none: CriticalResult = { points: [], found: 0 };
    const [x0, x1] = xr;
    const [y0, y1] = yr;
    if (![x0, x1, y0, y1].every(Number.isFinite) || !(x1 > x0) || !(y1 > y0)) return none;
    const n = Math.max(2, Math.floor(opts.grid ?? CRITICAL_GRID));
    const max = Math.max(0, Math.floor(opts.max ?? MAX_CRITICAL_POINTS));
    const sx = x1 - x0;
    const sy = y1 - y0;
    const side = Math.max(sx, sy);
    const hg = GRAD_STEP * side;
    const hh = HESS_STEP * side;

    // The starts, and how far f moves over the domain (the scale of "small" for the gradient and the curvature).
    const starts: Array<[number, number]> = [];
    let lo = Infinity;
    let hi = -Infinity;
    let big = 0;
    for (let i = 0; i < n; i++) {
        const x = x0 + (sx * i) / (n - 1);
        for (let j = 0; j < n; j++) {
            const y = y0 + (sy * j) / (n - 1);
            starts.push([x, y]);
            const v = f(x, y);
            if (!Number.isFinite(v)) continue;
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
            big = Math.max(big, Math.abs(v));
        }
    }
    if (!(hi >= lo)) return none;
    // A surface that does not move at all has no critical point worth marking.
    const span = hi - lo;
    if (!(span > 1e-12 * Math.max(1, big))) return none;
    /** A curvature below this is no curvature (a plane, rounding noise). */
    const flatCurve = (1e-4 * span) / (side * side);
    /** A gradient below this is zero. */
    const flatSlope = (1e-5 * span) / side;

    const derivs = (x: number, y: number): Derivs | null => {
        const c = f(x, y);
        const xp = f(x + hg, y);
        const xm = f(x - hg, y);
        const yp = f(x, y + hg);
        const ym = f(x, y - hg);
        const Xp = f(x + hh, y);
        const Xm = f(x - hh, y);
        const Yp = f(x, y + hh);
        const Ym = f(x, y - hh);
        const pp = f(x + hh, y + hh);
        const pm = f(x + hh, y - hh);
        const mp = f(x - hh, y + hh);
        const mm = f(x - hh, y - hh);
        const all = [c, xp, xm, yp, ym, Xp, Xm, Yp, Ym, pp, pm, mp, mm];
        if (!all.every(Number.isFinite)) return null;
        // Next to a pole or a jump the values leap by far more than the surface moves elsewhere.
        for (const v of all) if (Math.abs(v - c) > span) return null;
        return {
            f: c,
            gx: (xp - xm) / (2 * hg),
            gy: (yp - ym) / (2 * hg),
            fxx: (Xp - 2 * c + Xm) / (hh * hh),
            fyy: (Yp - 2 * c + Ym) / (hh * hh),
            fxy: (pp - pm - mp + mm) / (4 * hh * hh),
        };
    };
    /** det H, or 0 when the Hessian is too small or too near singular to trust. */
    const detOf = (d: Derivs): number => {
        const size = Math.abs(d.fxx) + Math.abs(d.fyy) + 2 * Math.abs(d.fxy);
        if (!(size > flatCurve)) return 0;
        const det = d.fxx * d.fyy - d.fxy * d.fxy;
        return Math.abs(det) > 1e-6 * size * size ? det : 0;
    };

    const tolX = 1e-9 * sx;
    const tolY = 1e-9 * sy;
    const found: CriticalPoint[] = [];
    for (const [sx0, sy0] of starts) {
        let x = sx0;
        let y = sy0;
        let settled = false;
        for (let k = 0; k < MAX_STEPS; k++) {
            const d = derivs(x, y);
            if (!d) break;
            const det = d.fxx * d.fyy - d.fxy * d.fxy;
            if (detOf(d) === 0) break;
            let dx = (d.fyy * d.gx - d.fxy * d.gy) / det;
            let dy = (d.fxx * d.gy - d.fxy * d.gx) / det;
            const len = Math.hypot(dx, dy);
            if (!Number.isFinite(len)) break;
            if (len > MAX_STEP * side) {
                dx *= (MAX_STEP * side) / len;
                dy *= (MAX_STEP * side) / len;
            }
            x -= dx;
            y -= dy;
            if (x < x0 - OUTSIDE * sx || x > x1 + OUTSIDE * sx || y < y0 - OUTSIDE * sy || y > y1 + OUTSIDE * sy) break;
            if (len <= STEP_TOL * side) {
                settled = true;
                break;
            }
        }
        if (!settled) continue;
        if (x < x0 - tolX || x > x1 + tolX || y < y0 - tolY || y > y1 + tolY) continue;
        x = Math.min(x1, Math.max(x0, x));
        y = Math.min(y1, Math.max(y0, y));
        const d = derivs(x, y);
        if (!d || Math.hypot(d.gx, d.gy) > flatSlope) continue;
        const det = detOf(d);
        if (det === 0) continue;
        if (opts.z && !(d.f >= opts.z[0] - 1e-9 * (opts.z[1] - opts.z[0]) && d.f <= opts.z[1] + 1e-9 * (opts.z[1] - opts.z[0]))) continue;
        if (found.some((p) => Math.abs(p.x - x) <= SAME * side && Math.abs(p.y - y) <= SAME * side)) continue;
        found.push({ x, y, z: d.f, kind: det < 0 ? 'saddle' : d.fxx > 0 ? 'min' : 'max' });
    }
    found.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.x - b.x || a.y - b.y);
    return { points: found.slice(0, max), found: found.length };
}

// ------------------------------------------------------------ surfaces

/** The box of a 3D chart: the view in x and y, and its z range. */
export interface Box3D {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    zmin: number;
    zmax: number;
}

/** The marked points of one surface with Extrema on. */
export interface SurfaceExtrema {
    surface: Function3DParameters;
    /** Its place in functions3D. */
    index: number;
    /** Its name, or "Surface n" as the preview's problems call it. */
    source: string;
    points: CriticalPoint[];
    found: number;
}

/** Points of surfaces already searched, by formula, ranges and the values of what the formula reads (sliders, functions it calls). */
const CACHE = new Lru<string, CriticalResult>(64);

/** The x or y range a surface's points are looked for in: its own domain (the view when it has none or a broken one) within the view. */
function rangeIn(math: MathContext, src: string | undefined, view: [number, number]): [number, number] | null {
    const own = src && String(src).trim() ? math.domain(src, view) : view;
    const a = Math.max(Math.min(own[0], own[1]), view[0]);
    const b = Math.min(Math.max(own[0], own[1]), view[1]);
    return Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : null;
}

/**
 * The critical points of one surface inside the box (its x and y range
 * within the view, z within the z range), cached by formula, ranges and
 * the slider values it reads. Null when it draws nothing (no formula, a
 * broken one).
 */
export function surfacePoints(surface: Function3DParameters, math: MathContext, box: Box3D): CriticalResult | null {
    const expression = String(surface.expression ?? '');
    if (!expression.trim()) return null;
    let fn: (x: number, y: number) => number;
    try {
        fn = math.fn2(expression);
    } catch {
        // The preview reports a broken formula on its field.
        return null;
    }
    const xr = rangeIn(math, surface.xDomain, [box.xmin, box.xmax]);
    const yr = rangeIn(math, surface.yDomain, [box.ymin, box.ymax]);
    if (!xr || !yr) return { points: [], found: 0 };
    const z: [number, number] = [Math.min(box.zmin, box.zmax), Math.max(box.zmin, box.zmax)];
    const key = [expression, xr.join(':'), yr.join(':'), z.join(':'), math.depsKey([expression])].join('|');
    const hit = CACHE.get(key);
    if (hit) return hit;
    const result = criticalPoints(fn, xr, yr, { z });
    CACHE.set(key, result);
    return result;
}

/**
 * The points of every shown surface with Extrema on (`with its extrema`),
 * and an info problem for each surface with more than MAX_CRITICAL_POINTS.
 */
export function surfaceExtrema(surfaces: readonly Function3DParameters[] | undefined, math: MathContext, box: Box3D): { list: SurfaceExtrema[]; issues: SceneIssue[] } {
    const list: SurfaceExtrema[] = [];
    const issues: SceneIssue[] = [];
    // The renderer's config: functions3D is always a list (normalizeSurfaces).
    (surfaces ?? []).forEach((surface, index) => {
        if (!surface || surface.hidden || surface.extrema !== true) return;
        const result = surfacePoints(surface, math, box);
        if (!result) return;
        const source = surface.name || msg('problems.render.surface', { n: index + 1 });
        list.push({ surface, index, source, points: result.points, found: result.found });
        if (result.found > result.points.length) {
            issues.push({ source, message: msg('problems.scene.extremaCapped', { found: result.found, max: result.points.length }), severity: 'info' });
        }
    });
    return { list, issues };
}

/** The radius of a point's dot in the preview (its `large` marker), which the labels keep off. */
export const EXTREMUM_RADIUS = 5.5;

/** The palette colour of each kind: low cold, high warm, and the saddle between them. */
export const KIND_COLOUR: Record<CriticalKind, string> = { min: 'blue', max: 'red', saddle: 'orange' };

/** The word a point's label starts with. Chart text, so English in every interface language (as 2D's min and max). */
export const KIND_WORD: Record<CriticalKind, string> = { min: 'min', max: 'max', saddle: 'saddle' };

/** A point's label: `min`, or with its values `min (1, -1, -4)` (two decimals at most). */
export function criticalLabel(p: CriticalPoint, values: boolean): string {
    if (!values) return KIND_WORD[p.kind];
    const v = (n: number) => formatFixed(n, 2);
    return `${KIND_WORD[p.kind]} (${v(p.x)}, ${v(p.y)}, ${v(p.z)})`;
}

// ------------------------------------------------------------ labels

/** Where a label sits next to its point: north east (the usual place), north west, ..., east, west, north, south. */
export type LabelSide = 'ne' | 'nw' | 'se' | 'sw' | 'e' | 'w' | 'n' | 's';

/** The sides a label tries, in order. */
export const LABEL_SIDES: readonly LabelSide[] = ['ne', 'nw', 'se', 'sw', 'e', 'w', 'n', 's'];

/** The size of a label in the preview's units: about this wide per character, this tall, this far from its dot. */
export const LABEL_CHAR_WIDTH = 6.2;
export const LABEL_HEIGHT = 13;
export const LABEL_GAP = 2;

export interface LabelItem {
    /** The dot's centre and radius, in the preview's units. */
    x: number;
    y: number;
    r: number;
    /** The label's text (its size is estimated from its length, the same in the preview and the export). */
    text: string;
}

export interface Rect {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

/** The box of a label of `w` x `h` on `side` of a dot at (x, y) with radius r. */
export function labelRect(item: { x: number; y: number; r: number }, side: LabelSide, w: number, h: number): Rect {
    const off = item.r + LABEL_GAP;
    const left = side === 'nw' || side === 'sw' || side === 'w' ? item.x - off - w : side === 'n' || side === 's' ? item.x - w / 2 : item.x + off;
    const top = side === 'ne' || side === 'nw' || side === 'n' ? item.y - off - h : side === 'se' || side === 'sw' || side === 's' ? item.y + off : item.y - h / 2;
    return { x0: left, y0: top, x1: left + w, y1: top + h };
}

/** The width of a label's text, estimated from its length. */
export function labelWidth(text: string): number {
    return Array.from(text).length * LABEL_CHAR_WIDTH;
}

function overlap(a: Rect, b: Rect): number {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? w * h : 0;
}

/**
 * A side for each label, so labels keep off each other and off the dots:
 * each takes the first side (in LABEL_SIDES order) where its box meets no
 * dot, no label placed before it and stays inside `frame`; when every side
 * meets something, the side where it meets least.
 */
export function placeLabels(items: readonly LabelItem[], frame?: Rect): LabelSide[] {
    const dots: Rect[] = items.map((it) => ({ x0: it.x - it.r, y0: it.y - it.r, x1: it.x + it.r, y1: it.y + it.r }));
    const placed: Rect[] = [];
    return items.map((it, i) => {
        if (!it.text) return 'ne';
        const w = labelWidth(it.text);
        let best: LabelSide = 'ne';
        let bestCost = Infinity;
        for (const side of LABEL_SIDES) {
            const r = labelRect(it, side, w, LABEL_HEIGHT);
            let cost = 0;
            for (let k = 0; k < dots.length; k++) if (k !== i) cost += overlap(r, dots[k]);
            for (const p of placed) cost += overlap(r, p);
            if (frame) {
                const inside = overlap(r, frame);
                cost += w * LABEL_HEIGHT - inside;
            }
            if (cost < bestCost - 1e-9) {
                best = side;
                bestCost = cost;
            }
            if (cost === 0) break;
        }
        placed.push(labelRect(it, best, w, LABEL_HEIGHT));
        return best;
    });
}
