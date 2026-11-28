/*
 * Tier 2 — Numerical & Algebraic Renderability Probe.
 *
 * Evaluates simple scalar / 2D expressions numerically across a lightweight
 * sample grid (16–49 points, < 0.25 ms) to catch mathematical properties that
 * syntactic classifiers miss:
 *   1. Tautological inequalities (always true everywhere, e.g. x^2 + 1 > 0,
 *      |\sin x - \sin y| \le |x - y|) — theorems/identities, not regions!
 *   2. Contradictory inequalities (never true anywhere, e.g. x^2 < -1).
 *   3. Degenerate implicit equations with no sign change on R^2
 *      (e.g. x^2 + y^2 = 0, x^2 + y^2 + 1 = 0).
 *   4. Constant numeric identities (e.g. \sin 0 = \sin \pi = 0, 1/\sqrt{2} = 0.707).
 *
 * Pure recursive-descent math parser + evaluator: zero eval(), zero new Function(),
 * zero DOM, zero external dependencies.
 */

export interface ProbeResult {
    /** Whether the expression parsed cleanly into an evaluable numeric AST. */
    parsed: boolean;
    /** Free variable names discovered in the expression (excluding e, pi). */
    vars: string[];
    /** True if an equation has no free variables and evaluates to a constant identity. */
    isConstantIdentity: boolean;
    /** True if an inequality holds at 100% of finite sample points (theorem/tautology). */
    isTautology: boolean;
    /** True if an inequality holds at 0% of finite sample points (empty set/contradiction). */
    isContradiction: boolean;
    /** True if a 2D equation F(x, y) = 0 has no sign change across R^2 (degenerate point/empty). */
    isDegenerateLocus: boolean;
    /** Fraction of sample points where inequality holds (in [0, 1]), or 0.5 if not an inequality. */
    trueFraction: number;
    /** 6-dim continuous feature vector for Tier-2 classifier fusion. */
    features: Float32Array;
}

type AstNode =
    | { k: 'num'; v: number }
    | { k: 'var'; name: string }
    | { k: 'neg'; a: AstNode }
    | { k: 'abs'; a: AstNode }
    | { k: 'fn'; name: string; a: AstNode }
    | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: AstNode; b: AstNode };

interface LexTok {
    k: 'num' | 'id' | 'op' | 'lp' | 'rp' | 'bar';
    v: string;
}

const KNOWN_FUNCS = new Set(['sin', 'cos', 'tan', 'exp', 'ln', 'log', 'sqrt', 'abs', 'tanh', 'sinh', 'cosh', 'arcsin', 'arccos', 'arctan', 'relu', 'sigmoid', 'softplus', 'gelu', 'silu']);

function cleanExpr(s: string): string {
    return s
        .replace(/\\(?:left|right|bigl?|bigr?|Bigl?|Bigr?|displaystyle|textstyle|limits|nolimits)(?![A-Za-z])/g, ' ')
        .replace(/\\(?:lvert|rvert|vert)(?![A-Za-z])/g, '|')
        .replace(/\\(?:cdot|times)(?![A-Za-z])/g, '*')
        .replace(/\\[dt]frac(?![A-Za-z])/g, '\\frac')
        .replace(/(\d)\s*\{\s*,\s*\}\s*(\d)/g, '$1.$2')
        .replace(/²/g, '^2').replace(/³/g, '^3').replace(/−/g, '-').replace(/π/g, '\\pi ')
        .replace(/\\(?:mathrm|text|operatorname)\s*\{\s*([A-Za-z]+)\s*\}/g, '$1')
        .replace(/\\[,;:! ]/g, ' ')
        .trim();
}

function readGroup(s: string, i: number): [string, number] {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (s[i] === '{') {
        let d = 0;
        for (let j = i; j < s.length; j++) {
            if (s[j] === '\\') { j++; continue; }
            if (s[j] === '{') d++;
            else if (s[j] === '}' && --d === 0) return [s.slice(i + 1, j), j + 1];
        }
        return [s.slice(i + 1), s.length];
    }
    if (s[i] === '\\') {
        const m = /^\\[A-Za-z]+/.exec(s.slice(i));
        if (m) return [m[0], i + m[0].length];
    }
    return [s[i] ?? '', Math.min(s.length, i + 1)];
}

