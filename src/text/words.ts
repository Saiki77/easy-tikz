/*
 * Chart words: the pieces of the chart language (src/text/parse.ts) as
 * people may rename them. Every piece keeps its built-in words; a person
 * adds their own (several per piece: the first is the one the plugin
 * writes), and words of their own that stand for several options at once
 * (bundles: `objective` = `in red, dashed`).
 *
 * readWords turns their words into the built-in ones before the parser
 * reads a block; writeWords turns printed lines into theirs. Only whole
 * phrases are replaced: outside "quotes" and comment lines, never a name
 * right before "(" (a function such as rot(x)) and never a name the chart
 * defines. Title, label, size, set, raw and variables lines keep the rest of
 * their line as written. Pure, so the parser, the printer, the settings and
 * the tests share it.
 */
import { MessageKey, t } from '../i18n';

export type WordGroup = 'lines' | 'phrases' | 'options' | 'colours';

export interface Piece {
    /** Stable id (stored in the settings). */
    id: string;
    /** The built-in words the parser reads. */
    builtin: string;
    group: WordGroup;
    /** What it is, for the settings: the key of its description, shown with t() (the language is set after this module loads). */
    what: MessageKey;
    /** This piece only stands before a colour (`in red`); the same built-in word elsewhere is another piece. */
    beforeColour?: boolean;
    /** A word at the start of a line whose rest stays as written (`title Production plan`). */
    keepsRest?: boolean;
}

const piece = (id: string, builtin: string, group: WordGroup, what: MessageKey, extra: Partial<Piece> = {}): Piece => ({ id, builtin, group, what, ...extra });

