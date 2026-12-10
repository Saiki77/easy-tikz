/*
 * The 3D box as the camera sees it, for the preview (src/renderer3d.ts),
 * drawn the way pgfplots draws it in the PDF: the faces that turn toward the
 * viewer, the edges drawn behind the surfaces (both faces at the back), the
 * outline drawn over them, the three edges at the front corner left out,
 * where the tick numbers go (outside the box, so no surface covers them),
 * and the grid lines on the faces at the back. Pure: no DOM, no Obsidian.
 *
 * Depth: the preview's `depth` of a point is -(toViewer . n) for the point
 * n in the normalized box (-1..1 per axis), so a larger depth is farther
 * from the viewer and the painter draws the largest depth first (farFirst).
 */

export type Vec3 = [number, number, number];

/** The direction toward the viewer for the preview's azimuth and elevation in degrees (the export's camera.toViewer). */
export function toViewer(azimuth: number, elevation: number): Vec3 {
    const a = (azimuth * Math.PI) / 180;
    const e = (elevation * Math.PI) / 180;
    return [-Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)];
}

/** Box lengths x : y : z: three finite numbers above 0, or null. Accepts an array or a text such as "1 2 0.6" or "1 x 2 x 0.6". */
export function boxRatioOf(value: unknown): Vec3 | null {
    const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.trim().split(/\s*(?:x|×|by|:|,|\s)\s*/i) : null;
    if (!parts || parts.length !== 3) return null;
    const r = parts.map((p) => (typeof p === 'number' ? p : typeof p === 'string' && p.trim() !== '' ? Number(p) : NaN));
    return r.every((v) => Number.isFinite(v) && v > 0) ? [r[0], r[1], r[2]] : null;
}

/** The stored box aspect as the renderer reads it: 'equal' (a cube), 'custom' (the lengths of boxRatio) or 'true' (the ranges). */
export function boxAspectOf(aspect: unknown): 'true' | 'equal' | 'custom' {
    return aspect === 'equal' || aspect === 'custom' ? aspect : 'true';
}

/**
 * Preview units per data unit on each axis, from the ranges (each above 0)
 * and the box aspect. The box is centred on 0 and its longest edge is 2:
 * 'equal' makes every edge 2 (a cube), 'true' gives the edges the
 * proportions of the ranges, 'custom' those of `ratio` (a cube when the
 * ratio is not valid).
 */
export function boxFactors(ranges: Vec3, aspect: string, ratio?: unknown): Vec3 {
    if (aspect === 'true') {
        const largest = Math.max(...ranges);
        return [2 / largest, 2 / largest, 2 / largest];
    }
    const lengths = (aspect === 'custom' && boxRatioOf(ratio)) || [1, 1, 1];
    const longest = Math.max(...lengths);
    return [0, 1, 2].map((k) => (2 * lengths[k]) / longest / ranges[k]) as Vec3;
}

/**
 * Width and height on screen, in preview units, of a box centred on 0 with
 * the half lengths `half`, seen from the azimuth and elevation in degrees
 * (the projection of renderer3d: right = nx cos a - ny sin a, up =
 * (nx sin a + ny cos a) sin e + nz cos e).
 */
export function projectedBox(half: Vec3, azimuth: number, elevation: number): { width: number; height: number } {
    const a = (azimuth * Math.PI) / 180;
    const e = (elevation * Math.PI) / 180;
    const [cosA, sinA, cosE, sinE] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a)), Math.abs(Math.cos(e)), Math.abs(Math.sin(e))];
    return {
        width: 2 * (half[0] * cosA + half[1] * sinA),
        height: 2 * ((half[0] * sinA + half[1] * cosA) * sinE + half[2] * cosE),
    };
}

/**
 * The share of the space inside the padding that the box itself may fill,
 * across and up; the rest is for the tick numbers and axis labels around it.
 * Set so a cube seen from the default view (azimuth 45°, elevation 30°)
 * keeps the size it had before 5.2.5 (0.28 of the shorter side per unit).
 */
export const BOX_FILL_ACROSS = 0.792;
export const BOX_FILL_UP = 0.881;

/**
 * Pixels per preview unit so the box, as seen from this view, fills the
 * space `availW` x `availH` (less the room for its labels) as far as it
 * can: a long box fills a wide chart, a tall one a narrow chart.
 */
export function boxFitScale(half: Vec3, azimuth: number, elevation: number, availW: number, availH: number): number {
    const seen = projectedBox(half, azimuth, elevation);
    const across = seen.width > 1e-9 ? (BOX_FILL_ACROSS * availW) / seen.width : Infinity;
    const up = seen.height > 1e-9 ? (BOX_FILL_UP * availH) / seen.height : Infinity;
    const scale = Math.min(across, up);
    return Number.isFinite(scale) && scale > 0 ? scale : 0.28 * Math.min(availW, availH);
}

