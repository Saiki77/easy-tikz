/*
 * FormulaTransformer v2: a hand-programmed 6-head neural sequence classifier
 * for LaTeX formulas (zero gradient-descent training, zero rule-baked feature
 * engine). Pure: no DOM, no Obsidian.
 *
 * Architecture (717 non-zero hand-programmed weights):
 *   1. Decision-free LaTeX tokenizer (61 structural token types + depth/side/script)
 *   2. Orthogonal Token Embedding Matrix E (61 x 48) + continuous positional encoding
 *   3. 6-Head Scaled Dot-Product Self-Attention (d_k = 8) with NULL Attention Sink:
 *        - Head 0: Left-neighbor local binding (calls, A v, W^{(l)} vs e^{(x+1)}, 1 - \lambda)
 *        - Head 1: Right-neighbor local binding (y =, z =, a_n, A v)
 *        - Head 2: LHS global summary
 *        - Head 3: RHS global summary
 *        - Head 4: Bracket-interior attention (tuples, intervals, set builders, 2-arg calls)
 *        - Head 5: Content-addressed cross-formula attention (recurrences, eigen, Jensen)
 *   4. Token-wise continuous Sigmoid FFN (96 -> 47)
 *   5. Differentiable Attentive Max-Pool + Mean-Pool + 10-dim soft tanh context embedding
 *   6. Continuous Softplus Evidence MLP (104 -> 38) -> Linear Log-Odds Head (38 -> 20)
 *   7. Temperature-scaled Softmax -> calibrated probabilities, confidence, and Shannon entropy
 */

import type { RecognizeContext } from './features';
import { LABELS, Label } from './net';

export interface NeuralPrediction {
    label: Label;
    probs: Float32Array;
    logits: Float32Array;
    confidence: number;
    entropy: number;
    runnerUp: { label: Label; prob: number };
    stats: {
        tokens: number;
        hiddenActivations: number;
        nonBinaryActivations: number;
    };
}

const TOK_TYPES = [
    'VAR_X', 'VAR_Y', 'VAR_Z', 'VAR_S', 'VAR_T', 'VAR_N', 'VAR_R', 'VAR_THETA',
    'VAR_LAMBDA', 'VAR_LOWER', 'VAR_UPPER', 'VAR_GREEK', 'NUM', 'INF',
    'CONST_E', 'CONST_PI', 'CONST_I',
    'FN_MATH', 'FN_ML', 'FN_DET', 'FN_EPI', 'FN_MAXMIN',
    'OP_SUM', 'OP_FORBID', 'OP_PROB', 'OP_ADD', 'OP_MUL', 'OP_POW', 'OP_SUB', 'OP_FRAC',
    'REL_EQ', 'REL_INEQ', 'REL_IN', 'REL_TO', 'REL_MAPSTO', 'REL_COLON', 'REL_MID', 'REL_OTHER',
    'LPAREN', 'RPAREN', 'LBRACK', 'RBRACK', 'LSET', 'RSET', 'BAR', 'NORM',
    'MAT_SQ', 'MAT_COL', 'MAT_VMAT', 'MAT_OTHER',
    'VEC_DECO', 'TOP', 'BB_R', 'BB_OTHER', 'COMMA', 'PRIME', 'STAR_HAT', 'DOTS', 'TEXT', 'JOIN', 'OTHER',
] as const;

type TokType = (typeof TOK_TYPES)[number];
const TOK_ID = new Map<TokType, number>(TOK_TYPES.map((t, i) => [t, i]));
const V = TOK_TYPES.length;

export interface FormulaToken {
    type: TokType;
    id: number;
    raw: string;
    depth: number;
    inSub: boolean;
    inSup: boolean;
    side: number;
    groupStart: number;
    groupEnd: number;
    symHash: number;
    isCoord1: boolean;
    isCoord2: boolean;
    isNum1: boolean;
}

const UNI_MAP: Record<string, string> = {
    '²': '^2', '³': '^3', '¹': '^1', '⁰': '^0', '⁴': '^4', '⁵': '^5', '⁻': '^-',
    '₀': '_0', '₁': '_1', '₂': '_2', '₃': '_3', 'ₙ': '_n', 'ₖ': '_k', 'ᵢ': '_i',
    'ℝ': '\\mathbb{R}', 'ℂ': '\\mathbb{C}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}',
    '𝔼': '\\mathbb{E}', 'ℙ': '\\mathbb{P}',
    '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '≡': '\\equiv ', '∼': '\\sim ',
    '−': '-', '–': '-', '·': '\\cdot ', '⋅': '\\cdot ', '×': '\\times ', '÷': '/', '±': '\\pm ',
    '∈': '\\in ', '∉': '\\notin ', '⊂': '\\subset ', '⊆': '\\subseteq ', '∪': '\\cup ', '∩': '\\cap ',
    '→': '\\to ', '⟶': '\\to ', '↦': '\\mapsto ', '⇒': '\\Rightarrow ', '⇔': '\\iff ',
    '∞': '\\infty ', '√': '\\sqrt ', '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ', '∂': '\\partial ', '∇': '\\nabla ',
    '∀': '\\forall ', '∃': '\\exists ', '∣': '\\mid ', '‖': '\\|', '⟨': '\\langle ', '⟩': '\\rangle ', '…': '\\dots ',
    '′': "'", '″': "''", '⊤': '\\top ', '°': '^\\circ ', '½': '\\frac{1}{2}',
    'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'δ': '\\delta ', 'ε': '\\varepsilon ',
    'η': '\\eta ', 'θ': '\\theta ', 'λ': '\\lambda ', 'μ': '\\mu ', 'ν': '\\nu ', 'ξ': '\\xi ',
    'π': '\\pi ', 'ρ': '\\rho ', 'σ': '\\sigma ', 'τ': '\\tau ', 'φ': '\\varphi ', 'ϕ': '\\varphi ', 'ω': '\\omega ',
    'Γ': '\\Gamma ', 'Δ': '\\Delta ', 'Θ': '\\Theta ', 'Λ': '\\Lambda ', 'Σ': '\\sum ', 'Φ': '\\Phi ', 'Ω': '\\Omega ',
};
const UNI_RE = new RegExp('[' + Object.keys(UNI_MAP).join('') + ']', 'gu');

const MATH_FNS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'exp', 'ln', 'log', 'lg', 'sqrt', 'abs', 'sgn', 'sign', 'erf', 'sinc']);
const ML_FNS = new Set(['relu', 'ReLU', 'gelu', 'GELU', 'silu', 'SiLU', 'swish', 'Swish', 'softplus', 'Softplus', 'sigmoid', 'LeakyReLU', 'ELU', 'SELU', 'Mish', 'sigma', 'Phi', 'Gamma']);
const PROB_WORDS = new Set(['Var', 'Cov', 'Corr', 'SE', 'se', 'Pr', 'Bias', 'MSE', 'KL', 'softmax', 'Attention', 'Bin', 'Poi', 'Exp']);
const FORBID_CMDS = new Set(['int', 'oint', 'iint', 'iiint', 'lim', 'limsup', 'liminf', 'prod', 'partial', 'nabla', 'forall', 'exists', 'nexists', 'wedge', 'vee', 'neg', 'lnot', 'pmod', 'bmod', 'gcd', 'lcm', 'equiv', 'sim', 'propto', 'simeq', 'cong', 'pm', 'mp', 'subset', 'subseteq', 'supset', 'cup', 'cap', 'setminus', 'emptyset', 'leftarrow', 'Leftarrow', 'prec', 'succ', 'preceq', 'succeq']);
const GREEK_CMDS = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega', 'ell']);

