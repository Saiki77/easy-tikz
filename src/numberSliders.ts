/*
 * Numbers to sliders (6.3): the numbers written in an object's fields, which
 * the "..." menu of its card offers to turn into sliders ("0.5 → slider a"),
 * the name and range each new slider gets, and where each field lives in the
 * chart. The menu is src/ui/sliderMenu.ts; the editor (src/modal.ts) writes
 * the edits and the sliders as one undo step, the same way as "Make slider"
 * after a drag.
 *
 * The scan reads the text as written, plain or LaTeX: numbers inside names
 * (x2, f1, P1_x, x_{12}, \text{...}) are never numbers; a number right after
 * ^ or inside ^{...}, ^(...) or \sqrt[...] is an exponent (offered on its own,
 * never in "All numbers"); \frac{1}{2} is one number when its value is a
 * short decimal; a minus is the number's sign only where it cannot be a
 * subtraction ((-1, 2), = -3, at the start), and never before ^ or !
 * (-2^2 is -(2^2)). Every edit passes a check on the tokens: the new text
 * must read exactly like the old one with a name where the number was, or
 * the number is not offered. Pure: no DOM, no Obsidian.
 */
import type { Annotation, Function3DParameters, FunctionParameters, Tool } from './types';
import { tokenize } from './expr';
import type { Token } from './expr';
import { makeSliderEdit } from './drag/numbers';
import { KIND_FIELDS, kindOf } from './beyond/kinds';
import type { DistributionField } from './beyond/kinds';
import { nextParameterName } from './migrate';
import { t } from './i18n';
import type { MessageKey } from './i18n';

export type Axis = 'x' | 'y' | 'z';

// ---------------------------------------------------------------- fields

/** Where a field lives; looked up again on every read and write, so an undo finds the object after other edits. */
export type NumberFieldRef =
    | { kind: 'function'; name: string; field: 'expression' | 'expressionY' }
    | { kind: 'surface'; index: number }
    | { kind: 'tool'; id: string; field: string; entry?: number }
    | { kind: 'label'; index: number; field: Axis };

/** The parts of a chart whose fields hold numbers. */
export interface NumberChart {
    functions: FunctionParameters[];
    functions3D: Function3DParameters[];
    tools: Tool[];
    annotations: Annotation[];
}

/** A field of an object whose numbers the card menu offers. */
export interface NumberField {
    ref: NumberFieldRef;
    text: string;
    /** Where it is, for the menu ('Condition 2'); null for an object's only formula. */
    place: string | null;
    /** The field is a list of points (1, 2); (3, 4) with this many coordinates each: a whole coordinate takes its axis range. */
    tuples?: 2 | 3;
    /** The whole field is a position on this axis (a plane's height, a label's x, a Riemann sum's bounds). */
    axis?: Axis;
    /** Whole numbers only (the parts of a Riemann sum, the trials of a binomial distribution). */
    integer?: boolean;
}

