import { RendererConfig, Colormap, Function3DParameters, MarkerSize, AnnotationSize } from './types';
import { LABEL_LOCALS, MathContext, labelDisplayText } from './mathcontext';
// 6.0 A
import { valueDefinitions } from './values/defs';
import { ArrowHeads, Scene3D, SceneIssue, computeScene3D, edgeLabelSide3D } from './scene';
import { COLOR_MAP, THICKNESS_MAP, resolveCssColor } from './colors';
import { colormapCss, colormapRange, colormapRgb, isColormap, rgbCss } from './colormaps';
import { BOX_EDGES, SCREEN_PADDING, convexHull, edgeKind, farFirst, gridLines, screenCamera, stepValues, tickSides, toViewer } from './box3d';
import { MESH_OPACITY, opacityValue } from './opacity';
import { AxisTicks, axisTicks } from './ticks';
import { niceInterval, stripLatex, hexToRgb, rgbStringToRgb } from './util';
import { t as msg } from './i18n';
// 6.0 F4: the clock in 3D (a turning view, curves that draw themselves) and the look of long curves.
import { clockTime } from './motion6/clock';
import { themedColor, traceFraction } from './motion6/liveprims';
// 6.0 entrances: the objects of a step that comes in enter by kind (a surface rises from the floor).
import { EntranceKind, StepEntrance, labelStart, popDelay, riseAt, rippleOpacity, toolKind } from './motion6/entrances';
import type { Tool } from './types';
// 6.2.1: the axes, one by one (Axis lines, Axis numbers)
import { CLEAN_COLOURS, CLEAN_VARS, NUMBER_PT } from './look';
// 6.3
import { EXTREMUM_RADIUS, KIND_COLOUR, LABEL_HEIGHT, LabelItem, criticalLabel, labelRect, labelWidth, placeLabels, surfaceExtrema } from './extrema3d';


/** Room above the box for the title (box3d.ts SCREEN_PADDING on every side). */
const PADDING_TOP = SCREEN_PADDING;

/** Default surface sampling resolution per axis. */
const DEFAULT_GRID_SAMPLES = 40;
/** Most surface samples per axis the preview draws (the Samples slider stops here too). */
export const MAX_PREVIEW_SAMPLES_3D = 120;

/** Default target number of major ticks per 3D axis. */
const DEFAULT_TARGET_TICKS = 5;

/** Tick marks: length of a mark, distance of its label from the axis, and the label's font size (px). */
const TICK_LENGTH = 6;
const TICK_LABEL_OFFSET = 14;
const TICK_FONT_SIZE = 10;
/** The box a tick label needs, to tell when two would overlap: px per character, height, and air on each side. */
const TICK_CHAR_WIDTH = 6;
const TICK_LABEL_HEIGHT = 11;
const TICK_LABEL_GAP = 3.5;
/** 6.2.1: small numbers (the setting Axis numbers) are this much of the large ones, as 7 pt to 10 pt in 2D and the export. */
const SMALL_TICKS = NUMBER_PT.small / NUMBER_PT.large;
/** 6.2.1: the opacity of the front and the back edges of the box in thin lines (the clean look's light grey, full at the front). */
const THIN_EDGE_OPACITY = { front: 1, back: 0.55 };

/**
 * Planes are split into PLANE_CELLS x PLANE_CELLS cells that are depth
 * sorted together with the surface quads, so a surface visibly pokes through
 * a cutting plane instead of the whole plane being painted on top of it.
 * The cut between plane and surface is a staircase of these cells: 48 per
 * side keeps its steps at about 2 % of the plane (24 gave steps that showed
 * in every screenshot), for about 4 ms per frame on the example chart.
 */
const PLANE_CELLS = 48;

/** Marker radius in px per points-tool size (same sizes as the 2D preview). */
const MARKER_RADIUS: Record<MarkerSize, number> = { small: 3, normal: 4, large: 5.5 };

const ANNOTATION_FONT_SIZE: Record<AnnotationSize, number> = { small: 10, normal: 12, large: 15 };

/**
 * Surface shading is looked up from this many precomputed levels instead of
 * formatting an rgb() string per quad and frame. 256 levels are finer than
 * the integer channel steps, so the result is the same.
 */
const SHADE_LEVELS = 256;

const NO_TOOLS: Scene3D = { points: [], segments: [], planes: [], issues: [], derived: {} };

/** 6.3: renderers made so far, for unique clip path ids. */
let clipCount = 0;

interface Quad {
    p0x: number; p0y: number;
    p1x: number; p1y: number;
    p2x: number; p2y: number;
    p3x: number; p3y: number;
    depth: number;
    /** Resolved fill: shaded by height (or a colour map) for surface quads, flat for plane cells. */
    fill: string;
    /** Resolved edge colour: the base colour, a wireframe's colour-map colour, or the neutral facet line of a surface with a map. */
    stroke: string;
    wireframe: boolean;
    opacity: number;
    /** Opacity of the mesh lines of a filled surface quad (0: none). */
    mesh: number;
    /**
     * -1 for surface quads; for plane cells the plane's index. Consecutive
     * cells of one plane are filled as a single path so their shared edges
     * do not show anti-aliasing seams through the translucent fill.
     */
    plane: number;
    /**
     * 6.3: a marked critical point of a surface, painted in depth order with
     * the facets: the dot's radius, its centre at (p0x, p0y), filled in
     * `fill` with a ring in `stroke`. Absent for facets and plane cells.
     */
    dot?: number;
}

/** 6.3: the label of a marked critical point, drawn over everything, on the side placeLabels chose. */
interface ExtremumLabel {
    /** The left (align 'start'), middle or right end of the text, and its baseline. */
    x: number;
    y: number;
    text: string;
    color: string;
    align: 'start' | 'middle' | 'end';
}

interface SurfaceData {
    key: string;
    samples: number;
    xs: Float64Array;
    ys: Float64Array;
    zs: Float64Array;
}

interface ProjectedPoint {
    sx: number;
    sy: number;
    depth: number;
}

interface BoxEdge {
    p1Idx: number;
    p2Idx: number;
    /** 'back': behind everything, drawn before the surfaces; 'front': the outline, drawn after them (see box3d.edgeKind). */
    layer: 'back' | 'front';
}

interface GridSegment {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    minor: boolean;
}

interface TickEdge {
    /** Endpoints in screen space (for axis label placement at midpoint). */
    p1: ProjectedPoint;
    p2: ProjectedPoint;
    /** Coordinate values that stay constant along this edge. */
    fixedA: number;
    fixedB: number;
    /** Unit vector in screen space pointing away from the box centroid. */
    outwardX: number;
    outwardY: number;
}

/** One tick of an axis in screen space. `text` is null when the label would overlap another one. */
interface TickMark {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    labelX: number;
    labelY: number;
    text: string | null;
}

interface ColorInfo {
    /** Concrete CSS colour (theme variables resolved). */
    css: string;
    rgb: { r: number; g: number; b: number } | null;
    /** Height shades (SHADE_LEVELS entries, built on first use); null when `css` is not parseable. */
    shades: string[] | null;
}

/** Border of a plane tool, stroked on top of the sorted quads. */
interface PlaneOutline {
    pts: ProjectedPoint[];
    color: string;
    opacity: number;
}

/** One projected segment leg. Screen-space endpoints are already shortened under arrow heads. */
interface SegmentMark {
    x1: number; y1: number;
    x2: number; y2: number;
    color: string;
    width: number;
    dashed: boolean;
    /** Arrow head triangles as [tipX, tipY, leftX, leftY, rightX, rightY]. */
    heads: number[][];
    /** 6.0 entrances: the opacity of a leg that fades or ripples in (absent: 1). */
    alpha?: number;
}

/** 6.0 F4: one projected leg of a long curve (a solution); legs are drawn in batches by depth. */
interface CurveLeg {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    width: number;
    dashed: boolean;
    depth: number;
    /** 6.0 entrances: the opacity of a leg that fades in or out (absent: 1). */
    alpha?: number;
}

/** 6.0 F4: legs of a curve of one depth band and colour as one path; far bands fainter. */
interface CurveBatch {
    color: string;
    width: number;
    dashed: boolean;
    alpha: number;
    /** 6.0 entrances: the legs' own opacity (part of the batch's alpha). */
    own: number;
    /** Points as x1, y1, x2, y2 per leg, joined where a leg starts at the last one's end. */
    legs: number[];
}

/**
 * 6.0 F4: legs (x1, y1, x2, y2 each) as smooth paths: where a leg starts at
 * the end of the one before, the joint is a quadratic curve from the middle
 * of one leg to the middle of the next (the export draws the curve `smooth`).
 */
function curvePath(L: number[], pen: { move(x: number, y: number): void; line(x: number, y: number): void; quad(cx: number, cy: number, x: number, y: number): void }): void {
    for (let i = 0; i < L.length; i += 4) {
        const mx = (L[i] + L[i + 2]) / 2;
        const my = (L[i + 1] + L[i + 3]) / 2;
        const joined = i > 0 && L[i] === L[i - 2] && L[i + 1] === L[i - 1];
        if (joined) pen.quad(L[i], L[i + 1], mx, my);
        else {
            if (i > 0) pen.line(L[i - 2], L[i - 1]);
            pen.move(L[i], L[i + 1]);
            pen.line(mx, my);
        }
    }
    if (L.length >= 4) pen.line(L[L.length - 2], L[L.length - 1]);
}

/** 6.0 F4: long curves are drawn in this many depth bands, the farthest at this opacity. */
const CURVE_BANDS = 6;
const CURVE_FAR_ALPHA = 0.5;

interface MarkerMark {
    sx: number;
    sy: number;
    r: number;
    color: string;
    /** Plain text (LaTeX stripped); '' for none. */
    label: string;
    /** 6.0 entrances: the opacity of the marker and of its label, and how far below its spot the label is (px); absent: 1, 1, 0. */
    alpha?: number;
    labelAlpha?: number;
    labelDy?: number;
    /** 6.0 entrances: the radius the label sits beside while the point pops (absent: r). */
    labelR?: number;
}

interface TextMark {
    x: number;
    y: number;
    text: string;
    color: string;
    fontSize: number;
    align: 'start' | 'middle' | 'end';
    /** 6.0 entrances: the opacity of a label that rises in (absent: 1). */
    alpha?: number;
}

/** Mix `rgb` toward white by height: t = 0 (lowest) keeps 30 % of the colour, t = 1 all of it. */
function shadeRgb(rgb: { r: number; g: number; b: number }, t: number): string {
    const factor = 0.3 + t * 0.7;
    const r = Math.round(rgb.r * factor + 255 * (1 - factor));
    const g = Math.round(rgb.g * factor + 255 * (1 - factor));
    const b = Math.round(rgb.b * factor + 255 * (1 - factor));
    return `rgb(${r},${g},${b})`;
}

/** Each colour map at SHADE_LEVELS heights, built on first use (the maps never change). */
const MAP_SHADES = new Map<Colormap, string[]>();
/** The mesh lines of a map at the same heights: each colour 20 % toward black, as pgfplots' `mapped color!80!black`. */
const MAP_EDGE_SHADES = new Map<Colormap, string[]>();

function mapEdgeShades(map: Colormap): string[] {
    let shades = MAP_EDGE_SHADES.get(map);
    if (!shades) {
        shades = [];
        for (let k = 0; k < SHADE_LEVELS; k++) shades.push(rgbCss(colormapRgb(map, k / (SHADE_LEVELS - 1)).map((c) => c * 0.8)));
        MAP_EDGE_SHADES.set(map, shades);
    }
    return shades;
}

/** A fill at least this opaque counts as solid: its facets also get a stroke in their own colour, so no background shows between them. */
const SOLID = 0.999;

function mapShades(map: Colormap): string[] {
    let shades = MAP_SHADES.get(map);
    if (!shades) {
        shades = [];
        for (let k = 0; k < SHADE_LEVELS; k++) shades.push(colormapCss(map, k / (SHADE_LEVELS - 1)));
        MAP_SHADES.set(map, shades);
    }
    return shades;
}

function errorMessage(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}

/**
 * Context for a config rendered without one (inline notes). Memoized by
 * MathContext.create, which also applies the current parameter values.
 */
function contextFromConfig(config: RendererConfig): MathContext {
    return MathContext.create({
        parameters: config.parameters,
        functions: config.functions,
        variables: config.variables,
        toolNames: (Array.isArray(config.tools) ? config.tools : []).map((t) => t.name),
        // 6.0 A: let definitions.
        values: valueDefinitions(config.tools),
    });
}

/**
 * Stateful 3D renderer with two output paths:
 *  - `renderSvg(config)`: mutates a pool of `<path>` elements inside a
 *    persistent SVG. Use for the idle / settled state where Copy SVG and
 *    Copy PNG need a queryable DOM tree.
 *  - `renderCanvas(config)`: paints to a `<canvas>` with no DOM ops in the
 *    inner loop. Use during continuous interaction (drag, wheel, slider).
 *
 * Both paths share the same data cache and the same project + sort pass.
 * The renderer owns a root `<div>` that contains both the SVG and the
 * canvas; the modal attaches the root once and the renderer toggles which
 * sibling is visible.
 */