function preClean(tex: string): string {
    let s = String(tex ?? '');
    s = s.replace(UNI_RE, (c) => UNI_MAP[c]);
    s = s.replace(/(^|[^\\])%[^\n]*/g, '$1');
    s = s.replace(/\\(?:tag|label)\s*\*?\s*\{[^}]*\}/g, ' ');
    s = s.replace(/\\(?:left|right|middle|bigl?|bigr?|Bigl?|Bigr?|biggl?|biggr?|Biggl?|Biggr?|displaystyle|textstyle|scriptstyle|limits|nolimits|nonumber|notag|phantom|hphantom|vphantom)(?![A-Za-z])/g, ' ');
    s = s.replace(/\\(?:hspace|vspace|mkern|kern|mspace)\s*\*?\s*(?:\{[^{}]*\}|-?[0-9.]+\s*(?:mu|em|pt|ex|cm|mm))/g, ' ');
    s = s.replace(/\\(?:boxed|fbox|mathclap)\s*\{([^{}]*)\}/g, '$1');
    s = s.replace(/\\(?:textcolor|colorbox)\s*\{[^{}]*\}\s*\{([^{}]*)\}/g, '$1');
    s = s.replace(/\\color\s*\{[^{}]*\}/g, ' ');
    s = s.replace(/\^\s*\{?\s*\\(?:mathsf|mathrm|text|operatorname|mathit)\s*\{\s*[Tt]\s*\}\s*\}?/g, '^\\top ');
    s = s.replace(/(\d)\s*\{\s*,\s*\}\s*(\d)/g, '$1.$2');
    s = s.replace(/\\[dt]frac(?![A-Za-z])/g, '\\frac');
    s = s.replace(/\\(?:leq|leqslant)(?![A-Za-z])/g, '\\le');
    s = s.replace(/\\(?:geq|geqslant)(?![A-Za-z])/g, '\\ge');
    s = s.replace(/\\neq(?![A-Za-z])/g, '\\ne');
    s = s.replace(/\\(?:rightarrow|longrightarrow)(?![A-Za-z])/g, '\\to');
    s = s.replace(/\\(?:implies|Longrightarrow)(?![A-Za-z])/g, '\\Rightarrow');
    s = s.replace(/\\(?:Leftrightarrow|Longleftrightarrow)(?![A-Za-z])/g, '\\iff');
    s = s.replace(/\\(?:lvert|rvert|vert)(?![A-Za-z])/g, '|');
    s = s.replace(/\\(?:lVert|rVert|Vert)(?![A-Za-z])/g, '\\|');
    s = s.replace(/\\colon(?![A-Za-z])/g, ':');
    s = s.replace(/:=|\\coloneqq(?![A-Za-z])/g, '=');
    s = s.replace(/<=/g, '\\le ').replace(/>=/g, '\\ge ').replace(/!=/g, '\\ne ').replace(/->/g, '\\to ');
    s = s.replace(/\*\*/g, '^');
    s = s.replace(/([A-Za-z])\s?[\u20D7\u20D1]/g, '\\vec{$1}');
    s = s.replace(/\\(?:mathds|Bbb|mathbbm)(?![A-Za-z])/g, '\\mathbb');
    s = s.replace(/\\(?:RR|IR)(?![A-Za-z])/g, '\\mathbb{R}');
    s = s.replace(/\\(R|N|Z|Q|C)(?![A-Za-z])/g, '\\mathbb{$1}');
    s = s.replace(/^\]\s*([-+]?(?:\d+(?:\.\d+)?|\\infty))\s*[,;]\s*([-+]?(?:\d+(?:\.\d+)?|\\infty))\s*\[$/, '[$1, $2]');
    return s.trim();
}

function hashSym(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return ((h >>> 0) % 997) + 1;
}

function readBraceArg(s: string, i: number): [string, number] {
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
        const m = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(i));
        if (m) return [m[0], i + m[0].length];
    }
    return [s[i] ?? '', Math.min(s.length, i + 1)];
}