/** Room the preview keeps free on each side of the space the box fits into (the title, numbers and axis names). */
export const SCREEN_PADDING = 40;

/** What the preview's camera reads of a chart (a RendererConfig has all of it). */
export interface ScreenInput {
    width: number;
    height: number;
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    zmin: number;
    zmax: number;
    rotationZ: number;
    rotationX: number;
    zoom3D?: number;
    /** 6.0 F4: a turning view turns from the chart's azimuth by this many degrees. */
    turn?: number;
    boxAspect: string;
    boxRatio?: unknown;
}

/** The preview's camera: where a point of the chart lands in the chart's own units (its width x height). */
export interface ScreenCamera {
    centerX: number;
    centerY: number;
    /** Chart units per preview unit. */
    scale: number;
    cosA: number;
    sinA: number;
    cosE: number;
    sinE: number;
    /** The middle of the box, in data units. */
    center: Vec3;
    /** Preview units per data unit (boxFactors). */
    factors: Vec3;
}

/**
 * The preview's camera for a 3D chart (renderer3d.ts draws with it): the box
 * centred in the chart, filling it as this view shows it. The export reads
 * it too, to put the labels of marked points on the sides the preview picks.
 */
export function screenCamera(c: ScreenInput): ScreenCamera {
    const availW = c.width - 2 * SCREEN_PADDING;
    const availH = c.height - 2 * SCREEN_PADDING;
    const zoom = Math.max(0.1, Math.min(10, c.zoom3D || 1));
    const turn = typeof c.turn === 'number' && Number.isFinite(c.turn) ? c.turn : 0;
    const az = ((c.rotationZ + turn) * Math.PI) / 180;
    const el = (c.rotationX * Math.PI) / 180;
    // Per-axis normalization (boxFactors): the box and surfaces share this space, centred on 0 with the longest
    // edge 2: 'equal' a cube, 'true' the proportions of the ranges, 'custom' those of boxRatio.
    const ranges: Vec3 = [c.xmax - c.xmin || 1, c.ymax - c.ymin || 1, c.zmax - c.zmin || 1];
    const factors = boxFactors(ranges, c.boxAspect, c.boxRatio);
    // The box fills the chart as this view shows it (as the PDF's box fills its paper): a long box fills a wide
    // chart. A cube seen from the default view keeps the size of before (BOX_FILL_*).
    const half: Vec3 = [Math.abs(factors[0] * ranges[0]) / 2, Math.abs(factors[1] * ranges[1]) / 2, Math.abs(factors[2] * ranges[2]) / 2];
    let scale = boxFitScale(half, c.rotationZ, c.rotationX, availW, availH) * zoom;
    // 6.0 F4: a turning view keeps one size all the way round (the smallest fit of its turn).
    if (c.turn !== undefined) {
        for (let k = 0; k < 12; k++) scale = Math.min(scale, boxFitScale(half, c.rotationZ + 30 * k, c.rotationX, availW, availH) * zoom);
    }
    return {
        centerX: c.width / 2,
        centerY: c.height / 2 + SCREEN_PADDING / 2,
        scale,
        cosA: Math.cos(az),
        sinA: Math.sin(az),
        cosE: Math.cos(el),
        sinE: Math.sin(el),
        center: [(c.xmin + c.xmax) / 2, (c.ymin + c.ymax) / 2, (c.zmin + c.zmax) / 2],
        factors,
    };
}

/** Where (x, y, z) lands: sx, sy in chart units, and its depth (larger is farther; see the top of this file). */
export function screenPoint(cam: ScreenCamera, x: number, y: number, z: number): { sx: number; sy: number; depth: number } {
    const nx = (x - cam.center[0]) * cam.factors[0];
    const ny = (y - cam.center[1]) * cam.factors[1];
    const nz = (z - cam.center[2]) * cam.factors[2];
    const rx = nx * cam.cosA - ny * cam.sinA;
    const ry = nx * cam.sinA + ny * cam.cosA;
    const ry2 = ry * cam.cosE - nz * cam.sinE;
    const rz2 = ry * cam.sinE + nz * cam.cosE;
    return { sx: cam.centerX + rx * cam.scale, sy: cam.centerY - rz2 * cam.scale, depth: ry2 };
}

/**
 * 6.3: the outline of points on screen, their convex hull, counter-clockwise
 * from the lowest left one. The preview clips its surfaces to the hull of
 * the box's corners, as pgfplots clips its plots to the box it draws.
 */