export class SVG3DRenderer {
    /**
     * Problems found during the last render: surface expression / domain
     * errors (source = surface name, field 'expression' | 'xDomain' |
     * 'yDomain'), the 3D scene's issues, and label positions (source
     * 'label:<index>', field 'x' | 'y' | 'z' | 'text').
     */
    issues: SceneIssue[] = [];

    private root: HTMLDivElement;
    private svg: SVGSVGElement;
    private backgroundRect: SVGRectElement;
    private surfaceGroup: SVGGElement;
    private backAxesGroup: SVGGElement;
    private toolsGroup: SVGGElement;
    private frontAxesGroup: SVGGElement;
    private annotationsGroup: SVGGElement;
    private titleEl: SVGTextElement;

    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;

    /** Path pool reused across renders (one per surface quad or per run of plane cells). */
    private surfacePool: SVGPathElement[] = [];

    /** Sampled data per surface index. */
    private dataCache: Map<number, SurfaceData> = new Map();

    // Camera state (refreshed per render).
    private config: RendererConfig | null = null;

    /** The config of the render in progress (set first thing by prepareScene). */
    private requireConfig(): RendererConfig {
        if (!this.config) throw new Error('3D renderer used before a config was set');
        return this.config;
    }
    private centerX = 0;
    private centerY = 0;
    private scale = 1;
    private cosA = 1;
    private sinA = 0;
    private cosE = 1;
    private sinE = 0;
    // Per-axis normalization (applied before rotation). Set by `prepareScene`
    // based on `config.boxAspect`. In 'equal' mode each factor is 2/<axis range>
    // so the box is a unit cube; in 'true' mode all three use 2/maxRange so the
    // box reflects data proportions while still fitting the canvas.
    private xCenter = 0;
    private yCenter = 0;
    private zCenter = 0;
    private xNormFactor = 1;
    private yNormFactor = 1;
    private zNormFactor = 1;

    private sxBuf = new Float64Array(0);
    private syBuf = new Float64Array(0);
    private depthBuf = new Float64Array(0);

    /** Most recent gathered + sorted quad list (surfaces and plane cells). Set by `prepareScene`. */
    private quads: Quad[] = [];

    /** Projected tool marks and texts. Set by `prepareScene`, drawn by either path. */
    private planeOutlines: PlaneOutline[] = [];
    private segmentMarks: SegmentMark[] = [];
    // 6.0 F4
    private curveBatches: CurveBatch[] = [];
    /** Heads of curves that draw themselves (the canvas, while the clock runs). */
    private curveHeads: MarkerMark[] = [];
    /** The last 3D scene and what it was made from: a frame that only turns the view or moves the clock reuses it. */
    private sceneMemo: { key: string; scene: Scene3D } | null = null;
    private frames = 0;
    private frameSum = 0;
    /** Canvas pixels per config unit, across and down (6.0 F4: measured as shown). */
    private canvasScale: [number, number] = [1, 1];
    private dark = false;
    private markerMarks: MarkerMark[] = [];
    /** 6.3: the labels of the marked critical points of surfaces (their dots are in `quads`). */
    private extremumLabels: ExtremumLabel[] = [];
    private annotationMarks: TextMark[] = [];
    // 6.0 entrances
    /** The entrances of this frame (null: nothing moves). */
    private ent: StepEntrance | null = null;
    /** The tools that come in or leave in this frame, by name. */
    private moving = new Map<string, Tool>();
    private titleText = '';

    /** Box geometry. Refreshed per render via `prepareBox`. */
    private boxCorners: ProjectedPoint[] = [];
    /** 6.3: the outline of the box on screen (the hull of its corners), which the surfaces are clipped to. */
    private boxHull: ProjectedPoint[] = [];
    /** 6.3: the SVG's clip path of the surfaces (its id is unique: two charts in a note must not share it). */
    private clipPolygon: SVGPolygonElement;
    private clipId: string;
    private boxEdges: BoxEdge[] = [];
    /** Grid lines on the floor and the back walls, in screen space (see prepareBox). */
    private gridSegments: GridSegment[] = [];
    /** The ticks of x, y and z for this frame (src/ticks.ts), and the context that reads their formulas. */
    private axisTicksCache: Partial<Record<'x' | 'y' | 'z', AxisTicks>> = {};
    private tickMath: MathContext | null = null;
    private xTickEdge: TickEdge | null = null;
    private yTickEdge: TickEdge | null = null;
    private zTickEdge: TickEdge | null = null;

    /** Resolved theme colors, refreshed per render so theme switches repaint. */
    private themeColors: { textNormal: string; textMuted: string; bgPrimary: string; border: string; thinAxis: string } = {
        textNormal: '#000',
        textMuted: '#666',
        bgPrimary: '#fff',
        border: '#ddd',
        thinAxis: CLEAN_COLOURS.axis, // 6.2.1
    };

    /** Theme text font for canvas text (`--font-text` resolved), and the raw value it came from. */
    private fontFamily = 'sans-serif';
    private fontFamilySource: string | null = null;

    /** Resolved palette colours, cleared per render (theme switches change 'black'). */
    private colorCache: Map<string, ColorInfo> = new Map();

    /** Memoized fit-contain result so we don't write to the root's style on every drag frame. */
    private lastFit: { parentW: number; parentH: number; configW: number; configH: number; w: number; h: number } | null = null;

    constructor() {
        // Single static class. The renderer used to toggle between
        // `tikz-3d-mode-svg` and `tikz-3d-mode-canvas` to swap which
        // sibling was visible; canvas is now the only display path, and
        // the SVG (kept for export) is hidden via a CSS `display: none`
        // rule on `.tikz-3d-svg`.
        this.root = createDiv({ cls: 'tikz-3d-root' });

        this.svg = createSvg('svg', { cls: 'tikz-3d-svg' });

        this.backgroundRect = createSvg('rect');
        this.backgroundRect.setAttribute('fill', 'var(--background-primary)');
        this.backgroundRect.setAttribute('rx', '4');
        this.svg.appendChild(this.backgroundRect);

        // 6.3: the surfaces' clip path, the box's outline (set per render).
        this.clipId = `etz-3d-clip-${++clipCount}`;
        const defs = createSvg('defs');
        const clipPath = createSvg('clipPath');
        clipPath.setAttribute('id', this.clipId);
        this.clipPolygon = createSvg('polygon');
        clipPath.appendChild(this.clipPolygon);
        defs.appendChild(clipPath);
        this.svg.appendChild(defs);

        this.backAxesGroup = this.makeGroup('tikz-3d-axes-back');
        this.surfaceGroup = this.makeGroup('tikz-3d-surface');
        this.surfaceGroup.setAttribute('clip-path', `url(#${this.clipId})`);
        this.toolsGroup = this.makeGroup('tikz-3d-tools');
        this.frontAxesGroup = this.makeGroup('tikz-3d-axes-front');
        this.annotationsGroup = this.makeGroup('tikz-3d-annotations');

        this.titleEl = createSvg('text');
        this.titleEl.setAttribute('text-anchor', 'middle');
        this.titleEl.setAttribute('fill', 'var(--text-normal)');
        this.titleEl.setAttribute('font-size', '15');
        this.titleEl.setAttribute('font-weight', '600');
        this.svg.appendChild(this.titleEl);

        this.canvas = createEl('canvas', { cls: 'tikz-3d-canvas' });
        const ctx = this.canvas.getContext('2d');
        if (!ctx) throw new Error(msg('problems.render.noCanvas'));
        this.ctx = ctx;

        this.root.appendChild(this.svg);
        this.root.appendChild(this.canvas);
    }

    private makeGroup(cls: string): SVGGElement {
        const g = createSvg('g', { cls });
        this.svg.appendChild(g);
        return g;
    }

    /** The container holding both the SVG and the canvas. Attach this once. */
    getElement(): HTMLElement {
        return this.root;
    }

    invalidateCache() {
        this.dataCache.clear();
    }

    /**
     * Update the off-screen SVG to reflect `config`. The SVG is hidden via
     * CSS (`display: none` on `.tikz-3d-svg`); only the export path calls
     * this method, then reads the now-fresh SVG via `querySelector`.
     * CONTRACT (v4): `opts.math` shared context (created from config when omitted).
     */
    renderSvg(config: RendererConfig, opts?: { math?: MathContext }) {
        this.prepareScene(config, opts?.math);
        this.updateSurfacePool(this.quads);
        // 6.3: no outline (a box that does not project): nothing is clipped.
        if (this.boxHull.length >= 3) {
            this.clipPolygon.setAttribute('points', this.boxHull.map((p) => `${p.sx.toFixed(2)},${p.sy.toFixed(2)}`).join(' '));
            this.surfaceGroup.setAttribute('clip-path', `url(#${this.clipId})`);
        } else this.surfaceGroup.removeAttribute('clip-path');

        clearChildren(this.backAxesGroup);
        clearChildren(this.toolsGroup);
        clearChildren(this.frontAxesGroup);
        clearChildren(this.annotationsGroup);
        this.drawBoxToSvg('back');
        this.drawToolsToSvg();
        this.drawBoxToSvg('front');
        this.drawAnnotationsToSvg();
        this.updateTitleSvg();
    }

    /**
     * Paint to the canvas to reflect `config`. The canvas is the only
     * visible render path now (the SVG is kept for export only), so this
     * is what `updatePreview` calls every frame.
     * CONTRACT (v4): `opts.math` shared context (created from config when omitted).
     */
    renderCanvas(config: RendererConfig, opts?: { math?: MathContext }) {
        const start = performance.now(); // 6.0 F4
        this.prepareScene(config, opts?.math);
        this.sizeCanvas(config);
        this.paintCanvas();
        // 6.0 F4: what a frame costs (the mean of 30 frames) on the root (data-frame-ms), for the smoke test.
        this.frameSum += performance.now() - start;
        if (++this.frames % 30 === 0) {
            this.root.dataset.frameMs = (this.frameSum / 30).toFixed(2);
            this.frameSum = 0;
        }
    }