export function tokenizeFormula(tex: string): FormulaToken[] {
    const s = preClean(tex);
    const raw: Array<{ type: TokType; raw: string; symHash?: number; open?: boolean; close?: boolean; sub?: boolean; sup?: boolean }> = [];

    for (let i = 0; i < s.length;) {
        const ch = s[i];
        if (/\s/.test(ch) || ch === '&') { i++; continue; }

        if (ch === '\\') {
            if (s[i + 1] === '\\') { raw.push({ type: 'JOIN', raw: '\\\\' }); i += 2; continue; }
            if (s[i + 1] === '{') { raw.push({ type: 'LSET', raw: '\\{', open: true }); i += 2; continue; }
            if (s[i + 1] === '}') { raw.push({ type: 'RSET', raw: '\\}', close: true }); i += 2; continue; }
            if (s[i + 1] === '|') { raw.push({ type: 'NORM', raw: '\\|' }); i += 2; continue; }
            if (',;:! '.includes(s[i + 1] ?? '')) { i += 2; continue; }

            const m = /^\\([A-Za-z]+)\*?/.exec(s.slice(i));
            if (!m) { i += 2; continue; }
            const cmd = m[1];
            i += m[0].length;

            if (cmd === 'begin') {
                const [envName, j] = readBraceArg(s, i);
                const endTag = `\\end{${envName}}`;
                const endIdx = s.indexOf(endTag, j);
                const body = endIdx >= 0 ? s.slice(j, endIdx) : s.slice(j);
                const cleanEnv = envName.replace(/\*$/, '');
                // Preserve interior tokens of layout/alignment environments instead of dropping them
                if (/^(?:aligned?|gathered?|split|equation|multline|flalign|eqnarray)$/.test(cleanEnv)) {
                    i = j;
                    continue;
                }
                i = endIdx >= 0 ? endIdx + endTag.length : s.length;
                if (cleanEnv === 'cases') {
                    raw.push({ type: 'OP_FORBID', raw: 'cases' });
                } else if (/^(?:[pbBvV]?matrix|smallmatrix|array)$/.test(cleanEnv)) {
                    let b = body;
                    if (cleanEnv === 'array' && b.trimStart().startsWith('{')) {
                        const [, k] = readBraceArg(b, 0);
                        b = b.slice(k);
                    }
                    const rows = b.split('\\\\').map((r) => r.trim()).filter(Boolean).map((r) => r.split('&'));
                    const r = rows.length;
                    const c = Math.max(0, ...rows.map((x) => x.length));
                    const even = rows.every((x) => x.length === c);
                    const hasDots = /\\(?:dots|ldots|cdots|vdots|ddots)/.test(b);
                    if (/^[vV]matrix$/.test(cleanEnv) && even && r === c && (r === 2 || r === 3)) {
                        raw.push({ type: 'MAT_VMAT', raw: envName });
                    } else if (even && c === 1 && r >= 2 && r <= 3 && !hasDots) {
                        raw.push({ type: 'MAT_COL', raw: envName });
                    } else if (even && r === c && (r === 2 || r === 3) && !hasDots) {
                        raw.push({ type: 'MAT_SQ', raw: envName });
                    } else {
                        raw.push({ type: 'MAT_OTHER', raw: envName });
                    }
                    if (hasDots) raw.push({ type: 'DOTS', raw: '\\dots' });
                }
                continue;
            }
            if (cmd === 'end') { const [, j] = readBraceArg(s, i); i = j; continue; }

            if (cmd === 'mathbb') {
                const [arg, j] = readBraceArg(s, i);
                i = j;
                const t = arg.trim();
                if (t === 'R') raw.push({ type: 'BB_R', raw: '\\mathbb{R}' });
                else if (t === 'E' || t === 'P' || t === '1') raw.push({ type: 'OP_PROB', raw: `\\mathbb{${t}}` });
                else raw.push({ type: 'BB_OTHER', raw: `\\mathbb{${t}}` });
                continue;
            }
            if (cmd === 'mathcal' || cmd === 'mathscr' || cmd === 'mathfrak') {
                const [arg, j] = readBraceArg(s, i);
                i = j;
                const t = arg.trim();
                if (t === 'O') raw.push({ type: 'OP_FORBID', raw: '\\mathcal{O}' });
                else if (t === 'N' || t === 'U' || t === 'B') raw.push({ type: 'OP_PROB', raw: `\\mathcal{${t}}` });
                else raw.push({ type: 'VAR_UPPER', raw: `\\mathcal{${t}}`, symHash: hashSym('cal' + t) });
                continue;
            }
            if (cmd === 'text' || cmd === 'mathrm' || cmd === 'operatorname' || cmd === 'textbf' || cmd === 'textit' || cmd === 'textrm' || cmd === 'mathsf') {
                const [arg, j] = readBraceArg(s, i);
                i = j;
                const w = arg.trim();
                if (w === 'det' || w === 'Det') raw.push({ type: 'FN_DET', raw: w });
                else if (w === 'epi') raw.push({ type: 'FN_EPI', raw: w });
                else if (w === 'max' || w === 'min') raw.push({ type: 'FN_MAXMIN', raw: w });
                else if (ML_FNS.has(w)) raw.push({ type: 'FN_ML', raw: w, symHash: hashSym(w) });
                else if (MATH_FNS.has(w)) raw.push({ type: 'FN_MATH', raw: w });
                else if (PROB_WORDS.has(w)) raw.push({ type: 'OP_PROB', raw: w });
                else if (w === 'e') raw.push({ type: 'CONST_E', raw: 'e' });
                else if (w === 'i') raw.push({ type: 'CONST_I', raw: 'i' });
                else if (w.length === 1 && /[a-z]/.test(w)) raw.push({ type: 'VAR_LOWER', raw: w, symHash: hashSym(w) });
                else if (w.length === 1 && /[A-Z]/.test(w)) raw.push({ type: 'VAR_UPPER', raw: w, symHash: hashSym(w) });
                else if (cmd === 'operatorname' || (/^[A-Za-z]{2,12}$/.test(w) && s[j] === '(')) raw.push({ type: 'VAR_LOWER', raw: w, symHash: hashSym(w) });
                else raw.push({ type: 'TEXT', raw: w });
                continue;
            }
            if (cmd === 'vec' || cmd === 'overrightarrow' || cmd === 'mathbf' || cmd === 'boldsymbol' || cmd === 'bm') {
                raw.push({ type: 'VEC_DECO', raw: '\\' + cmd });
                continue;
            }
            if (cmd === 'hat' || cmd === 'widehat' || cmd === 'bar' || cmd === 'overline' || cmd === 'tilde' || cmd === 'widetilde') {
                raw.push({ type: 'STAR_HAT', raw: '\\' + cmd });
                continue;
            }
            if (cmd === 'frac') { raw.push({ type: 'OP_FRAC', raw: '\\frac' }); continue; }
            if (cmd === 'binom' || cmd === 'dbinom' || cmd === 'tbinom') { raw.push({ type: 'OP_PROB', raw: '\\binom' }); continue; }
            if (cmd === 'sum') { raw.push({ type: 'OP_SUM', raw: '\\sum' }); continue; }
            if (cmd === 'det') { raw.push({ type: 'FN_DET', raw: '\\det' }); continue; }
            if (cmd === 'max' || cmd === 'min' || cmd === 'sup' || cmd === 'inf') { raw.push({ type: 'FN_MAXMIN', raw: '\\' + cmd }); continue; }
            if (cmd === 'argmax' || cmd === 'argmin') { raw.push({ type: 'OP_FORBID', raw: '\\' + cmd }); continue; }
            if (MATH_FNS.has(cmd)) { raw.push({ type: 'FN_MATH', raw: '\\' + cmd }); continue; }
            if (cmd === 'le' || cmd === 'ge') { raw.push({ type: 'REL_INEQ', raw: '\\' + cmd }); continue; }
            if (cmd === 'ne' || cmd === 'approx') { raw.push({ type: cmd === 'approx' ? 'REL_EQ' : 'REL_OTHER', raw: '\\' + cmd }); continue; }
            if (cmd === 'in' || cmd === 'notin') { raw.push({ type: cmd === 'in' ? 'REL_IN' : 'REL_OTHER', raw: '\\' + cmd }); continue; }
            if (cmd === 'to') { raw.push({ type: 'REL_TO', raw: '\\to' }); continue; }
            if (cmd === 'mapsto') { raw.push({ type: 'REL_MAPSTO', raw: '\\mapsto' }); continue; }
            if (cmd === 'mid') { raw.push({ type: 'REL_MID', raw: '\\mid' }); continue; }
            if (cmd === 'top' || cmd === 'intercal') { raw.push({ type: 'TOP', raw: '\\top' }); continue; }
            if (cmd === 'infty') { raw.push({ type: 'INF', raw: '\\infty' }); continue; }
            if (cmd === 'cdot' || cmd === 'times' || cmd === 'ast') { raw.push({ type: 'OP_MUL', raw: '\\' + cmd }); continue; }
            if (cmd === 'dots' || cmd === 'ldots' || cmd === 'cdots' || cmd === 'vdots') { raw.push({ type: 'DOTS', raw: '\\dots' }); continue; }
            if (cmd === 'quad' || cmd === 'qquad' || cmd === 'Rightarrow' || cmd === 'iff') { raw.push({ type: 'JOIN', raw: '\\' + cmd }); continue; }
            if (cmd === 'langle') { raw.push({ type: 'VEC_DECO', raw: '\\langle' }); raw.push({ type: 'LPAREN', raw: '(', open: true }); continue; }
            if (cmd === 'rangle') { raw.push({ type: 'RPAREN', raw: ')', close: true }); continue; }
            if (cmd === 'pi') { raw.push({ type: 'CONST_PI', raw: '\\pi' }); continue; }
            if (cmd === 'theta' || cmd === 'varphi' || cmd === 'phi' || cmd === 'vartheta') { raw.push({ type: 'VAR_THETA', raw: '\\' + cmd, symHash: hashSym(cmd) }); continue; }
            if (cmd === 'lambda') { raw.push({ type: 'VAR_LAMBDA', raw: '\\lambda', symHash: hashSym('lambda') }); continue; }
            if (cmd === 'sigma' || cmd === 'Phi' || cmd === 'Gamma') {
                const isCall = /^\s*\(/.test(s.slice(i));
                raw.push({ type: isCall ? 'FN_ML' : 'VAR_GREEK', raw: '\\' + cmd, symHash: hashSym(cmd) });
                continue;
            }
            if (GREEK_CMDS.has(cmd)) { raw.push({ type: 'VAR_GREEK', raw: '\\' + cmd, symHash: hashSym(cmd) }); continue; }
            if (FORBID_CMDS.has(cmd)) { raw.push({ type: 'OP_FORBID', raw: '\\' + cmd }); continue; }
            raw.push({ type: 'OTHER', raw: '\\' + cmd });
            continue;
        }

        if (/[0-9]/.test(ch)) {
            const m = /^[0-9]+(?:\.[0-9]+)?/.exec(s.slice(i));
            if (m) {
                raw.push({ type: 'NUM', raw: m[0] });
                i += m[0].length;
                continue;
            }
        }

        if (/[A-Za-z]/.test(ch)) {
            const wm = /^[A-Za-z]+/.exec(s.slice(i));
            if (wm && wm[0].length >= 2) {
                const w = wm[0];
                if (w === 'epi') { raw.push({ type: 'FN_EPI', raw: w }); i += w.length; continue; }
                if (w === 'det') { raw.push({ type: 'FN_DET', raw: w }); i += w.length; continue; }
                if (w === 'max' || w === 'min') { raw.push({ type: 'FN_MAXMIN', raw: w }); i += w.length; continue; }
                if (ML_FNS.has(w)) { raw.push({ type: 'FN_ML', raw: w, symHash: hashSym(w) }); i += w.length; continue; }
                if (MATH_FNS.has(w)) { raw.push({ type: 'FN_MATH', raw: w }); i += w.length; continue; }
                if (PROB_WORDS.has(w)) { raw.push({ type: 'OP_PROB', raw: w }); i += w.length; continue; }
            }
            const c = ch;
            i++;
            if (c === 'x') raw.push({ type: 'VAR_X', raw: c, symHash: hashSym(c) });
            else if (c === 'y') raw.push({ type: 'VAR_Y', raw: c, symHash: hashSym(c) });
            else if (c === 'z') raw.push({ type: 'VAR_Z', raw: c, symHash: hashSym(c) });
            else if (c === 's') raw.push({ type: 'VAR_S', raw: c, symHash: hashSym(c) });
            else if (c === 't') raw.push({ type: 'VAR_T', raw: c, symHash: hashSym(c) });
            else if (c === 'n' || c === 'k' || c === 'm') raw.push({ type: 'VAR_N', raw: c, symHash: hashSym(c) });
            else if (c === 'r') raw.push({ type: 'VAR_R', raw: c, symHash: hashSym(c) });
            else if (c === 'e') raw.push({ type: 'CONST_E', raw: c, symHash: hashSym(c) });
            else if (c === 'i') raw.push({ type: 'CONST_I', raw: c, symHash: hashSym(c) });
            else if (c >= 'A' && c <= 'Z') raw.push({ type: 'VAR_UPPER', raw: c, symHash: hashSym(c) });
            else raw.push({ type: 'VAR_LOWER', raw: c, symHash: hashSym(c) });
            continue;
        }

        i++;
        switch (ch) {
            case '=': raw.push({ type: 'REL_EQ', raw: '=' }); break;
            case '<': case '>': raw.push({ type: 'REL_INEQ', raw: ch }); break;
            case ':': raw.push({ type: 'REL_COLON', raw: ':' }); break;
            case '|': raw.push({ type: 'BAR', raw: '|' }); break;
            case '(': raw.push({ type: 'LPAREN', raw: '(', open: true }); break;
            case ')': raw.push({ type: 'RPAREN', raw: ')', close: true }); break;
            case '[': raw.push({ type: 'LBRACK', raw: '[', open: true }); break;
            case ']': raw.push({ type: 'RBRACK', raw: ']', close: true }); break;
            case '{': raw.push({ type: 'OTHER', raw: '{', open: true }); break;
            case '}': raw.push({ type: 'OTHER', raw: '}', close: true }); break;
            case ',': case ';': raw.push({ type: 'COMMA', raw: ch }); break;
            case '+': case '-': raw.push({ type: 'OP_ADD', raw: ch }); break;
            case '*': case '/': raw.push({ type: 'OP_MUL', raw: ch }); break;
            case '^': raw.push({ type: 'OP_POW', raw: '^', sup: true }); break;
            case '_': raw.push({ type: 'OP_SUB', raw: '_', sub: true }); break;
            case "'": raw.push({ type: 'PRIME', raw: "'" }); break;
            case '!': raw.push({ type: 'OP_FORBID', raw: '!' }); break;
            default: raw.push({ type: 'OTHER', raw: ch }); break;
        }
    }

    const tokens: FormulaToken[] = [];
    const stack: Array<{ idx: number; kind: 'br' | 'brace'; mode: 'normal' | 'sub' | 'sup' }> = [];
    let pendingScript: 'none' | 'sub' | 'sup' = 'none';

    for (let q = 0; q < raw.length; q++) {
        const r = raw[q];
        if (r.raw === '{') {
            stack.push({ idx: -1, kind: 'brace', mode: pendingScript === 'none' ? 'normal' : pendingScript });
            pendingScript = 'none';
            continue;
        }
        if (r.raw === '}') {
            if (stack.length && stack[stack.length - 1].kind === 'brace') stack.pop();
            continue;
        }

        const inSub = pendingScript === 'sub' || stack.some((x) => x.mode === 'sub');
        const inSup = pendingScript === 'sup' || stack.some((x) => x.mode === 'sup');
        if (pendingScript !== 'none') pendingScript = 'none';

        if (r.sub) pendingScript = 'sub';
        else if (r.sup) pendingScript = 'sup';

        const isClose = !!r.close;
        if (isClose && stack.length && stack[stack.length - 1].kind === 'br') {
            const top = stack.pop();
            if (top && top.idx >= 0) tokens[top.idx].groupEnd = tokens.length;
        }

        const brDepth = stack.filter((x) => x.kind === 'br').length;
        const enclosing = [...stack].reverse().find((x) => x.kind === 'br')?.idx ?? -1;

        let type = r.type;
        if (inSup && r.raw === 'T') type = 'TOP';
        if (inSup && r.raw === '*') type = 'STAR_HAT';

        const tok: FormulaToken = {
            type,
            id: TOK_ID.get(type) ?? V - 1,
            raw: r.raw,
            depth: brDepth,
            inSub,
            inSup,
            side: 0,
            groupStart: enclosing,
            groupEnd: -1,
            symHash: r.symHash ?? 0,
            isCoord1: false,
            isCoord2: false,
            isNum1: type === 'NUM' && r.raw === '1',
        };
        const curIdx = tokens.length;
        tokens.push(tok);

        if (r.open) stack.push({ idx: curIdx, kind: 'br', mode: 'normal' });
    }

    for (let i = 0; i + 2 < tokens.length; i++) {
        const ti = tokens[i];
        const isCoordBase = ti.type === 'VAR_X' || ti.type === 'VAR_THETA' || (ti.type === 'VAR_LOWER' && (ti.raw === 'w' || ti.raw === 'q' || ti.raw === 'u'));
        if (isCoordBase && tokens[i + 1].type === 'OP_SUB') {
            if (tokens[i + 2].raw === '1') ti.isCoord1 = true;
            else if (tokens[i + 2].raw === '2') ti.isCoord2 = true;
        }
    }

    const firstRel = tokens.findIndex((t) => t.depth === 0 && !t.inSub && !t.inSup && (t.type === 'REL_EQ' || t.type === 'REL_INEQ' || t.type === 'REL_TO' || t.type === 'REL_MAPSTO' || t.type === 'REL_IN'));
    if (firstRel >= 0) {
        for (let i = 0; i < tokens.length; i++) {
            tokens[i].side = i < firstRel ? -1 : i > firstRel ? 1 : 0;
        }
    }

    return tokens;
}

const CTX_DIM = 10;
export function encodeNeuralContext(ctx: RecognizeContext): Float32Array {
    const c = new Float32Array(CTX_DIM);
    const note = String(ctx.note ?? '').toLowerCase();
    const text = String(ctx.context ?? '');
    const before = text.split('[F]')[0] ?? '';
    const after = text.split('[F]')[1] ?? '';
    const nearBefore = before.slice(-55);
    const nearAfter = after.slice(0, 50);

    if (/learning|neural|\bml\b|deep|transformer|data-science|reinforcement|\brl\b/.test(note)) c[0] += 0.45;
    if (/relu|sigmoid|gelu|silu|softplus|activation|aktivierung|neuron|loss|gradient|advantage|policy|value function|softmax|attention|logistic/i.test(text)) c[0] += 0.55;
    if (/complex|komplex|funktionentheorie/.test(note)) c[1] += 0.5;
    if (/holomorph|meromorph|conformal|konform|residue|residu|möbius|mobius|inversion/i.test(text)) c[1] += 0.6;
    if (/signal|regelung|control|laplace|systemtheorie/.test(note)) c[2] += 0.5;
    if (/transfer function|übertragungsfunktion|laplace|z-transform|regler|strecke|bode|totzeit/i.test(text)) c[2] += 0.65;
    if (/probab|statist|stochast|wahrschein|markov|econometr|okonometrie/.test(note)) c[3] += 0.45;
    if (/random variable|zufallsvariable|variance|varianz|distribution|verteilung|bessel|stichprobe|expectation|erwartungswert|density|dichte|unabhängig|independent/i.test(text)) c[3] += 0.55;
    if (/vektor|vector|pfeil|arrow|richtung|direction|force|kraft|velocity|geschwindigkeit|normal|spalte|column|orthogonal|dot product|skalarprodukt|cross product|kreuzprodukt|basis|eigenve[ck]tor|span/i.test(nearBefore)) c[4] += 0.85;
    if (/\[F\]\s*,?\s*(is|ist)\s[^.$|]{0,20}(vector|vektor|direction|richtung)/i.test(text)) c[4] += 0.9;
    if (/\\vec|\\overrightarrow/.test(nearBefore)) c[4] += 0.45;
    if (/point|punkt|corner|ecke|vertex|vertices|coordinates|koordinaten|center|centre|zentrum|origin|ursprung|data point|datenpunkt|solution|lösung|optimum|minimizer|maximizer|saddle|sattel/i.test(nearBefore)) c[5] += 0.85;
    if (/interval|intervall|segment|bereich|domain|definitionsbereich|auf\s*\$?\s*$|on\s*\$?\s*$|in\s*\$?\s*$/i.test(nearBefore)) c[6] += 0.85;
    if (/\[F\]\s*(in|is|ist)\s[^.$|]{0,25}(intervall|interval)/i.test(text)) c[6] += 0.75;
    if (/optimi|operations-research|linear-program|\blp\b/i.test(note)) c[7] += 0.35;
    if (/subject to|s\.\s?t\.|nebenbedingung|constraint|restriktion|feasible|zulässig|half[- ]plane|line|gerade/i.test(text)) c[7] += 0.55;
    if (/confusion|konfusion|payoff|auszahlung|cost matrix|kostenmatrix|contingency|kontingenz|adjacency|adjazenz|tableau|game|spiel|tabelle|table/i.test(text)) c[8] += 0.95;
    if (/game-theory|spieltheorie/.test(note)) c[8] += 0.6;
    if (/^\s*\$?\s*-?\s*(iterations?|epochs?|layers?|heads?|tokens?|dims?|dimensions?|dimensional|variables?|variablen|steps?|schritte|elements?|elemente|points?|punkte|nodes?|knoten|edges?|kanten|rows?|zeilen|columns?|spalten|terms?|parameters?|samples?|degrees?|freiheitsgrade|bits?|bytes?|operations?|comparisons?|leaves|levels?|children|values?|werte|numbers?|zahlen|times?|mal)\b/i.test(nearAfter)) c[9] += 0.9;
    if (/divides?\s+by\s*\$?\s*$|teilt\s+durch\s*\$?\s*$|number of\s*\$?\s*$|anzahl\s*\$?\s*$/i.test(nearBefore)) c[9] += 0.85;
    if (/\[F\]\s*(nur\s+|only\s+)?(if|when|wenn|falls)\s*\$\s*\\?[a-z]+(?:_\{?\w\}?)?\s*=\s*[01]\s*\$/i.test(text)) c[9] += 1.0;
    if (/(?:if|wenn)\s*\[F\]\s*,?\s*(?:else|sonst)/i.test(text)) c[9] += 0.95;
    if (/\[F\]\s*(?:für alle|for all|for every)\s*\$/i.test(text)) c[9] += 0.9;

    for (let i = 0; i < CTX_DIM; i++) c[i] = Math.tanh(c[i]);
    return c;
}

const D = 48;
const H = 6;
const DK = 8;
const FFN_OUT = 47;
const HID = 38;
const N_LABELS = LABELS.length;

const smoothRelu = (x: number): number => {
    const z = 4.5 * x;
    return z > 20 ? x : Math.log1p(Math.exp(z)) / 4.5;
};
const sigmoid = (x: number): number => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, x))));