export function convexHull<T extends { sx: number; sy: number }>(points: readonly T[]): T[] {
    const pts = points.filter((p) => Number.isFinite(p.sx) && Number.isFinite(p.sy)).slice().sort((a, b) => a.sx - b.sx || a.sy - b.sy);
    if (pts.length < 3) return pts;
    const cross = (o: T, a: T, b: T) => (a.sx - o.sx) * (b.sy - o.sy) - (a.sy - o.sy) * (b.sx - o.sx);
    const lower: T[] = [];
    for (const p of pts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
    }
    const upper: T[] = [];
    for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
    }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** A surface as the cover test reads it: z = fn(x, y) over its x and y domain (fn null: it does not compile, and covers nothing). */
export interface CoverSurface {
    fn: ((x: number, y: number) => number) | null;
    x: readonly [number, number];
    y: readonly [number, number];
}

/** Steps along the ray from a point toward the viewer (hiddenBySurface). */
const COVER_STEPS = 160;

/**
 * 6.3.3: does a surface hide the point p from the viewer? The ray from p
 * toward the viewer runs through the box; the point is hidden when the ray
 * passes from one side of a surface to the other. `factors` scale the data
 * to the box's own space (boxFactors), `view` is toViewer there, and `near`
 * (in that space, where the longest edge is 2) is how far from the point
 * the test starts: a point on a surface is not hidden by that surface. The
 * export draws the hidden points before the surfaces, so they cover them
 * as the preview's depth order does.
 */
export function hiddenBySurface(p: Vec3, surfaces: readonly CoverSurface[], box: Box3, factors: Vec3, view: Vec3, near: number): boolean {
    // The ray in data units, for a step of 1 in the box's own space.
    const d: Vec3 = [view[0] / factors[0], view[1] / factors[1], view[2] / factors[2]];
    const lo = [box.xmin, box.ymin, box.zmin];
    const hi = [box.xmax, box.ymax, box.zmax];
    // How far the ray runs before it leaves the box.
    let reach = Infinity;
    for (let k = 0; k < 3; k++) {
        if (d[k] > 1e-12) reach = Math.min(reach, (hi[k] - p[k]) / d[k]);
        else if (d[k] < -1e-12) reach = Math.min(reach, (lo[k] - p[k]) / d[k]);
    }
    if (!Number.isFinite(reach) || reach <= near) return false;
    for (const s of surfaces) {
        if (!s.fn) continue;
        const [x0, x1] = s.x[0] <= s.x[1] ? s.x : [s.x[1], s.x[0]];
        const [y0, y1] = s.y[0] <= s.y[1] ? s.y : [s.y[1], s.y[0]];
        let side = 0;
        for (let i = 0; i <= COVER_STEPS; i++) {
            const t = near + ((reach - near) * i) / COVER_STEPS;
            const x = p[0] + d[0] * t;
            const y = p[1] + d[1] * t;
            if (x < x0 || x > x1 || y < y0 || y > y1) continue;
            const z = s.fn(x, y);
            if (!Number.isFinite(z)) continue;
            const g = p[2] + d[2] * t - z;
            const now = g > 0 ? 1 : g < 0 ? -1 : 0;
            if (!now) continue;
            if (side && now !== side) return true;
            side = now;
        }
    }
    return false;
}

/** Painter's order: farther first, so what is nearer covers it. */
export function farFirst(a: { depth: number }, b: { depth: number }): number {
    return b.depth - a.depth;
}