/** The pieces, by group, in the order the settings show them. */
export const PIECES: readonly Piece[] = [
    piece('show', 'show', 'lines', 'panels.words.what.show'),
    piece('size', 'size', 'lines', 'panels.words.what.size', { keepsRest: true }),
    piece('axes', 'axes', 'lines', 'panels.words.what.axes'),
    piece('on-the-edges', 'on the edges', 'lines', 'panels.words.what.onTheEdges'),
    piece('in-the-middle', 'in the middle', 'lines', 'panels.words.what.inTheMiddle'),
    piece('in-a-box', 'in a box', 'lines', 'panels.words.what.inABox'),
    piece('no-axes', 'no axes', 'lines', 'panels.words.what.noAxes'),
    piece('with-a-grid', 'with a grid', 'lines', 'panels.words.what.withAGrid'),
    piece('with-a-fine-grid', 'with a fine grid', 'lines', 'panels.words.what.withAFineGrid'),
    piece('no-grid', 'no grid', 'lines', 'panels.words.what.noGrid'), // 6.1
    piece('grid-opacity', 'grid opacity', 'lines', 'panels.words.what.gridOpacity'),
    piece('numbers', 'numbers', 'phrases', 'panels.words.what.numbers'),
    piece('equal-scale', 'equal scale', 'lines', 'panels.words.what.equalScale'),
    piece('cube', 'cube', 'lines', 'panels.words.what.cube'),
    piece('box', 'box', 'lines', 'panels.words.what.box'),
    piece('title', 'title', 'lines', 'panels.words.what.title', { keepsRest: true }),
    piece('xlabel', 'xlabel', 'lines', 'panels.words.what.xlabel', { keepsRest: true }),
    piece('ylabel', 'ylabel', 'lines', 'panels.words.what.ylabel', { keepsRest: true }),
    piece('slider', 'slider', 'lines', 'panels.words.what.slider'),
    piece('plot', 'plot', 'lines', 'panels.words.what.plot'),
    piece('shade', 'shade', 'lines', 'panels.words.what.shade'),
    piece('draw', 'draw', 'lines', 'panels.words.what.draw'),
    piece('mark', 'mark', 'lines', 'panels.words.what.mark'),
    piece('write', 'write', 'lines', 'panels.words.what.write'),
    piece('place', 'place', 'lines', 'panels.words.what.place'), // 6.3: a label put in place by hand
    // Beyond functions (5.0): data from the table above the chart or typed in it.
    piece('use-the-table-above', 'use the table above', 'lines', 'beyond.words.what.useTheTableAbove'),
    piece('data', 'data', 'lines', 'beyond.words.what.data'),
    // 6.0 F1: the lines of version 6 (parts A to E).
    piece('let', 'let', 'lines', 'values.words.what.let'),
    piece('then', 'then', 'lines', 'motion6.words.what.then'),
    piece('frames', 'frames', 'lines', 'motion6.words.what.frames'),
    piece('turning', 'turning', 'lines', 'motion6.words.what.turning'), // 6.0 F4
    piece('transform-the-plane-by', 'transform the plane by', 'lines', 'linear.words.what.transformThePlaneBy'),
    piece('transform-space-by', 'transform space by', 'lines', 'linear.words.what.transformSpaceBy'),
    piece('colour-the-plane-by', 'colour the plane by', 'lines', 'iterate.words.what.colourThePlaneBy'),

    piece('from', 'from', 'phrases', 'panels.words.what.from'),
    piece('to', 'to', 'phrases', 'panels.words.what.to'),
    piece('and', 'and', 'phrases', 'panels.words.what.and'),
    piece('where', 'where', 'phrases', 'panels.words.what.where'),
    piece('between', 'between', 'phrases', 'panels.words.what.between'),
    piece('under', 'under', 'phrases', 'panels.words.what.under'),
    piece('starting-at', 'starting at', 'phrases', 'panels.words.what.startingAt'),
    piece('in-steps-of', 'in steps of', 'phrases', 'panels.words.what.inStepsOf'),
    piece('the-maximum-of', 'the maximum of', 'phrases', 'panels.words.what.theMaximumOf'),
    piece('the-minimum-of', 'the minimum of', 'phrases', 'panels.words.what.theMinimumOf'),
    piece('the-corners-of', 'the corners of', 'phrases', 'panels.words.what.theCornersOf'),
    piece('cross', 'cross', 'phrases', 'panels.words.what.cross'),
    piece('the-integer-points-in', 'the integer points in', 'phrases', 'panels.words.what.theIntegerPointsIn'),
    piece('the-integer-maximum-of', 'the integer maximum of', 'phrases', 'panels.words.what.theIntegerMaximumOf'),
    piece('in-the-region', 'in the region', 'phrases', 'panels.words.what.inTheRegion'),
    piece('the-region', 'the region', 'phrases', 'panels.words.what.theRegion'),
    piece('in-region', 'in', 'phrases', 'panels.words.what.inRegion'),
    piece('an-arrow', 'an arrow', 'phrases', 'panels.words.what.anArrow'),
    piece('a-double-arrow', 'a double arrow', 'phrases', 'panels.words.what.aDoubleArrow'),
    piece('a-line', 'a line', 'phrases', 'panels.words.what.aLine'),
    piece('a-polygon-through', 'a polygon through', 'phrases', 'panels.words.what.aPolygonThrough'),
    piece('a-brace', 'a brace', 'phrases', 'panels.words.what.aBrace'),
    piece('the-plane', 'the plane', 'phrases', 'panels.words.what.thePlane'),
    piece('the-level-curves-of', 'the level curves of', 'phrases', 'panels.words.what.theLevelCurvesOf'),
    piece('at', 'at', 'phrases', 'panels.words.what.at'),
    piece('columns', 'columns', 'phrases', 'beyond.words.what.columns'),
    piece('the-data', 'the data', 'phrases', 'beyond.words.what.theData'),
    piece('as-bars', 'as bars', 'phrases', 'beyond.words.what.asBars'),
    piece('as-a-line', 'as a line', 'phrases', 'beyond.words.what.asALine'),
    piece('its-regression-line', 'its regression line', 'phrases', 'beyond.words.what.itsRegressionLine'),
    piece('the-normal-distribution', 'the normal distribution', 'phrases', 'beyond.words.what.theNormalDistribution'),
    piece('the-binomial-distribution', 'the binomial distribution', 'phrases', 'beyond.words.what.theBinomialDistribution'),
    piece('with-mean', 'with mean', 'phrases', 'beyond.words.what.withMean'),
    piece('sd', 'sd', 'phrases', 'beyond.words.what.sd'),
    // 6.2.1: the other distributions and their parameters.
    piece('the-t-distribution', 'the t distribution', 'phrases', 'beyond.words.what.theTDistribution'),
    piece('the-chi-square-distribution', 'the chi-square distribution', 'phrases', 'beyond.words.what.theChiSquareDistribution'),
    piece('the-exponential-distribution', 'the exponential distribution', 'phrases', 'beyond.words.what.theExponentialDistribution'),
    piece('the-uniform-distribution', 'the uniform distribution', 'phrases', 'beyond.words.what.theUniformDistribution'),
    piece('the-poisson-distribution', 'the Poisson distribution', 'phrases', 'beyond.words.what.thePoissonDistribution'),
    piece('the-gamma-distribution', 'the gamma distribution', 'phrases', 'beyond.words.what.theGammaDistribution'),
    piece('the-beta-distribution', 'the beta distribution', 'phrases', 'beyond.words.what.theBetaDistribution'),
    piece('df', 'df', 'phrases', 'beyond.words.what.df'),
    piece('rate', 'rate', 'phrases', 'beyond.words.what.rate'),
    piece('shape', 'shape', 'phrases', 'beyond.words.what.shape'),
    piece('the-left-riemann-sum-of', 'the left Riemann sum of', 'phrases', 'beyond.words.what.theLeftRiemannSumOf'),
    piece('the-right-riemann-sum-of', 'the right Riemann sum of', 'phrases', 'beyond.words.what.theRightRiemannSumOf'),
    piece('the-middle-riemann-sum-of', 'the middle Riemann sum of', 'phrases', 'beyond.words.what.theMiddleRiemannSumOf'),
    piece('the-trapezoid-rule-of', 'the trapezoid rule of', 'phrases', 'beyond.words.what.theTrapezoidRuleOf'),
    piece('parts', 'parts', 'phrases', 'beyond.words.what.parts'),
    piece('the-slope-field-of', 'the slope field of', 'phrases', 'beyond.words.what.theSlopeFieldOf'),
    piece('the-solution-through', 'the solution through', 'phrases', 'beyond.words.what.theSolutionThrough'),
    // 6.0 F1: the phrases of version 6 (parts A to E).
    piece('as-an-arrow', 'as an arrow', 'phrases', 'values.words.what.asAnArrow'),
    piece('as-arrows', 'as arrows', 'phrases', 'values.words.what.asArrows'),
    piece('the-points-of', 'the points of', 'phrases', 'values.words.what.thePointsOf'),
    piece('the-points', 'the points', 'phrases', 'values.words.what.thePoints'),
    piece('on-the-x-axis', 'on the x-axis', 'phrases', 'notes6.words.what.onTheXAxis'),
    piece('on-the-y-axis', 'on the y-axis', 'phrases', 'notes6.words.what.onTheYAxis'),
    piece('the-chord-of', 'the chord of', 'phrases', 'notes6.words.what.theChordOf'),
    piece('the-vector-field', 'the vector field', 'phrases', 'motion6.words.what.theVectorField'),
    piece('the-rest-points-of', 'the rest points of', 'phrases', 'motion6.words.what.theRestPointsOf'),
    piece('the-solution-of', 'the solution of', 'phrases', 'motion6.words.what.theSolutionOf'),
    piece('through', 'through', 'phrases', 'motion6.words.what.through'),
    piece('the-grid', 'the grid', 'phrases', 'linear.words.what.theGrid'),
    piece('the-basis-vectors', 'the basis vectors', 'phrases', 'linear.words.what.theBasisVectors'),
    piece('the-eigenvectors-of', 'the eigenvectors of', 'phrases', 'linear.words.what.theEigenvectorsOf'),
    piece('the-image-of', 'the image of', 'phrases', 'linear.words.what.theImageOf'),
    piece('the-unit-square', 'the unit square', 'phrases', 'linear.words.what.theUnitSquare'),
    piece('the-unit-cube', 'the unit cube', 'phrases', 'linear.words.what.theUnitCube'),
    piece('the-span-of', 'the span of', 'phrases', 'linear.words.what.theSpanOf'),
    piece('the-orbit-of', 'the orbit of', 'phrases', 'iterate.words.what.theOrbitOf'),
    piece('the-cobweb-of', 'the cobweb of', 'phrases', 'iterate.words.what.theCobwebOf'),
    piece('the-bifurcation-diagram-of', 'the bifurcation diagram of', 'phrases', 'iterate.words.what.theBifurcationDiagramOf'),
    piece('newtons-method-for', "Newton's method for", 'phrases', 'iterate.words.what.newtonsMethodFor'),
    piece('the-circles-of', 'the circles of', 'phrases', 'iterate.words.what.theCirclesOf'),
    piece('steps', 'steps', 'phrases', 'iterate.words.what.steps'),

    piece('in-colour', 'in', 'options', 'panels.words.what.inColour', { beforeColour: true }),
    piece('dashed', 'dashed', 'options', 'panels.words.what.dashed'),
    piece('thick', 'thick', 'options', 'panels.words.what.thick'),
    piece('thin', 'thin', 'options', 'panels.words.what.thin'),
    piece('very-thick', 'very thick', 'options', 'panels.words.what.veryThick'),
    piece('very-thin', 'very thin', 'options', 'panels.words.what.veryThin'),
    piece('hidden', 'hidden', 'options', 'panels.words.what.hidden'),
    piece('numbered', 'numbered', 'options', 'panels.words.what.numbered'),
    piece('with-constraint-lines', 'with constraint lines', 'options', 'panels.words.what.withConstraintLines'),
    piece('outlined', 'outlined', 'options', 'panels.words.what.outlined'),
    piece('with-a-dashed-outline', 'with a dashed outline', 'options', 'panels.words.what.withADashedOutline'),
    piece('not-filled', 'not filled', 'options', 'panels.words.what.notFilled'),
    piece('filled', 'filled', 'options', 'panels.words.what.filled'),
    piece('with-its-tangent-at', 'with its tangent at', 'options', 'panels.words.what.withItsTangentAt'),
    piece('with-its-extrema', 'with its extrema', 'options', 'panels.words.what.withItsExtrema'),
    // 6.3: a surface's extrema with their coordinates, `with its extrema and their values`.
    piece('their-values', 'their values', 'options', 'panels.words.what.theirValues'),
    piece('with-a-legend', 'with a legend', 'options', 'panels.words.what.withALegend'),
    piece('with-the-legend', 'with the legend', 'options', 'panels.words.what.withTheLegend'),
    piece('labelled', 'labelled', 'options', 'panels.words.what.labelled'),
    piece('large', 'large', 'options', 'panels.words.what.large'),
    piece('small', 'small', 'options', 'panels.words.what.small'),
    piece('with-coordinates', 'with coordinates', 'options', 'panels.words.what.withCoordinates'),
    piece('with-lines-to-the-axes', 'with lines to the axes', 'options', 'panels.words.what.withLinesToTheAxes'),
    piece('backwards', 'backwards', 'options', 'panels.words.what.backwards'),
    piece('above', 'above', 'options', 'panels.words.what.above'),
    piece('below', 'below', 'options', 'panels.words.what.below'),
    // The mesh lines on a filled surface: mesh 0.2.
    piece('mesh', 'mesh', 'options', 'panels.words.what.mesh'),
    // A slider that moves with the sliders of the same name in the note's other charts (5.0).
    piece('connected', 'connected', 'options', 'panels.words.what.connected'),
    // 6.0 F1: the options of version 6 (parts A to E).
    piece('tip-to-tail', 'tip to tail', 'options', 'values.words.what.tipToTail'),
    piece('joined', 'joined', 'options', 'values.words.what.joined'),
    piece('with-moving-particles', 'with moving particles', 'options', 'motion6.words.what.withMovingParticles'),
    piece('with-streamlines', 'with streamlines', 'options', 'motion6.words.what.withStreamlines'),
    piece('coloured-by-length', 'coloured by length', 'options', 'motion6.words.what.colouredByLength'),
    piece('coloured-by-time', 'coloured by time', 'options', 'motion6.words.what.colouredByTime'),
    piece('as-a-path', 'as a path', 'options', 'iterate.words.what.asAPath'),
    piece('with-its-wave', 'with its wave', 'options', 'iterate.words.what.withItsWave'),
    // 6.0 F4: moving things.
    piece('traced', 'traced', 'options', 'motion6.words.what.traced'),
    piece('speed', 'speed', 'options', 'motion6.words.what.speed'),
    piece('particles', 'particles', 'options', 'motion6.words.what.particles'),
    piece('trails', 'trails', 'options', 'motion6.words.what.trails'),
    piece('width', 'width', 'options', 'motion6.words.what.width'),
    piece('no-arrows', 'no arrows', 'options', 'motion6.words.what.noArrows'),
    piece('arrows', 'arrows', 'options', 'motion6.words.what.arrows'),

    piece('red', 'red', 'colours', 'panels.words.what.red'),
    piece('blue', 'blue', 'colours', 'panels.words.what.blue'),
    piece('green', 'green', 'colours', 'panels.words.what.green'),
    piece('orange', 'orange', 'colours', 'panels.words.what.orange'),
    piece('purple', 'purple', 'colours', 'panels.words.what.purple'),
    piece('black', 'black', 'colours', 'panels.words.what.black'),
    piece('gray', 'gray', 'colours', 'panels.words.what.gray'),
    piece('brown', 'brown', 'colours', 'panels.words.what.brown'),
    piece('teal', 'teal', 'colours', 'panels.words.what.teal'),
    piece('magenta', 'magenta', 'colours', 'panels.words.what.magenta'),
    // Colour maps by height (src/colormaps.ts): written like a colour, `in viridis`.
    piece('viridis', 'viridis', 'colours', 'panels.words.what.viridis'),
    piece('heat', 'heat', 'colours', 'panels.words.what.heat'),
    piece('cool', 'cool', 'colours', 'panels.words.what.cool'),
    piece('diverging', 'diverging', 'colours', 'panels.words.what.diverging'),
    piece('rainbow', 'rainbow', 'colours', 'panels.words.what.rainbow'),
    piece('greyscale', 'greyscale', 'colours', 'panels.words.what.greyscale'),
];