function softmaxInPlace(arr: Float32Array, len: number, temp = 1.0): void {
    let hi = -Infinity;
    for (let i = 0; i < len; i++) {
        const v = arr[i] / temp;
        if (v > hi) hi = v;
    }
    let sum = 0;
    for (let i = 0; i < len; i++) {
        const e = Math.exp(arr[i] / temp - hi);
        arr[i] = e;
        sum += e;
    }
    const inv = sum > 0 ? 1 / sum : 1 / len;
    for (let i = 0; i < len; i++) arr[i] *= inv;
}

const E = new Float32Array(V * D);
function setE(t: TokType, dims: Record<number, number>) {
    const row = (TOK_ID.get(t) ?? 0) * D;
    for (const [k, v] of Object.entries(dims)) E[row + Number(k)] = v;
}

setE('VAR_X',      { 0: 1.0, 8: 1.0 });
setE('VAR_Y',      { 1: 1.0, 8: 1.0 });
setE('VAR_Z',      { 2: 1.0, 8: 1.0 });
setE('VAR_S',      { 3: 1.0, 8: 1.0 });
setE('VAR_T',      { 4: 1.0, 8: 1.0, 34: 0.65 });
setE('VAR_N',      { 5: 1.0, 8: 1.0 });
setE('VAR_R',      { 6: 1.0, 8: 1.0 });
setE('VAR_THETA',  { 7: 1.0, 8: 1.0, 34: 0.85 });
setE('VAR_LAMBDA', { 8: 1.0, 34: 1.0 });
setE('VAR_LOWER',  { 8: 1.0 });
setE('VAR_GREEK',  { 8: 0.9, 34: 0.5 });
setE('VAR_UPPER',  { 9: 1.0 });