/** Corners by bits: bit 0 is x at its max, bit 1 is y, bit 2 is z. */
export const BOX_EDGES: ReadonlyArray<readonly [number, number]> = [
    // Floor (z min), top (z max), then the vertical edges.
    [0, 1], [1, 3], [3, 2], [2, 0],
    [4, 5], [5, 7], [7, 6], [6, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
];

/** A face: the axis it is normal to (0, 1, 2 for x, y, z) and its side (0 at the min, 1 at the max). */
export interface Face {
    axis: 0 | 1 | 2;
    side: 0 | 1;
}

/** Below this a face is seen edge-on and counts as a back face. */
const EDGE_ON = 1e-9;

/** True when the face turns toward the viewer. */
export function faceFront(view: Vec3, face: Face): boolean {
    return (face.side ? view[face.axis] : -view[face.axis]) > EDGE_ON;
}

/** True when the face turns away from the viewer (not edge-on). */
export function faceBack(view: Vec3, face: Face): boolean {
    return (face.side ? view[face.axis] : -view[face.axis]) < -EDGE_ON;
}

/** The two faces an edge between corners i and j lies on: the axes where both corners agree. */
export function edgeFaces(i: number, j: number): [Face, Face] {
    const faces: Face[] = [];
    for (const axis of [0, 1, 2] as const) {
        const bit = 1 << axis;
        if ((i & bit) === (j & bit)) faces.push({ axis, side: i & bit ? 1 : 0 });
    }
    return [faces[0], faces[1]];
}

/**
 * How an edge is drawn: `back` (both faces turn away: behind everything,
 * drawn before the surfaces), `outline` (one face each way: the box's
 * outline, drawn after them) or `hidden` (both faces turn toward the
 * viewer: the edges at the front corner, which pgfplots leaves out).
 */
export type EdgeKind = 'back' | 'outline' | 'hidden';

export function edgeKind(view: Vec3, i: number, j: number): EdgeKind {
    const [f, g] = edgeFaces(i, j);
    const a = faceFront(view, f);
    const b = faceFront(view, g);
    return a && b ? 'hidden' : a || b ? 'outline' : 'back';
}

/**
 * Where the tick numbers go, as the side (0 min, 1 max) of the coordinates
 * that stay fixed along each tick edge: x and y on the floor edges at the
 * faces that turn toward the viewer (the top edges when the floor itself
 * does, seen from below), z on the vertical outline edge further left on
 * screen. `cornerX` is the screen x of each corner (bits as BOX_EDGES).
 */
export interface TickSides {
    x: { y: 0 | 1; z: 0 | 1 };
    y: { x: 0 | 1; z: 0 | 1 };
    z: { x: 0 | 1; y: 0 | 1 };
}

export function tickSides(view: Vec3, cornerX: readonly number[]): TickSides {
    const xs: 0 | 1 = faceFront(view, { axis: 0, side: 1 }) ? 1 : 0;
    const ys: 0 | 1 = faceFront(view, { axis: 1, side: 1 }) ? 1 : 0;
    const zs: 0 | 1 = faceFront(view, { axis: 2, side: 0 }) ? 1 : 0;
    const verticals = [0, 1, 2, 3];
    const outline = verticals.filter((c) => edgeKind(view, c, c | 4) === 'outline');
    const pool = outline.length ? outline : verticals;
    const left = pool.reduce((best, c) => (cornerX[c] < cornerX[best] ? c : best));
    return {
        x: { y: ys, z: zs },
        y: { x: xs, z: zs },
        z: { x: left & 1 ? 1 : 0, y: left & 2 ? 1 : 0 },
    };
}

export interface Box3 {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    zmin: number;
    zmax: number;
}

/** One grid line in data coordinates. */
export interface GridLine {
    from: Vec3;
    to: Vec3;
    minor: boolean;
}

/**
 * Grid lines on the faces that turn away from the viewer (the floor and
 * the back walls, as pgfplots draws its 3D grid): on each such face, one
 * line across it at every value of its two axes that lies inside the box.
 * `major` and `minor` hold the values per axis (x, y, z); a minor value
 * that is also a major one is drawn once, as major.
 */
export function gridLines(view: Vec3, box: Box3, major: readonly number[][], minor: readonly number[][]): GridLine[] {
    const lo: Vec3 = [box.xmin, box.ymin, box.zmin];
    const hi: Vec3 = [box.xmax, box.ymax, box.zmax];
    const lines: GridLine[] = [];
    const inside = (axis: number, v: number) => {
        const tol = 1e-9 * Math.max(1, Math.abs(hi[axis] - lo[axis]));
        return v > lo[axis] + tol && v < hi[axis] - tol;
    };
    for (const axis of [0, 1, 2] as const) {
        for (const side of [0, 1] as const) {
            if (!faceBack(view, { axis, side })) continue;
            const fixed = side ? hi[axis] : lo[axis];
            const others = [0, 1, 2].filter((k) => k !== axis);
            for (const along of others) {
                const across = others.find((k) => k !== along) as number;
                const majors = (major[along] || []).filter((v) => inside(along, v));
                const minors = (minor[along] || []).filter((v) => inside(along, v) && !majors.some((m) => Math.abs(m - v) < 1e-9 * Math.max(1, Math.abs(v))));
                for (const [values, isMinor] of [[minors, true], [majors, false]] as const) {
                    for (const v of values) {
                        const from: Vec3 = [0, 0, 0];
                        const to: Vec3 = [0, 0, 0];
                        from[axis] = fixed;
                        to[axis] = fixed;
                        from[along] = v;
                        to[along] = v;
                        from[across] = lo[across];
                        to[across] = hi[across];
                        lines.push({ from, to, minor: isMinor });
                    }
                }
            }
        }
    }
    return lines;
}

/** The values from lo to hi on a step (rounded onto it), for ticks and grid lines. */
export function stepValues(lo: number, hi: number, step: number): number[] {
    if (!(step > 0) || !Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return [];
    const out: number[] = [];
    const first = Math.ceil(lo / step - 1e-9);
    for (let k = first; k * step <= hi + step * 1e-6 && out.length < 1000; k++) {
        const v = Number((k * step).toPrecision(12));
        out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    }
    return out;
}