/** The title of each group: keys, shown with t(). */
export const GROUP_TITLES: Record<WordGroup, MessageKey> = {
    lines: 'panels.words.group.lines',
    phrases: 'panels.words.group.phrases',
    options: 'panels.words.group.options',
    colours: 'panels.words.group.colours',
};

/** A word of a person's own for several options at once. */
export interface Bundle {
    word: string;
    /** What it stands for, written as options: `in red, dashed`. */
    means: string;
}

/** A person's chart words. */
export interface ChartWords {
    /** Piece id -> their words (the first is the one the plugin writes). */
    words: Record<string, string[]>;
    bundles: Bundle[];
    /** What the editor and the AI tools write: their words or the built-in ones. */
    write: 'yours' | 'builtin';
}

export const NO_WORDS: ChartWords = { words: {}, bundles: [], write: 'yours' };

const PIECE_BY_ID = new Map(PIECES.map((p) => [p.id, p]));
const COLOUR_WORDS = new Set(PIECES.filter((p) => p.group === 'colours').map((p) => p.builtin));
/** Every word a chart uses in its own way: none of them can be a chart word. */
const BUILTIN_WORDS = new Set(PIECES.map((p) => p.builtin.toLowerCase()));
/** Names formulas use, and words of the syntax that are no piece. */
const RESERVED = new Set([
    'x', 'y', 'z', 't', 'e', 'pi', 'theta', 'sin', 'cos', 'tan', 'exp', 'ln', 'log', 'sqrt', 'abs', 'min', 'max', 'or', 'not',
    'set', 'raw', 'variables', 'view', 'grid', 'polar', '3d', 'snippet', 'line', 'curve', 'levels', 'point', 'points', 'text', 'plane',
    'arrow', 'segment', 'polygon', 'brace', 'integer', 'crossings', 'corners', 'zlabel', 'with', 'no', 'double', 'the', 'a', 'an', 'its',
]);

