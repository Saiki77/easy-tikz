/*
 * Every formula in a note is a chart (5.0): the `$...$` formula at the
 * cursor becomes a chart block, fitted to what it draws. A function
 * (`f(x) = ...`, `y = ...` or just an expression in x) is plotted, an
 * equation in x and y (`x^2 + y^2 = 1`) is drawn, an inequality is shaded.
 * Pure: no DOM, no Obsidian; main.ts finds the formula and writes the block.
 */
import { SettingsManager } from './settings';
import { computeScene2D, labelMetricsFor } from './scene';
import { marchingGrid } from './util';
import type { Parameter } from './types';
import { fitSettings } from './fit';
import { parseChartText } from './text/parse';
import { printChartText } from './text/print';
import { BUILTIN_FUNCTION_NAMES, CONSTANT_NAMES } from './expr';
import { latexToPlain, splitLetterRuns } from './latex';
// 6.0 B
import { RESERVED_NAMES } from './migrate';
import { settleLook } from './look'; // 6.1
import { lineSpans, mathSpans } from './mathspans'; // 6.2
import type { ChartParse } from './readers/types'; // 6.2.2

/** The inline formula `$...$` around column `ch` of a line: its TeX and where it sits (dollars included); 6.2: the dollars paired as Obsidian pairs them (src/mathspans.ts). */
export function formulaAt(line: string, ch: number): { tex: string; from: number; to: number } | null {
    const hit = lineSpans(line).find((s) => ch >= s.start && ch <= s.end && s.tex);
    return hit ? { tex: hit.tex, from: hit.start, to: hit.end } : null;
}

/**
 * The `$...$` and `$$...$$` formulas of a text, in order. 6.2: as Obsidian's
 * Reading view finds them (src/mathspans.ts): a money sign (5$, $2.50) or
 * "$ x $" is no formula, code is none, \$ is a dollar sign.
 */
export function formulasIn(text: string): Array<{ tex: string; start: number; end: number }> {
    return mathSpans(text).map(({ tex, start, end }) => ({ tex: plainPrimes(tex), start, end }));
}

/**
 * 6.2.4: primes typed as quotes, as keyboards and autocorrect write them:
 * `f‘(x)`, `f^{‘}(x)`, `f’(x)`, `` f`(x) ``, `f´(x)`, `f′(x)`, `f″(x)` read as
 * `f'(x)` and `f''(x)`. MathJax shows them as the note writes them; formula
 * recognition and the cards read the plain prime.
 */