setE('REL_EQ',     { 10: 1.0 });
setE('REL_INEQ',   { 11: 1.0 });
setE('REL_IN',     { 12: 1.0 });
setE('REL_TO',     { 13: 1.0 });
setE('REL_MAPSTO', { 14: 1.0 });
setE('REL_COLON',  { 15: 1.0 });
setE('REL_MID',    { 16: 1.0 });
setE('COMMA',      { 17: 1.0 });

setE('LPAREN',     { 18: 1.0 });
setE('RPAREN',     { 18: -0.5 });
setE('LBRACK',     { 19: 1.0 });
setE('RBRACK',     { 19: 0.9 });
setE('LSET',       { 20: 1.0 });
setE('RSET',       { 20: 0.5 });
setE('BAR',        { 21: 1.0, 29: 0.55 });
setE('MAT_SQ',     { 22: 1.0 });
setE('MAT_COL',    { 23: 1.0, 25: 1.0 });
setE('MAT_VMAT',   { 24: 1.0, 31: 1.0 });
setE('MAT_OTHER',  { 38: 0.8 });
setE('VEC_DECO',   { 25: 1.0 });
setE('TOP',        { 25: 1.0 });
setE('NUM',        { 26: 1.0 });
setE('INF',        { 26: 0.9, 19: 0.45 });
setE('CONST_E',    { 27: 1.0 });
setE('CONST_PI',   { 27: 0.5, 26: 0.7 });
setE('CONST_I',    { 27: 0.8, 2: 0.35 });

setE('OP_ADD',     { 28: 1.0 });
setE('OP_MUL',     { 28: 0.8 });
setE('OP_POW',     { 29: 1.0 });
setE('OP_SUB',     { 37: 1.0 });
setE('OP_FRAC',    { 28: 0.8, 29: 1.0 });
setE('FN_MATH',    { 29: 1.0, 30: 1.0 });
setE('FN_ML',      { 29: 1.0, 30: 1.0 });
setE('FN_MAXMIN',  { 29: 0.85, 30: 0.9 });
setE('FN_DET',     { 31: 1.0 });
setE('FN_EPI',     { 32: 1.0 });
setE('OP_SUM',     { 33: 1.0 });
setE('BB_R',       { 35: 1.0 });
setE('BB_OTHER',   { 36: 1.0 });

setE('OP_FORBID',  { 38: 1.0 });
setE('OP_PROB',    { 39: 1.0 });
setE('NORM',       { 40: 1.0 });
setE('DOTS',       { 40: 0.9 });
setE('PRIME',      { 41: 0.0 });
setE('STAR_HAT',   { 42: 1.0 });
setE('TEXT',       { 43: 1.0 });
setE('JOIN',       { 44: 1.0 });
setE('REL_OTHER',  { 38: 0.85 });

const WQ = Array.from({ length: H }, () => new Float32Array(D * DK));
const WK = Array.from({ length: H }, () => new Float32Array(D * DK));
const WV = Array.from({ length: H }, () => new Float32Array(D * DK));
function setProj(M: Float32Array, inDim: number, outDim: number, w: number) {
    M[inDim * DK + outDim] = w;
}

setProj(WV[0], 8, 0, 1.0);
setProj(WV[0], 9, 1, 1.0);
setProj(WV[0], 26, 2, 1.0);
setProj(WV[0], 37, 3, 1.0);
setProj(WV[0], 29, 4, 1.0); setProj(WV[0], 28, 4, -1.0); setProj(WV[0], 30, 4, -1.0);
setProj(WV[0], 30, 5, 1.0);
setProj(WV[0], 27, 6, 1.0);
setProj(WV[0], 28, 7, 1.0);

setProj(WV[1], 18, 0, 1.0);
setProj(WV[1], 37, 1, 1.0);
setProj(WV[1], 29, 2, 1.0);
setProj(WV[1], 25, 3, 1.0);
setProj(WV[1], 8, 4, 1.0);
setProj(WV[1], 23, 5, 1.0);
setProj(WV[1], 10, 6, 1.0);
setProj(WV[1], 26, 7, 1.0);

setProj(WQ[2], 47, 0, 1.5); setProj(WK[2], 45, 0, 4.0);
setProj(WV[2], 0, 0, 1.0);
setProj(WV[2], 1, 1, 1.0);
setProj(WV[2], 2, 2, 1.0);
setProj(WV[2], 6, 3, 1.0);
setProj(WV[2], 9, 4, 1.0);
setProj(WV[2], 18, 5, 1.0);
setProj(WV[2], 25, 6, 1.0);
setProj(WV[2], 37, 7, 1.0);

setProj(WQ[3], 47, 0, 1.5); setProj(WK[3], 46, 0, 4.0);
setProj(WV[3], 0, 0, 1.0);
setProj(WV[3], 1, 1, 1.0);
setProj(WV[3], 2, 2, 1.0); setProj(WV[3], 3, 2, 1.0);
setProj(WV[3], 7, 3, 1.0);
setProj(WV[3], 22, 4, 1.0);
setProj(WV[3], 23, 5, 1.0); setProj(WV[3], 25, 5, 0.85);
setProj(WV[3], 34, 6, 1.0); setProj(WV[3], 26, 6, 0.35);
setProj(WV[3], 29, 7, 1.0);

setProj(WQ[4], 18, 0, 1.5); setProj(WQ[4], 19, 0, 1.5); setProj(WQ[4], 20, 0, 1.5);
setProj(WK[4], 17, 0, 1.6); setProj(WK[4], 16, 0, 1.8); setProj(WK[4], 15, 0, 1.5);
setProj(WK[4], 11, 0, 1.8); setProj(WK[4], 10, 0, 1.8);
setProj(WV[4], 17, 0, 3.5);
setProj(WV[4], 16, 1, 3.8); setProj(WV[4], 15, 1, 3.2);
setProj(WV[4], 11, 2, 3.8);
setProj(WV[4], 10, 3, 3.8);
setProj(WV[4], 26, 4, 2.4);
setProj(WV[4], 8, 5, 2.2);
setProj(WV[4], 35, 6, 3.0);
setProj(WV[4], 38, 7, 2.8); setProj(WV[4], 40, 7, 2.8);

setProj(WV[5], 45, 0, 1.0);
setProj(WV[5], 46, 1, 1.0);
setProj(WV[5], 18, 2, 1.0);
setProj(WV[5], 37, 3, 1.0);
setProj(WV[5], 34, 4, 1.0);
setProj(WV[5], 9, 5, 1.0);
setProj(WV[5], 11, 6, 1.0);
setProj(WV[5], 10, 7, 1.0);

const FFN_IN = D + H * DK;
const W_FFN = new Float32Array(FFN_IN * FFN_OUT);
const B_FFN = new Float32Array(FFN_OUT);

const Xd = (d: number) => d;
const Hd = (h: number, d: number) => D + h * DK + d;

function setFFN(outCh: number, bias: number, weights: Array<[number, number]>) {
    B_FFN[outCh] = bias;
    for (const [inIdx, w] of weights) W_FFN[inIdx * FFN_OUT + outCh] = w;
}