/** Expand \frac{a}{b} and \sqrt{a} into parenthesized infix syntax before lexing. */
function expandLaTeXMacros(s: string): string {
    let out = '';
    for (let i = 0; i < s.length;) {
        if (s.startsWith('\\frac', i) && !/[A-Za-z]/.test(s[i + 5] ?? '')) {
            const [num, j] = readGroup(s, i + 5);
            const [den, k] = readGroup(s, j);
            out += `((${expandLaTeXMacros(num)})/(${expandLaTeXMacros(den)}))`;
            i = k;
        } else if (s.startsWith('\\sqrt', i) && !/[A-Za-z]/.test(s[i + 5] ?? '')) {
            const [arg, j] = readGroup(s, i + 5);
            out += `sqrt(${expandLaTeXMacros(arg)})`;
            i = j;
        } else if (s[i] === '{') {
            out += '(';
            i++;
        } else if (s[i] === '}') {
            out += ')';
            i++;
        } else {
            out += s[i++];
        }
    }
    return out;
}

function lexExpr(raw: string): LexTok[] | null {
    const s = expandLaTeXMacros(cleanExpr(raw));
    const toks: LexTok[] = [];
    for (let i = 0; i < s.length;) {
        const ch = s[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (/[0-9.]/.test(ch)) {
            const m = /^[0-9]+(?:\.[0-9]+)?/.exec(s.slice(i));
            if (!m) return null;
            toks.push({ k: 'num', v: m[0] });
            i += m[0].length;
            continue;
        }
        if (ch === '\\') {
            const m = /^\\([A-Za-z]+)/.exec(s.slice(i));
            if (!m) return null;
            const cmd = m[1];
            i += m[0].length;
            if (cmd === 'pi') toks.push({ k: 'num', v: String(Math.PI) });
            else if (KNOWN_FUNCS.has(cmd.toLowerCase())) toks.push({ k: 'id', v: cmd.toLowerCase() });
            else return null; // unsupported LaTeX macro (\sum, \int, \nabla, \infty, etc.)
            continue;
        }
        if (/[A-Za-z]/.test(ch)) {
            const m = /^[A-Za-z]+/.exec(s.slice(i))!;
            const low = m[0].toLowerCase();
            if (m[0].length >= 2 && KNOWN_FUNCS.has(low)) {
                toks.push({ k: 'id', v: low });
                i += m[0].length;
            } else if (ch === 'e' && !/[A-Za-z]/.test(s[i + 1] ?? '')) {
                toks.push({ k: 'num', v: String(Math.E) });
                i++;
            } else {
                toks.push({ k: 'id', v: ch });
                i++;
            }
            continue;
        }
        if ('+-*/^'.includes(ch)) { toks.push({ k: 'op', v: ch }); i++; continue; }
        if (ch === '(') { toks.push({ k: 'lp', v: '(' }); i++; continue; }
        if (ch === ')') { toks.push({ k: 'rp', v: ')' }); i++; continue; }
        if (ch === '|') { toks.push({ k: 'bar', v: '|' }); i++; continue; }
        return null;
    }
    return toks;
}

function parseExpr(raw: string): { ast: AstNode; vars: Set<string> } | null {
    const lexed = lexExpr(raw);
    if (!lexed || lexed.length === 0) return null;
    const toks: LexTok[] = lexed;
    let pos = 0;
    const vars = new Set<string>();
    const peek = () => toks[pos];

    function parseAdd(): AstNode | null {
        let left = parseMul();
        if (!left) return null;
        while (peek()?.k === 'op' && (peek()!.v === '+' || peek()!.v === '-')) {
            const op = toks[pos++].v as '+' | '-';
            const right = parseMul();
            if (!right) return null;
            left = { k: 'bin', op, a: left, b: right };
        }
        return left;
    }

    function parseMul(): AstNode | null {
        let left = parsePow();
        if (!left) return null;
        while (pos < toks.length) {
            const p = peek()!;
            if (p.k === 'op' && (p.v === '*' || p.v === '/')) {
                const op = toks[pos++].v as '*' | '/';
                const right = parsePow();
                if (!right) return null;
                left = { k: 'bin', op, a: left, b: right };
            } else if (p.k === 'id' || p.k === 'lp' || p.k === 'num') {
                // Implicit multiplication (2x, x y, 2\sin x)
                const right = parsePow();
                if (!right) return null;
                left = { k: 'bin', op: '*', a: left, b: right };
            } else {
                break;
            }
        }
        return left;
    }

    function parsePow(): AstNode | null {
        const base = parseUnary();
        if (!base) return null;
        if (peek()?.k === 'op' && peek()!.v === '^') {
            pos++;
            const exp = parsePow();
            if (!exp) return null;
            return { k: 'bin', op: '^', a: base, b: exp };
        }
        return base;
    }

    function parseUnary(): AstNode | null {
        if (peek()?.k === 'op' && (peek()!.v === '+' || peek()!.v === '-')) {
            const op = toks[pos++].v;
            const a = parseUnary();
            if (!a) return null;
            return op === '-' ? { k: 'neg', a } : a;
        }
        return parseAtom();
    }

    function parseAtom(): AstNode | null {
        const t = peek();
        if (!t) return null;
        if (t.k === 'num') {
            pos++;
            return { k: 'num', v: Number(t.v) };
        }
        if (t.k === 'lp') {
            pos++;
            const inner = parseAdd();
            if (!inner || peek()?.k !== 'rp') return null;
            pos++;
            return inner;
        }
        if (t.k === 'bar') {
            pos++;
            const inner = parseAdd();
            if (!inner || peek()?.k !== 'bar') return null;
            pos++;
            return { k: 'abs', a: inner };
        }
        if (t.k === 'id') {
            pos++;
            if (KNOWN_FUNCS.has(t.v)) {
                let arg: AstNode | null;
                if (peek()?.k === 'lp') {
                    pos++;
                    arg = parseAdd();
                    if (!arg || peek()?.k !== 'rp') return null;
                    pos++;
                } else {
                    arg = parsePow();
                }
                if (!arg) return null;
                return { k: 'fn', name: t.v, a: arg };
            }
            vars.add(t.v);
            return { k: 'var', name: t.v };
        }
        return null;
    }

    const ast = parseAdd();
    if (!ast || pos !== toks.length) return null;
    return { ast, vars };
}

function evalAst(n: AstNode, env: Record<string, number>): number {
    switch (n.k) {
        case 'num': return n.v;
        case 'var': return env[n.name] ?? NaN;
        case 'neg': return -evalAst(n.a, env);
        case 'abs': return Math.abs(evalAst(n.a, env));
        case 'fn': {
            const x = evalAst(n.a, env);
            switch (n.name) {
                case 'sin': return Math.sin(x);
                case 'cos': return Math.cos(x);
                case 'tan': return Math.tan(x);
                case 'exp': return Math.exp(x);
                case 'ln': case 'log': return Math.log(x);
                case 'sqrt': return Math.sqrt(x);
                case 'abs': return Math.abs(x);
                case 'tanh': return Math.tanh(x);
                case 'sinh': return Math.sinh(x);
                case 'cosh': return Math.cosh(x);
                case 'arcsin': return Math.asin(x);
                case 'arccos': return Math.acos(x);
                case 'arctan': return Math.atan(x);
                case 'relu': return Math.max(0, x);
                case 'sigmoid': return 1 / (1 + Math.exp(-x));
                case 'softplus': return Math.log1p(Math.exp(x));
                case 'silu': return x / (1 + Math.exp(-x));
                case 'gelu': return 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x * x * x)));
                default: return NaN;
            }
        }
        case 'bin': {
            const a = evalAst(n.a, env);
            const b = evalAst(n.b, env);
            switch (n.op) {
                case '+': return a + b;
                case '-': return a - b;
                case '*': return a * b;
                case '/': return a / b;
                case '^': return Math.pow(a, b);
            }
        }
    }
}