/** Does this person have any words of their own? */
export function hasWords(w: ChartWords | null | undefined): w is ChartWords {
    return !!w && (Object.values(w.words).some((list) => list.length > 0) || w.bundles.some((b) => b.word && b.means));
}

/** The chart words now (the plugin sets them from its settings; tests pass their own). */
let current: ChartWords = NO_WORDS;

export function setChartWords(w: ChartWords | null | undefined) {
    current = w ? clean(w) : NO_WORDS;
}

export function chartWords(): ChartWords {
    return current;
}

/** Words as stored, made safe: known pieces only, trimmed, no empty words, no word twice. */
export function clean(w: Partial<ChartWords>): ChartWords {
    const words: Record<string, string[]> = {};
    const raw = w.words && typeof w.words === 'object' ? w.words : {};
    for (const [id, list] of Object.entries(raw)) {
        if (!PIECE_BY_ID.has(id) || !Array.isArray(list)) continue;
        const seen = new Set<string>();
        const kept = list
            .map((s) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : ''))
            .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()) && s.toLowerCase() !== PIECE_BY_ID.get(id)?.builtin.toLowerCase());
        if (kept.length) words[id] = kept;
    }
    const bundles = (Array.isArray(w.bundles) ? w.bundles : [])
        .map((b) => ({ word: typeof b?.word === 'string' ? b.word.trim().replace(/\s+/g, ' ') : '', means: typeof b?.means === 'string' ? b.means.trim() : '' }))
        .filter((b) => b.word && b.means);
    return { words, bundles, write: w.write === 'builtin' ? 'builtin' : 'yours' };
}