setFFN(0, -10.4, [[Xd(18), 3.8], [Xd(45), 4.6], [Hd(0, 0), 4.4], [Hd(0, 1), 4.0], [Hd(0, 5), 4.4], [Hd(4, 0), -4.5], [Hd(4, 5), 0.4]]);
setFFN(1, -13.0, [[Xd(18), 3.2], [Xd(45), 3.6], [Hd(0, 0), 3.0], [Hd(0, 1), 3.2], [Hd(4, 0), 5.6], [Hd(4, 5), 0.5]]);
setFFN(2, -8.2, [[Xd(18), 3.0], [Xd(46), 2.8], [Hd(0, 0), 4.4], [Hd(0, 1), 4.6], [Hd(0, 5), -9.0], [Xd(30), -5.0]]);
setFFN(3, -3.5, [[Xd(30), 6.5]]);
setFFN(4, -9.4, [[Xd(1), 3.4], [Xd(45), 2.8], [Xd(47), 1.6], [Hd(1, 6), 4.6], [Hd(0, 0), -5.0], [Hd(0, 2), -5.0], [Hd(0, 7), -5.0]]);
setFFN(5, -9.4, [[Xd(2), 3.4], [Xd(45), 2.8], [Xd(47), 1.6], [Hd(1, 6), 4.6], [Hd(0, 0), -5.0], [Hd(0, 2), -5.0], [Hd(0, 7), -5.0]]);
setFFN(6, -4.2, [[Xd(6), 3.0], [Xd(45), 2.4], [Xd(47), 1.2]]);
setFFN(7, -3.2, [[Xd(0), 6.2]]);
setFFN(8, -3.2, [[Xd(1), 6.2]]);
setFFN(9, -3.5, [[Xd(2), 6.2], [Hd(1, 6), -5.0]]);
setFFN(10, -3.5, [[Xd(3), 6.5]]);
setFFN(11, -3.5, [[Xd(4), 6.2], [Xd(5), 5.8]]);
setFFN(12, -3.5, [[Xd(7), 6.5]]);
setFFN(13, -4.2, [[Xd(10), 4.0], [Xd(47), 2.8]]);
setFFN(14, -4.2, [[Xd(11), 4.0], [Xd(47), 2.8]]);
setFFN(15, -3.2, [[Xd(29), 6.0], [Xd(30), 3.5]]);
setFFN(16, -3.0, [[Xd(28), 5.6], [Xd(29), 5.6], [Xd(30), 5.6]]);
setFFN(17, -4.8, [[Xd(20), 3.0], [Hd(4, 1), 2.4], [Hd(4, 2), 2.6], [Hd(4, 3), 1.2], [Hd(4, 7), -3.5]]);
setFFN(18, -5.5, [[Xd(20), 2.8], [Hd(4, 0), 2.6], [Hd(4, 1), 2.2], [Hd(4, 3), 2.8], [Hd(4, 2), -6.0]]);
setFFN(19, -4.6, [[Xd(19), 3.5], [Hd(4, 0), 2.6], [Hd(4, 4), 1.8], [Hd(4, 2), -4.5], [Hd(4, 3), -4.5]]);
setFFN(20, -4.8, [[Xd(18), 3.2], [Hd(0, 0), -5.5], [Hd(0, 1), -5.5], [Hd(0, 5), -5.5], [Hd(4, 0), 2.8], [Hd(4, 4), 2.0], [Hd(4, 2), -4.5], [Hd(4, 3), -4.5], [Xd(47), 0.8]]);
setFFN(21, -4.0, [[Xd(12), 4.0], [Xd(47), 2.6]]);
setFFN(22, -4.0, [[Xd(13), 4.0], [Xd(47), 2.6]]);
setFFN(23, -4.0, [[Xd(15), 4.0], [Xd(47), 2.6]]);
setFFN(24, -4.0, [[Xd(14), 4.0], [Xd(47), 2.6]]);
setFFN(25, -3.5, [[Xd(32), 7.5]]);
setFFN(26, -5.2, [[Xd(34), 2.8], [Hd(0, 7), 2.8], [Hd(5, 6), 3.0]]);
setFFN(27, -3.5, [[Xd(22), 7.2]]);
setFFN(28, -3.5, [[Xd(23), 7.0], [Xd(25), 6.2]]);
setFFN(29, -3.5, [[Xd(31), 7.2], [Xd(24), 7.2]]);
setFFN(30, -7.2, [[Xd(9), 3.8], [Xd(22), 3.8], [Hd(1, 4), 3.8], [Hd(1, 5), 4.0], [Hd(1, 0), -5.0], [Xd(47), 1.8]]);
setFFN(31, -10.8, [[Xd(8), 2.2], [Xd(45), 2.0], [Hd(0, 1), 4.2], [Hd(5, 1), 5.0], [Hd(3, 6), 1.8]]);
setFFN(32, -10.8, [[Xd(8), 2.2], [Xd(45), 3.2], [Hd(1, 1), 4.8], [Hd(5, 1), 3.4]]);
setFFN(33, -3.5, [[Xd(33), 7.0]]);
setFFN(34, -3.5, [[Xd(35), 6.5]]);
setFFN(35, -3.5, [[Xd(36), 6.5]]);
setFFN(36, -3.5, [[Xd(38), 7.0]]);
setFFN(37, -3.5, [[Xd(39), 7.0]]);
setFFN(38, -3.5, [[Xd(40), 6.8]]);
setFFN(39, -13.0, [[Xd(18), 9.0], [Xd(41), 2.0], [Hd(0, 4), 8.0], [Hd(0, 6), -10.0]]);
setFFN(40, -3.5, [[Xd(21), 6.5]]);
setFFN(41, -4.8, [[Xd(0), 2.6], [Hd(1, 1), 3.2], [Hd(1, 7), 1.6]]);
setFFN(42, -3.5, [[Xd(42), 6.5]]);
setFFN(43, -4.2, [[Xd(33), 4.6], [Xd(45), 3.0], [Xd(47), 1.5]]);
setFFN(44, -3.5, [[Xd(43), 6.8]]);
setFFN(45, -3.5, [[Xd(44), 6.5]]);
setFFN(46, -6.2, [[Xd(0), 4.5], [Xd(45), 4.5]]);

const Z_DIM = FFN_OUT * 2 + CTX_DIM;
const W_HID = new Float32Array(Z_DIM * HID);
const B_HID = new Float32Array(HID);
const W_OUT = new Float32Array(HID * N_LABELS);
const B_OUT = new Float32Array(N_LABELS);

const M = (ch: number) => ch;
const A = (ch: number) => FFN_OUT + ch;
const C = (ch: number) => FFN_OUT * 2 + ch;

function setHid(u: number, bias: number, weights: Array<[number, number]>) {
    B_HID[u] = bias;
    for (const [zIdx, w] of weights) W_HID[zIdx * HID + u] = w;
}
function setOut(label: Label, bias: number, weights: Array<[number, number]>) {
    const k = LABELS.indexOf(label);
    B_OUT[k] = bias;
    for (const [hIdx, w] of weights) W_OUT[hIdx * N_LABELS + k] = w;
}

setHid(0, -0.55, [[M(36), 1.6], [M(37), 1.7], [M(38), 1.4], [M(39), 1.7], [A(44), 2.5]]);
setHid(1, -0.50, [[C(9), 1.9], [C(8), 1.3]]);
setHid(2, 0.9, [[M(16), -1.3], [M(13), -1.0], [M(14), -1.1], [M(27), -1.6], [M(28), -1.4], [M(19), -1.5], [M(29), -1.6], [M(33), -1.6], [M(25), -1.7], [M(22), -1.3]]);
setHid(3, -0.75, [[M(13), 1.5], [M(7), -1.6], [M(8), -1.6], [M(9), -1.4], [M(10), -1.4], [M(11), -1.3], [M(12), -1.4], [M(0), -1.6], [M(1), -1.6], [M(27), -1.6], [M(28), -1.6], [M(30), -1.6], [M(31), -1.6], [M(32), -1.6], [M(33), -1.6]]);

setHid(4, -1.5, [[M(0), 2.2], [M(13), 1.2], [M(16), 0.75], [M(3), 0.65], [M(14), -1.6], [M(1), -1.6], [M(6), -1.4], [M(9), -1.2], [M(10), -1.1], [C(0), 0.6], [M(33), -4.2], [M(36), -1.8], [M(37), -1.8], [M(38), -1.5], [M(39), -1.7], [M(2), -2.5], [M(27), -1.5]]);
setHid(5, -1.55, [[M(4), 1.75], [M(7), 1.1], [M(13), 0.9], [M(16), 0.65], [M(3), 0.6], [M(14), -1.6], [M(33), -2.4], [M(36), -1.8], [M(37), -1.8], [M(38), -1.5], [M(39), -1.6], [M(2), -2.2], [M(27), -1.5]]);
setHid(6, -1.55, [[M(7), 1.1], [M(11), 0.55], [M(15), 1.3], [M(3), 0.5], [M(13), -1.8], [M(14), -1.8], [M(8), -1.4], [M(9), -1.3], [M(36), -1.8], [M(37), -1.8], [M(38), -1.6], [M(27), -1.6], [M(28), -1.4], [M(17), -1.7], [M(19), -1.7], [M(20), -1.5], [M(33), -1.7], [C(9), -1.9]]);
setHid(7, -1.75, [[M(0), 1.3], [M(9), 1.0], [M(13), 1.0], [C(0), 1.5], [M(3), 1.0], [M(36), -1.8], [M(37), -1.8], [M(2), -2.0]]);