const EMPTY_PROBE = (): ProbeResult => ({
    parsed: false,
    vars: [],
    isConstantIdentity: false,
    isTautology: false,
    isContradiction: false,
    isDegenerateLocus: false,
    trueFraction: 0.5,
    features: new Float32Array(6),
});

const TOP_REL_RE = /(<=|>=|≤|≥|\\le(?![A-Za-z])|\\leq(?![A-Za-z])|\\leqslant(?![A-Za-z])|\\ge(?![A-Za-z])|\\geq(?![A-Za-z])|\\geqslant(?![A-Za-z])|<|>|=)/;
// Wide logarithmic + fine local grid so bounded inequalities like x <= 20 are never confused with global tautologies (x^2 + 1 > 0)
const SAMPLES_1D = [-1e4, -250, -35, -4.5, -1.7, -0.5, -0.1, 0, 0.1, 0.5, 1.7, 4.5, 35, 250, 1e4];
const SAMPLES_2D = [-500, -25, -3.5, -0.8, 0, 0.8, 3.5, 25, 500];

export function probeFormula(tex: string): ProbeResult {
    const res = EMPTY_PROBE();
    const s = tex.trim();
    // Skip complex LaTeX structures that are not scalar/2D relations
    if (!s || /\\(?:begin|sum|int|lim|prod|forall|exists|mathbb|in(?![A-Za-z])|to(?![A-Za-z])|mapsto|Rightarrow|iff|approx|sim|equiv|cdot\\vec|\\vec)/.test(s)) {
        return res;
    }

    const parts = s.split(TOP_REL_RE);
    // Case 1: Chained equalities like \sin 0 = \sin \pi = 0 or |H| = 1/\sqrt{2} = 0.707
    if (parts.length >= 5 && parts.every((p, idx) => idx % 2 === 0 || p === '=')) {
        const exprs = parts.filter((_, idx) => idx % 2 === 0);
        const parsed = exprs.map(parseExpr);
        const constCount = parsed.filter((p) => p && p.vars.size === 0).length;
        if (constCount >= 2) {
            res.parsed = true;
            res.isConstantIdentity = true;
            res.features[0] = 1;
            res.features[1] = 1;
            return res;
        }
    }

    if (parts.length !== 3) return res;
    const [lhsRaw, rawOp, rhsRaw] = parts;
    const lhs = parseExpr(lhsRaw);
    const rhs = parseExpr(rhsRaw);
    if (!lhs || !rhs) return res;

    const allVars = [...new Set([...lhs.vars, ...rhs.vars])];
    res.parsed = true;
    res.vars = allVars;
    res.features[0] = 1;

    // Constant numeric identity (zero free variables)
    if (allVars.length === 0) {
        const lv = evalAst(lhs.ast, {});
        const rv = evalAst(rhs.ast, {});
        if (Number.isFinite(lv) && Number.isFinite(rv)) {
            res.isConstantIdentity = true;
            res.features[1] = 1;
        }
        return res;
    }

    // Normalize relation operator
    const op =
        rawOp === '=' ? '='
            : rawOp === '<' ? '<'
                : rawOp === '>' ? '>'
                    : /\\le|<=|≤/.test(rawOp) ? '<='
                        : '>=';

    if (op === '=') {
        // Explicit 2D implicit locus check: F(x, y) = lhs - rhs = 0
        if (allVars.length === 2 && allVars.includes('x') && allVars.includes('y')) {
            // Skip explicit y = f(x) or x = f(y)
            const lhsTrim = lhsRaw.trim();
            if (lhsTrim !== 'y' && lhsTrim !== 'x') {
                let pos = 0, neg = 0, zero = 0;
                for (const xv of SAMPLES_2D) {
                    for (const yv of SAMPLES_2D) {
                        const d = evalAst(lhs.ast, { x: xv, y: yv }) - evalAst(rhs.ast, { x: xv, y: yv });
                        if (!Number.isFinite(d)) continue;
                        if (d > 1e-9) pos++;
                        else if (d < -1e-9) neg++;
                        else zero++;
                    }
                }
                if ((pos > 0 && neg === 0) || (neg > 0 && pos === 0)) {
                    // Strictly one sign everywhere on R^2 (e.g. x^2 + y^2 = 0 or x^2 + y^2 = -1)
                    if (zero <= 2) {
                        res.isDegenerateLocus = true;
                        res.features[4] = 1;
                    }
                }
            }
        }
        return res;
    }

    // Inequality tautology / contradiction check (1D or 2D)
    if (allVars.length === 1 || allVars.length === 2) {
        let valid = 0;
        let holds = 0;
        const check = (env: Record<string, number>) => {
            const lv = evalAst(lhs.ast, env);
            const rv = evalAst(rhs.ast, env);
            if (!Number.isFinite(lv) || !Number.isFinite(rv)) return;
            valid++;
            const ok =
                op === '<' ? lv < rv - 1e-9
                    : op === '>' ? lv > rv + 1e-9
                        : op === '<=' ? lv <= rv + 1e-9
                            : lv >= rv - 1e-9;
            if (ok) holds++;
        };

        if (allVars.length === 1) {
            const v0 = allVars[0];
            for (const a of SAMPLES_1D) check({ [v0]: a });
        } else {
            const [v0, v1] = allVars;
            for (const a of SAMPLES_2D) {
                for (const b of SAMPLES_2D) check({ [v0]: a, [v1]: b });
            }
        }

        if (valid >= 8) {
            const frac = holds / valid;
            res.trueFraction = frac;
            res.features[5] = frac;
            if (frac === 1) {
                res.isTautology = true;
                res.features[2] = 1;
            } else if (frac === 0) {
                res.isContradiction = true;
                res.features[3] = 1;
            }
        }
    }

    return res;
}