/** Why `word` cannot be one of the words of piece `id` (or a bundle, with `id` null); '' when it can. */
export function wordProblem(word: string, id: string | null, w: ChartWords): string {
    const lower = word.toLowerCase();
    if (!/^[\p{L}][\p{L}\p{N}' -]*$/u.test(word)) return t('panels.words.problem.letters', { word });
    if (RESERVED.has(lower)) return t('panels.words.problem.reserved', { word });
    const own = id ? PIECE_BY_ID.get(id) : undefined;
    if (BUILTIN_WORDS.has(lower) && (!own || own.builtin.toLowerCase() !== lower)) {
        const other = PIECES.find((p) => p.builtin.toLowerCase() === lower);
        return t('panels.words.problem.builtin', { word, piece: other ? other.builtin : lower });
    }
    for (const [other, list] of Object.entries(w.words)) {
        if (other === id) continue;
        if (list.some((x) => x.toLowerCase() === lower)) return t('panels.words.problem.yours', { word, piece: PIECE_BY_ID.get(other)?.builtin ?? other });
    }
    if (w.bundles.some((b) => b.word.toLowerCase() === lower)) return t('panels.words.problem.bundle', { word });
    return '';
}

// ------------------------------------------------------------- matching

interface Entry {
    /** The words to find (a phrase may span several words). */
    find: string;
    re: RegExp;
    /** What they become. */
    to: string;
    beforeColour?: boolean;
    /** Single words: a name the chart defines is left alone. */
    single: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function entry(find: string, to: string, beforeColour?: boolean): Entry {
    return {
        find,
        // Sticky and case-blind; the spaces of a phrase match any run of spaces.
        re: new RegExp(escape(find).replace(/ +/g, '\\s+'), 'iuy'),
        to,
        beforeColour,
        single: !/\s/.test(find),
    };
}

const byLength = (a: Entry, b: Entry) => b.find.length - a.find.length;

interface Tables {
    read: Entry[];
    write: Entry[];
    bundles: Entry[];
    /** Their colour words and the built-in ones, lowercase: what may follow an `in` before a colour. */
    colours: Set<string>;
    /** Line starts whose rest stays as written (built-in and their words), lowercase. */
    keepsRest: string[];
    /** Line starts followed by a name (slider and their words for it), lowercase: the name stays as written. */
    named: string[];
}

const tables = new WeakMap<ChartWords, Tables>();

function tablesOf(w: ChartWords): Tables {
    let t = tables.get(w);
    if (t) return t;
    const read: Entry[] = [];
    const write: Entry[] = [];
    const colours = new Set(COLOUR_WORDS);
    const keepsRest = PIECES.filter((p) => p.keepsRest).map((p) => p.builtin);
    const named = ['slider', ...(w.words.slider ?? []).map((x) => x.toLowerCase())];
    for (const p of PIECES) {
        const list = w.words[p.id] ?? [];
        for (const word of list) {
            read.push(entry(word, p.builtin, p.beforeColour));
            if (p.group === 'colours') colours.add(word.toLowerCase());
            if (p.keepsRest) keepsRest.push(word.toLowerCase());
        }
        // Two pieces are the built-in `in`: before a colour, and before a region. Written, the colour decides which.
        if (list.length) write.push(entry(p.builtin, list[0], p.beforeColour ?? (p.builtin === 'in' ? false : undefined)));
    }
    const bundles = w.bundles.filter((b) => b.word && b.means).map((b) => entry(b.word, b.means));
    t = { read: read.sort(byLength), write: write.sort(byLength), bundles: bundles.sort(byLength), colours, keepsRest, named };
    tables.set(w, t);
    return t;
}

const WORD = /[\p{L}\p{N}_]/u;
const wordAt = (s: string, i: number) => i >= 0 && i < s.length && WORD.test(s[i]);

/** The words that follow position `i`: the next word, lowercase (for "before a colour"). */
function nextWord(s: string, i: number): string {
    const m = /^\s*([\p{L}\p{N}_]+)/u.exec(s.slice(i));
    return m ? m[1].toLowerCase() : '';
}

/** Lines that stay as they are: comments, and set, raw and variables lines. */
const VERBATIM = /^\s*(?:%|\/\/|#|(?:set|raw|variables)\b)/i;

/**
 * Replace the entries of `table` in one line, longest first, where they
 * stand as whole words outside quotes. `map[k]` is the column of the
 * original line that the k-th character of the result comes from.
 */
function replaceLine(
    line: string,
    table: Entry[],
    names: ReadonlySet<string>,
    colours: ReadonlySet<string>,
    keepsRest: readonly string[],
    named: readonly string[] = []
): { text: string; map: number[] } {
    const map: number[] = [];
    let out = '';
    const keep = (from: number, to: number) => {
        out += line.slice(from, to);
        for (let k = from; k < to; k++) map.push(k);
    };
    if (!table.length || VERBATIM.test(line)) {
        keep(0, line.length);
        return { text: out, map };
    }
    // A name at the start (`R1: ...`) is never a word of the language; `title: ...` is a title.
    const prefix = /^\s*([\p{L}][\p{L}\p{N}_]*)\s*:(?!=)\s*/u.exec(line);
    const titled = prefix && keepsRest.includes(prefix[1].toLowerCase());
    let i = prefix && !titled ? prefix[0].length : /^\s*/.exec(line)?.[0].length ?? 0;
    keep(0, i);
    let quote = false;
    let first = true;
    /** After a slider word: the slider's name, kept as written. */
    const keepName = () => {
        const m = /^\s*[\p{L}][\p{L}\p{N}_]*/u.exec(line.slice(i));
        if (m) {
            keep(i, i + m[0].length);
            i += m[0].length;
        }
    };
    while (i < line.length) {
        const c = line[i];
        if (quote) {
            if (c === '\\' && i + 1 < line.length) {
                keep(i, i + 2);
                i += 2;
                continue;
            }
            if (c === '"') quote = false;
            keep(i, i + 1);
            i++;
            continue;
        }
        if (c === '"') {
            quote = true;
            keep(i, i + 1);
            i++;
            continue;
        }
        if (!wordAt(line, i - 1) && WORD.test(c)) {
            let hit: Entry | null = null;
            let length = 0;
            for (const e of table) {
                e.re.lastIndex = i;
                const m = e.re.exec(line);
                if (!m) continue;
                const end = i + m[0].length;
                if (wordAt(line, end) || line[end] === '(') continue;
                if (e.single && names.has(m[0].toLowerCase())) continue;
                if (e.beforeColour !== undefined && e.beforeColour !== colours.has(nextWord(line, end))) continue;
                hit = e;
                length = m[0].length;
                break;
            }
            if (hit) {
                out += hit.to;
                for (let k = 0; k < hit.to.length; k++) map.push(i);
                const startsLine = first;
                i += length;
                // A title or a size: the rest of the line is the title, the size.
                if (startsLine && (keepsRest.includes(hit.to.toLowerCase()) || keepsRest.includes(hit.find.toLowerCase()))) {
                    keep(i, line.length);
                    return { text: out, map };
                }
                if (startsLine && (named.includes(hit.to.toLowerCase()) || named.includes(hit.find.toLowerCase()))) keepName();
                first = false;
                continue;
            }
            // A line that starts with a word of its own (a title in the built-in word): its rest stays too.
            const word = /^[\p{L}\p{N}_]+/u.exec(line.slice(i))?.[0] ?? '';
            if (first && keepsRest.includes(word.toLowerCase())) {
                keep(i, line.length);
                return { text: out, map };
            }
            const startsLine = first;
            first = false;
            keep(i, i + word.length);
            i += word.length;
            if (startsLine && named.includes(word.toLowerCase())) keepName();
            continue;
        }
        if (!/\s/.test(c)) first = false;
        keep(i, i + 1);
        i++;
    }
    return { text: out, map };
}

export interface ReadText {
    /** The text in built-in words. */
    text: string;
    /** Per line, the column of the typed line each character comes from. */
    maps: number[][];
}

/**
 * A block in someone's words as the parser reads it: bundles opened up,
 * then their words made the built-in ones. `names`: names the chart defines
 * (lowercase), which stay names.
 */
export function readWords(text: string, w: ChartWords, names: ReadonlySet<string> = new Set()): ReadText {
    const t = tablesOf(w);
    const lines = text.split(/\r\n?|\n/);
    const texts: string[] = [];
    const maps: number[][] = [];
    for (const line of lines) {
        const opened = replaceLine(line, t.bundles, names, t.colours, t.keepsRest, t.named);
        const read = replaceLine(opened.text, t.read, names, t.colours, t.keepsRest, t.named);
        texts.push(read.text);
        maps.push(read.map.map((k) => (k < opened.map.length ? opened.map[k] : line.length)));
    }
    return { text: texts.join('\n'), maps };
}

/** A line in built-in words in someone's words: what the plugin writes for them. */
export function writeWords(line: string, w: ChartWords, names: ReadonlySet<string> = new Set()): string {
    const t = tablesOf(w);
    return replaceLine(line, t.write, names, COLOUR_WORDS, t.keepsRest, t.named).text;
}

/**
 * A block written with the words `from` in the words `to`, changing only
 * what changed: a word that is gone becomes the piece's new word (or its
 * built-in word), a bundle word that is gone becomes what it stood for.
 * Every other word, comment and space stays as typed.
 */
export function renameWords(text: string, from: ChartWords, to: ChartWords, names: ReadonlySet<string> = new Set()): string {
    const inTo = new Set<string>();
    for (const list of Object.values(to.words)) for (const x of list) inTo.add(x.toLowerCase());
    for (const b of to.bundles) inTo.add(b.word.toLowerCase());
    const renames: Entry[] = [];
    for (const p of PIECES) {
        const next = (to.words[p.id] ?? [])[0] ?? p.builtin;
        for (const old of from.words[p.id] ?? []) if (!inTo.has(old.toLowerCase())) renames.push(entry(old, next, p.beforeColour));
    }
    for (const b of from.bundles) {
        if (inTo.has(b.word.toLowerCase())) continue;
        const same = to.bundles.find((x) => x.means === b.means);
        renames.push(entry(b.word, same ? same.word : b.means));
    }
    if (!renames.length) return text;
    const t = tablesOf(from);
    const keepsRest = [...t.keepsRest, ...tablesOf(to).keepsRest];
    const named = [...t.named, ...tablesOf(to).named];
    return text
        .split(/\r\n?|\n/)
        .map((line) => replaceLine(line, renames.sort(byLength), names, t.colours, keepsRest, named).text)
        .join('\n');
}

/** The column of the typed line a problem at `column` (1-based) of the read line points at. */
export function typedColumn(maps: number[][], line: number, column: number): number {
    const map = maps[line - 1];
    if (!map || !map.length) return column;
    if (column - 1 < map.length) return map[column - 1] + 1;
    return map[map.length - 1] + 2;
}

/** Their words that a chart's own names shadow (a slider called like one of their words). */
export function shadowed(w: ChartWords, names: ReadonlySet<string>): boolean {
    if (!names.size) return false;
    for (const list of Object.values(w.words)) if (list.some((x) => names.has(x.toLowerCase()))) return true;
    return w.bundles.some((b) => names.has(b.word.toLowerCase()));
}

// --------------------------------------------------------------- sharing

/**
 * The AI guide (docs/ai.md) with a section on this person's words when they
 * set some, so an AI app can read their blocks: the built-in words stay
 * valid, so the AI may write either.
 */
export function guideWithWords(guide: string, w: ChartWords = current): string {
    if (!hasWords(w)) return guide;
    const code = (s: string) => '`' + s.replace(/`/g, '') + '`';
    const rows = PIECES.filter((p) => (w.words[p.id] ?? []).length).map((p) => `| ${code(p.builtin)}${p.beforeColour ? ' (before a colour)' : p.id === 'in-region' ? ' (before a region)' : ''} | ${(w.words[p.id] ?? []).map(code).join(', ')} |`);
    const out = [
        guide.trimEnd(),
        '',
        '## This person\'s chart words',
        '',
        'They gave pieces of the chart language their own words (Settings, Chart words). Blocks in their notes may use them. The built-in words of this guide always work too, so write the built-in words or theirs; the plugin reads both, and writes theirs when it rewrites a line.',
    ];
    if (rows.length) out.push('', '| Built-in | Their words |', '| --- | --- |', ...rows);
    if (w.bundles.length) out.push('', 'Their own words for several options, written like any option:', '', '| Word | Stands for |', '| --- | --- |', ...w.bundles.map((b) => `| ${code(b.word)} | ${code(b.means)} |`));
    return out.join('\n') + '\n';
}

/**
 * Chart words as text to share, one piece per line (`plot = graph, curve
 * of`), bundles with `:=` (`objective := in red, dashed`).
 */
export function wordsToText(w: ChartWords): string {
    const lines = ['# Easy Graphs Charts and TikZ chart words: built-in = your words (the first is the one written); bundles: word := options'];
    for (const p of PIECES) {
        const list = w.words[p.id];
        if (list && list.length) lines.push(`${p.builtin} = ${list.join(', ')}`);
    }
    for (const b of w.bundles) lines.push(`${b.word} := ${b.means}`);
    return lines.join('\n');
}

/** Chart words from shared text; lines it cannot read are named. */
export function wordsFromText(text: string, write: ChartWords['write'] = 'yours'): { words: ChartWords; problems: string[] } {
    const words: Record<string, string[]> = {};
    const bundles: Bundle[] = [];
    const problems: string[] = [];
    text.split(/\r\n?|\n/).forEach((raw, i) => {
        const line = raw.trim();
        if (!line || line.startsWith('#')) return;
        const bundle = /^(.+?)\s*:=\s*(.+)$/.exec(line);
        if (bundle) {
            bundles.push({ word: bundle[1].trim(), means: bundle[2].trim() });
            return;
        }
        const m = /^(.+?)\s*=\s*(.+)$/.exec(line);
        const p = m ? PIECES.find((x) => x.builtin.toLowerCase() === m[1].trim().toLowerCase() && !x.beforeColour) ?? PIECES.find((x) => x.id === m[1].trim().toLowerCase()) : undefined;
        if (!m || !p) {
            problems.push(t('panels.words.problem.line', { line: i + 1, text: line }));
            return;
        }
        words[p.id] = m[2].split(',').map((s) => s.trim()).filter(Boolean);
    });
    return { words: clean({ words, bundles, write }), problems };
}