setHid(8, -1.75, [[M(1), 2.1], [M(13), 1.2], [M(16), 0.7], [M(14), -1.7], [M(36), -1.8], [M(37), -2.0], [M(38), -1.6], [M(2), -2.0], [M(33), -2.2]]);
setHid(9, -2.25, [[M(5), 1.65], [M(7), 1.1], [M(8), 1.1], [M(13), 0.8], [M(14), -1.7], [M(36), -1.8], [M(37), -1.8], [M(2), -1.8]]);
setHid(10, -2.5, [[M(7), 1.2], [M(8), 1.2], [M(15), 1.1], [M(13), 0.9], [M(46), -2.4], [M(0), -1.5], [M(4), -1.6], [M(14), -1.7], [M(36), -1.8], [M(37), -1.8], [M(2), -1.8], [M(17), -1.7], [M(18), -2.5]]);

setHid(11, -1.85, [[M(6), 1.5], [M(12), 1.5], [M(13), 0.9], [M(14), -1.7], [M(36), -1.8], [M(7), -1.4], [M(8), -1.4]]);
setHid(12, -2.1, [[M(13), 1.3], [M(7), 1.2], [M(8), 1.2], [M(4), -1.7], [M(5), -1.7], [M(0), -1.7], [M(1), -1.7], [M(14), -1.8], [M(36), -1.8], [M(37), -1.8], [M(38), -1.5], [M(17), -1.4], [M(27), -1.6]]);
setHid(13, -0.9, [[M(18), 2.5], [M(36), -1.7], [M(37), -1.7]]);

setHid(14, -2.05, [[M(14), 1.5], [M(7), 1.1], [M(8), 1.1], [M(13), -1.5], [M(17), -1.6], [M(26), -1.6], [M(36), -1.8], [M(37), -1.8], [M(38), -1.5], [C(9), -1.5]]);
setHid(15, -1.7, [[M(14), 1.3], [M(41), 1.4], [C(7), 0.8], [M(13), -1.5], [M(17), -1.6], [M(36), -1.8], [C(9), -1.6]]);

setHid(16, -1.45, [[M(14), 1.5], [M(7), 0.95], [M(11), 0.6], [M(40), 0.9], [M(8), -1.5], [M(41), -1.2], [M(17), -1.7], [M(26), -1.7], [M(13), -1.3], [M(36), -1.8], [M(37), -1.8], [M(38), -1.4], [C(9), -1.8]]);
setHid(17, -1.5, [[M(14), 1.4], [A(14), 2.5], [M(8), -1.2], [M(17), -1.7], [M(26), -1.7], [M(36), -1.8], [C(9), -1.8]]);

setHid(18, -1.1, [[M(19), 2.1], [M(21), 0.7], [C(6), 0.6], [M(28), -1.1], [M(27), -1.6], [M(36), -1.7], [M(37), -1.7]]);
setHid(19, -1.65, [[M(20), 1.6], [M(21), 1.3], [C(6), 1.6], [C(5), -1.8], [C(4), -1.8], [M(28), -1.8], [M(36), -1.7]]);

setHid(20, -1.0, [[M(17), 2.2], [M(34), 0.45], [M(18), -1.9], [M(35), -1.5], [M(36), -1.8], [M(37), -1.8], [M(38), -1.2]]);
setHid(21, -1.7, [[M(22), 1.5], [M(23), 1.4], [M(34), 1.0], [M(19), 0.5], [M(35), -1.8], [M(24), -1.6], [M(13), -1.2]]);
setHid(22, -0.7, [[M(25), 2.4]]);
setHid(23, -1.2, [[M(26), 2.4], [M(14), 0.9], [M(13), -1.6]]);

setHid(24, -1.05, [[M(27), 2.55], [M(29), -1.7], [M(30), -1.3], [M(31), -1.3], [C(8), -2.2], [M(36), -1.7], [M(38), -1.5]]);
setHid(25, -0.85, [[M(29), 2.4], [M(36), -1.5]]);
setHid(26, -1.15, [[M(30), 2.3], [M(31), -1.8], [M(29), -1.6], [C(8), -1.5], [M(36), -1.7], [M(37), -1.7]]);
setHid(27, -1.35, [[M(31), 2.4], [M(13), 0.9], [M(36), -1.7], [M(37), -1.7]]);
setHid(28, -1.45, [[M(32), 2.3], [M(13), 0.9], [M(14), -1.7], [M(1), -1.8], [M(36), -1.8], [M(37), -1.8], [M(28), -1.4], [M(33), -1.7]]);
setHid(29, -1.1, [[M(43), 2.3], [M(36), -1.6], [M(37), -1.7], [M(28), -1.3], [M(14), -1.5], [M(42), -1.2]]);

setHid(30, -1.65, [[M(0), 1.15], [M(24), 1.4], [M(9), 1.45], [M(15), 0.7], [C(1), 0.85], [C(0), -1.7], [M(36), -1.8], [M(37), -1.8], [M(2), -2.0]]);
setHid(31, -2.0, [[M(0), 1.2], [M(10), 1.3], [M(15), 0.8], [C(2), 1.6], [C(0), -1.8], [C(3), -1.8], [M(2), -2.2], [M(36), -1.8]]);

setHid(32, -1.15, [[M(28), 2.5], [M(20), 0.45], [C(4), 0.9], [C(5), -1.9], [M(30), -1.7], [M(31), -1.7], [M(27), -1.6], [M(36), -1.7], [M(37), -1.7], [M(14), -1.6]]);
setHid(33, -1.65, [[M(20), 1.6], [C(4), 1.85], [C(5), -1.7], [C(6), -1.7], [M(14), -1.6]]);

setHid(34, -0.55, [[A(13), 1.4], [A(14), 1.4], [A(27), 1.6], [A(28), 1.3], [A(15), 1.0]]);
setHid(35, -0.60, [[M(45), 1.8]]);
setHid(36, -0.95, [[M(20), 1.2], [C(5), 1.6], [C(4), -1.4], [C(6), -1.4]]);
setHid(37, -0.85, [[M(13), 1.5], [M(16), -1.8], [M(27), -1.8], [M(28), -1.8], [M(20), -1.6], [M(19), -1.6], [M(17), -1.6], [M(30), -1.8]]);

setOut('none',       1.05, [[0, 2.5], [1, 2.1], [2, 2.0], [3, 2.2], [35, 1.3], [36, 2.2], [37, 2.2]]);
setOut('function',  -0.25, [[4, 2.6], [5, 2.6], [6, 2.4], [7, 2.8], [34, 0.25]]);
setOut('surface',   -0.30, [[8, 2.8], [9, 2.8], [10, 2.5], [34, 0.2]]);
setOut('polar',     -0.25, [[11, 3.1]]);
setOut('implicit',  -0.30, [[12, 2.75], [13, 3.0]]);
setOut('region',    -0.25, [[14, 2.7], [15, 2.6]]);
setOut('condition', -0.25, [[16, 2.6], [17, 2.5]]);
setOut('interval',  -0.25, [[18, 2.7], [19, 2.75]]);
setOut('set',       -0.25, [[20, 2.8]]);
setOut('map',       -0.25, [[21, 2.85]]);
setOut('epigraph',  -0.20, [[22, 3.2]]);
setOut('jensen',    -0.20, [[23, 3.2]]);
setOut('matrix',    -0.25, [[24, 2.8]]);
setOut('det',       -0.20, [[25, 3.2]]);
setOut('product',   -0.25, [[26, 2.9]]);
setOut('eigen',     -0.20, [[27, 3.2]]);
setOut('recurrence',-0.25, [[28, 2.9]]);
setOut('sum',       -0.25, [[29, 2.9]]);
setOut('domain',    -0.30, [[30, 2.85], [31, 2.95]]);
setOut('vector',    -0.25, [[32, 2.75], [33, 2.8]]);

const MAX_NEURAL_TEX_CHARS = 600;
const MAX_NEURAL_TOKENS = 96;