    /**
     * Canvas dimensions, hi-DPI aware. The internal pixel buffer is the
     * hi-DPI size; CSS sizing is left to the .tikz-3d-canvas rule
     * (width: 100% / height: 100% of the root) so the canvas tracks
     * whatever box the SVG would occupy. Otherwise an inline pixel
     * width would over-ride CSS and the canvas would visibly clip /
     * appear larger than the SVG once the root hit its max-width.
     * Only the canvas path sizes the buffer, so SVG-only users (inline
     * notes) never allocate it.
     */
    private sizeCanvas(config: RendererConfig) {
        const dpr = window.devicePixelRatio || 1;
        // 6.0 F4: one canvas pixel per screen pixel of the canvas as shown (a note fits it to its box), so it is sharp.
        const shown = this.canvas.isConnected ? this.canvas.getBoundingClientRect() : null;
        const cssW = shown && shown.width > 0 ? shown.width : config.width;
        const cssH = shown && shown.height > 0 ? shown.height : config.height;
        const pxW = Math.max(1, Math.round(cssW * dpr));
        const pxH = Math.max(1, Math.round(cssH * dpr));
        this.canvasScale = [pxW / config.width, pxH / config.height];
        if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
            this.canvas.width = pxW;
            this.canvas.height = pxH;
        }
    }

    /**
     * Compute the largest box that fits in the parent's content area with
     * the configured `aspectW / aspectH` ratio, and pass it to the root's
     * CSS (--etz-3d-width / --etz-3d-height). Memoized: skips the DOM write when parent /
     * config dimensions are unchanged, so a 60fps drag does not write
     * inline styles each frame. If the parent measures 0 (modal hasn't
     * finished laying out yet), falls back to the configured size.
     */
    private applyRootFitContain(aspectW: number, aspectH: number) {
        const parent = this.root.parentElement;
        let parentW = 0;
        let parentH = 0;
        if (parent) {
            const rect = parent.getBoundingClientRect();
            const style = getComputedStyle(parent);
            const padX = parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0');
            const padY = parseFloat(style.paddingTop || '0') + parseFloat(style.paddingBottom || '0');
            parentW = Math.max(0, rect.width - padX);
            parentH = Math.max(0, rect.height - padY);
        }

        let w: number;
        let h: number;
        if (parentW < 1 || parentH < 1) {
            // Layout not settled yet (first paint inside `onOpen` before
            // the modal has fully sized itself). Use the configured logical
            // size as a sensible fallback; the next render after layout
            // settles will measure properly.
            w = aspectW;
            h = aspectH;
        } else {
            // Fit the largest possible box of the requested aspect into the
            // parent's content area. Notably, we do NOT cap at the
            // configured (aspectW, aspectH) - the canvas should scale UP to
            // use the available preview space, not stay locked to the
            // configured "logical" pixel size, which is purely an export
            // hint via Width/Height (cm).
            const containerRatio = parentW / parentH;
            const configRatio = aspectW / aspectH;
            if (containerRatio > configRatio) {
                // Container is wider than the chart aspect - height is the bottleneck.
                h = parentH;
                w = h * configRatio;
            } else {
                // Container is taller than the chart aspect - width is the bottleneck.
                w = parentW;
                h = w / configRatio;
            }
            w = Math.max(100, w);
            h = Math.max(100, h);
        }

        const last = this.lastFit;
        if (
            last &&
            last.parentW === parentW &&
            last.parentH === parentH &&
            last.configW === aspectW &&
            last.configH === aspectH
        ) {
            // Inputs unchanged; previous (w, h) already on the element.
            return;
        }
        this.lastFit = { parentW, parentH, configW: aspectW, configH: aspectH, w, h };
        // As variables, so a note's box (inline.css) can let the root fill it instead.
        this.root.setCssProps({ '--etz-3d-width': `${w}px`, '--etz-3d-height': `${h}px` });
    }

    /**
     * Shared phase: refresh camera, resize SVG, evaluate tools, sample
     * surfaces (cached if possible), project, sort. Leaves the result in
     * `this.quads`, the tool marks, the texts and `this.issues`.
     */
    private prepareScene(config: RendererConfig, shared?: MathContext) {
        this.config = config;
        this.issues = [];
        this.colorCache.clear();
        this.refreshThemeColors();
        const math = shared || contextFromConfig(config);
        this.tickMath = math;
        this.axisTicksCache = {};

        // SVG dimensions (only matters for the SVG path, but cheap to set).
        this.svg.setAttribute('width', String(config.width));
        this.svg.setAttribute('height', String(config.height));
        this.svg.setAttribute('viewBox', `0 0 ${config.width} ${config.height}`);
        this.backgroundRect.setAttribute('width', String(config.width));
        this.backgroundRect.setAttribute('height', String(config.height));
        // Fit-contain the root inside the preview area. Measure the parent
        // each render and write explicit pixel width/height that preserve
        // the configured aspect ratio. Previously we relied on CSS
        // `aspect-ratio` + `max-width: 100%` + `max-height: 100%`, but
        // when both axes were constrained the aspect-ratio rule was
        // ignored and the root went rectangular - canvas (CSS 100%/100%)
        // then stretched while SVG (`preserveAspectRatio` default)
        // letter-boxed, causing a visible flash between the two paths.
        this.applyRootFitContain(config.width, config.height);

        // The camera (box3d.ts screenCamera, which the export reads too): the box and surfaces share one space,
        // centred on 0 with the longest edge 2, and the box fills the chart as this view shows it.
        const cam = screenCamera(config);
        this.centerX = cam.centerX;
        this.centerY = cam.centerY;
        this.scale = cam.scale;
        this.cosA = cam.cosA;
        this.sinA = cam.sinA;
        this.cosE = cam.cosE;
        this.sinE = cam.sinE;
        [this.xCenter, this.yCenter, this.zCenter] = cam.center;
        [this.xNormFactor, this.yNormFactor, this.zNormFactor] = cam.factors;

        // Tools first: points tools publish derived names (P1_x, ...) that
        // surfaces and labels may read.
        const scene = this.computeTools(config, math);
        this.planEntrances(config); // 6.0 entrances

        const allQuads: Quad[] = [];
        this.prepareSurfaces(math, allQuads);
        this.planeOutlines = [];
        scene.planes.forEach((plane, i) => this.pushPlane(plane, i, allQuads));
        this.prepareExtrema(math, allQuads); // 6.3
        this.prepareMarkers(scene, allQuads); // 6.3.3: the points in depth order too
        allQuads.sort(farFirst);
        this.quads = allQuads;

        for (const issue of scene.issues) this.issues.push(issue);
        this.prepareSegments(scene);
        this.prepareAnnotations(math);
        this.titleText = this.prepareTitle(math);

        this.prepareBox();
    }

    /** Title text for the preview; a template problem is reported on the chart's title field like the 2D chart does. */
    private prepareTitle(math: MathContext): string {
        const raw = String(this.config?.title ?? '');
        if (!raw.trim()) return '';
        const check = math.validate(raw, 'template', undefined, LABEL_LOCALS.plain);
        if (!check.ok) this.issues.push({ source: 'chart', field: 'title', message: check.message, severity: 'error' });
        return labelDisplayText(math.formatTemplate(raw), stripLatex);
    }

    /**
     * Planes, points and segments via the scene. A throwing scene (it never
     * should) costs only the tools: surfaces and labels still render.
     */
    private computeTools(config: RendererConfig, math: MathContext): Scene3D {
        let scene: Scene3D;
        // 6.0 F4: a frame of the clock (the view turns, a curve draws itself) reuses the scene of the frame before.
        const m = config.motion;
        const key = JSON.stringify([config.tools, config.parameters, config.functions, config.xmin, config.xmax, config.ymin, config.ymax, config.zmin, config.zmax, m ? [m.step, m.progress, m.index ?? null] : null]);
        if (this.sceneMemo && this.sceneMemo.key === key) {
            if (this.sceneMemo.scene.derived) math.setDerived(this.sceneMemo.scene.derived);
            return this.sceneMemo.scene;
        }
        try {
            // Also called without tools: the scene then clears derived
            // values left over from tools that no longer draw in 3D.
            scene = computeScene3D({
                tools: Array.isArray(config.tools) ? config.tools : [],
                math,
                view: {
                    xmin: config.xmin,
                    xmax: config.xmax,
                    ymin: config.ymin,
                    ymax: config.ymax,
                    zmin: config.zmin,
                    zmax: config.zmax,
                },
                motion: config.motion, // 6.0 D: a transform moves space while its step comes in
            });
        } catch (e) {
            this.issues.push({ source: 'chart', message: msg('problems.render.shapesNotDrawn', { error: errorMessage(e) }), severity: 'error' });
            return NO_TOOLS;
        }
        // The scene publishes derived values itself; repeating it is a no-op
        // then, and keeps labels working if it only returned them.
        if (scene.derived) math.setDerived(scene.derived);
        this.sceneMemo = { key, scene }; // 6.0 F4
        return scene;
    }

    /** Sample (cached) and project every visible surface into `out`. */
    private prepareSurfaces(math: MathContext, out: Quad[]) {
        const cfg = this.requireConfig();
        const surfaces = Array.isArray(cfg.functions3D) ? cfg.functions3D : [];

        // Prune stale cache entries.
        const liveCount = surfaces.length;
        for (const idx of Array.from(this.dataCache.keys())) {
            if (idx >= liveCount) this.dataCache.delete(idx);
        }

        for (let i = 0; i < liveCount; i++) {
            const func = surfaces[i];
            // Hidden surfaces keep their cache so showing them again is instant.
            if (!func || func.hidden) continue;
            if (!func.expression || !func.expression.trim()) {
                this.dataCache.delete(i);
                continue;
            }
            // Same fallback name as the editor's status chip uses for unnamed surfaces.
            const source = func.name || msg('problems.render.surface', { n: i + 1 });
            let fn: (x: number, y: number) => number;
            try {
                fn = math.fn2(func.expression);
            } catch (e) {
                this.issues.push({ source, field: 'expression', message: errorMessage(e), severity: 'error' });
                this.dataCache.delete(i);
                continue;
            }
            const xDomain = this.surfaceDomain(math, func.xDomain, [cfg.xmin, cfg.xmax], source, 'xDomain');
            const yDomain = this.surfaceDomain(math, func.yDomain, [cfg.ymin, cfg.ymax], source, 'yDomain');
            const data = this.getSurfaceData(i, func, fn, xDomain, yDomain, math);
            this.projectQuads(data, func, out, this.surfaceRise(func));
        }
    }

    /**
     * A surface's x / y domain. Empty follows the view; a broken domain is
     * reported on its field and also falls back to the view range so the
     * surface stays visible while the user is typing.
     */
    private surfaceDomain(
        math: MathContext,
        src: string,
        fallback: [number, number],
        source: string,
        field: 'xDomain' | 'yDomain'
    ): [number, number] {
        if (!src || !src.trim()) return fallback;
        try {
            return math.domain(src);
        } catch (e) {
            this.issues.push({ source, field, message: errorMessage(e), severity: 'error' });
            return fallback;
        }
    }

    /**
     * Compute the 12 box edges, classify them as front/back, and decide
     * which edges hold the x/y/z tick marks based on which face is away
     * from the camera.
     */
    private prepareBox() {
        const cfg = this.requireConfig();
        const { xmin, xmax, ymin, ymax, zmin, zmax } = cfg;

        // 8 corners indexed by bit pattern: bit 0 = x (0=min, 1=max), bit 1 = y, bit 2 = z.
        const corners: ProjectedPoint[] = [
            this.project(xmin, ymin, zmin), // 0: ---
            this.project(xmax, ymin, zmin), // 1: x++
            this.project(xmin, ymax, zmin), // 2: y++
            this.project(xmax, ymax, zmin), // 3: xy++
            this.project(xmin, ymin, zmax), // 4: z++
            this.project(xmax, ymin, zmax), // 5: xz++
            this.project(xmin, ymax, zmax), // 6: yz++
            this.project(xmax, ymax, zmax), // 7: xyz++
        ];
        this.boxCorners = corners;
        // 6.3: surfaces are clipped to the box's outline, as pgfplots clips its plots (a surface above zmax ends there).
        this.boxHull = convexHull(corners);

        let csx = 0;
        let csy = 0;
        for (const c of corners) {
            csx += c.sx;
            csy += c.sy;
        }
        csx /= 8;
        csy /= 8;

        // Which edges show and where, as pgfplots draws its box (src/box3d.ts): the
        // edges at the back behind the surfaces, the outline over them, the three
        // at the front corner not at all, so no line crosses a surface.
        const view = toViewer(cfg.rotationZ, cfg.rotationX);
        this.boxEdges = [];
        // 6.2.1: `no axes` draws no box edges, tick marks, numbers or axis names (the grid stays when the chart asks for one).
        const axes = cfg.showAxis !== false;
        for (const [i, j] of axes ? BOX_EDGES : []) {
            const kind = edgeKind(view, i, j);
            if (kind !== 'hidden') this.boxEdges.push({ p1Idx: i, p2Idx: j, layer: kind === 'back' ? 'back' : 'front' });
        }

        // Tick edges outside the box: x and y on the floor edges at the front, z on the left outline.
        this.xTickEdge = this.yTickEdge = this.zTickEdge = null;
        if (axes) {
            const sides = tickSides(view, corners.map((c) => c.sx));
            const X = [xmin, xmax];
            const Y = [ymin, ymax];
            const Z = [zmin, zmax];
            const xy = Y[sides.x.y];
            const xz = Z[sides.x.z];
            this.xTickEdge = this.buildTickEdge(this.project(xmin, xy, xz), this.project(xmax, xy, xz), xy, xz, csx, csy);
            const yx = X[sides.y.x];
            const yz = Z[sides.y.z];
            this.yTickEdge = this.buildTickEdge(this.project(yx, ymin, yz), this.project(yx, ymax, yz), yx, yz, csx, csy);
            const zx = X[sides.z.x];
            const zy = Y[sides.z.y];
            this.zTickEdge = this.buildTickEdge(this.project(zx, zy, zmin), this.project(zx, zy, zmax), zx, zy, csx, csy);
        }

        // The grid on the floor and the back walls, at the tick values (minor lines between them), as in the PDF.
        this.gridSegments = [];
        if (cfg.gridMajor || cfg.gridMinor) {
            const ranges: Array<[number, number]> = [[xmin, xmax], [ymin, ymax], [zmin, zmax]];
            const steps = ranges.map(([lo, hi]) => niceInterval(hi - lo, this.tickTarget()));
            const all = (['x', 'y', 'z'] as const).map((a) => this.ticksOf(a));
            const major = all.map((t) => t.grid);
            const n = Math.round(Number(cfg.minorTickNum));
            // Minor lines: n between two major ones; for chosen values (At) only between them.
            const minorOf = (t: AxisTicks, k: number): number[] => {
                if (t.mode !== 'at') return stepValues(ranges[k][0], ranges[k][1], (t.mode === 'every' && t.step ? t.step : steps[k]) / (n + 1));
                const out: number[] = [];
                for (let i = 0; i + 1 < t.grid.length; i++) for (let j = 1; j <= n; j++) out.push(t.grid[i] + ((t.grid[i + 1] - t.grid[i]) * j) / (n + 1));
                return out;
            };
            const minor = cfg.gridMinor && n >= 1 ? all.map((t, k) => minorOf(t, k)) : [[], [], []];
            const box = { xmin, xmax, ymin, ymax, zmin, zmax };
            for (const line of gridLines(view, box, major, minor)) {
                const a = this.project(line.from[0], line.from[1], line.from[2]);
                const b = this.project(line.to[0], line.to[1], line.to[2]);
                this.gridSegments.push({ x1: a.sx, y1: a.sy, x2: b.sx, y2: b.sy, minor: line.minor });
            }
        }
    }

    private buildTickEdge(p1: ProjectedPoint, p2: ProjectedPoint, fixedA: number, fixedB: number, centroidSx: number, centroidSy: number): TickEdge {
        const ex = p2.sx - p1.sx;
        const ey = p2.sy - p1.sy;
        let perpX = -ey;
        let perpY = ex;
        const len = Math.hypot(perpX, perpY) || 1;
        perpX /= len;
        perpY /= len;
        const mx = (p1.sx + p2.sx) / 2;
        const my = (p1.sy + p2.sy) / 2;
        const towardOutside = (mx - centroidSx) * perpX + (my - centroidSy) * perpY;
        if (towardOutside < 0) {
            perpX = -perpX;
            perpY = -perpY;
        }
        return { p1, p2, fixedA, fixedB, outwardX: perpX, outwardY: perpY };
    }

    private refreshThemeColors() {
        this.dark = activeDocument.body.hasClass('theme-dark'); // 6.0 F4
        const cs = getComputedStyle(activeDocument.body);
        this.themeColors.textNormal = cs.getPropertyValue('--text-normal').trim() || '#000';
        this.themeColors.textMuted = cs.getPropertyValue('--text-muted').trim() || '#666';
        this.themeColors.bgPrimary = cs.getPropertyValue('--background-primary').trim() || '#fff';
        // The grid takes the colour of the 2D grid (renderer.ts BORDER).
        this.themeColors.border = cs.getPropertyValue('--background-modifier-border').trim() || '#ddd';
        // 6.2.1: thin axis lines take the clean look's light grey (styles.css).
        this.themeColors.thinAxis = cs.getPropertyValue('--etz-clean-axis').trim() || CLEAN_COLOURS.axis;
        // Canvas `font` does not understand var(): an invalid font string is
        // silently ignored and the previous (10px) font stays. Resolve the
        // theme's text font once and keep it only if the canvas accepts it.
        const family = cs.getPropertyValue('--font-text').trim();
        if (family !== this.fontFamilySource) {
            this.fontFamilySource = family;
            this.fontFamily = 'sans-serif';
            if (family) {
                this.ctx.font = '10px sans-serif';
                const before = this.ctx.font;
                this.ctx.font = `10px ${family}`;
                if (this.ctx.font !== before) this.fontFamily = family;
            }
        }
    }

    /** Canvas font shorthand in the theme's text font. */
    private canvasFont(px: number, weight = ''): string {
        return `${weight ? weight + ' ' : ''}${px}px ${this.fontFamily}`;
    }

    /** Concrete colour for a palette key or raw CSS colour; empty means the theme text colour. */
    private colorInfo(key: string): ColorInfo {
        const k = key || 'black';
        let info = this.colorCache.get(k);
        if (!info) {
            const css = resolveCssColor(COLOR_MAP[k] || themedColor(k, this.dark)); // 6.0 F4: a time ramp colour in its dark-theme twin
            info = { css, rgb: hexToRgb(css) || rgbStringToRgb(css), shades: null };
            this.colorCache.set(k, info);
        }
        return info;
    }

    /**
     * Surface data (cached). The key holds everything the samples depend
     * on: the expression, the resolved numeric domains, the resolution, the
     * z range and `depsKey` (values of the parameters / derived names the
     * expression reads, sources of the functions it calls). A slider the
     * surface does not use, or a camera move, therefore never re-samples.
     */
    private getSurfaceData(
        idx: number,
        func: Function3DParameters,
        fn: (x: number, y: number) => number,
        xDomain: [number, number],
        yDomain: [number, number],
        math: MathContext
    ): SurfaceData {
        const cfg = this.requireConfig();
        const samples = Math.max(4, Math.min(MAX_PREVIEW_SAMPLES_3D, Math.round(func.samples) || DEFAULT_GRID_SAMPLES));
        const key = [
            func.expression,
            `${xDomain[0]}:${xDomain[1]}`,
            `${yDomain[0]}:${yDomain[1]}`,
            cfg.zmin,
            cfg.zmax,
            samples,
            math.depsKey([func.expression]),
        ].join('|');
        const existing = this.dataCache.get(idx);
        if (existing && existing.key === key) return existing;

        const [xmin, xmax] = xDomain;
        const [ymin, ymax] = yDomain;
        const stride = samples + 1;
        const total = stride * stride;
        const xs = new Float64Array(total);
        const ys = new Float64Array(total);
        const zs = new Float64Array(total);
        const stepX = (xmax - xmin) / samples;
        const stepY = (ymax - ymin) / samples;
        // Compiled closures never throw; runtime failures come back as NaN.
        for (let i = 0; i <= samples; i++) {
            const x = xmin + i * stepX;
            const rowOffset = i * stride;
            for (let j = 0; j <= samples; j++) {
                const y = ymin + j * stepY;
                const off = rowOffset + j;
                xs[off] = x;
                ys[off] = y;
                const z = fn(x, y);
                zs[off] = Number.isFinite(z) ? z : NaN;
            }
        }

        const data: SurfaceData = { key, samples, xs, ys, zs };
        this.dataCache.set(idx, data);
        return data;
    }

    /** Project cached samples and emit one Quad per grid cell. `rise`: 6.0 entrances, heights scaled toward `base` and the opacity of a surface that comes in. */
    private projectQuads(data: SurfaceData, func: Function3DParameters, out: Quad[], rise: { e: number; base: number; alpha: number } | null = null) {
        const cfg = this.requireConfig();
        const { zmin, zmax } = cfg;
        const riseE = rise ? rise.e : 1;
        const riseBase = rise ? rise.base : 0;
        const riseAlpha = rise ? rise.alpha : 1;
        const zRange = zmax - zmin || 1;
        const zRangeInv = 1 / zRange;

        const samples = data.samples;
        const stride = samples + 1;
        const total = stride * stride;

        if (this.sxBuf.length < total) {
            this.sxBuf = new Float64Array(total);
            this.syBuf = new Float64Array(total);
            this.depthBuf = new Float64Array(total);
        }
        const sxBuf = this.sxBuf;
        const syBuf = this.syBuf;
        const depthBuf = this.depthBuf;

        const cosA = this.cosA;
        const sinA = this.sinA;
        const cosE = this.cosE;
        const sinE = this.sinE;
        const cx = this.centerX;
        const cy = this.centerY;
        const scl = this.scale;
        // Per-axis normalization (shared with `project` so surfaces stay
        // aligned with the box outline). See `prepareScene` for how these
        // are set from `config.boxAspect`.
        const xCenter = this.xCenter;
        const yCenter = this.yCenter;
        const zCenter = this.zCenter;
        const xNF = this.xNormFactor;
        const yNF = this.yNormFactor;
        const zNF = this.zNormFactor;

        for (let k = 0; k < total; k++) {
            const z = data.zs[k];
            if (Number.isNaN(z)) {
                depthBuf[k] = -Infinity;
                continue;
            }
            const x = data.xs[k];
            const y = data.ys[k];
            const nx = (x - xCenter) * xNF;
            const ny = (y - yCenter) * yNF;
            // 6.0 entrances: a surface that comes in rises from `riseBase` (its colours keep the real heights).
            const nz = ((riseE === 1 ? z : riseBase + (z - riseBase) * riseE) - zCenter) * zNF;

            const rx = nx * cosA - ny * sinA;
            const ry = nx * sinA + ny * cosA;
            const ry2 = ry * cosE - nz * sinE;
            const rz2 = ry * sinE + nz * cosE;

            sxBuf[k] = cx + rx * scl;
            syBuf[k] = cy - rz2 * scl;
            depthBuf[k] = ry2;
        }

        const color = this.colorInfo(func.color);
        const rgb = color.rgb;
        // A colour map colours each quad by its height (over the map's range, symmetric
        // about z = 0 for diverging): the fill of a surface, whose facet lines turn neutral,
        // or the lines of a wireframe. Without one, the surface's own colour shades the fill.
        const map = isColormap(func.colormap) ? func.colormap : null;
        let shades = color.shades;
        let lo = zmin;
        let inv = zRangeInv;
        if (map) {
            shades = mapShades(map);
            const [a, b] = colormapRange(map, zmin, zmax);
            lo = a;
            inv = 1 / (b - a || 1);
        } else if (rgb && !shades) {
            shades = [];
            for (let k = 0; k < SHADE_LEVELS; k++) shades.push(shadeRgb(rgb, k / (SHADE_LEVELS - 1)));
            color.shades = shades;
        }
        const wireframe = func.wireframe;
        const opacity = (Number.isFinite(func.opacity) ? Math.max(0, Math.min(1, func.opacity)) : 0.7) * riseAlpha;
        const edge = color.css;
        const edgeShades = map && !wireframe ? mapEdgeShades(map) : null;
        const mesh = (wireframe ? 0 : opacityValue(func.meshOpacity, MESH_OPACITY)) * riseAlpha;
        const zs = data.zs;
        for (let i = 0; i < samples; i++) {
            const rowA = i * stride;
            const rowB = rowA + stride;
            for (let j = 0; j < samples; j++) {
                const i00 = rowA + j;
                const i10 = rowB + j;
                const i01 = rowA + j + 1;
                const i11 = rowB + j + 1;
                const d00 = depthBuf[i00];
                const d10 = depthBuf[i10];
                const d01 = depthBuf[i01];
                const d11 = depthBuf[i11];
                if (d00 === -Infinity || d10 === -Infinity || d01 === -Infinity || d11 === -Infinity) continue;
                const avgDepth = (d00 + d10 + d11 + d01) * 0.25;
                let fill = color.css;
                let stroke = edge;
                if (shades && (map || !wireframe)) {
                    const t = ((zs[i00] + zs[i10] + zs[i01] + zs[i11]) * 0.25 - lo) * inv;
                    const level = Math.round((t < 0 ? 0 : t > 1 ? 1 : t) * (SHADE_LEVELS - 1));
                    const shade = shades[level];
                    if (wireframe) stroke = shade;
                    else fill = shade;
                    if (edgeShades) stroke = edgeShades[level];
                }
                out.push({
                    p0x: sxBuf[i00], p0y: syBuf[i00],
                    p1x: sxBuf[i10], p1y: syBuf[i10],
                    p2x: sxBuf[i11], p2y: syBuf[i11],
                    p3x: sxBuf[i01], p3y: syBuf[i01],
                    depth: avgDepth,
                    fill,
                    stroke,
                    wireframe,
                    opacity,
                    mesh,
                    plane: -1,
                });
            }
        }
    }

    /**
     * A plane spanning the box at a constant x, y or z: emit its cells into
     * the sorted quad list and remember its border. Planes outside the box
     * are not drawn.
     */
    private pushPlane(plane: Scene3D['planes'][number], index: number, out: Quad[]) {
        const cfg = this.requireConfig();
        const c = plane.value;
        const [lo, hi] = plane.axis === 'x' ? [cfg.xmin, cfg.xmax] : plane.axis === 'y' ? [cfg.ymin, cfg.ymax] : [cfg.zmin, cfg.zmax];
        const tol = 1e-9 * Math.abs(hi - lo);
        if (!Number.isFinite(c) || c < lo - tol || c > hi + tol) return;

        // (u, v) are the two in-plane axes, each spanning the box.
        const [uMin, uMax, vMin, vMax] =
            plane.axis === 'x' ? [cfg.ymin, cfg.ymax, cfg.zmin, cfg.zmax] :
            plane.axis === 'y' ? [cfg.xmin, cfg.xmax, cfg.zmin, cfg.zmax] :
            [cfg.xmin, cfg.xmax, cfg.ymin, cfg.ymax];
        const at = (u: number, v: number): ProjectedPoint =>
            plane.axis === 'x' ? this.project(c, u, v) :
            plane.axis === 'y' ? this.project(u, c, v) :
            this.project(u, v, c);

        const n = PLANE_CELLS;
        const stride = n + 1;
        const grid: ProjectedPoint[] = [];
        for (let i = 0; i <= n; i++) {
            const u = uMin + ((uMax - uMin) * i) / n;
            for (let j = 0; j <= n; j++) grid.push(at(u, vMin + ((vMax - vMin) * j) / n));
        }

        const css = this.colorInfo(plane.color).css;
        const own = Number.isFinite(plane.opacity) ? Math.max(0, Math.min(1, plane.opacity)) : 0.2;
        const fade = this.fadeOf(plane.source); // 6.0 entrances
        const opacity = own * fade;
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
                const a = grid[i * stride + j];
                const b = grid[(i + 1) * stride + j];
                const d = grid[(i + 1) * stride + j + 1];
                const e = grid[i * stride + j + 1];
                out.push({
                    p0x: a.sx, p0y: a.sy,
                    p1x: b.sx, p1y: b.sy,
                    p2x: d.sx, p2y: d.sy,
                    p3x: e.sx, p3y: e.sy,
                    depth: (a.depth + b.depth + d.depth + e.depth) * 0.25,
                    fill: css,
                    stroke: css,
                    wireframe: false,
                    opacity,
                    mesh: 0,
                    plane: index,
                });
            }
        }
        this.planeOutlines.push({
            pts: [at(uMin, vMin), at(uMax, vMin), at(uMax, vMax), at(uMin, vMax)],
            color: css,
            opacity: Math.min(1, own + 0.3) * fade,
        });
    }

    /** Clip every segment leg to the box and project it, with arrow heads at unclipped ends. */
    private prepareSegments(scene: Scene3D) {
        const cfg = this.requireConfig();
        const lo: [number, number, number] = [cfg.xmin, cfg.ymin, cfg.zmin];
        const hi: [number, number, number] = [cfg.xmax, cfg.ymax, cfg.zmax];
        this.segmentMarks = [];
        // 6.0 F4: long curves in depth bands; a traced one up to its head while the clock runs (the still frame: whole).
        const legs: CurveLeg[] = [];
        this.curveHeads = [];
        const time = clockTime(cfg.motion);
        const drawn = this.drawnParts(scene); // 6.0 entrances: how far the lines of a step have drawn themselves
        for (const seg0 of scene.segments) {
            const seg = this.enteringSegment(seg0, drawn);
            if (!seg) continue;
            const { a, b } = seg;
            if (![...a, ...b].every(Number.isFinite)) continue;
            let cut = 1;
            if (seg.trace && seg.traceSeconds) {
                const f = traceFraction(time, seg.traceSeconds);
                const [u0, u1] = seg.trace;
                if (u0 > f) continue;
                if (u1 > f) {
                    // The head of the line: the leg up to it, and a dot there.
                    cut = u1 > u0 ? (f - u0) / (u1 - u0) : 0;
                    const p = [a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut, a[2] + (b[2] - a[2]) * cut];
                    if (insideRange(p[0], cfg.xmin, cfg.xmax) && insideRange(p[1], cfg.ymin, cfg.ymax) && insideRange(p[2], cfg.zmin, cfg.zmax)) {
                        const q = this.project(p[0], p[1], p[2]);
                        this.curveHeads.push({ sx: q.sx, sy: q.sy, r: MARKER_RADIUS.normal, color: this.colorInfo(seg.color).css, label: '' });
                    }
                }
            }
            const bb: [number, number, number] = cut < 1 ? [a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut, a[2] + (b[2] - a[2]) * cut] : b;
            const span = clipToBox(a, bb, lo, hi);
            if (!span) continue;
            const [t0, t1] = span;
            const lerp = (t: number, k: number) => a[k] + (bb[k] - a[k]) * t;
            const p1 = this.project(lerp(t0, 0), lerp(t0, 1), lerp(t0, 2));
            const p2 = this.project(lerp(t1, 0), lerp(t1, 1), lerp(t1, 2));
            const width = THICKNESS_MAP[seg.width] || 1.5;
            if (seg.curve && !seg.arrow) {
                const leg: CurveLeg = { x1: p1.sx, y1: p1.sy, x2: p2.sx, y2: p2.sy, color: this.colorInfo(seg.color).css, width, dashed: !!seg.dashed, depth: (p1.depth + p2.depth) / 2 };
                if (seg.alpha !== undefined) leg.alpha = seg.alpha;
                legs.push(leg);
                continue;
            }
            const mark: SegmentMark = {
                x1: p1.sx, y1: p1.sy,
                x2: p2.sx, y2: p2.sy,
                color: this.colorInfo(seg.color).css,
                width,
                dashed: !!seg.dashed,
                heads: [],
            };
            if (seg.alpha !== undefined) mark.alpha = seg.alpha;
            // A head on a clipped end would point at the box wall, not at the real endpoint.
            const arrow: ArrowHeads | undefined = seg.arrow;
            const len = Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy);
            if (arrow && len > 1e-6) {
                const ux = (p2.sx - p1.sx) / len;
                const uy = (p2.sy - p1.sy) / len;
                // Heads grow with the line width but never swallow a short (foreshortened) leg.
                const hl = Math.min(6 + 2 * width, len * 0.45);
                const hw = hl * 0.6;
                if ((arrow === 'forward' || arrow === 'both') && t1 >= 1) {
                    mark.heads.push(arrowHead(p2.sx, p2.sy, ux, uy, hl, hw));
                    mark.x2 -= ux * hl * 0.75;
                    mark.y2 -= uy * hl * 0.75;
                }
                if ((arrow === 'backward' || arrow === 'both') && t0 <= 0) {
                    mark.heads.push(arrowHead(p1.sx, p1.sy, -ux, -uy, hl, hw));
                    mark.x1 += ux * hl * 0.75;
                    mark.y1 += uy * hl * 0.75;
                }
            }
            this.segmentMarks.push(mark);
        }
        this.curveBatches = curveBatches(legs);
    }

    /**
     * 6.3: the minima, maxima and saddle points of the surfaces with Extrema
     * on (src/extrema3d.ts, cached by formula and sliders). Each dot joins
     * the painter's list a little nearer than the point itself, so the facet
     * it lies on never covers it but a hill in front does. The labels go on
     * top, each on the side placeLabels picks (the export picks the same).
     */
    private prepareExtrema(math: MathContext, out: Quad[]) {
        const cfg = this.requireConfig();
        this.extremumLabels = [];
        const box = { xmin: cfg.xmin, xmax: cfg.xmax, ymin: cfg.ymin, ymax: cfg.ymax, zmin: cfg.zmin, zmax: cfg.zmax };
        const { list, issues } = surfaceExtrema(cfg.functions3D, math, box);
        for (const issue of issues) this.issues.push(issue);
        const items: Array<LabelItem & { color: string }> = [];
        const r = EXTREMUM_RADIUS;
        for (const s of list) {
            const rise = this.surfaceRise(s.surface); // 6.0 entrances: the points come and go with their surface
            if (rise && rise.e < 1) continue;
            const alpha = rise ? rise.alpha : 1;
            // About two facets of the surface, in the box's units (its longest edge is 2).
            const near = 5 / Math.max(4, Math.round(s.surface.samples) || DEFAULT_GRID_SAMPLES);
            for (const p of s.points) {
                const q = this.project(p.x, p.y, p.z);
                const color = this.colorInfo(KIND_COLOUR[p.kind]).css;
                out.push({
                    p0x: q.sx, p0y: q.sy, p1x: q.sx, p1y: q.sy, p2x: q.sx, p2y: q.sy, p3x: q.sx, p3y: q.sy,
                    depth: q.depth - near,
                    fill: color,
                    stroke: this.themeColors.bgPrimary,
                    wireframe: false,
                    opacity: alpha,
                    mesh: 0,
                    plane: -1,
                    dot: r,
                });
                items.push({ x: q.sx, y: q.sy, r, text: criticalLabel(p, s.surface.extremaValues === true), color });
            }
        }
        const sides = placeLabels(items, { x0: 0, y0: 0, x1: cfg.width, y1: cfg.height });
        items.forEach((it, i) => {
            const box = labelRect(it, sides[i], labelWidth(it.text), LABEL_HEIGHT);
            const side = sides[i];
            const align: ExtremumLabel['align'] = side === 'nw' || side === 'sw' || side === 'w' ? 'end' : side === 'n' || side === 's' ? 'middle' : 'start';
            const x = align === 'end' ? box.x1 : align === 'middle' ? (box.x0 + box.x1) / 2 : box.x0;
            this.extremumLabels.push({ x, y: box.y1 - 3, text: it.text, color: it.color, align });
        });
    }

    /**
     * Project the scene's points; points outside the box are not drawn.
     * 6.3.3: each dot joins the painter's list, as the dots of 6.3's extrema
     * do, so a solid surface in front of a point covers it (before, every
     * point was painted over all surfaces, also a point inside a hill). The
     * dot is a little nearer than the point itself: the facets a point lies
     * on never cover it. The labels stay on top.
     */
    private prepareMarkers(scene: Scene3D, out: Quad[]) {
        const cfg = this.requireConfig();
        this.markerMarks = [];
        // About two facets of the coarsest surface (or two cells of a plane), in the box's units (its longest edge is 2).
        const coarsest = (cfg.functions3D || []).reduce((n, f) => (f && !f.hidden ? Math.min(n, Math.max(4, Math.round(f.samples) || DEFAULT_GRID_SAMPLES)) : n), Infinity);
        const near = Number.isFinite(coarsest) ? 5 / coarsest : scene.planes.length ? 5 / PLANE_CELLS : 0;
        // 6.0 entrances: the points of a step pop in one after another, each label just after its point.
        const ent = this.ent;
        const popping = new Map<Scene3D['points'][number], number>();
        if (ent && !ent.leaving) for (const p of scene.points) if (p.source && this.moving.has(p.source)) popping.set(p, popping.size);
        for (const p of scene.points) {
            if (!insideRange(p.x, cfg.xmin, cfg.xmax) || !insideRange(p.y, cfg.ymin, cfg.ymax) || !insideRange(p.z, cfg.zmin, cfg.zmax)) continue;
            const q = this.project(p.x, p.y, p.z);
            const mark: MarkerMark = {
                sx: q.sx,
                sy: q.sy,
                // 6.0 A: a bare point is its label alone.
                r: p.bare ? 0 : MARKER_RADIUS[p.size] || MARKER_RADIUS.normal,
                color: this.colorInfo(p.color).css,
                label: p.label ? labelDisplayText(p.label, stripLatex) : '',
            };
            if (ent && p.source && this.moving.has(p.source)) {
                if (ent.leaving) {
                    mark.alpha = ent.fade;
                    mark.labelAlpha = ent.fade;
                } else {
                    const delay = popDelay(popping.get(p) ?? 0, popping.size);
                    mark.labelR = mark.r;
                    mark.r *= Math.max(0, ent.at('pop', delay));
                    const rise = riseAt(ent.linear('rise', labelStart('pop', delay)));
                    mark.labelAlpha = rise.opacity;
                    mark.labelDy = rise.dy;
                }
            }
            this.markerMarks.push(mark);
            if (mark.r > 0) {
                out.push({
                    p0x: q.sx, p0y: q.sy, p1x: q.sx, p1y: q.sy, p2x: q.sx, p2y: q.sy, p3x: q.sx, p3y: q.sy,
                    depth: q.depth - near,
                    fill: mark.color,
                    stroke: this.themeColors.bgPrimary,
                    wireframe: false,
                    opacity: mark.alpha ?? 1,
                    mesh: 0,
                    plane: -1,
                    dot: mark.r,
                });
            }
        }
    }

    /**
     * Labels: positions via `math.value` (expressions, parameters and
     * derived names), text via `formatTemplate`. Hidden labels are skipped;
     * a position that does not evaluate is reported and the label dropped.
     */
    private prepareAnnotations(math: MathContext) {
        const cfg = this.requireConfig();
        const annotations = Array.isArray(cfg.annotations) ? cfg.annotations : [];
        this.annotationMarks = [];
        annotations.forEach((a, index) => {
            if (!a || a.hidden || !a.text) return;
            const source = `label:${index}`;
            const coord = (src: string | undefined, field: 'x' | 'y' | 'z'): number => {
                // Labels migrated from a 2D chart have no z: they sit on z = 0.
                if (field === 'z' && (src === undefined || src === null || !String(src).trim())) return 0;
                const v = math.value(src);
                if (Number.isFinite(v)) return v;
                const res = math.tryValue(src);
                this.issues.push({ source, field, message: res.ok ? msg('problems.math.notFinite') : res.message, severity: 'error' });
                return NaN;
            };
            const x = coord(a.x, 'x');
            const y = coord(a.y, 'y');
            const z = coord(a.z, 'z');
            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;

            const formatted = math.formatTemplate(a.text);
            // formatTemplate renders a failing placeholder as '?'; say why on the text field.
            if (formatted.includes('?') && a.text.includes('{')) {
                const check = math.validate(a.text, 'template');
                if (!check.ok) this.issues.push({ source, field: 'text', message: check.message, severity: 'error' });
            }
            const text = labelDisplayText(formatted, stripLatex);
            if (!text) return;

            const p = this.project(x, y, z);
            let align: TextMark['align'] = 'middle';
            let dx = 0;
            let dy = 4;
            // A centred label on an edge of the box would have the edge run through its text: it steps aside.
            const side = !a.anchor || a.anchor === 'center' ? this.edgeSide(x, y, z) : null;
            switch (side || a.anchor) {
                case 'above': dy = -6; break;
                case 'below': dy = 14; break;
                case 'left': align = 'end'; dx = -6; break;
                case 'right': align = 'start'; dx = 6; break;
                case 'center': default: break;
            }
            const mark: TextMark = {
                x: p.sx + dx,
                y: p.sy + dy,
                text,
                color: this.colorInfo(a.color).css,
                fontSize: ANNOTATION_FONT_SIZE[a.size] || ANNOTATION_FONT_SIZE.normal,
                align,
            };
            // 6.0 entrances: a label of the step rises in just after the step's other objects.
            const ent = this.ent;
            if (ent && ent.moves(a)) {
                if (ent.leaving) mark.alpha = ent.fade;
                else {
                    const rise = riseAt(ent.linear('rise', ent.labels));
                    mark.alpha = rise.opacity;
                    mark.y += rise.dy;
                }
            }
            this.annotationMarks.push(mark);
        });
    }

    // ---- 6.0 entrances ----

    /** Which tools come in (or leave) in this frame. */
    private planEntrances(config: RendererConfig) {
        this.moving = new Map();
        this.ent = StepEntrance.of(config.motion, config);
        const ent = this.ent;
        if (!ent) return;
        for (const t of config.tools || []) {
            if (!t || typeof t !== 'object' || !ent.moves(t) || typeof t.name !== 'string') continue;
            // A transform moves space instead; it only fades out with its step.
            if (toolKind(t) === 'none' && !ent.leaving) continue;
            this.moving.set(t.name, t);
        }
    }

    /** The opacity of a shape of tool `source` that fades in or out (1 when it stands). */
    private fadeOf(source: string | undefined): number {
        const ent = this.ent;
        if (!ent || !source || !this.moving.has(source)) return 1;
        return ent.leaving ? ent.fade : ent.at('fade');
    }

    /** A surface that comes in rises from the floor (z = 0 when the box holds it), fading up quickly; one that leaves fades out. */
    private surfaceRise(func: Function3DParameters): { e: number; base: number; alpha: number } | null {
        const ent = this.ent;
        if (!ent || !ent.moves(func)) return null;
        if (ent.leaving) return { e: 1, base: 0, alpha: ent.fade };
        const cfg = this.requireConfig();
        const base = cfg.zmin > 0 ? cfg.zmin : cfg.zmax < 0 ? cfg.zmax : 0;
        return { e: ent.at('surface'), base, alpha: Math.min(1, ent.linear('surface') * 3) };
    }

    /** The kind of entrance of a segment of a moving tool. */
    private segmentKind(seg: Scene3D['segments'][number]): EntranceKind | null {
        const tool = seg.source ? this.moving.get(seg.source) : undefined;
        if (!tool) return null;
        const kind = toolKind(tool);
        if (kind === 'grow' || kind === 'ripple' || kind === 'fade' || kind === 'none') return kind;
        if (seg.arrow || kind === 'arrow') return 'arrow';
        return 'draw';
    }

    /**
     * For the lines that draw themselves: where each leg starts and ends along
     * its tool's lines (0..1, by length in the box), so a curve draws itself
     * from its start, leg after leg.
     */
    private drawnParts(scene: Scene3D): Map<Scene3D['segments'][number], [number, number]> {
        const out = new Map<Scene3D['segments'][number], [number, number]>();
        const ent = this.ent;
        if (!ent || ent.leaving || !this.moving.size) return out;
        const byTool = new Map<string, Array<{ seg: Scene3D['segments'][number]; len: number }>>();
        for (const seg of scene.segments) {
            if (this.segmentKind(seg) !== 'draw' || !seg.source) continue;
            const n = (p: number[]) => [(p[0] - this.xCenter) * this.xNormFactor, (p[1] - this.yCenter) * this.yNormFactor, (p[2] - this.zCenter) * this.zNormFactor];
            const a = n(seg.a);
            const b = n(seg.b);
            // Only the part in the box counts: a curve draws itself at an even pace over what is seen.
            const cfg = this.requireConfig();
            const span = clipToBox(seg.a, seg.b, [cfg.xmin, cfg.ymin, cfg.zmin], [cfg.xmax, cfg.ymax, cfg.zmax]);
            const len = span ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * (span[1] - span[0]) : 0;
            let list = byTool.get(seg.source);
            if (!list) byTool.set(seg.source, (list = []));
            list.push({ seg, len: Number.isFinite(len) ? len : 0 });
        }
        for (const list of byTool.values()) {
            const total = list.reduce((sum, l) => sum + l.len, 0) || 1;
            let at = 0;
            for (const l of list) {
                out.set(l.seg, [at / total, (at + l.len) / total]);
                at += l.len;
            }
        }
        return out;
    }

    /** A segment as far as it has come in this frame (null: not yet), with its opacity when it fades, ripples or leaves. */
    private enteringSegment(seg: Scene3D['segments'][number], drawn: Map<Scene3D['segments'][number], [number, number]>): (Scene3D['segments'][number] & { alpha?: number }) | null {
        const ent = this.ent;
        const kind = ent ? this.segmentKind(seg) : null;
        if (!ent || !kind) return seg;
        if (ent.leaving) return { ...seg, alpha: ent.fade };
        const lerp = (p: number[], q: number[], t: number): [number, number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        switch (kind) {
            case 'none':
                return seg;
            case 'fade':
                return { ...seg, alpha: ent.at('fade') };
            case 'ripple': {
                // The grid of space ripples out of the middle of the box.
                const m = lerp(seg.a, seg.b, 0.5);
                const d = Math.hypot((m[0] - this.xCenter) * this.xNormFactor, (m[1] - this.yCenter) * this.yNormFactor, (m[2] - this.zCenter) * this.zNormFactor) / Math.sqrt(3);
                const alpha = rippleOpacity(ent.at('ripple'), Math.min(1, d));
                return alpha > 0 ? { ...seg, alpha } : null;
            }
            case 'grow': {
                // Lines through the origin grow out of their middle, both ways, to the walls of the box.
                const e = ent.at('grow');
                if (!(e > 0)) return null;
                const cfg = this.requireConfig();
                const m = lerp(seg.a, seg.b, 0.5);
                const span = clipToBox(seg.a, seg.b, [cfg.xmin, cfg.ymin, cfg.zmin], [cfg.xmax, cfg.ymax, cfg.zmax]);
                const a = span ? lerp(seg.a, seg.b, span[0]) : seg.a;
                const b = span ? lerp(seg.a, seg.b, span[1]) : seg.b;
                return { ...seg, a: lerp(m, a, e), b: lerp(m, b, e) };
            }
            case 'arrow': {
                const e = ent.at('arrow');
                return e > 0 ? { ...seg, b: lerp(seg.a, seg.b, e) } : null;
            }
            default: {
                const span = drawn.get(seg);
                if (!span) return seg;
                const f = ent.at('draw');
                const [u0, u1] = span;
                if (u0 >= f) return null;
                if (u1 <= f) return seg;
                return { ...seg, b: lerp(seg.a, seg.b, u1 > u0 ? (f - u0) / (u1 - u0) : 0) };
            }
        }
    }

    /** The side a centred label takes at a point on an edge or corner of the box (edgeLabelSide3D), else null. */
    private edgeSide(x: number, y: number, z: number): 'left' | 'right' | 'above' | 'below' | null {
        const cfg = this.requireConfig();
        // Screen vectors (right, up) of one data unit per axis: the camera of `project`.
        const fx = this.xNormFactor;
        const fy = this.yNormFactor;
        const fz = this.zNormFactor;
        return edgeLabelSide3D(
            [x, y, z],
            { xmin: cfg.xmin, xmax: cfg.xmax, ymin: cfg.ymin, ymax: cfg.ymax, zmin: cfg.zmin, zmax: cfg.zmax },
            [this.cosA * fx, this.sinA * this.sinE * fx],
            [-this.sinA * fy, this.cosA * this.sinE * fy],
            [0, this.cosE * fz]
        );
    }

    private project(x: number, y: number, z: number): { sx: number; sy: number; depth: number } {
        // Use the per-axis normalization computed in prepareScene so the
        // box and surfaces honour `boxAspect`: 'equal' uses each axis's own
        // range (cube), 'true' uses the largest range for all axes (data
        // proportions).
        const nx = (x - this.xCenter) * this.xNormFactor;
        const ny = (y - this.yCenter) * this.yNormFactor;
        const nz = (z - this.zCenter) * this.zNormFactor;
        const rx = nx * this.cosA - ny * this.sinA;
        const ry = nx * this.sinA + ny * this.cosA;
        const ry2 = ry * this.cosE - nz * this.sinE;
        const rz2 = ry * this.sinE + nz * this.cosE;
        // depth = -(toViewer . n) (box3d.ts): larger is farther, and the painter draws it first.
        return { sx: this.centerX + rx * this.scale, sy: this.centerY - rz2 * this.scale, depth: ry2 };
    }

    // ---- SVG path ----

    private updateSurfacePool(quads: Quad[]) {
        const pool = this.surfacePool;
        const surfaceGroup = this.surfaceGroup;
        let used = 0;
        const next = (): SVGPathElement => {
            if (used === pool.length) {
                const path = createSvg('path');
                surfaceGroup.appendChild(path);
                pool.push(path);
            }
            const path = pool[used++];
            // Visibility via the SVG `display` presentation attribute rather
            // than inline style - same effect, and it serializes with the
            // element on export.
            if (path.hasAttribute('display')) path.removeAttribute('display');
            return path;
        };

        for (let i = 0; i < quads.length; i++) {
            const q = quads[i];
            const path = next();
            if (q.dot) {
                // 6.3: a marked critical point between the facets, as a circle of two arcs.
                const r = q.dot;
                path.setAttribute('d', `M${(q.p0x - r).toFixed(2)} ${q.p0y.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`);
                path.setAttribute('fill', q.fill);
                path.setAttribute('fill-opacity', String(q.opacity));
                path.setAttribute('stroke', q.stroke);
                path.setAttribute('stroke-width', '1.5');
                path.setAttribute('stroke-opacity', String(q.opacity));
                continue;
            }
            if (q.plane >= 0) {
                // One path for the run of consecutive cells of this plane.
                let d = quadPathData(q);
                while (i + 1 < quads.length && quads[i + 1].plane === q.plane) d += ' ' + quadPathData(quads[++i]);
                path.setAttribute('d', d);
                path.setAttribute('fill', q.fill);
                path.setAttribute('fill-opacity', String(q.opacity));
                path.setAttribute('stroke', 'none');
                path.removeAttribute('stroke-width');
                path.removeAttribute('stroke-opacity');
                continue;
            }
            path.setAttribute('d', quadPathData(q));
            if (q.wireframe) {
                path.setAttribute('fill', 'none');
                path.setAttribute('stroke', q.stroke);
                path.setAttribute('stroke-width', '0.5');
                path.setAttribute('stroke-opacity', String(q.opacity));
                path.removeAttribute('fill-opacity');
            } else {
                path.setAttribute('fill', q.fill);
                path.setAttribute('fill-opacity', String(q.opacity));
                if (q.mesh > 0) {
                    path.setAttribute('stroke', q.stroke);
                    path.setAttribute('stroke-width', '0.3');
                    path.setAttribute('stroke-opacity', String(q.mesh));
                } else if (q.opacity >= SOLID) {
                    // One stroke per path: without mesh lines it closes the seams between facets instead.
                    path.setAttribute('stroke', q.fill);
                    path.setAttribute('stroke-width', '0.6');
                    path.setAttribute('stroke-opacity', '1');
                } else {
                    path.setAttribute('stroke', 'none');
                    path.removeAttribute('stroke-width');
                    path.removeAttribute('stroke-opacity');
                }
            }
        }
        for (let i = used; i < pool.length; i++) {
            const path = pool[i];
            if (path.getAttribute('display') !== 'none') path.setAttribute('display', 'none');
        }
    }

    private drawToolsToSvg() {
        const group = this.toolsGroup;
        for (const o of this.planeOutlines) {
            const poly = createSvg('polygon');
            poly.setAttribute('points', o.pts.map((p) => `${p.sx.toFixed(2)},${p.sy.toFixed(2)}`).join(' '));
            poly.setAttribute('fill', 'none');
            poly.setAttribute('stroke', o.color);
            poly.setAttribute('stroke-opacity', String(o.opacity));
            poly.setAttribute('stroke-width', '1');
            group.appendChild(poly);
        }
        // 6.0 F4: long curves, far bands first, each band and colour one path.
        for (const c of this.curveBatches) {
            let d = '';
            const f = (v: number) => v.toFixed(2);
            curvePath(c.legs, {
                move: (x, y) => (d += `M${f(x)} ${f(y)}`),
                line: (x, y) => (d += `L${f(x)} ${f(y)}`),
                quad: (cx, cy, x, y) => (d += `Q${f(cx)} ${f(cy)} ${f(x)} ${f(y)}`),
            });
            const path = createSvg('path');
            path.setAttribute('d', d);
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke', c.color);
            path.setAttribute('stroke-width', String(c.width));
            path.setAttribute('stroke-linecap', 'round');
            path.setAttribute('stroke-linejoin', 'round');
            if (c.alpha < 1) path.setAttribute('stroke-opacity', c.alpha.toFixed(2));
            if (c.dashed) path.setAttribute('stroke-dasharray', '6 4');
            group.appendChild(path);
        }
        // 6.0 F4: the heads of traced curves (a live chart draws its frames in SVG).
        for (const m of this.curveHeads) {
            const circle = createSvg('circle');
            circle.setAttribute('cx', m.sx.toFixed(2));
            circle.setAttribute('cy', m.sy.toFixed(2));
            circle.setAttribute('r', String(m.r));
            circle.setAttribute('fill', m.color);
            circle.setAttribute('stroke', this.themeColors.bgPrimary);
            circle.setAttribute('stroke-width', '1.5');
            group.appendChild(circle);
        }
        for (const s of this.segmentMarks) {
            const line = createSvg('line');
            line.setAttribute('x1', s.x1.toFixed(2));
            line.setAttribute('y1', s.y1.toFixed(2));
            line.setAttribute('x2', s.x2.toFixed(2));
            line.setAttribute('y2', s.y2.toFixed(2));
            line.setAttribute('stroke', s.color);
            line.setAttribute('stroke-width', String(s.width));
            line.setAttribute('stroke-linecap', 'round');
            if (s.dashed) line.setAttribute('stroke-dasharray', '6 4');
            if (s.alpha !== undefined) line.setAttribute('opacity', s.alpha.toFixed(3)); // 6.0 entrances
            group.appendChild(line);
            // Heads are plain triangles: no <marker> ids that could collide between charts.
            for (const h of s.heads) {
                const head = createSvg('polygon');
                head.setAttribute('points', `${h[0].toFixed(2)},${h[1].toFixed(2)} ${h[2].toFixed(2)},${h[3].toFixed(2)} ${h[4].toFixed(2)},${h[5].toFixed(2)}`);
                head.setAttribute('fill', s.color);
                if (s.alpha !== undefined) head.setAttribute('opacity', s.alpha.toFixed(3));
                group.appendChild(head);
            }
        }
        // 6.3.3: the dots of the points are painted with the facets, in depth order (prepareMarkers); their labels here.
        for (const m of this.markerMarks) {
            if (!m.label) continue;
            const text = createSvg('text');
            // 6.0 entrances: the label of a point that pops in rises after it (beside the point's full size).
            const r = m.labelR ?? m.r;
            text.setAttribute('x', (m.sx + r + 2).toFixed(2));
            text.setAttribute('y', (m.sy - r - 2 + (m.labelDy ?? 0)).toFixed(2));
            if (m.labelAlpha !== undefined) text.setAttribute('opacity', m.labelAlpha.toFixed(3));
            text.setAttribute('fill', m.color);
            text.setAttribute('font-size', '11');
            text.setAttribute('font-family', 'var(--font-text)');
            // Background halo keeps the label readable on top of a surface.
            text.setAttribute('stroke', this.themeColors.bgPrimary);
            text.setAttribute('stroke-width', '3');
            text.setAttribute('stroke-linejoin', 'round');
            text.setAttribute('paint-order', 'stroke');
            text.textContent = m.label;
            group.appendChild(text);
        }
        // 6.3: the labels of the critical points, on their chosen sides.
        for (const l of this.extremumLabels) {
            const text = createSvg('text');
            text.setAttribute('x', l.x.toFixed(2));
            text.setAttribute('y', l.y.toFixed(2));
            text.setAttribute('text-anchor', l.align);
            text.setAttribute('fill', l.color);
            text.setAttribute('font-size', '11');
            text.setAttribute('font-family', 'var(--font-text)');
            text.setAttribute('stroke', this.themeColors.bgPrimary);
            text.setAttribute('stroke-width', '3');
            text.setAttribute('stroke-linejoin', 'round');
            text.setAttribute('paint-order', 'stroke');
            text.textContent = l.text;
            group.appendChild(text);
        }
    }

    private drawAnnotationsToSvg() {
        const group = this.annotationsGroup;
        for (const a of this.annotationMarks) {
            const t = createSvg('text');
            t.setAttribute('x', String(a.x));
            t.setAttribute('y', String(a.y));
            t.setAttribute('text-anchor', a.align);
            t.setAttribute('fill', a.color);
            t.setAttribute('font-size', String(a.fontSize));
            t.setAttribute('font-weight', '500');
            t.setAttribute('font-family', 'var(--font-text)');
            if (a.alpha !== undefined) t.setAttribute('opacity', a.alpha.toFixed(3)); // 6.0 entrances
            t.textContent = a.text;
            group.appendChild(t);
        }
    }

    /** Draw the cuboid edges plus (front layer only) tick marks and labels. */
    private drawBoxToSvg(layer: 'back' | 'front') {
        const cfg = this.requireConfig();
        const axisGroup = layer === 'back' ? this.backAxesGroup : this.frontAxesGroup;
        const thin = this.thinBox(); // 6.2.1
        const axisColor = thin ? CLEAN_VARS.axis : 'var(--text-muted)';

        // The grid on the floor and the back walls, under the back edges (see drawGridToCanvas).
        if (layer === 'back' && cfg.gridOpacity > 0) {
            for (const g of this.gridSegments) {
                this.svgLine(axisGroup, g.x1, g.y1, g.x2, g.y2, 'var(--background-modifier-border)', g.minor ? '0.5' : '1', g.minor ? cfg.gridOpacity / 2 : cfg.gridOpacity);
            }
        }

        // Edges classified to this layer.
        for (const edge of this.boxEdges) {
            if (edge.layer !== layer) continue;
            const c1 = this.boxCorners[edge.p1Idx];
            const c2 = this.boxCorners[edge.p2Idx];
            this.svgLine(axisGroup, c1.sx, c1.sy, c2.sx, c2.sy, axisColor, '1', thin ? THIN_EDGE_OPACITY[layer] : layer === 'back' ? 0.4 : 0.85);
        }

        // Tick marks, tick labels, and axis-name labels live in the front
        // layer so they are never occluded by the surface.
        if (layer === 'front') {
            this.drawTicksToSvg(axisGroup);
            if (cfg.showAxisLabels) this.drawAxisNameLabelsToSvg(axisGroup);
        }
    }

    /**
     * The ticks of the three axes for this frame: where each mark starts and
     * ends, and its label. Labels have a fixed size, so on a short projected
     * axis (a tall narrow box, a small picture) or at a corner two axes share
     * they would print on top of each other: a label whose box overlaps one
     * placed before it is left out (`text` is null) and its mark stays. The
     * first and the last label of an axis are placed first, so thinning
     * keeps the ends of the range.
     */
    /** The ticks of an axis (src/ticks.ts): Auto (this renderer's own step), Every, At or Off. */
    private ticksOf(axis: 'x' | 'y' | 'z'): AxisTicks {
        const cached = this.axisTicksCache[axis];
        if (cached) return cached;
        const cfg = this.requireConfig();
        const [lo, hi] = axis === 'x' ? [cfg.xmin, cfg.xmax] : axis === 'y' ? [cfg.ymin, cfg.ymax] : [cfg.zmin, cfg.zmax];
        const auto = stepValues(lo, hi, niceInterval(hi - lo, this.tickTarget()));
        const math = this.tickMath;
        const numbers = cfg.numbers ? cfg.numbers[axis] : { mode: 'auto' as const, step: '', at: '' };
        const t = axisTicks(numbers, lo, hi, auto, (src) => (math ? math.value(src) : NaN));
        this.axisTicksCache[axis] = t;
        return t;
    }

    /** About how many ticks an axis gets: Major divisions, fewer in 3D, where the axes are short. */
    private tickTarget(): number {
        const cfg = this.requireConfig();
        return cfg.majorTickNum ? Math.max(2, Math.round(cfg.majorTickNum * 0.6)) : DEFAULT_TARGET_TICKS;
    }

    /** 6.2.1: the size of the tick numbers, 1 for large ones (Axis numbers). */
    private tickScale(): number {
        return this.requireConfig().axes?.numbers === 'small' ? SMALL_TICKS : 1;
    }

    /** 6.2.1: the box in thin lines, the clean look's light grey (Axis lines: Thin, or the chart's axis_lines). */
    private thinBox(): boolean {
        return this.requireConfig().axes?.line === 'thin';
    }

    private tickPlan(): TickMark[] {
        // 6.2.1: small numbers sit closer to their tick marks and take less room.
        const k = this.tickScale();
        const labelOffset = TICK_LENGTH + (TICK_LABEL_OFFSET - TICK_LENGTH) * k;
        const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
        const marks: TickMark[] = [];
        const axes: Array<['x' | 'y' | 'z', TickEdge | null]> = [
            ['x', this.xTickEdge],
            ['y', this.yTickEdge],
            ['z', this.zTickEdge],
        ];
        for (const [axis, edge] of axes) {
            if (!edge) continue;
            const own: TickMark[] = [];
            for (const tick of this.ticksOf(axis).ticks) {
                const v = tick.value;
                const p =
                    axis === 'x' ? this.project(v, edge.fixedA, edge.fixedB) :
                    axis === 'y' ? this.project(edge.fixedA, v, edge.fixedB) :
                    this.project(edge.fixedA, edge.fixedB, v);
                own.push({
                    x1: p.sx,
                    y1: p.sy,
                    x2: p.sx + edge.outwardX * TICK_LENGTH,
                    y2: p.sy + edge.outwardY * TICK_LENGTH,
                    labelX: p.sx + edge.outwardX * labelOffset,
                    labelY: p.sy + edge.outwardY * labelOffset,
                    // The user's label as plain text (`$a$` shows as a), a multiple of π, or the number.
                    text: tick.label !== undefined ? stripLatex(tick.label) : tick.text,
                });
            }
            // Ends first, then from the first tick on.
            const order = own.length > 2 ? [0, own.length - 1, ...own.slice(1, -1).map((_, i) => i + 1)] : own.map((_, i) => i);
            for (const i of order) {
                const mark = own[i];
                const text = mark.text || '';
                const halfW = (text.length * TICK_CHAR_WIDTH * k) / 2 + TICK_LABEL_GAP;
                const halfH = (TICK_LABEL_HEIGHT * k) / 2;
                const box = { x0: mark.labelX - halfW, y0: mark.labelY - halfH, x1: mark.labelX + halfW, y1: mark.labelY + halfH };
                if (placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) mark.text = null;
                else placed.push(box);
            }
            marks.push(...own);
        }
        return marks;
    }

    private drawTicksToSvg(group: SVGElement) {
        const tickColor = 'var(--text-muted)';
        const markColor = this.thinBox() ? CLEAN_VARS.axis : tickColor; // 6.2.1
        for (const mark of this.tickPlan()) {
            this.svgLine(group, mark.x1, mark.y1, mark.x2, mark.y2, markColor, '1');
            if (mark.text === null) continue;
            const label = createSvg('text');
            label.setAttribute('x', String(mark.labelX));
            label.setAttribute('y', String(mark.labelY));
            label.setAttribute('text-anchor', 'middle');
            label.setAttribute('dominant-baseline', 'central');
            label.setAttribute('fill', tickColor);
            label.setAttribute('font-size', String(TICK_FONT_SIZE * this.tickScale())); // 6.2.1
            label.setAttribute('font-family', 'var(--font-text)');
            label.textContent = mark.text;
            group.appendChild(label);
        }
    }

    private drawAxisNameLabelsToSvg(group: SVGElement) {
        const cfg = this.requireConfig();
        const AXIS_LABEL_OFFSET = 30;
        const edges: { edge: TickEdge | null; text: string }[] = [
            { edge: this.xTickEdge, text: labelDisplayText(cfg.xLabel, stripLatex) },
            { edge: this.yTickEdge, text: labelDisplayText(cfg.yLabel, stripLatex) },
            { edge: this.zTickEdge, text: labelDisplayText(cfg.zLabel, stripLatex) },
        ];
        for (const { edge, text } of edges) {
            if (!edge) continue;
            const mx = (edge.p1.sx + edge.p2.sx) / 2;
            const my = (edge.p1.sy + edge.p2.sy) / 2;
            const label = createSvg('text');
            label.setAttribute('x', String(mx + edge.outwardX * AXIS_LABEL_OFFSET));
            label.setAttribute('y', String(my + edge.outwardY * AXIS_LABEL_OFFSET));
            label.setAttribute('text-anchor', 'middle');
            label.setAttribute('dominant-baseline', 'central');
            label.setAttribute('fill', 'var(--text-normal)');
            label.setAttribute('font-size', '13');
            label.setAttribute('font-weight', '500');
            label.textContent = text;
            group.appendChild(label);
        }
    }

    private svgLine(parent: SVGElement, x1: number, y1: number, x2: number, y2: number, stroke: string, width: string, opacity?: number) {
        const line = createSvg('line');
        line.setAttribute('x1', String(x1));
        line.setAttribute('y1', String(y1));
        line.setAttribute('x2', String(x2));
        line.setAttribute('y2', String(y2));
        line.setAttribute('stroke', stroke);
        line.setAttribute('stroke-width', width);
        if (opacity !== undefined && opacity !== 1) line.setAttribute('stroke-opacity', String(opacity));
        parent.appendChild(line);
    }

    private updateTitleSvg() {
        const cfg = this.requireConfig();
        if (!this.titleText) {
            this.titleEl.textContent = '';
            return;
        }
        this.titleEl.setAttribute('x', String(cfg.width / 2));
        this.titleEl.setAttribute('y', String(PADDING_TOP - 10));
        this.titleEl.textContent = this.titleText;
    }

    // ---- Canvas path ----

    private paintCanvas() {
        const cfg = this.requireConfig();
        const ctx = this.ctx;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.scale(this.canvasScale[0], this.canvasScale[1]); // 6.0 F4: config units to the canvas pixels as shown

        // Background (matches the SVG's background rect).
        ctx.fillStyle = this.themeColors.bgPrimary;
        ctx.beginPath();
        // Rounded rect for parity with the SVG `rx=4`.
        roundedRectPath(ctx, 0, 0, cfg.width, cfg.height, 4);
        ctx.fill();

        // Grid -> back edges -> surfaces and plane cells (far to near) -> tools -> outline and ticks -> annotations -> title.
        this.drawGridToCanvas();
        this.drawBoxToCanvas('back');
        // 6.3: surfaces end at the box's outline, as pgfplots clips them in the PDF.
        const hull = this.boxHull;
        if (hull.length >= 3) {
            ctx.save();
            ctx.beginPath();
            hull.forEach((p, i) => (i ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy)));
            ctx.closePath();
            ctx.clip();
        }
        this.drawQuadsToCanvas(this.quads);
        if (hull.length >= 3) ctx.restore();
        this.drawToolsToCanvas();
        this.drawBoxToCanvas('front');
        this.drawAnnotationsToCanvas();
        this.drawTitleToCanvas();

        ctx.restore();
    }

    private drawQuadsToCanvas(quads: Quad[]) {
        const ctx = this.ctx;
        for (let i = 0; i < quads.length; i++) {
            const q = quads[i];
            if (q.dot) {
                // 6.3: a marked critical point between the facets.
                ctx.globalAlpha = q.opacity;
                ctx.beginPath();
                ctx.arc(q.p0x, q.p0y, q.dot, 0, Math.PI * 2);
                ctx.fillStyle = q.fill;
                ctx.fill();
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = q.stroke;
                ctx.stroke();
                ctx.globalAlpha = 1;
                continue;
            }
            ctx.beginPath();
            quadPath(ctx, q);
            if (q.plane >= 0) {
                // One fill for the run of consecutive cells of this plane.
                while (i + 1 < quads.length && quads[i + 1].plane === q.plane) quadPath(ctx, quads[++i]);
                ctx.fillStyle = q.fill;
                ctx.globalAlpha = q.opacity;
                ctx.fill();
                ctx.globalAlpha = 1;
            } else if (q.wireframe) {
                ctx.strokeStyle = q.stroke;
                ctx.lineWidth = 0.5;
                ctx.globalAlpha = q.opacity;
                ctx.stroke();
                ctx.globalAlpha = 1;
            } else {
                ctx.fillStyle = q.fill;
                ctx.globalAlpha = q.opacity;
                ctx.fill();
                if (q.opacity >= SOLID) {
                    // A solid surface: close the anti-aliased seams between facets in their own colour.
                    ctx.globalAlpha = 1;
                    ctx.strokeStyle = q.fill;
                    ctx.lineWidth = 0.6;
                    ctx.stroke();
                }
                if (q.mesh > 0) {
                    ctx.globalAlpha = q.mesh;
                    ctx.strokeStyle = q.stroke;
                    ctx.lineWidth = 0.3;
                    ctx.stroke();
                }
                ctx.globalAlpha = 1;
            }
        }
    }

    private drawToolsToCanvas() {
        const ctx = this.ctx;
        for (const o of this.planeOutlines) {
            ctx.beginPath();
            o.pts.forEach((p, i) => {
                if (i === 0) ctx.moveTo(p.sx, p.sy);
                else ctx.lineTo(p.sx, p.sy);
            });
            ctx.closePath();
            ctx.globalAlpha = o.opacity;
            ctx.strokeStyle = o.color;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        ctx.lineCap = 'round';
        // 6.0 F4: long curves, far bands first, each band and colour one path.
        ctx.lineJoin = 'round';
        for (const c of this.curveBatches) {
            ctx.beginPath();
            // Smooth through the points: each joint a quadratic curve between the middles of its legs.
            curvePath(c.legs, {
                move: (x, y) => ctx.moveTo(x, y),
                line: (x, y) => ctx.lineTo(x, y),
                quad: (cx, cy, x, y) => ctx.quadraticCurveTo(cx, cy, x, y),
            });
            ctx.globalAlpha = c.alpha;
            ctx.strokeStyle = c.color;
            ctx.lineWidth = c.width;
            ctx.setLineDash(c.dashed ? [6, 4] : []);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        ctx.lineJoin = 'miter';
        for (const m of this.curveHeads) {
            ctx.beginPath();
            ctx.arc(m.sx, m.sy, m.r, 0, Math.PI * 2);
            ctx.fillStyle = m.color;
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = this.themeColors.bgPrimary;
            ctx.stroke();
        }
        for (const s of this.segmentMarks) {
            ctx.globalAlpha = s.alpha ?? 1; // 6.0 entrances
            ctx.beginPath();
            ctx.moveTo(s.x1, s.y1);
            ctx.lineTo(s.x2, s.y2);
            ctx.strokeStyle = s.color;
            ctx.lineWidth = s.width;
            ctx.setLineDash(s.dashed ? [6, 4] : []);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = s.color;
            for (const h of s.heads) {
                ctx.beginPath();
                ctx.moveTo(h[0], h[1]);
                ctx.lineTo(h[2], h[3]);
                ctx.lineTo(h[4], h[5]);
                ctx.closePath();
                ctx.fill();
            }
        }
        ctx.globalAlpha = 1;
        ctx.lineCap = 'butt';

        // 6.3.3: the dots of the points are painted with the facets, in depth order (prepareMarkers); their labels here.
        ctx.globalAlpha = 1;
        ctx.font = this.canvasFont(11);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        for (const m of this.markerMarks) {
            if (!m.label) continue;
            const r = m.labelR ?? m.r;
            const x = m.sx + r + 2;
            const y = m.sy - r - 2 + (m.labelDy ?? 0);
            ctx.globalAlpha = m.labelAlpha ?? 1; // 6.0 entrances
            // Background halo keeps the label readable on top of a surface.
            ctx.lineWidth = 3;
            ctx.strokeStyle = this.themeColors.bgPrimary;
            ctx.strokeText(m.label, x, y);
            ctx.fillStyle = m.color;
            ctx.fillText(m.label, x, y);
        }
        ctx.globalAlpha = 1;
        // 6.3: the labels of the critical points, on their chosen sides.
        for (const l of this.extremumLabels) {
            ctx.textAlign = l.align === 'end' ? 'right' : l.align === 'middle' ? 'center' : 'left';
            ctx.lineWidth = 3;
            ctx.strokeStyle = this.themeColors.bgPrimary;
            ctx.strokeText(l.text, l.x, l.y);
            ctx.fillStyle = l.color;
            ctx.fillText(l.text, l.x, l.y);
        }
        ctx.textAlign = 'left';
        ctx.lineJoin = 'miter';
    }

    /** Draw the cuboid edges on the canvas plus, in front layer, tick marks and labels. */
    /** The grid on the floor and the back walls, under everything: as the 2D grid, minor lines thinner and at half the opacity. */
    private drawGridToCanvas() {
        if (!this.gridSegments.length) return;
        const ctx = this.ctx;
        const opacity = this.requireConfig().gridOpacity;
        if (!(opacity > 0)) return;
        ctx.strokeStyle = this.themeColors.border;
        for (const minor of [true, false]) {
            ctx.globalAlpha = minor ? opacity / 2 : opacity;
            ctx.lineWidth = minor ? 0.5 : 1;
            ctx.beginPath();
            for (const g of this.gridSegments) {
                if (g.minor !== minor) continue;
                ctx.moveTo(g.x1, g.y1);
                ctx.lineTo(g.x2, g.y2);
            }
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    private drawBoxToCanvas(layer: 'back' | 'front') {
        const ctx = this.ctx;
        const cfg = this.requireConfig();
        const thin = this.thinBox(); // 6.2.1
        const axisColor = thin ? this.themeColors.thinAxis : this.themeColors.textMuted;
        ctx.strokeStyle = axisColor;
        ctx.lineWidth = 1;
        ctx.globalAlpha = thin ? THIN_EDGE_OPACITY[layer] : layer === 'back' ? 0.4 : 0.85;
        for (const edge of this.boxEdges) {
            if (edge.layer !== layer) continue;
            const c1 = this.boxCorners[edge.p1Idx];
            const c2 = this.boxCorners[edge.p2Idx];
            ctx.beginPath();
            ctx.moveTo(c1.sx, c1.sy);
            ctx.lineTo(c2.sx, c2.sy);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        if (layer === 'front') {
            this.drawTicksToCanvas();
            if (cfg.showAxisLabels) this.drawAxisNameLabelsToCanvas();
        }
    }

    private drawTicksToCanvas() {
        const ctx = this.ctx;
        ctx.strokeStyle = this.thinBox() ? this.themeColors.thinAxis : this.themeColors.textMuted; // 6.2.1
        ctx.fillStyle = this.themeColors.textMuted;
        ctx.lineWidth = 1;
        ctx.font = this.canvasFont(TICK_FONT_SIZE * this.tickScale()); // 6.2.1
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const mark of this.tickPlan()) {
            ctx.beginPath();
            ctx.moveTo(mark.x1, mark.y1);
            ctx.lineTo(mark.x2, mark.y2);
            ctx.stroke();
            if (mark.text !== null) ctx.fillText(mark.text, mark.labelX, mark.labelY);
        }
    }

    private drawAxisNameLabelsToCanvas() {
        const cfg = this.requireConfig();
        const ctx = this.ctx;
        const AXIS_LABEL_OFFSET = 30;
        ctx.fillStyle = this.themeColors.textNormal;
        ctx.font = this.canvasFont(13, '500');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const edges: { edge: TickEdge | null; text: string }[] = [
            { edge: this.xTickEdge, text: labelDisplayText(cfg.xLabel, stripLatex) },
            { edge: this.yTickEdge, text: labelDisplayText(cfg.yLabel, stripLatex) },
            { edge: this.zTickEdge, text: labelDisplayText(cfg.zLabel, stripLatex) },
        ];
        for (const { edge, text } of edges) {
            if (!edge) continue;
            const mx = (edge.p1.sx + edge.p2.sx) / 2;
            const my = (edge.p1.sy + edge.p2.sy) / 2;
            ctx.fillText(text, mx + edge.outwardX * AXIS_LABEL_OFFSET, my + edge.outwardY * AXIS_LABEL_OFFSET);
        }
    }

    private drawAnnotationsToCanvas() {
        const ctx = this.ctx;
        ctx.textBaseline = 'alphabetic';
        for (const a of this.annotationMarks) {
            ctx.globalAlpha = a.alpha ?? 1; // 6.0 entrances
            ctx.fillStyle = a.color;
            ctx.font = this.canvasFont(a.fontSize, '500');
            ctx.textAlign = a.align === 'start' ? 'left' : a.align === 'end' ? 'right' : 'center';
            ctx.fillText(a.text, a.x, a.y);
        }
        ctx.globalAlpha = 1;
    }

    private drawTitleToCanvas() {
        const cfg = this.requireConfig();
        if (!this.titleText) return;
        const ctx = this.ctx;
        ctx.fillStyle = this.themeColors.textNormal;
        ctx.font = this.canvasFont(15, '600');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(this.titleText, cfg.width / 2, PADDING_TOP - 10);
    }
}

/**
 * 6.0 F4: legs of long curves in CURVE_BANDS depth bands (far to near, the
 * far ones fainter), each band's legs of one colour, width and dash as one
 * batch, in the order they come (so a curve's legs join up).
 */
function curveBatches(legs: CurveLeg[]): CurveBatch[] {
    if (!legs.length) return [];
    let lo = Infinity;
    let hi = -Infinity;
    for (const l of legs) {
        lo = Math.min(lo, l.depth);
        hi = Math.max(hi, l.depth);
    }
    const span = hi - lo;
    const bands: Array<Map<string, CurveBatch[]>> = Array.from({ length: CURVE_BANDS }, () => new Map<string, CurveBatch[]>());
    const out: CurveBatch[][] = Array.from({ length: CURVE_BANDS }, () => []);
    for (const l of legs) {
        // Band 0 is the farthest (largest depth).
        const band = span > 1e-12 ? Math.min(CURVE_BANDS - 1, Math.floor(((hi - l.depth) / span) * CURVE_BANDS)) : CURVE_BANDS - 1;
        let list = bands[band].get(l.color);
        if (!list) bands[band].set(l.color, (list = []));
        const own = l.alpha ?? 1;
        let batch = list.find((b) => b.width === l.width && b.dashed === l.dashed && b.own === own);
        if (!batch) {
            const near = CURVE_BANDS > 1 ? band / (CURVE_BANDS - 1) : 1;
            batch = { color: l.color, width: l.width, dashed: l.dashed, alpha: (CURVE_FAR_ALPHA + (1 - CURVE_FAR_ALPHA) * near) * own, own, legs: [] };
            list.push(batch);
            out[band].push(batch);
        }
        batch.legs.push(l.x1, l.y1, l.x2, l.y2);
    }
    return out.flat();
}

function quadPath(ctx: CanvasRenderingContext2D, q: Quad) {
    ctx.moveTo(q.p0x, q.p0y);
    ctx.lineTo(q.p1x, q.p1y);
    ctx.lineTo(q.p2x, q.p2y);
    ctx.lineTo(q.p3x, q.p3y);
    ctx.closePath();
}

function quadPathData(q: Quad): string {
    return (
        'M' + q.p0x.toFixed(1) + ' ' + q.p0y.toFixed(1) +
        'L' + q.p1x.toFixed(1) + ' ' + q.p1y.toFixed(1) +
        'L' + q.p2x.toFixed(1) + ' ' + q.p2y.toFixed(1) +
        'L' + q.p3x.toFixed(1) + ' ' + q.p3y.toFixed(1) + 'Z'
    );
}

/** Triangle with its tip at (tx, ty) pointing along the unit vector (ux, uy). */
function arrowHead(tx: number, ty: number, ux: number, uy: number, length: number, halfWidth: number): number[] {
    const bx = tx - ux * length;
    const by = ty - uy * length;
    return [tx, ty, bx + uy * halfWidth, by - ux * halfWidth, bx - uy * halfWidth, by + ux * halfWidth];
}

/** v within [lo, hi], with a little slack for values computed right on the box wall. */
function insideRange(v: number, lo: number, hi: number): boolean {
    const tol = 1e-9 * Math.abs(hi - lo);
    return Number.isFinite(v) && v >= lo - tol && v <= hi + tol;
}

/**
 * Parameter span [t0, t1] of the part of a -> b inside the box lo..hi
 * (Liang-Barsky), or null when the segment misses the box.
 */
function clipToBox(
    a: [number, number, number],
    b: [number, number, number],
    lo: [number, number, number],
    hi: [number, number, number]
): [number, number] | null {
    let t0 = 0;
    let t1 = 1;
    for (let k = 0; k < 3; k++) {
        const tol = 1e-9 * Math.abs(hi[k] - lo[k]);
        const min = lo[k] - tol;
        const max = hi[k] + tol;
        const d = b[k] - a[k];
        if (d === 0) {
            if (a[k] < min || a[k] > max) return null;
            continue;
        }
        let ta = (min - a[k]) / d;
        let tb = (max - a[k]) / d;
        if (ta > tb) {
            const swap = ta;
            ta = tb;
            tb = swap;
        }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return null;
    }
    return [t0, t1];
}

function clearChildren(el: SVGElement) {
    while (el.firstChild) el.removeChild(el.firstChild);
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
}