export function plainPrimes(tex: string): string {
    if (!/[‘’`´′″‴]/.test(tex)) return tex;
    return tex
        .replace(/″/g, "''")
        .replace(/‴/g, "'''")
        .replace(/[‘’`´′]/g, "'")
        .replace(/\^\{\s*('+)\s*\}/g, '$1');
}

/** Spacing and punctuation that a formula in prose carries: `\displaystyle`, `\quad`, a full stop at the end. */
function clean(tex: string): string {
    return tex
        .replace(/\\(displaystyle|textstyle|quad|qquad)\b/g, ' ')
        .replace(/[.,;]\s*$/, '')
        .trim();
}

/** Names a formula may use without a slider: the variables, the built-in functions and constants. */
const KNOWN = new Set(['x', 'y', 'z', 't', 'theta', 'r', ...BUILTIN_FUNCTION_NAMES, ...CONSTANT_NAMES,
    // 6.3.4: the imaginary unit, never a slider (r(\varphi) = |1 + i\varphi| made i a slider).
    'i']);

/** The other letters of a formula (a, b, k_1): each becomes a slider, so `ax^2 + b` draws and moves. */
export function freeNames(tex: string): string[] {
    const plain = latexToPlain(tex);
    const out: string[] = [];
    for (const m of plain.matchAll(/[A-Za-z][A-Za-z0-9_]*/g)) {
        const name = m[0];
        // A name right before a bracket is a function (f(x)), not a slider.
        const call = plain[(m.index ?? 0) + name.length] === '(';
        if (KNOWN.has(name) || out.includes(name) || call) continue;
        out.push(name);
    }
    return out;
}

/**
 * What a formula draws: a function of x, a surface z = f(x, y), a polar curve r(θ), an equation, a region;
 * 6.3.4: a complex number (an arrow in the complex plane) or a complex curve z(t) (complexChart).
 */
export type FormulaKind = 'function' | 'surface' | 'polar' | 'equation' | 'region' | 'complex' | 'complexCurve';

/**
 * Formulas without a chart: matrices and vectors, transposes, gradients and
 * partial derivatives, sums, products, integrals and limits, sets and maps,
 * factorials, a derivative of order n (f^{(n)}).
 */
const NOT_A_CHART =
    /\\(?:begin|end|nabla|partial|sum|prod|int|iint|oint|lim|top|intercal|mathbf|boldsymbol|vec|mathbb|forall|exists|subset|subseteq|supset|cup|cap|det|to|mapsto|rightarrow|cdots|ldots|dots|vdots|binom|choose|in|notin)(?![A-Za-z])|(?<!\\)!|\^\s*\{?\s*T\s*\}?(?![A-Za-z])|\^\s*\{\s*\(/;

/** A braced group, one level of nested braces inside: {x \in R^2}, {x_{1}}. */
const GROUP = String.raw`\{(?:[^{}]|\{[^{}]*\})*\}`;

/**
 * An optimisation problem charts its objective: min, max, argmin, inf, sup,
 * written as \min_{x \in \mathbb{R}^2}, \underbrace{min}_{x \in R^2},
 * \underset{x}{\min}, \operatorname{argmin}_x or a plain min, go with their
 * subscripts. A min that is called, min(x, 1), is a function and stays.
 * Constraints after s.t. are left out.
 */
function objective(tex: string): string {
    const op = String.raw`(?:arg\s*)?(?:min|max|inf|sup)`;
    const sub = String.raw`(?:\s*_\s*(?:${GROUP}|[A-Za-z0-9]))?`;
    return tex
        .replace(/\\text\s*\{\s*(?:s\.\s*t\.|u\.\s*d\.\s*N\.|subject to|unter)[\s\S]*$/i, '')
        .replace(/(?:^|\s)s\.\s*t\.[\s\S]*$/i, '')
        .replace(new RegExp(String.raw`\\underbrace\s*\{\s*\\?${op}\s*\}${sub}`, 'g'), ' ')
        .replace(new RegExp(String.raw`\\underset\s*${GROUP}\s*\{\s*\\?${op}\s*\}`, 'g'), ' ')
        .replace(new RegExp(String.raw`(?:\\operatorname\*?\s*\{\s*${op}\s*\}|\\arg\s*\\(?:min|max)|\\text\s*\{\s*${op}\s*\})${sub}`, 'g'), ' ')
        .replace(new RegExp(String.raw`\\(?:min|max|inf|sup)\s*_\s*(?:${GROUP}|[A-Za-z0-9])`, 'g'), ' ')
        .replace(new RegExp(String.raw`(^|[^A-Za-z\\])(?:arg)?(?:min|max)\s*_\s*(?:${GROUP}|[A-Za-z0-9])`, 'g'), '$1 ')
        .replace(/(^|[^A-Za-z\\])((?:\\)?(?:arg)?(?:min|max|inf|sup))(?![A-Za-z])(?!\s*\()/g, '$1 ')
        .trim();
}

/**
 * The axes of a formula in x_1, x_2 (also x_{1}): x_1 is x and x_2 is y, so
 * 2x_1^2 + x_2^2 is the surface z = 2x^2 + y^2. A third one (x_3) has no
 * chart: null.
 */
function axesOf(tex: string): string | null {
    if (/x_\s*\{?\s*[3-9]/.test(tex)) return null;
    return tex.replace(X1, 'x').replace(X2, 'y');
}
const X1 = /x_\s*\{\s*1\s*\}|x_\s*1(?![0-9])/g;
const X2 = /x_\s*\{\s*2\s*\}|x_\s*2(?![0-9])/g;

/** 6.2.1: the names of the axes of a formula in x_1, x_2: the x-axis is x_1 where x_1 became x, the y-axis x_2 where x_2 became y. */
function axisNamesOf(tex: string): { x?: string; y?: string } {
    return { ...(tex.search(X1) >= 0 ? { x: 'x_1' } : {}), ...(tex.search(X2) >= 0 ? { y: 'x_2' } : {}) };
}

/**
 * 6.2.1: a goal written after the objective, (x-1)^2 + 2 \to \min: the
 * objective alone (\to, \rightarrow, \longrightarrow or an arrow sign; min
 * or max, also as \text{min}, maybe with a subscript).
 */
const GOAL = new RegExp(
    String.raw`\s*(?:\\(?:to|rightarrow|longrightarrow)(?![A-Za-z])|→|⟶)\s*(?:\\(?:min|max)(?![A-Za-z])|\\(?:text|mathrm|operatorname)\s*\{\s*(?:min|max)\s*\}|(?:min|max)(?![A-Za-z]))(?:\s*_\s*(?:${GROUP}|[A-Za-z0-9]))?\s*[.,;!]?\s*$`
);

/** The names of a formula after it reads as the plain syntax. */
function namesOf(tex: string): Set<string> {
    return new Set(latexToPlain(tex).match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []);
}

/** Signs typed as Unicode that a formula may use: products, a minus, relations, Greek letters, squares. */
const UNICODE: Record<string, string> = {
    '·': ' \\cdot ', '⋅': ' \\cdot ', '∙': ' \\cdot ', '×': ' \\cdot ', '−': '-', '–': '-',
    '≤': ' \\le ', '≥': ' \\ge ', '²': '^2', '³': '^3',
    'π': ' \\pi ', 'θ': ' \\theta ', 'α': ' \\alpha ', 'β': ' \\beta ', 'γ': ' \\gamma ', 'δ': ' \\delta ', 'λ': ' \\lambda ', 'μ': ' \\mu ',
    'σ': ' \\sigma ', 'ω': ' \\omega ', 'φ': ' \\phi ', 'ρ': ' \\rho ', 'τ': ' \\tau ',
};

/** Unicode signs as LaTeX; null when a sign is left that has no chart (Σ, ∫, ∞, →, ∈, a word such as für). */
function plainSigns(tex: string): string | null {
    const out = tex.replace(/[·⋅∙×−–≤≥²³πθαβγδλμσωφρτ]/g, (c) => UNICODE[c] ?? c);
    return /[\u0080-\uFFFF]/.test(out) ? null : out;
}

/** The variable of a formula without x and y: an index (n, k) or the time (t), before the formula's only letter. */
const OTHER_VARIABLES = ['n', 't', 'k'];
/** Index letters: their charts start at 0, as sequences do. */
const INDEX_VARIABLES = new Set(['n', 'k']);

/**
 * A formula in another variable written in x, for the chart: the letter where
 * it stands alone becomes x (never inside a command such as \sin, a longer
 * name, or a subscript), and a sequence's name on the left (a_n =) becomes a
 * function head a(x).
 */
function inX(tex: string, letter: string): string {
    const head = new RegExp(`^\\s*([A-Za-z])_\\{?${letter}\\}?\\s*=`);
    return tex.replace(head, (_m, name: string) => `${name}(x) =`).replace(new RegExp(`(?<![\\\\A-Za-z_]|_\\{)${letter}(?![A-Za-z])`, 'g'), 'x');
}

/** One formula of a note made ready to chart: its objective, its axes x and y, ax^2 as a x^2. Null: it has no chart. */
function prepared(part: string): { tex: string; vector: boolean; axis?: string; axisNames?: { x?: string; y?: string } } | null {
    // 6.2.1: a goal after the objective (\to \min) is no part of it.
    const signs = plainSigns(part.replace(GOAL, ''));
    if (signs === null) return null;
    const tex = clean(objective(clean(signs)));
    if (!tex || NOT_A_CHART.test(tex)) return null;
    const axes = axesOf(tex);
    if (axes === null) return null;
    const split = splitLetterRuns(axes);
    const names = namesOf(split);
    // 6.3.4: i alone is the imaginary unit: a formula with it charts when its values are real (|1 + e^{i\theta}|, \Re(e^{ix}));
    // a complex value draws nothing here (the fit finds it empty), and complexChart draws it in the complex plane.
    if (names.has('x') || names.has('y') || names.has('theta')) return { tex: split, vector: axes !== tex, axisNames: axisNamesOf(tex) };
    // 6.3.3: r = 2a\cos\varphi is a polar curve in φ: a stays a letter of it (it was taken for the variable and written as x).
    if (names.has('phi') && /^\s*r\s*(?:\(|=)/.test(split)) return { tex: split, vector: false };
    // No x and no y (\frac{2n^2 + n + 1}{3n^2 + 2}, s(t) = ...): n, t or k, or the only letter, is the variable.
    const letters = [...names].filter((n) => /^[A-Za-df-hj-qs-z]$/.test(n));
    const variable = OTHER_VARIABLES.find((l) => names.has(l)) ?? (letters.length === 1 ? letters[0] : null);
    return variable ? { tex: inX(split, variable), vector: false, axis: variable } : { tex: split, vector: false };
}

/** Environments whose rows are formulas of their own (aligned, align, gathered, ...); cases and arrays are not. */
const ROWS = /\\begin\{(aligned|align\*?|alignat\*?|gathered|gather\*?|split|eqnarray\*?|multline\*?)\}(?:\{[^}]*\})?([\s\S]*?)\\end\{\1\}/;

/**
 * The rows of a formula: the lines of an aligned block (or of a formula with
 * line breaks \\), without the & of the alignment, tags and labels. A formula
 * of one line is one row. A matrix is no row list (it has no chart).
 */
export function formulaRows(tex: string): string[] {
    const env = ROWS.exec(tex);
    if (!env && (!tex.includes('\\\\') || /\\begin\{/.test(tex))) return [tex];
    const body = env ? env[2] : tex;
    const rows = body
        .split(/\\\\(?:\s*\[[^\]]*\])?/)
        .map((r) => r.replace(/\\(?:tag|label)\s*\{[^}]*\}|\\(?:nonumber|notag)/g, '').replace(/&/g, ' ').trim());
    // MathJax drops an empty last row (a \\ before \end) but draws empty rows between: the indexes follow its rows.
    while (rows.length > 1 && !rows[rows.length - 1]) rows.pop();
    return rows;
}

/** A head of a function of x: y, f(x), f'(x), g''(x). Its name, or null. */
const FUNCTION_HEAD = /^(?:y|([A-Za-z][A-Za-z0-9_]*)\s*(?:\^\s*\{\s*-\s*1\s*\})?\s*'*\s*\(\s*x\s*\))$/;
/** An inverse function applied: f^{-1}(y). Only as the head f^{-1}(x) = ... it defines a chart. */
const INVERSE = /[A-Za-z]\s*\^\s*\{\s*-\s*1\s*\}\s*\(/;
/** A head of a function of x and y: z, f(x, y). */
const SURFACE_HEAD = /^(?:z|[A-Za-z][A-Za-z0-9_]*\s*'*\s*\(\s*x\s*,\s*y\s*\))$/;
/** A head of a polar curve: r, r(θ); 6.3.3: r(φ), as German and physics texts write the angle. */
const POLAR_HEAD = /^r(?:\s*\(\s*(\\?theta|\\(?:var)?phi|[θφϕ])\s*\))?$/;
/** The angle written as phi. */
const PHI = /\\(?:var)?phi(?![A-Za-z])|[φϕ]/;
const THETA = /\\(?:var)?theta(?![A-Za-z])|θ/;

/** What one prepared formula draws, with the formula to plot (its right side, or all of it); 6.0 B: and the note's name of a function (g(x) = ...: g). */
function kindOf(tex: string, vector = false): { kind: FormulaKind; body: string; name?: string; angle?: string } | null {
    const names = namesOf(tex);
    const usesX = names.has('x');
    const usesY = names.has('y');
    // A lone variable (x, y) is no chart.
    if (/^[xy]$/.test(tex)) return null;
    // A condition on one variable (x > 0, |x| < 1) is a condition, not a region.
    if (/\\(?:le|leq|ge|geq|lt|gt)(?![A-Za-z])|[<>]/.test(tex)) return usesX && usesY ? { kind: 'region', body: tex } : null;
    const sides = tex.split('=');
    if (sides.length > 2) return null;
    if (sides.length === 2) {
        const left = sides[0].trim();
        const right = sides[1].trim();
        if (INVERSE.test(right) || (INVERSE.test(left) && !FUNCTION_HEAD.test(left))) return null;
        const rightNames = namesOf(right);
        if (SURFACE_HEAD.test(left)) return { kind: 'surface', body: right };
        if (FUNCTION_HEAD.test(left)) {
            // f(x) = x_1^2 + x_2^2 with x a vector: a surface. f(x) = y names a value: no chart.
            if (rightNames.has('y')) return vector ? { kind: 'surface', body: right } : null;
            // 6.0 B: g(x) = ... stays g (not g'(x), not g^{-1}(x): those are other functions).
            const own = /^([A-Za-z][A-Za-z0-9_]*)\s*\(\s*x\s*\)$/.exec(left);
            return own && !RESERVED_NAMES.has(own[1]) ? { kind: 'function', body: right, name: own[1] } : { kind: 'function', body: right };
        }
        if (/^y$/.test(right) && !namesOf(left).has('y')) return { kind: 'function', body: left };
        const polar = POLAR_HEAD.exec(left);
        if (polar) {
            // 6.3.3: the angle as the formula writes it: φ in the head, or in a body without θ (before, φ became a slider and the curve a circle).
            const angle = polar[1] && PHI.test(polar[1]) ? polar[1] : !THETA.test(right) ? PHI.exec(right)?.[0] : undefined;
            return { kind: 'polar', body: right, ...(angle ? { angle } : {}) };
        }
        return usesX || usesY ? { kind: 'equation', body: tex } : null;
    }
    if (INVERSE.test(tex)) return null;
    if (usesY) return { kind: 'surface', body: tex };
    return usesX ? { kind: 'function', body: tex } : null;
}

/** At most this many sliders: a formula with more letters is notation, not a chart. */
const MAX_SLIDERS = 4;
/** 6.2.1: the built-in view of a formula's surface: lower and turned off the diagonal, so a ridge along x = y shows its height. */
const SURFACE_VIEW = ['set rotationX = 25', 'set rotationZ = 30'];
const COLOURS = ['blue', 'red', 'green'];

/**
 * The chart lines for a formula, without the view: what it is, written in
 * the chart language. A formula of a note may hold several parts joined by
 * an equivalence or an implication (ln(x^2 + 1) \iff x^2 + 1): the first part
 * with a chart decides what is drawn; in 2D the other functions join it,
 * each in its own colour.
 */
export function formulaLines(texIn: string, row?: number): { kind: FormulaKind; lines: string[]; axis?: string } | null {
    const p = readChart(texIn, row);
    return p ? chartLines(p) : null;
}

/**
 * 6.2.2, reader 0 of the chart: what a formula (or row `row` of an aligned
 * block) draws, as a parse of src/readers/types.ts: its first part with a
 * chart decides the kind; a function takes the other functions of the
 * formula too (up to three). Null: it has no chart.
 */
export function readChart(texIn: string, row?: number): ChartParse | null {
    // The rows of an aligned block: the one under the pointer, or all of them.
    const rows = formulaRows(texIn);
    const chosen = (row !== undefined && rows[row] !== undefined ? [rows[row]] : rows).filter((r) => r.length > 0);
    const parts = chosen
        .flatMap((r) => clean(r).split(/\\(?:iff|Leftrightarrow|Longleftrightarrow|Rightarrow|Longrightarrow|implies|impliedby|Leftarrow|Longleftarrow)(?![A-Za-z])|⟺|⇔|⇒|⟹/))
        // A list of definitions in one line: f(x) = ..., g(x) = ...
        .flatMap((part) => part.split(/[,;]\s*(?=[A-Za-z][A-Za-z0-9_]*\s*'*\s*\(\s*x(?:_\{?1\}?)?\s*\)\s*=)/))
        .map((part) => prepared(part))
        .map((p) => (p ? { tex: p.tex, axis: p.axis, vector: p.vector, axisNames: p.axisNames, found: kindOf(p.tex, p.vector) } : null))
        // n = 5 gives a value, not a curve: an equation in another variable has no chart.
        .filter(
            (x): x is { tex: string; axis: string | undefined; vector: boolean; axisNames: { x?: string; y?: string } | undefined; found: { kind: FormulaKind; body: string; name?: string; angle?: string } } =>
                !!x && !!x.found && !(x.axis && x.found.kind === 'equation')
        );
    if (!parts.length) return null;
    const first = parts[0].found;
    const axis = parts[0].axis;
    // The variables as the formula writes them: its own letter (t became x), 6.2.1: x_1 and x_2 (they became x and y).
    const named = parts[0].axisNames ?? {};
    const vx = axis ?? named.x ?? 'x';
    const vy = named.y ?? 'y';
    const fy = first.kind === 'function' ? 'y' : vy;
    // The bodies back in those variables (the builder renames them into x and y again), when that gives the same body.
    const bodies = [first.body, ...parts.map((p) => p.found.body)];
    const back = bodies.every((b) => inVariables(inVariables(b, 'x', 'y', vx, fy), vx, fy, 'x', 'y') === b);
    const variables = back && (vx !== 'x' || vy !== 'y') ? { variables: first.kind === 'function' && vy === 'y' ? [vx] : [vx, vy] } : {};
    const own = (body: string) => (back ? inVariables(body, 'x', 'y', vx, fy) : body);
    switch (first.kind) {
        case 'function': {
            const fns = parts.filter((p) => p.found.kind === 'function').slice(0, COLOURS.length);
            return { kind: 'function', functions: fns.map((p) => ({ ...(p.found.name ? { name: p.found.name } : {}), body: own(p.found.body) })), ...variables };
        }
        case 'surface':
            return { kind: 'surface', body: own(first.body), ...variables };
        case 'polar':
            return { kind: 'polar', body: first.body, ...(first.angle ? { variable: first.angle } : {}) };
        case 'region':
            return { kind: 'region', condition: own(first.body), ...variables };
        default:
            return { kind: 'implicit', equation: own(first.body), ...variables };
    }
}

/** A variable as the cards name it: x_1 (also x_{1}) and x_2 as the axes x and y, another name as written. */
const IS_X1 = /^x_\s*(?:\{\s*1\s*\}|1)$/;
const IS_X2 = /^x_\s*(?:\{\s*2\s*\}|2)$/;

/**
 * Where a variable stands alone: a letter or a command (\eta), maybe with a
 * subscript (v_1, \alpha_{12}); never inside a command, a longer name or a
 * subscript (x is not the x of x_0, \exp or a_x).
 */
function standalone(v: string): RegExp {
    const m = /^(\\?[A-Za-z]+)(?:\s*_\s*(?:\{\s*([A-Za-z0-9]+)\s*\}|([A-Za-z0-9])))?$/.exec(v.trim());
    if (!m) return new RegExp(v.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), 'g');
    const base = m[1].replace(/\\/g, '\\\\');
    const sub = m[2] ?? m[3];
    const head = m[1].startsWith('\\') ? base : `(?<![\\\\A-Za-z_]|_\\{)${base}`;
    if (sub === undefined) return new RegExp(`${head}(?![A-Za-z_])`, 'g');
    return new RegExp(`${head}\\s*_\\s*(?:\\{\\s*${sub}\\s*\\}${sub.length === 1 ? `|${sub}(?![0-9])` : ''})`, 'g');
}

/** A name put in for another: after a command (\lvert), a name that starts with a letter gets a space (\lvert x, not \lvertx). */
function putIn(tex: string, re: RegExp, to: string): string {
    return tex.replace(re, (m: string, ...rest: unknown[]) => {
        const at = rest.find((r) => typeof r === 'number') as number;
        return /^[A-Za-z]/.test(to) && /\\[A-Za-z]+$/.test(tex.slice(0, at)) ? ` ${to}` : to;
    });
}

/** One variable renamed: x_1 and x_2 as axesOf renames them (X1, X2), another one where it stands alone. 6.2.2: also for the angle of a polar curve and the variable of a function of z. */
export function renameOne(tex: string, from: string, to: string): string {
    if (IS_X1.test(from.trim())) return putIn(tex, X1, to);
    if (IS_X2.test(from.trim())) return putIn(tex, X2, to);
    return putIn(tex, standalone(from), to);
}

/** The stand-ins of inVariables (private-use signs, never in a formula). */
const STAND_X = '\uE000';
const STAND_Y = '\uE001';

/**
 * 6.2.2: a body in the variables (fx, fy) written in (tx, ty) instead: the
 * builder writes a parse's body in the chart's x and y with it, reader 0
 * its body back in the formula's own variables. Through stand-ins, so a y
 * written for x is not renamed again.
 */
export function inVariables(tex: string, fx: string, fy: string, tx: string, ty: string): string {
    if (fx === tx && fy === ty) return tex;
    let s = tex;
    if (fx !== tx) s = renameOne(s, fx, STAND_X);
    if (fy !== ty) s = renameOne(s, fy, STAND_Y);
    return putIn(putIn(s, new RegExp(STAND_X, 'g'), tx), new RegExp(STAND_Y, 'g'), ty);
}

/** 6.2.2: a chart parse's kind as src/formula.ts names it (implicit is an equation). */
export function formulaKindOf(p: ChartParse): FormulaKind {
    return p.kind === 'implicit' ? 'equation' : p.kind;
}

/** A name a chart may plot a function under: a letter or a word, no reserved one (sin, e, pi, x). */
const PLOT_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * 6.2.2, the builder of the chart cards: the chart lines of a parse, without
 * the view (formulaLines' result), and the formula's variable (a sequence's
 * n, the axis the chart's x stands for). Each other letter becomes a slider;
 * more than four: null (notation, not a chart).
 */
export function chartLines(p: ChartParse): { kind: FormulaKind; lines: string[]; axis?: string } | null {
    const kind = formulaKindOf(p);
    // The formula's variables (x and y unless it names others): the bodies are renamed into x and y, the axes named after them.
    const vars = p.kind === 'polar' ? [] : p.variables ?? [];
    const vx = vars[0]?.trim() || 'x';
    const vy = vars[1]?.trim() || 'y';
    // A letter names its axis as text (xlabel t), anything else as math (xlabel $x_1$).
    const xName = vx !== 'x' ? (/^[A-Za-z]$/.test(vx) ? `xlabel ${vx}` : `xlabel $${vx}$`) : null;
    const yName = vy !== 'y' ? `ylabel $${vy}$` : null;
    const label = [xName, yName].filter((l): l is string => !!l);
    // The letter a function is in (a sequence's n): formulaChart draws n and k from 0.
    const variable = p.kind === 'function' && vx !== 'x' && /^[A-Za-z]$/.test(vx) ? vx : undefined;
    const inXY = (body: string) => inVariables(body, vx, p.kind === 'function' ? 'y' : vy, 'x', 'y');
    const fns = p.kind === 'function' ? p.functions.slice(0, COLOURS.length) : [];
    const bodies = (p.kind === 'function' ? fns.map((f) => f.body) : [p.kind === 'implicit' ? p.equation : p.kind === 'region' ? p.condition : p.body]).map((b) => (p.kind === 'polar' ? (p.variable && p.variable.trim() !== '\\theta' ? renameOne(b, p.variable, '\\theta') : b) : inXY(b)));
    if (!bodies.length || bodies.some((b) => !b.trim())) return null;
    const free = Array.from(new Set(bodies.flatMap((b) => freeNames(b))));
    if (free.length > MAX_SLIDERS) return null;
    const sliders = free.map((n) => `slider ${n} from -5 to 5, starting at 1`);
    const body = bodies[0];
    switch (p.kind) {
        case 'function': {
            // 6.0 B: each function keeps the note's name (g stays g); f, g, h for the others, never one taken.
            const own = fns.map((f) => (f.name && PLOT_NAME.test(f.name) && !RESERVED_NAMES.has(f.name) ? f.name : undefined));
            const taken = new Set<string>(free);
            const names = own.map((o) => {
                const name = o && !taken.has(o) ? o : ['f', 'g', 'h', 'p', 'q', 'u'].find((n) => !taken.has(n) && !own.includes(n)) ?? 'f';
                taken.add(name);
                return name;
            });
            // A domain (no reader of 6.2.1 gives one): the graph from x = a to b.
            const domain = p.domain ? ` from x = ${p.domain.from} to ${p.domain.to}` : '';
            return { kind, axis: variable, lines: [...label, ...sliders, ...bodies.map((b, i) => `plot $${names[i]}(x) = ${b}$${domain} in ${COLOURS[i]}, thick`)] };
        }
        case 'surface':
            // 6.2.1: a view that shows the height (seen from 45 degrees, max(x_1, x_2) was a flat diamond), and the
            // axes named by the formula's own variables (x_1 and x_2, as math).
            return { kind, lines: ['3d', 'cube', ...SURFACE_VIEW, ...label, ...sliders, `plot $z = ${body}$ in viridis`] };
        case 'polar':
            return { kind, lines: [...sliders, `plot $r(\\theta) = ${body}$ in blue, thick`] };
        case 'region':
            return { kind, lines: [...label, ...sliders, `shade where $${body}$`] };
        default:
            return { kind, lines: [...label, ...sliders, `draw $${body}$ in blue, thick`] };
    }
}

/** A formula as a whole chart: its lines with a view fitted to what they draw, or null when it does not draw. */
export function formulaChart(tex: string, row?: number): string[] | null {
    const p = readChart(tex, row);
    return p ? chartOfParse(p) : null;
}

/** 6.2.2: a chart parse as a whole chart: its lines with a view fitted to what they draw, or null when it does not draw. */
export function chartOfParse(p: ChartParse): string[] | null {
    const found = chartLines(p);
    if (!found) return null;
    const { kind, lines } = found;
    // Functions go on forever: x from -5 to 5 (the fit then takes y), a sequence (in n or k) from 0 to 20;
    // equations and regions fit both axes.
    const xs = found.axis && INDEX_VARIABLES.has(found.axis) ? ['0', '20'] : ['-5', '5'];
    const view = kind === 'surface' ? 'show x from -3 to 3, y from -3 to 3 and z from -5 to 5' : `show x from ${xs[0]} to ${xs[1]} and y from -5 to 5`;
    const start = [view, ...lines];
    const parsed = parseChartText(start.join('\n'));
    if (parsed.problems.length) return null;
    const settings = SettingsManager.fromJSON(parsed.data);
    const math = settings.createMathContext({ memo: false });
    const params = settings.getValue('parameters');
    math.setParams(Array.isArray(params) ? (params as Parameter[]) : []);
    try {
        const fit = fitSettings(settings, math, { x: true, y: true, z: true });
        if (fit.nothing === 'empty') return null;
        const x = fit.x ? fit.x.text : kind === 'surface' ? ['-3', '3'] : xs;
        const y = fit.y ? fit.y.text : kind === 'surface' ? ['-3', '3'] : ['-5', '5'];
        if (kind === 'surface') {
            const z = fit.z ? fit.z.text : ['-5', '5'];
            return [`show x from ${x[0]} to ${x[1]}, y from ${y[0]} to ${y[1]} and z from ${z[0]} to ${z[1]}`, ...lines];
        }
        // 6.0 B: a function's chart gives x only, so y follows what it draws (src/notes6/yfit.ts) when x changes.
        if (kind === 'function') return [`show x from ${x[0]} to ${x[1]}`, ...lines];
        return [`show x from ${x[0]} to ${x[1]} and y from ${y[0]} to ${y[1]}`, ...lines];
    } catch {
        return start;
    }
}

/** What a default chart for formulas sets: how the chart looks, never what it draws or where. showAxis: `no axes` (6.2.1). */
const DEFAULT_CHART_KEYS = [
    'axis_style', 'showAxis', 'show_axis_label', 'axis_label_x', 'axis_label_y', 'axis_label_z',
    'axis_lines', 'axis_arrows', 'axis_names', 'axis_numbers', // 6.2.1
    'covered_numbers', // 6.2.2
    'axis_label_place_x', 'axis_label_place_y', // 6.3.1
    'showLargeGrid', 'showSmallGrid', 'gridOpacity', 'gridSize', 'majorTickNum',
    'numbers_x', 'numbers_step_x', 'numbers_at_x', 'numbers_y', 'numbers_step_y', 'numbers_at_y', 'numbers_z', 'numbers_step_z', 'numbers_at_z',
    'equalScale', 'size_x_cm', 'size_y_cm', 'boxAspect', 'boxRatio', 'rotationX', 'rotationZ', 'zoom3D', 'documentSetup', 'showSlidersInNote',
];
/** The axis names every chart starts with. */
const PLAIN_NAMES: Record<string, string> = { axis_label_x: 'x', axis_label_y: 'y', axis_label_z: 'z' };
/** The 3D view of a default chart: it counts only when the default is 3D. */
const VIEW_3D = ['boxAspect', 'boxRatio', 'rotationX', 'rotationZ', 'zoom3D'];
/** The style of a line the default's first function gives the functions and curves of a formula chart (its colour: the first only). */
const LINE_STYLE = ['color', 'thickness', 'dashed', 'extrema', 'showLegend', 'fill', 'fillOpacity', 'fillPattern'];
/** The style the default's first surface gives a surface. */
const SURFACE_STYLE = ['color', 'colormap', 'opacity', 'meshOpacity', 'wireframe', 'samples'];
/** Surface fields whose absence is a choice: no colour map is the surface's own colour, no mesh opacity the default one (6.2.1). */
const SURFACE_OPTIONAL = ['colormap', 'meshOpacity'];

type Rec = Record<string, unknown>;
const copy = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

/**
 * The default chart that gives a formula's chart its look: the 3D default
 * for a 3D chart when the person set one up (6.2.1), else the default chart
 * for formulas, as before 6.2.1 (a 3D chart then takes its axes, grid and
 * numbers, and its 3D view when that default is 3D itself).
 */
export function formulaDefaultFor(data: Rec, stored: Rec | null | undefined, stored3D?: Rec | null): Rec | null {
    if (data.dimension === true && stored3D) return stored3D;
    return stored ?? null;
}

/**
 * A formula's chart in the look of the default chart for formulas (a
 * setting the person sets up in the editor): its axes, grid, numbers, size
 * and 3D view, and the style of its first function and surface. What the
 * formula draws and the fitted view stay the formula's. A 3D chart takes
 * the 3D default when there is one (6.2.1: box, colours by height, mesh
 * lines, view, axes and grid).
 */
export function applyFormulaDefault(data: Rec, stored: Rec | null | undefined, stored3D?: Rec | null): Rec {
    const chosen = formulaDefaultFor(data, stored, stored3D);
    if (!chosen) return data;
    // 6.1: a default saved before the chart look holds every field, the defaults too: those leave the look open.
    const def = settleLook(chosen);
    const out = copy(data);
    for (const k of DEFAULT_CHART_KEYS) {
        // A 2D default holds the 3D view untouched (its stored Proportional box made surfaces thin columns):
        // only a 3D default sets the box, the turn and the zoom.
        if (!(k in def) || (def.dimension !== true && VIEW_3D.includes(k))) continue;
        // 6.2.1: in 3D, a default's plain axis name (x, y, z, as every chart starts) keeps the formula's own (x_1, x_2).
        if (data.dimension === true && def[k] === PLAIN_NAMES[k] && typeof data[k] === 'string' && data[k] !== '') continue;
        out[k] = copy(def[k]);
    }
    const first = (key: string): Rec | null => {
        const list = def[key];
        return Array.isArray(list) && list[0] && typeof list[0] === 'object' ? (list[0] as Rec) : null;
    };
    // The default's colour goes to the first line only: further functions keep their own, so they stay apart.
    let drawn = 0;
    const style = (list: unknown, from: Rec | null, keys: readonly string[], optional: readonly string[] = []) => {
        if (!from || !Array.isArray(list)) return;
        for (const item of list as Rec[]) {
            for (const k of keys) {
                if (k in from && (k !== 'color' || drawn === 0)) item[k] = copy(from[k]);
                else if (optional.includes(k)) delete item[k];
            }
            drawn++;
        }
    };
    const line = first('functions');
    style(out.functions, line, LINE_STYLE);
    drawn = 0;
    // A default surface in its own colour gives a surface its own colour too, not the formula's viridis (6.2.1).
    style(out.functions3D, first('functions3D'), SURFACE_STYLE, SURFACE_OPTIONAL);
    // A curve (an equation) takes the line's thickness and dashes, and its colour when it is the first line.
    drawn = Array.isArray(out.functions) ? out.functions.length : 0;
    if (line && Array.isArray(out.tools)) style(out.tools.filter((t: Rec) => t.type === 'curve'), line, ['color', 'thickness', 'dashed']);
    return out;
}

/** The chart block body of a formula in the default look (def3D: the 3D default, 6.2.1), as the plugin writes it; null when it does not draw. */
export function formulaBlock(tex: string, def: Rec | null | undefined, def3D?: Rec | null): string | null {
    const lines = formulaChart(tex);
    if (!lines) return null;
    const parsed = parseChartText(lines.join('\n'));
    if (parsed.problems.length) return null;
    return printChartText(applyFormulaDefault(parsed.data, def, def3D));
}

const chartableMemo = new Map<string, boolean>();

/**
 * Does an equation draw a curve? Not when its sides agree everywhere (an
 * identity: ln(xy) = ln x + ln y, e^x e^{-x} = 1; its curve is rounding
 * noise) or nowhere (x^2 + y^2 = 0: no sign change in the view).
 */
function curveShows(math: ReturnType<SettingsManager['createMathContext']>, equation: string, view: { xmin: number; xmax: number; ymin: number; ymax: number }): boolean {
    const sides = equation.split('=');
    if (sides.length !== 2) return true;
    let left: (x: number, y: number) => number;
    let right: (x: number, y: number) => number;
    try {
        left = math.equation(sides[0]).F;
        right = math.equation(sides[1]).F;
    } catch {
        // 6.3.4: a side that reads only in its equation (e^{i(x+y)}: alone, i( is a call): the equation's difference, against 0.
        try {
            const whole = math.equation(equation).F;
            [left, right] = [whole, () => 0];
        } catch {
            return true;
        }
    }
    const n = 24;
    let finite = 0;
    let same = 0;
    let below = false;
    let above = false;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            // Off the round numbers, where ln 0 or 1/0 sit.
            const x = view.xmin + ((view.xmax - view.xmin) * (i + 0.37)) / n;
            const y = view.ymin + ((view.ymax - view.ymin) * (j + 0.61)) / n;
            const a = left(x, y);
            const b = right(x, y);
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
            finite++;
            if (Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) same++;
            else if (a < b) below = true;
            else above = true;
        }
    }
    if (!finite || same >= finite * 0.9) return false;
    return (below && above) || same > 0;
}

/** Samples per function and per side of a surface's grid for the value checks. */
const VALUE_SAMPLES = 48;

/**
 * 6.3.4: does some function of a chart have a value in the view? Not when
 * every value is complex (e^{ix}: real stays real, so it draws nothing) or
 * none exists (\sqrt{-1 - x^2}). A chart without functions passes.
 */
function functionsHaveValues(math: ReturnType<SettingsManager['createMathContext']>, view: { xmin: number; xmax: number }): boolean {
    const infos = math.functions().filter((info) => !info.hidden);
    if (!infos.length) return true;
    return infos.some((info) => {
        const [a, b] = info.domain ?? (info.kind === 'cartesian' ? [view.xmin, view.xmax] : [0, 2 * Math.PI]);
        for (let k = 0; k <= VALUE_SAMPLES; k++) {
            const v = a + ((b - a) * (k + 0.37)) / (VALUE_SAMPLES + 1);
            if (Number.isFinite(info.fn(v)) && (!info.fnY || Number.isFinite(info.fnY(v)))) return true;
        }
        return false;
    });
}

/** 6.3.4: does some surface of a 3D chart have a value in the view (z = e^{ix} has none)? A chart without surfaces passes. */
function surfacesHaveValues(settings: SettingsManager, math: ReturnType<SettingsManager['createMathContext']>): boolean {
    const list = settings.getValue('functions3D');
    const surfaces = Array.isArray(list) ? (list as Array<{ expression?: unknown; hidden?: unknown }>).filter((s) => typeof s.expression === 'string' && s.expression.trim() && s.hidden !== true) : [];
    if (!surfaces.length) return true;
    const num = (k: string, d: number) => {
        const v = Number(settings.getValue(k));
        return Number.isFinite(v) ? v : d;
    };
    const [x0, x1, y0, y1] = [num('xmin', -3), num('xmax', 3), num('ymin', -3), num('ymax', 3)];
    return surfaces.some((s) => {
        let f: (x: number, y: number) => number;
        try {
            f = math.fn2(s.expression as string);
        } catch {
            return true;
        }
        const n = 12;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (Number.isFinite(f(x0 + ((x1 - x0) * (i + 0.37)) / n, y0 + ((y1 - y0) * (j + 0.61)) / n))) return true;
        return false;
    });
}

/** Do these chart lines draw without an error: every formula known, nothing in the scene a problem? */
function drawable(lines: string[]): boolean {
    const parsed = parseChartText(lines.join('\n'));
    if (parsed.problems.length) return false;
    const settings = SettingsManager.fromJSON(parsed.data);
    const math = settings.createMathContext({ memo: false });
    const params = settings.getValue('parameters');
    math.setParams(Array.isArray(params) ? (params as Parameter[]) : []);
    if (math.functions().some((info) => !!info.error)) return false;
    if (math.parameterIssues().some((i) => i.severity === 'error')) return false;
    if (settings.getValue('dimension') === true) return surfacesHaveValues(settings, math);
    const config = settings.toRendererConfig(math);
    const view = { xmin: config.xmin, xmax: config.xmax, ymin: config.ymin, ymax: config.ymax };
    if (!functionsHaveValues(math, view)) return false;
    for (const tool of config.tools ?? []) if (tool.type === 'curve' && !curveShows(math, tool.equation, view)) return false;
    const scene = computeScene2D({
        functions: config.functions || [],
        tools: config.tools,
        math,
        view,
        grid: marchingGrid(config.width * 0.85, config.height * 0.8, 1, 'draft'),
        axisStyle: config.axisStyle,
        polar: false,
        labelMetrics: labelMetricsFor(config.paperWidthCm ?? 10, config.paperHeightCm ?? 10),
    });
    return !scene.issues.some((i) => i.severity === 'error');
}

/**
 * Does a formula of a note have a chart (5.0)? Its chart draws without an
 * error: it uses a variable (x, y, x_1, x_2, z, r, theta), and it is no
 * matrix, sum or set. With `row`, that row of an aligned block. The card
 * opens only for these, and the setting Highlight formulas in notes marks
 * them, so a marked formula always opens.
 */
export function chartable(tex: string, row?: number): boolean {
    const key = row === undefined ? tex : `${row}\u0000${tex}`;
    const hit = chartableMemo.get(key);
    if (hit !== undefined) return hit;
    let ok = false;
    try {
        const lines = formulaChart(tex, row);
        ok = !!lines && drawable(lines);
    } catch {
        ok = false;
    }
    if (chartableMemo.size > 500) chartableMemo.clear();
    chartableMemo.set(key, ok);
    return ok;
}

/**
 * 6.3.3: the formula of a surface typed where a 2D chart takes a function
 * (the start field of an empty editor): x^2 + y^2, f(x, y) = x^2 + y^2 or
 * z = x^2 + y^2. Its body (what a surface card holds), or null for anything
 * else: a formula a function takes (x^2, a*x with a slider a), or one that
 * is no formula in x and y either (its error then shows as before).
 * `isFunction` and `isSurface` are the chart's own checks of a body in one
 * and in two variables.
 */
export function surfaceBody(src: string, isFunction: (body: string) => boolean, isSurface: (body: string) => boolean): string | null {
    const text = src.trim();
    const head = /^(?:[A-Za-z][A-Za-z0-9_]*\s*\(\s*x\s*,\s*y\s*\)|z)\s*=\s*(.+)$/.exec(text);
    const body = (head ? head[1] : text).trim();
    if (!body) return null;
    // Without a head, a formula that a function takes stays a function.
    if (!head && isFunction(body)) return null;
    return isSurface(body) ? body : null;
}

const parseMemo = new Map<string, boolean>();

/** 6.2.2: does a chart parse draw without an error (chartable for a parse)? */
export function chartableParse(p: ChartParse): boolean {
    const key = JSON.stringify(p);
    const hit = parseMemo.get(key);
    if (hit !== undefined) return hit;
    let ok = false;
    try {
        const lines = chartOfParse(p);
        ok = !!lines && drawable(lines);
    } catch {
        ok = false;
    }
    if (parseMemo.size > 500) parseMemo.clear();
    parseMemo.set(key, ok);
    return ok;
}

// ------------------------------------------------------------------ 6.3.4: the imaginary unit i

/** A subscript: x_i, a_{ij}, \sum_{i=1} (an i in one is an index, not the imaginary unit). */
const SUBSCRIPT = /_\s*(?:\{(?:[^{}]|\{[^{}]*\})*\}|\\[A-Za-z]+|[A-Za-z0-9])/g;
/** i written upright: \mathrm{i}, \text{i}. */
const UPRIGHT_I = /\\(?:mathrm|text|textrm|operatorname|mathit)\s*\{\s*i\s*\}/g;
/** i as a letter of its own (not in \sin, \pi, \in or a word). */
const LONE_I = String.raw`(?<![A-Za-z\\])i(?![A-Za-z])`;
const HAS_LONE_I = new RegExp(LONE_I);
/** Formulas with i that are no number in the plane: sums and products over i, sets, limits, conditions, i = 1. */
const NOT_COMPLEX = new RegExp(
    String.raw`\\(?:begin|nabla|partial|sum|prod|int|iint|oint|lim|forall|exists|subset|subseteq|cup|cap|to|mapsto|rightarrow|in|notin|mathbb|cdots|ldots|dots|binom|le|leq|ge|geq)(?![A-Za-z])|[<>]|${LONE_I}\s*=|^\s*[jklmn]\s*=`
);
/** How i stands in a complex formula: e^{i\varphi}, 4i, a + bi, a + ib, \cos\varphi + i\sin\varphi, 1 - i, \Re, \bar. */
const COMPLEX_SIGNS = [
    new RegExp(String.raw`e\s*\^\s*(?:\{(?:[^{}]|\{[^{}]*\})*${LONE_I}|i(?![A-Za-z]))`),
    new RegExp(String.raw`\\exp\s*(?:\\left)?\s*\([^()]*${LONE_I}`),
    new RegExp(String.raw`[0-9.}]\s*i(?![A-Za-z])`),
    new RegExp(String.raw`${LONE_I}\s*(?:\\cdot\s*)?\\(?:sin|cos)(?![A-Za-z])`),
    new RegExp(String.raw`[+\-]\s*(?:[A-Za-z]|\\[A-Za-z]+)\s*(?:\\cdot\s*)?i(?![A-Za-z])`),
    new RegExp(String.raw`[+\-]\s*${LONE_I}\s*(?:\\cdot\s*)?(?:[A-Za-z(]|\\[A-Za-z])`),
    new RegExp(String.raw`(?:^|[=+\-(])\s*${LONE_I}\s*(?:$|[+\-)=])`),
    /\\(?:Re|Im|arg|bar|overline)(?![A-Za-z])/,
];

/**
 * 6.3.4: does a formula use i as the imaginary unit? 3 + 4i, z = a + bi,
 * z = re^{i\varphi}, r(\cos\varphi + i\sin\varphi), e^{it}, |1 + e^{i\theta}|.
 * Not where i is an index: x_i, \sum_{i=1}^n, i = 1, \dots, n, a_i = a_{i-1} + i.
 */
export function usesImaginaryUnit(texIn: string): boolean {
    // Products of letters apart first: bi is b i, e^{ix} is e^{i x}.
    const tex = splitLetterRuns(texIn);
    const subs = tex.match(SUBSCRIPT) ?? [];
    if (subs.some((s) => HAS_LONE_I.test(s.slice(1)))) return false;
    const t = tex.replace(SUBSCRIPT, ' ').replace(UPRIGHT_I, ' i ');
    if (!HAS_LONE_I.test(t) || NOT_COMPLEX.test(t)) return false;
    return COMPLEX_SIGNS.some((re) => re.test(t));
}

/** The name of a complex number: z, w, z_1, \omega, \bar z (never x, y, r, t, e, i or an index letter). */
const NUMBER_HEAD = /^(?:[a-dfgh]|[o-qsu-z]|[A-Z]|\\(?:alpha|beta|gamma|delta|zeta|eta|xi|omega|mu|nu|lambda|sigma|tau|rho|psi|chi|kappa)|\\(?:bar|overline)\s*\{?\s*[A-Za-z]\s*\}?)(?:\s*_\s*(?:\{\s*[A-Za-z0-9]+\s*\}|[A-Za-z0-9]))?$/;
/** The head of a complex curve: z(t), \gamma(t), f(\theta), w(\varphi). Its variable. */
const CURVE_HEAD = /^(?:[A-Za-z]|\\[A-Za-z]+)(?:\s*_\s*(?:\{\s*[A-Za-z0-9]+\s*\}|[A-Za-z0-9]))?\s*\(\s*(t|s|u|x|\\(?:var)?theta|\\(?:var)?phi|\\tau)\s*\)$/;
/** Names that run once around (radians). */
const ANGLE_NAMES = new Set(['phi', 'alpha', 'beta', 'psi', 'omega', 'gamma', 'delta']);
/** Names of a length. */
const LENGTH_NAMES = new Set(['r', 'rho']);
/** Whole numbers: n of the n-th roots, k of the k-th one. */
const COUNT_NAMES: Record<string, string> = { n: 'from 1 to 12, starting at 6, in steps of 1', k: 'from 0 to 11, starting at 1, in steps of 1', m: 'from 1 to 12, starting at 3, in steps of 1' };
/** At most this many sliders, as the other cards. */
const MAX_COMPLEX_SLIDERS = 4;
/** The let name of the number when the formula's own name is taken (z is the chart's third axis). */
const NUMBER_NAMES = ['c', 'w', 'u', 'v', 'q'];

/** The letters of a formula with i that become sliders: every name that is no function, constant or the unit i. */
function complexNames(body: string): string[] {
    const plain = latexToPlain(splitLetterRuns(body));
    const out: string[] = [];
    for (const m of plain.matchAll(/[A-Za-z][A-Za-z0-9_]*/g)) {
        const name = m[0];
        const call = /^\s*\(/.test(plain.slice((m.index ?? 0) + name.length)) && (BUILTIN_FUNCTION_NAMES.includes(name) || /^(?:re|im|arg|conj|abs)$/.test(name));
        if (call || name === 'i' || CONSTANT_NAMES.includes(name) || BUILTIN_FUNCTION_NAMES.includes(name) || out.includes(name)) continue;
        out.push(name);
    }
    return out;
}

/** The slider line of a letter of a complex formula: angles once around, lengths from 0, counts in whole steps. */
function complexSlider(name: string): string {
    if (ANGLE_NAMES.has(name)) return `slider ${name} from 0 to 6.28, starting at 1`;
    if (LENGTH_NAMES.has(name)) return `slider ${name} from 0 to 3, starting at 2`;
    if (COUNT_NAMES[name]) return `slider ${name} ${COUNT_NAMES[name]}`;
    // Smaller than the other cards' -5 to 5: the view holds the number wherever the sliders take it.
    return `slider ${name} from -3 to 3, starting at 1`;
}

/** A view edge pushed outward to a round number. */
function outward(v: number, up: boolean, step: number): number {
    const k = v / step;
    return (up ? Math.ceil(k - 1e-9) : Math.floor(k + 1e-9)) * step;
}

/** The view of the complex plane around the points (and the origin), a little wider, at round numbers. */
function complexView(pts: Array<[number, number]>): string | null {
    const ok = pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e6 && Math.abs(y) < 1e6);
    if (!ok.length) return null;
    let [x0, x1, y0, y1] = [0, 0, 0, 0];
    for (const [x, y] of ok) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
    }
    const span = Math.max(x1 - x0, y1 - y0, 1);
    const pad = span * 0.15;
    const step = span <= 4 ? 0.5 : span <= 20 ? 1 : 10 ** Math.floor(Math.log10(span));
    const f = (v: number) => String(Math.round(v * 1000) / 1000);
    return `show x from ${f(outward(x0 - pad, false, step))} to ${f(outward(x1 + pad, true, step))} and y from ${f(outward(y0 - pad, false, step))} to ${f(outward(y1 + pad, true, step))}`;
}

/** A chart's math with its sliders, from its lines. */
function mathOf(lines: string[]): ReturnType<SettingsManager['createMathContext']> | null {
    const parsed = parseChartText(lines.join('\n'));
    if (parsed.problems.length) return null;
    const settings = SettingsManager.fromJSON(parsed.data);
    const math = settings.createMathContext({ memo: false });
    const params = settings.getValue('parameters');
    math.setParams(Array.isArray(params) ? (params as Parameter[]) : []);
    return math;
}

/** Each slider at its ends and its start (all combinations): where a number can go as the sliders move. */
function sliderCorners(sliders: string[]): Array<Record<string, number>> {
    const ranges = sliders.map((line) => {
        const m = /^slider (\S+) from (\S+) to (\S+), starting at ([^,]+)/.exec(line);
        return m ? { name: m[1], values: [Number(m[2]), Number(m[3]), Number(m[4])] } : null;
    });
    let out: Array<Record<string, number>> = [{}];
    for (const r of ranges) {
        if (!r) continue;
        out = out.flatMap((o) => r.values.map((v) => ({ ...o, [r.name]: v })));
    }
    return out;
}

const complexMemo = new Map<string, { kind: FormulaKind; lines: string[] } | null>();

/**
 * 6.3.4: a formula with the imaginary unit i in the complex plane (axes Re
 * and Im, the same unit on both):
 *
 *   a number      z = 3 + 4i, z = a + bi, z = re^{i\varphi}, \omega = e^{2\pi i/n},
 *                 e^{i\theta} = \cos\theta + i\sin\theta: an arrow from 0, named as
 *                 the formula names it; its other letters are sliders (angles once
 *                 around, r from 0, n and k whole); in polar form the circle |z|.
 *   a curve       z(t) = e^{it}, \gamma(t) = (1 + i)t^2, z = re^{it}: the points it
 *                 passes for t from 0 to 2π.
 *
 * With `row`, that row of an aligned block. Null: no number and no curve (i is
 * an index, the formula is an identity of numbers, or it does not draw). A
 * formula whose values are real (|1 + e^{i\theta}|) is a chart of formulaLines.
 */
export function complexChart(texIn: string, row?: number): { kind: FormulaKind; lines: string[] } | null {
    const key = row === undefined ? texIn : `${row}\u0000${texIn}`;
    const hit = complexMemo.get(key);
    if (hit !== undefined) return hit;
    let out: { kind: FormulaKind; lines: string[] } | null = null;
    try {
        out = readComplex(texIn, row);
    } catch {
        out = null;
    }
    if (complexMemo.size > 500) complexMemo.clear();
    complexMemo.set(key, out);
    return out;
}

function readComplex(texIn: string, row?: number): { kind: FormulaKind; lines: string[] } | null {
    const rows = formulaRows(texIn);
    const one = row !== undefined ? rows[row] : rows.length === 1 ? rows[0] : undefined;
    if (one === undefined) return null;
    const signs = plainSigns(clean(one));
    if (signs === null) return null;
    const tex = clean(signs);
    if (!usesImaginaryUnit(tex)) return null;
    const sides = tex.split('=').map((s) => s.trim());
    // What it is: a number with a name (z = ...), a curve (z(t) = ...), the left side of an identity (e^{i\theta} = ...), or a formula alone.
    let label = '';
    let body = '';
    let variable: string | null = null;
    let named = false;
    if (sides.length >= 2 && NUMBER_HEAD.test(sides[0])) {
        [label, body, named] = [sides[0], sides[1], true];
    } else if (sides.length >= 2 && CURVE_HEAD.test(sides[0])) {
        [label, body, variable] = [sides[0], sides[1], CURVE_HEAD.exec(sides[0])?.[1] ?? null];
    } else if (sides.length === 2 && HAS_LONE_I.test(sides[0])) {
        [label, body] = [sides[0], sides[0]];
    } else if (sides.length === 1) {
        [label, body] = [tex, tex];
    } else return null;
    if (!body) return null;
    // Products of letters apart (bi, iy, e^{ix}), so each letter can be renamed and read on its own.
    body = splitLetterRuns(body);
    let names = complexNames(body);
    // A number in t moves with the time: the curve it passes (z = e^{it}).
    if (variable === null && names.includes('t')) variable = 't';
    if (variable !== null) {
        const v = variable.replace(/^\\(?:var)?/, '');
        names = names.filter((n) => n !== v && n !== 't');
        body = renameOne(body, variable, 't');
    } else {
        // A number's angle θ and its parts x + iy are sliders: θ is the chart's polar variable and x and y its axes, so they take
        // other names (φ, a and b) when those are free.
        for (const [from, plain, to, toPlain] of [['\\theta', 'theta', '\\varphi', 'phi'], ['x', 'x', 'a', 'a'], ['y', 'y', 'b', 'b']] as const) {
            if (!names.includes(plain)) continue;
            if (names.includes(toPlain)) return null;
            body = renameOne(body, from, to);
            if (label === sides[0] && !named) label = renameOne(label, from, to);
            names = names.map((n) => (n === plain ? toPlain : n));
        }
    }
    if (names.length > MAX_COMPLEX_SLIDERS || names.some((n) => RESERVED_NAMES.has(n) || !/^[A-Za-z][A-Za-z0-9]*$/.test(n))) return null;
    // An identity of numbers (e^{i\pi} + 1 = 0) and a lone i (an index in prose) draw nothing to explore.
    if (!named && variable === null && !names.length && (sides.length > 1 || !/[0-9]/.test(body))) return null;
    const sliders = names.map(complexSlider);
    const plane = ['equal scale', 'xlabel Re', 'ylabel Im', ...sliders];
    if (variable !== null) {
        const lines = [...plane, `plot $c(t) = (\\Re(${body}), \\Im(${body}))$ for t from 0 to 2pi in blue, thick`];
        const math = mathOf(lines);
        if (!math) return null;
        const X = math.fn1(`\\Re(${body})`, 'parametric');
        const Y = math.fn1(`\\Im(${body})`, 'parametric');
        const pts: Array<[number, number]> = [];
        for (let k = 0; k <= 200; k++) pts.push([X((2 * Math.PI * k) / 200), Y((2 * Math.PI * k) / 200)]);
        const view = complexView(pts);
        // A curve that stays on one point (a constant) is a number; one on the real axis (|e^{ix} + 1|) is a function of formulaLines.
        if (!view || pts.every(([x, y]) => Math.abs(x - pts[0][0]) < 1e-9 && Math.abs(y - pts[0][1]) < 1e-9)) return null;
        if (pts.every(([, y]) => !Number.isFinite(y) || Math.abs(y) < 1e-9)) return null;
        const all = [view, ...lines];
        return drawable(all) ? { kind: 'complexCurve', lines: all } : null;
    }
    const own = /^[A-Za-z][A-Za-z0-9]*$/.test(label) || /^\\[A-Za-z]+$/.test(label) ? latexToPlain(label).trim() : '';
    const name = own && !RESERVED_NAMES.has(own) && !names.includes(own) && PLOT_NAME.test(own) && own.length <= 8 ? own : NUMBER_NAMES.find((n) => !names.includes(n)) ?? 'c';
    // Polar form: r e^{i\varphi}, r(\cos\varphi + i\sin\varphi): the circle it turns on.
    const polar = /e\s*\^|\\exp|\\(?:sin|cos)/.test(body);
    const lines = [...plane, `let $${name} = ${body}$`, `draw ${name} as an arrow, labelled "$${label}$"`, ...(polar ? [`draw $x^2 + y^2 = |${name}|^2$ in gray, dashed, thin`] : [])];
    const math = mathOf(lines);
    if (!math) return null;
    const pts: Array<[number, number]> = [];
    for (const at of sliderCorners(sliders)) {
        math.setParamValues(at);
        const [re, im] = [math.value(`re(${name})`), math.value(`im(${name})`)];
        pts.push([re, im]);
        if (polar) {
            const m = Math.hypot(re, im);
            pts.push([m, m], [-m, -m]);
        }
    }
    const view = complexView(pts);
    if (!view) return null;
    const all = [view, ...lines];
    return drawable(all) ? { kind: 'complex', lines: all } : null;
}