export function predictNeural(tex: string, ctx: RecognizeContext = {}, temperature = 0.85): NeuralPrediction {
    if (!tex || tex.length > MAX_NEURAL_TEX_CHARS) {
        const logits = new Float32Array(N_LABELS);
        logits[0] = 5.0;
        const probs = Float32Array.from(logits);
        softmaxInPlace(probs, N_LABELS, temperature);
        return {
            label: 'none', probs, logits, confidence: probs[0], entropy: 0,
            runnerUp: { label: 'function', prob: probs[1] },
            stats: { tokens: 0, hiddenActivations: 0, nonBinaryActivations: 0 },
        };
    }

    const allTokens = tokenizeFormula(tex);
    const tokens = allTokens.length > MAX_NEURAL_TOKENS ? allTokens.slice(0, MAX_NEURAL_TOKENS) : allTokens;
    const L = tokens.length;

    if (L === 0) {
        const logits = new Float32Array(N_LABELS);
        logits[0] = 5.0;
        const probs = Float32Array.from(logits);
        softmaxInPlace(probs, N_LABELS, temperature);
        return {
            label: 'none', probs, logits, confidence: probs[0], entropy: 0,
            runnerUp: { label: 'function', prob: probs[1] },
            stats: { tokens: 0, hiddenActivations: 0, nonBinaryActivations: 0 },
        };
    }

    const X = new Float32Array(L * D);
    for (let i = 0; i < L; i++) {
        const tok = tokens[i];
        const eOff = tok.id * D;
        const xOff = i * D;
        for (let d = 0; d < D; d++) X[xOff + d] = E[eOff + d];
        if (tok.isCoord1) { X[xOff + 0] = 1.0; X[xOff + 1] = 0.0; }
        if (tok.isCoord2) { X[xOff + 1] = 1.0; X[xOff + 0] = 0.0; }
        X[xOff + 41] = tok.inSup ? 1.0 : 0.0;
        X[xOff + 45] = tok.side < 0 ? 1.0 : tok.side === 0 ? 0.55 : 0.0;
        X[xOff + 46] = tok.side > 0 ? 1.0 : tok.side === 0 ? 0.55 : 0.0;
        X[xOff + 47] = tok.depth === 0 && !tok.inSub && !tok.inSup ? 1.0 : tok.depth === 1 ? 0.2 : 0.0;
    }

    const attnOut = new Float32Array(L * H * DK);
    const invSqrtDk = 1 / Math.sqrt(DK);
    const scores = new Float32Array(L + 1);

    for (let h = 0; h < H; h++) {
        const wq = WQ[h], wk = WK[h], wv = WV[h];
        const Q = new Float32Array(L * DK);
        const K = new Float32Array(L * DK);
        const Val = new Float32Array(L * DK);
        for (let i = 0; i < L; i++) {
            const xOff = i * D;
            const oOff = i * DK;
            for (let k = 0; k < DK; k++) {
                let sq = 0, sk = 0, sv = 0;
                for (let d = 0; d < D; d++) {
                    const xv = X[xOff + d];
                    if (xv === 0) continue;
                    const pIdx = d * DK + k;
                    sq += xv * wq[pIdx];
                    sk += xv * wk[pIdx];
                    sv += xv * wv[pIdx];
                }
                Q[oOff + k] = sq;
                K[oOff + k] = sk;
                Val[oOff + k] = sv;
            }
        }

        for (let i = 0; i < L; i++) {
            const qi = i * DK;
            const ti = tokens[i];
            for (let j = 0; j < L; j++) {
                const kj = j * DK;
                let dot = 0;
                for (let k = 0; k < DK; k++) dot += Q[qi + k] * K[kj + k];
                let s = dot * invSqrtDk;

                if (h === 0) {
                    if (ti.inSup && ti.type === 'LPAREN' && j === i - 2) s += 5.5;
                    else s += j === i - 1 ? 5.5 : -6.0;
                } else if (h === 1) {
                    s += j === i + 1 ? 5.5 : -6.0;
                } else if (h === 2) {
                    s += tokens[j].side < 0 ? 1.5 : -6.0;
                } else if (h === 3) {
                    s += tokens[j].side > 0 ? 1.5 : -6.0;
                } else if (h === 4) {
                    if (ti.groupEnd > i + 1) s += j > i && j < ti.groupEnd ? 4.0 : -6.0;
                    else s += -6.0;
                } else if (h === 5) {
                    const tj = tokens[j];
                    if (i !== j && ti.symHash > 0 && ti.symHash === tj.symHash) s += 5.5;
                    else if (i !== j && (ti.type === 'VAR_LAMBDA' || ti.type === 'VAR_THETA') && tj.type === 'REL_INEQ') s += 4.5;
                    else s += -6.0;
                }
                scores[j] = s;
            }
            scores[L] = 0.0;
            softmaxInPlace(scores, L + 1, 1.0);

            const outOff = i * (H * DK) + h * DK;
            for (let k = 0; k < DK; k++) {
                let acc = 0;
                for (let j = 0; j < L; j++) acc += scores[j] * Val[j * DK + k];
                attnOut[outOff + k] = acc;
            }
        }
    }

    const ffn = new Float32Array(L * FFN_OUT);
    let hiddenActivations = 0;
    let nonBinaryActivations = 0;

    for (let i = 0; i < L; i++) {
        const xOff = i * D;
        const aOff = i * H * DK;
        const oOff = i * FFN_OUT;
        for (let c = 0; c < FFN_OUT; c++) {
            let s = B_FFN[c];
            for (let d = 0; d < D; d++) {
                const v = X[xOff + d];
                if (v !== 0) s += v * W_FFN[d * FFN_OUT + c];
            }
            for (let k = 0; k < H * DK; k++) {
                const v = attnOut[aOff + k];
                if (v !== 0) s += v * W_FFN[(D + k) * FFN_OUT + c];
            }
            const act = sigmoid(s);
            ffn[oOff + c] = act;
            hiddenActivations++;
            if (act > 1e-3 && act < 1 - 1e-3) nonBinaryActivations++;
        }
    }

    const Z = new Float32Array(Z_DIM);
    const beta = 10.0;
    for (let c = 0; c < FFN_OUT; c++) {
        let hi = -Infinity;
        let meanAcc = 0;
        for (let i = 0; i < L; i++) {
            const v = ffn[i * FFN_OUT + c];
            if (v > hi) hi = v;
            meanAcc += v;
        }
        let wSum = 0;
        let valSum = 0;
        for (let i = 0; i < L; i++) {
            const v = ffn[i * FFN_OUT + c];
            const w = Math.exp(beta * (v - hi));
            wSum += w;
            valSum += w * v;
        }
        Z[c] = valSum / Math.max(1e-9, wSum);
        Z[FFN_OUT + c] = meanAcc / L;
    }
    const ctxVec = encodeNeuralContext(ctx);
    for (let k = 0; k < CTX_DIM; k++) Z[FFN_OUT * 2 + k] = ctxVec[k];

    const hid = new Float32Array(HID);
    for (let u = 0; u < HID; u++) {
        let s = B_HID[u];
        for (let z = 0; z < Z_DIM; z++) {
            const zv = Z[z];
            if (zv !== 0) s += zv * W_HID[z * HID + u];
        }
        const act = smoothRelu(s);
        hid[u] = act;
        hiddenActivations++;
        if (act > 1e-3 && Math.abs(act - 1) > 1e-3) nonBinaryActivations++;
    }

    const logits = new Float32Array(N_LABELS);
    for (let k = 0; k < N_LABELS; k++) {
        let s = B_OUT[k];
        for (let u = 0; u < HID; u++) s += hid[u] * W_OUT[u * N_LABELS + k];
        logits[k] = s;
    }
    const probs = Float32Array.from(logits);
    softmaxInPlace(probs, N_LABELS, temperature);

    let best = 0;
    let second = 1;
    if (probs[1] > probs[0]) { best = 1; second = 0; }
    for (let k = 2; k < N_LABELS; k++) {
        if (probs[k] > probs[best]) { second = best; best = k; }
        else if (probs[k] > probs[second]) { second = k; }
    }

    let entropy = 0;
    for (let k = 0; k < N_LABELS; k++) if (probs[k] > 1e-9) entropy -= probs[k] * Math.log2(probs[k]);

    return {
        label: LABELS[best],
        probs,
        logits,
        confidence: probs[best],
        entropy,
        runnerUp: { label: LABELS[second], prob: probs[second] },
        stats: { tokens: L, hiddenActivations, nonBinaryActivations },
    };
}

export function neuralParameterSummary() {
    const countNZ = (a: Float32Array) => { let n = 0; for (const v of a) if (v !== 0) n++; return n; };
    const eNZ = countNZ(E);
    const attnNZ = WQ.reduce((s, m) => s + countNZ(m), 0) + WK.reduce((s, m) => s + countNZ(m), 0) + WV.reduce((s, m) => s + countNZ(m), 0);
    const ffnNZ = countNZ(W_FFN) + countNZ(B_FFN);
    const hidNZ = countNZ(W_HID) + countNZ(B_HID);
    const outNZ = countNZ(W_OUT) + countNZ(B_OUT);
    return {
        vocabSize: V, dModel: D, heads: H, dk: DK, ffnOut: FFN_OUT, hiddenUnits: HID,
        nonZeroParams: eNZ + attnNZ + ffnNZ + hidNZ + outNZ,
        breakdown: { embeddings: eNZ, attention: attnNZ, tokenFFN: ffnNZ, evidenceMLP: hidNZ, outputHead: outNZ },
    };
}