/** A stable key of a field (picks of one field are edited together). */
export function fieldKey(ref: NumberFieldRef): string {
    switch (ref.kind) {
        case 'function':
            return `function:${ref.name}:${ref.field}`;
        case 'surface':
            return `surface:${ref.index}`;
        case 'label':
            return `label:${ref.index}:${ref.field}`;
        case 'tool':
            return `tool:${ref.id}:${ref.field}${ref.entry === undefined ? '' : `:${ref.entry}`}`;
    }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The current text of a field, or null when its object (or entry) is gone. */
export function readNumberField(ref: NumberFieldRef, chart: NumberChart): string | null {
    switch (ref.kind) {
        case 'function': {
            const f = (chart.functions || []).find((g) => !!g && g.name === ref.name);
            return f ? str(f[ref.field]) : null;
        }
        case 'surface': {
            const s = (chart.functions3D || [])[ref.index];
            return s ? str(s.expression) : null;
        }
        case 'label': {
            const a = (chart.annotations || [])[ref.index];
            return a ? str(a[ref.field]) : null;
        }
        case 'tool': {
            const tool = (chart.tools || []).find((x) => !!x && x.id === ref.id);
            if (!tool) return null;
            const v = (tool as unknown as Record<string, unknown>)[ref.field];
            if (ref.entry === undefined) return typeof v === 'string' ? v : null;
            return Array.isArray(v) && typeof v[ref.entry] === 'string' ? (v[ref.entry] as string) : null;
        }
    }
}

/** Write a field in place; false when its object (or entry) is gone. */
export function writeNumberField(ref: NumberFieldRef, chart: NumberChart, text: string): boolean {
    switch (ref.kind) {
        case 'function': {
            const f = (chart.functions || []).find((g) => !!g && g.name === ref.name);
            if (!f) return false;
            f[ref.field] = text;
            return true;
        }
        case 'surface': {
            const s = (chart.functions3D || [])[ref.index];
            if (!s) return false;
            s.expression = text;
            return true;
        }
        case 'label': {
            const a = (chart.annotations || [])[ref.index];
            if (!a) return false;
            a[ref.field] = text;
            return true;
        }
        case 'tool': {
            const tool = (chart.tools || []).find((x) => !!x && x.id === ref.id);
            if (!tool) return false;
            const rec = tool as unknown as Record<string, unknown>;
            if (ref.entry === undefined) {
                if (typeof rec[ref.field] !== 'string') return false;
                rec[ref.field] = text;
                return true;
            }
            const list = rec[ref.field];
            if (!Array.isArray(list) || typeof list[ref.entry] !== 'string') return false;
            list[ref.entry] = text;
            return true;
        }
    }
}

/** The formula fields of a 2D function: its expression, or x(t) and y(t). */
export function functionNumberFields(fn: FunctionParameters): NumberField[] {
    if (!fn || !fn.name) return [];
    const name = fn.name;
    if (fn.parametric) {
        return [
            { ref: { kind: 'function', name, field: 'expression' }, text: str(fn.expression), place: 'x(t)' },
            { ref: { kind: 'function', name, field: 'expressionY' }, text: str(fn.expressionY), place: 'y(t)' },
        ];
    }
    return [{ ref: { kind: 'function', name, field: 'expression' }, text: str(fn.expression), place: null }];
}

/** The formula of a surface (`index` in settings 'functions3D'). */
export function surfaceNumberFields(surface: Function3DParameters, index: number): NumberField[] {
    if (!surface || index < 0) return [];
    return [{ ref: { kind: 'surface', index }, text: str(surface.expression), place: null }];
}

/** The x, y (and z) of a text label (`index` in settings 'annotations'). */
export function labelNumberFields(a: Annotation, index: number, is3D: boolean): NumberField[] {
    if (!a || index < 0) return [];
    const axes: Axis[] = is3D ? ['x', 'y', 'z'] : ['x', 'y'];
    return axes.map((axis) => ({ ref: { kind: 'label', index, field: axis }, text: str(a[axis]), place: axis, axis }));
}

const DISTRIBUTION_LABELS: Record<DistributionField, MessageKey> = {
    mean: 'beyond.dist.mean',
    sd: 'beyond.dist.sd',
    n: 'beyond.dist.n',
    p: 'beyond.dist.p',
    df: 'beyond.dist.df',
    rate: 'beyond.dist.rate',
    from: 'beyond.dist.from',
    to: 'beyond.dist.to',
    lambda: 'beyond.dist.lambda',
    shape: 'beyond.dist.shape',
    alpha: 'beyond.dist.a',
    beta: 'beyond.dist.b',
};

/**
 * The fields of a tool whose numbers its card offers: conditions, equations
 * and levels, point lists and objectives, paths, a plane's height, the
 * parameters of a distribution, the bounds and parts of a Riemann sum, a
 * probability's event. Other tools offer none (no heading in their menu).
 */
export function toolNumberFields(tool: Tool): NumberField[] {
    if (!tool) return [];
    const ref = (field: string, entry?: number): NumberFieldRef => (entry === undefined ? { kind: 'tool', id: tool.id, field } : { kind: 'tool', id: tool.id, field, entry });
    switch (tool.type) {
        case 'region': {
            const conditions = Array.isArray(tool.conditions) ? tool.conditions : [];
            const many = conditions.filter((c) => str(c).trim() !== '').length > 1;
            return conditions.map((c, i) => ({ ref: ref('conditions', i), text: str(c), place: many ? t('build.region.condition', { n: i + 1 }) : null }));
        }
        case 'curve': {
            const levels = str(tool.levels);
            const out: NumberField[] = [{ ref: ref('equation'), text: str(tool.equation), place: levels.trim() ? t('build.curve.equation') : null }];
            if (levels.trim()) out.push({ ref: ref('levels'), text: levels, place: t('build.curve.levels') });
            return out;
        }
        case 'points': {
            const out: NumberField[] = [];
            if (tool.source === 'list') out.push({ ref: ref('points'), text: str(tool.points), place: null, tuples: tool.dim === 3 ? 3 : 2 });
            if (str(tool.objective).trim()) out.push({ ref: ref('objective'), text: str(tool.objective), place: t('build.points.objective') });
            return out;
        }
        case 'segment':
            return [{ ref: ref('path'), text: str(tool.path), place: null, tuples: tool.dim === 3 ? 3 : 2 }];
        case 'plane3D':
            return [{ ref: ref('value'), text: str(tool.value), place: null, axis: tool.axis === 'x' || tool.axis === 'y' ? tool.axis : 'z' }];
        case 'distribution': {
            const kind = kindOf(tool.kind);
            return KIND_FIELDS[kind].map((f) => ({
                ref: ref(f),
                text: str(tool[f]),
                place: t(DISTRIBUTION_LABELS[f]),
                integer: kind === 'binomial' && f === 'n',
            }));
        }
        case 'riemann':
            return [
                { ref: ref('from'), text: str(tool.from), place: t('beyond.riemann.from'), axis: 'x' },
                { ref: ref('to'), text: str(tool.to), place: t('beyond.riemann.to'), axis: 'x' },
                { ref: ref('parts'), text: str(tool.parts), place: t('beyond.riemann.parts'), integer: true },
            ];
        case 'probability':
            return [{ ref: ref('event'), text: str(tool.event), place: null }];
        default:
            return [];
    }
}

// ---------------------------------------------------------------- the scan

/** A number written in a field. */
export interface WrittenNumber {
    /** Where it is in the text, its sign included when the minus is a sign. */
    span: [number, number];
    /** text.slice(span). */
    written: string;
    /** How the menu shows it: '0.5', '-2', '1/2'. */
    display: string;
    value: number;
    /** After ^ or inside ^{...}, ^(...), \sqrt[...]. */
    exponent: boolean;
    /** Inside a point (1, 2) at the top level: which point, which coordinate, and whether the number is the whole coordinate. */
    tuple: { point: number; index: number; whole: boolean } | null;
}

const NUM_RE = /(?:\d+(?:\.(?!\.)\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y;
const WORD_START = /[\p{L}_]/u;
const WORD_PART = /[\p{L}\p{N}_]/u;
const LATIN = /[A-Za-z]/;
const SPACE = /\s/;
const FRAC_BRACES_RE = /\s*\{\s*(-?)\s*(\d+(?:\.\d+)?)\s*\}\s*\{\s*(\d+(?:\.\d+)?)\s*\}/y;
const FRAC_DIGITS_RE = /\s*(\d)(\d)(?!\d)/y;
/** LaTeX commands whose braces hold a name or words, never numbers. */
const NAME_COMMANDS = new Set(['text', 'textrm', 'mathrm', 'operatorname', 'mathit', 'mathbf', 'mathsf', 'mathcal', 'mathbb', 'boldsymbol', 'mbox']);
/** LaTeX commands after which a minus is a sign. */
const OPERATOR_COMMANDS = new Set(['le', 'leq', 'leqslant', 'ge', 'geq', 'geqslant', 'lt', 'gt', 'ne', 'neq', 'cdot', 'times', 'div', 'left', 'in']);
/** Characters after which a minus is a sign, not a subtraction. */
const SIGN_AFTER = '([{,;=<>≤≥+*/^';

type GroupMode = 'exp' | 'name' | 'none';

interface Group {
    close: string;
    mode: GroupMode;
    /** Commas met in this group, and where its current entry starts. */
    commas: number;
    slotStart: number;
}

/** At most four decimals: 1/2, 3/4, 1/8 fold into one number; 1/3 stays two. */
function shortDecimal(v: number): boolean {
    return Number.isFinite(v) && Math.abs(v * 1e4 - Math.round(v * 1e4)) < 1e-6;
}

/** Every number written in `text`, in order (plain syntax or LaTeX). */
export function writtenNumbers(text: string): WrittenNumber[] {
    const src = typeof text === 'string' ? text : '';
    const n = src.length;
    const out: WrittenNumber[] = [];
    const stack: Group[] = [];
    /** Separators (; or ,) at the top level: which point a tuple is. */
    let points = 0;

    const before = (from: number): number => {
        let j = from - 1;
        while (j >= 0 && SPACE.test(src[j])) j--;
        return j;
    };
    const after = (from: number): number => {
        let j = from;
        while (j < n && SPACE.test(src[j])) j++;
        return j;
    };
    /** The LaTeX command that ends at `j` (a letter), or null. */
    const commandEndingAt = (j: number): string | null => {
        let k = j;
        while (k >= 0 && LATIN.test(src[k])) k--;
        return k >= 0 && src[k] === '\\' && k < j ? src.slice(k + 1, j + 1) : null;
    };
    const powerAt = (j: number): boolean => j >= 0 && (src[j] === '^' || (src[j] === '*' && src[j - 1] === '*'));
    /** The minus at `j` is a sign: nothing that could be subtracted from stands before it. */
    const signAt = (j: number): boolean => {
        const k = before(j);
        if (k < 0) return true;
        if (SIGN_AFTER.includes(src[k])) return true;
        if (LATIN.test(src[k])) {
            const cmd = commandEndingAt(k);
            return cmd !== null && OPERATOR_COMMANDS.has(cmd);
        }
        return false;
    };
    const inMode = (mode: GroupMode) => stack.some((g) => g.mode === mode);

    const push = (start: number, end: number, value: number, display: string) => {
        if (inMode('name')) return;
        let s = start;
        let v = value;
        let shown = display;
        const m = before(start);
        const next = after(end);
        const raised = src[next] === '^' || src[next] === '!' || (src[next] === '*' && src[next + 1] === '*');
        if (m >= 0 && (src[m] === '-' || src[m] === '−') && !raised && signAt(m)) {
            s = m;
            v = -value;
            shown = display.startsWith('-') ? `-(${display})` : `-${display}`;
        }
        const exponent = inMode('exp') || powerAt(before(s));
        let tuple: WrittenNumber['tuple'] = null;
        const top = stack[0];
        if (top && top.close !== '}') {
            const slot = stack.length === 1 ? top : null;
            const whole = !!slot && src.slice(slot.slotStart, s).trim() === '' && (src[next] === ',' || src[next] === slot.close);
            tuple = { point: points, index: top.commas, whole };
        }
        out.push({ span: [s, end], written: src.slice(s, end), display: shown, value: v, exponent, tuple });
    };

    const openMode = (at: number, c: string): GroupMode => {
        const j = before(at);
        if (j < 0) return 'none';
        if (c !== '[' && powerAt(j)) return 'exp';
        if (c === '{' && src[j] === '_') return 'name';
        if (LATIN.test(src[j])) {
            const cmd = commandEndingAt(j);
            if (cmd && c === '{' && NAME_COMMANDS.has(cmd)) return 'name';
            if (cmd === 'sqrt' && c === '[') return 'exp';
        }
        return 'none';
    };

    let i = 0;
    while (i < n) {
        const c = src[i];
        if (c === '\\') {
            let j = i + 1;
            while (j < n && LATIN.test(src[j])) j++;
            const cmd = src.slice(i + 1, j);
            if (!cmd) {
                // \, \; \{ \} \\: spacing and escaped characters.
                i = Math.min(n, i + 2);
                continue;
            }
            if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
                const folded = foldFraction(src, j);
                if (folded) {
                    push(i, folded.end, folded.value, folded.display);
                    i = folded.end;
                    continue;
                }
            }
            i = j;
            continue;
        }
        if (WORD_START.test(c)) {
            let j = i + 1;
            while (j < n && WORD_PART.test(src[j])) j++;
            i = j;
            continue;
        }
        // A '.' after a '.' is the range 1..5, not the number .5.
        if ((c >= '0' && c <= '9') || (c === '.' && src[i - 1] !== '.')) {
            NUM_RE.lastIndex = i;
            const m = NUM_RE.exec(src);
            if (m) {
                push(i, NUM_RE.lastIndex, Number(m[0]), m[0]);
                i = NUM_RE.lastIndex;
                continue;
            }
        }
        if (c === '(' || c === '[' || c === '{') {
            stack.push({ close: c === '(' ? ')' : c === '[' ? ']' : '}', mode: openMode(i, c), commas: 0, slotStart: i + 1 });
        } else if (c === ')' || c === ']' || c === '}') {
            for (let k = stack.length - 1; k >= 0; k--) {
                if (stack[k].close !== c) continue;
                stack.length = k;
                break;
            }
        } else if (c === ',') {
            const top = stack[stack.length - 1];
            if (top) {
                top.commas++;
                top.slotStart = i + 1;
            } else points++;
        } else if (c === ';' && !stack.length) {
            points++;
        }
        i++;
    }
    return out;
}

/** \frac{1}{2} (or \frac12) at `from` (just after the command) as one number, when its value is a short decimal. */
function foldFraction(src: string, from: number): { end: number; value: number; display: string } | null {
    FRAC_BRACES_RE.lastIndex = from;
    const m = FRAC_BRACES_RE.exec(src);
    if (m) {
        const den = Number(m[3]);
        const value = (m[1] ? -1 : 1) * (Number(m[2]) / den);
        if (den === 0 || !shortDecimal(value)) return null;
        return { end: FRAC_BRACES_RE.lastIndex, value, display: `${m[1]}${m[2]}/${m[3]}` };
    }
    FRAC_DIGITS_RE.lastIndex = from;
    const d = FRAC_DIGITS_RE.exec(src);
    if (!d) return null;
    const value = Number(d[1]) / Number(d[2]);
    if (d[2] === '0' || !shortDecimal(value)) return null;
    return { end: FRAC_DIGITS_RE.lastIndex, value, display: `${d[1]}/${d[2]}` };
}

// ---------------------------------------------------------------- the edit

function tokensOf(text: string): Token[] | null {
    try {
        return tokenize(text);
    } catch {
        return null;
    }
}

const sameToken = (a: Token, b: Token) => a.kind === b.kind && a.text === b.text;
/** A token a value ends with: a number, a name, a closing bracket. */
const operandEnd = (tok: Token | undefined) => !!tok && (tok.kind === 'num' || tok.kind === 'id' || (tok.kind === 'op' && (tok.text === ')' || tok.text === ']')));
/** A token a value starts with: a number, a name, an opening parenthesis. */
const operandStart = (tok: Token | undefined) => !!tok && (tok.kind === 'num' || tok.kind === 'id' || (tok.kind === 'op' && tok.text === '('));

/**
 * True when `after` reads exactly like `before` with the name `name` where
 * one number was: the tokens differ only in a run of number tokens (with
 * the parentheses, slash and sign of a fraction or a negative number) that
 * became the name, with a '*' where juxtaposition needs one.
 */
export function sameReading(before: string, after: string, name: string): boolean {
    const a = tokensOf(before);
    const b = tokensOf(after);
    if (!a || !b) return false;
    let p = 0;
    while (p < a.length && p < b.length && sameToken(a[p], b[p])) p++;
    let s = 0;
    while (s < a.length - p && s < b.length - p && sameToken(a[a.length - 1 - s], b[b.length - 1 - s])) s++;
    const was = a.slice(p, a.length - s);
    const now = b.slice(p, b.length - s);
    if (!was.length || !was.some((tok) => tok.kind === 'num')) return false;
    if (!was.every((tok) => tok.kind === 'num' || (tok.kind === 'op' && '()/-'.includes(tok.text) && tok.text.length === 1))) return false;
    const at = now.findIndex((tok) => tok.kind === 'id');
    if (at < 0 || now[at].text !== name || now.length > 3) return false;
    const lead = now.slice(0, at);
    const trail = now.slice(at + 1);
    const star = (list: Token[]) => list.length === 0 || (list.length === 1 && list[0].kind === 'op' && list[0].text === '*');
    if (!star(lead) || !star(trail)) return false;
    // A '*' only where the number was juxtaposed: a value before it (2 3 -> a*3 is not), a value after it (a*..5 is not).
    if (lead.length && !operandEnd(a[p - 1])) return false;
    if (trail.length && !operandStart(a[a.length - s])) return false;
    if (was[0].kind === 'op' && was[0].text === '-') {
        // A sign, not a subtraction, and nothing that binds tighter than it after the number.
        if (operandEnd(a[p - 1]) || lead.length) return false;
        const next = a[a.length - s];
        if (next && next.kind === 'op' && (next.text === '^' || next.text === '**' || next.text === '!')) return false;
    }
    return true;
}

/**
 * `text` with the number at `span` replaced by `name`, or null when no way
 * of writing it reads like the old text: first the way Make slider writes it
 * (a '*' where juxtaposition would merge or call), then the name alone (after
 * a LaTeX command such as \le, in a range 1..5), then in braces.
 */
export function sliderEdit(text: string, span: [number, number], name: string): string | null {
    const head = text.slice(0, span[0]);
    const tail = text.slice(span[1]);
    const candidates = [makeSliderEdit(text, span, name), head + name + tail, `${head}{${name}}${tail}`];
    for (const next of candidates) if (sameReading(text, next, name)) return next;
    return null;
}

// ---------------------------------------------------------------- the offer

export type RangeRule = { kind: 'auto' } | { kind: 'axis'; axis: Axis } | { kind: 'integer' };

/** One number the menu turns into a slider. */
export interface SliderPick {
    ref: NumberFieldRef;
    span: [number, number];
    /** The text at `span` when the menu opened (the editor checks it again). */
    written: string;
    value: number;
    /** The name the menu shows; the editor takes the next free one if it was taken since. */
    name: string;
    range: RangeRule;
}

export interface NumberItem {
    pick: SliderPick;
    label: string;
    exponent: boolean;
}

export interface NumberOffer {
    /** Every offered number but the exponents, in order: the "All numbers" item (when there are two or more). */
    all: SliderPick[];
    allLabel: string;
    /** One item per number: the others first, then the exponents. */
    items: NumberItem[];
}

const AXES: readonly Axis[] = ['x', 'y', 'z'];
/** Numbers the "All numbers" label lists before "…". */
const ALL_SHOWN = 4;

const RUN = /[\p{L}\p{N}_.\\]/u;
const NAME_RUN = /[\p{L}\p{N}_\\]/u;

/**
 * How a number reads with its neighbours, when the same number stands twice
 * in a field: 'x^2' for an exponent, '- 2x' and '+ 2' for the others.
 */
function contextOf(text: string, span: [number, number]): string {
    // What is written right after it: 2x, 3y^2.
    let to = span[1];
    while (to < text.length && to - span[1] < 6 && RUN.test(text[to])) to++;
    if (to > span[1] && text[to] === '^') {
        to++;
        while (to < text.length && to - span[1] < 8 && RUN.test(text[to])) to++;
    }
    let from = span[0];
    let j = from - 1;
    while (j >= 0 && /\s/.test(text[j])) j--;
    if (j >= 0 && '^*/'.includes(text[j])) {
        // The name it raises or multiplies: x in 0.5x^2, x_1 in x_1^2.
        let k = j - 1;
        while (k >= 0 && j - k <= 6 && NAME_RUN.test(text[k])) k--;
        from = k + 1;
        while (from < j && /[\d.]/.test(text[from])) from++;
    } else if (j >= 0 && '+-'.includes(text[j]) && to === span[1]) {
        // A number on its own: its sign or operation, + 2.
        from = j;
    }
    return text.slice(from, to).replace(/\s+/g, ' ').trim();
}

/** Points in a field: the top-level ( ) groups. */
function tupleCount(text: string): number {
    let depth = 0;
    let count = 0;
    for (const c of text) {
        if (c === '(' || c === '[') {
            if (depth === 0) count++;
            depth++;
        } else if ((c === ')' || c === ']') && depth > 0) depth--;
    }
    return count;
}

interface Site {
    field: NumberField;
    num: WrittenNumber;
    place: string | null;
    range: RangeRule;
    context: string | null;
}

/**
 * What the card menu offers for `fields`: each number with the name its
 * slider gets (the free names of nextParameterName after `taken`, in order:
 * the numbers first, then the exponents) and its menu label, plus the "All
 * numbers" item. Null when no field has a number that can become a slider.
 */
export function numberOffer(fields: readonly NumberField[], taken: Iterable<string>): NumberOffer | null {
    const sites: Site[] = [];
    for (const field of fields) {
        const text = field.text;
        if (!text || !text.trim()) continue;
        // A one-letter name reads like the real one in plain text and in LaTeX alike.
        const nums = writtenNumbers(text).filter((num) => sliderEdit(text, num.span, 'q') !== null);
        if (!nums.length) continue;
        const tuples = field.tuples ? tupleCount(text) : 0;
        const fieldSites: Site[] = [];
        for (const num of nums) {
            let place = field.place;
            let range: RangeRule = field.integer && Number.isInteger(num.value) && num.value >= 0 ? { kind: 'integer' } : { kind: 'auto' };
            if (field.axis && num.span[0] === text.length - text.trimStart().length && num.span[1] === text.trimEnd().length) {
                range = { kind: 'axis', axis: field.axis };
            }
            if (field.tuples && num.tuple) {
                const axis = num.tuple.index < field.tuples ? AXES[num.tuple.index] : null;
                if (num.tuple.whole && axis) {
                    range = { kind: 'axis', axis };
                    place = tuples > 1 ? t('build.sliders.coordinate', { axis, n: num.tuple.point + 1 }) : axis;
                } else if (tuples > 1) {
                    place = t('build.points.point', { point: num.tuple.point + 1 });
                }
            }
            fieldSites.push({ field, num, place, range, context: null });
        }
        // The same number twice in one place: say which by its neighbours ('- 2x', '+ 2').
        const key = (site: Site) => `${site.place ?? ''}\u0000${site.num.written.trim()}`;
        const counts = new Map<string, number>();
        for (const site of fieldSites) counts.set(key(site), (counts.get(key(site)) ?? 0) + 1);
        for (const site of fieldSites) {
            if ((counts.get(key(site)) ?? 0) < 2) continue;
            const context = contextOf(text, site.num.span);
            if (context !== site.num.written.trim()) site.context = context;
        }
        sites.push(...fieldSites);
    }
    if (!sites.length) return null;
    const used = new Set(taken);
    const ordered = [...sites.filter((s) => !s.num.exponent), ...sites.filter((s) => s.num.exponent)];
    const items: NumberItem[] = ordered.map((site) => {
        const name = nextParameterName(used);
        used.add(name);
        const pick: SliderPick = { ref: site.field.ref, span: site.num.span, written: site.num.written, value: site.num.value, name, range: site.range };
        const number = site.num.exponent ? t('build.sliders.exponent', { number: site.num.display }) : site.num.display;
        const values = { number, name, place: site.place ?? '', context: site.context ?? '' };
        const key: MessageKey = site.place ? (site.context ? 'build.sliders.itemPlaceIn' : 'build.sliders.itemPlace') : site.context ? 'build.sliders.itemIn' : 'build.sliders.item';
        return { pick, label: t(key, values), exponent: site.num.exponent };
    });
    const all = items.filter((item) => !item.exponent).map((item) => item.pick);
    const numbers = ordered
        .filter((s) => !s.num.exponent)
        .slice(0, ALL_SHOWN)
        .map((s) => s.num.display);
    const list = numbers.join(', ') + (all.length > ALL_SHOWN ? ', …' : '');
    return { all, allLabel: t('build.sliders.all', { numbers: list }), items };
}

// ---------------------------------------------------------------- ranges

export interface SliderRange {
    min: number;
    max: number;
    step: number;
}

/** Smallest 1, 2 or 5 times a power of ten that is at least `x` (> 0). */
export function niceCeil(x: number): number {
    const mag = Math.pow(10, Math.floor(Math.log10(x)));
    for (const m of [1, 2, 5, 10]) if (m * mag >= x * (1 - 1e-12)) return m * mag;
    return 10 * mag;
}

/** The 1, 2 or 5 times a power of ten nearest to `x` (> 0). */
export function nearest125(x: number): number {
    const mag = Math.pow(10, Math.floor(Math.log10(x)));
    let best = mag;
    for (const m of [1, 2, 5, 10]) if (Math.abs(m * mag - x) < Math.abs(best - x)) best = m * mag;
    return best;
}

/** One step smaller on the 1-2-5 ladder (0.2 -> 0.1 -> 0.05). */
function smaller125(step: number): number {
    const mag = Math.pow(10, Math.floor(Math.log10(step) + 1e-9));
    const m = Math.round(step / mag);
    return m >= 5 ? 2 * mag : m >= 2 ? mag : 0.5 * mag;
}

/** The 1-2-5 step nearest span / 100, made finer until `v` lies on the grid from `min`. */
function stepFor(v: number, min: number, max: number): number {
    let step = nearest125((max - min) / 100);
    const onGrid = (s: number) => Math.abs((v - min) / s - Math.round((v - min) / s)) < 1e-6;
    for (let i = 0; i < 12 && !onGrid(step); i++) step = smaller125(step);
    return step;
}

/**
 * Range and step of a slider made from the number `v` (SPEC3 1.11):
 * [0, nice(2v)] for v > 0, [nice(2v), 0] for v < 0, [-1, 1] for 0, the step
 * the 1-2-5 value nearest span / 100, made finer until `v` lies on the grid
 * (the slider must start exactly at the written number).
 */
export function sliderRangeFor(v: number): SliderRange {
    const min = v > 0 ? 0 : v < 0 ? -niceCeil(-2 * v) : -1;
    const max = v > 0 ? niceCeil(2 * v) : v < 0 ? 0 : 1;
    return { min, max, step: stepFor(v, min, max) };
}

/** A position on an axis: the chart's range on it (widened to hold `v`), with a nice step. */
export function axisSliderRange(v: number, lo: number, hi: number): SliderRange {
    const min = Math.min(lo, v);
    const max = Math.max(hi, v);
    if (!(max > min) || !Number.isFinite(min) || !Number.isFinite(max)) return sliderRangeFor(v);
    return { min, max, step: stepFor(v, min, max) };
}

/** A whole number (parts, trials): 1 (or 0) to a nice top at least twice it, step 1. */
export function integerSliderRange(v: number): SliderRange {
    if (!Number.isInteger(v) || v < 0) return sliderRangeFor(v);
    return { min: v >= 1 ? 1 : 0, max: Math.max(niceCeil(Math.max(2 * v, 10)), v), step: 1 };
}

/** The range of a pick's slider; `axisRange` gives the chart's range on an axis (null when it has none). */
export function pickRange(pick: Pick<SliderPick, 'value' | 'range'>, axisRange: (axis: Axis) => [number, number] | null): SliderRange {
    const rule = pick.range;
    if (rule.kind === 'integer') return integerSliderRange(pick.value);
    if (rule.kind === 'axis') {
        const r = axisRange(rule.axis);
        if (r) return axisSliderRange(pick.value, r[0], r[1]);
    }
    return sliderRangeFor(pick.value);
}

// ---------------------------------------------------------------- the edits

export interface FieldEdit {
    ref: NumberFieldRef;
    before: string;
    after: string;
}

/**
 * The field edits of `picks` on `chart` (not written): each field's numbers
 * replaced from the right, so the spans of the others stay valid. A pick
 * whose text changed since the menu opened, or whose edit would read
 * differently, is left out. `names` gives each pick its final name (in pick
 * order); the result lists the picks that were made.
 */
export function planEdits(picks: readonly SliderPick[], chart: NumberChart, names: readonly string[]): { edits: FieldEdit[]; made: number[] } {
    const groups = new Map<string, number[]>();
    picks.forEach((pick, i) => {
        const key = fieldKey(pick.ref);
        const list = groups.get(key);
        if (list) list.push(i);
        else groups.set(key, [i]);
    });
    const edits: FieldEdit[] = [];
    const made: number[] = [];
    for (const list of groups.values()) {
        const ref = picks[list[0]].ref;
        const before = readNumberField(ref, chart);
        if (before === null) continue;
        let text = before;
        const order = [...list].sort((a, b) => picks[b].span[0] - picks[a].span[0]);
        let lastStart = Infinity;
        for (const i of order) {
            const pick = picks[i];
            const [s, e] = pick.span;
            if (e > lastStart || text.slice(s, e) !== pick.written) continue;
            const next = sliderEdit(text, pick.span, names[i]);
            if (next === null) continue;
            text = next;
            lastStart = s;
            made.push(i);
        }
        if (text !== before) edits.push({ ref, before, after: text });
    }
    made.sort((a, b) => a - b);
    return { edits, made };
}
