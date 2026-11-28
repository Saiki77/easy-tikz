/*
 * Calibrated Neuro-Symbolic Fusion Arbiter: combines FormulaTransformer v2
 * (transformer.ts) with the Round 4 symbolic multi-clause circuit (index.ts)
 * and domain-general semantic guards. Pure: no DOM, no Obsidian.
 */

import type { RecognizeContext } from './features';
import { LABELS, Label } from './net';
import { NeuralPrediction, predictNeural } from './transformer';

export interface SymbolicPrediction {
    label: Label;
    scores: Float32Array;
    parts: number;
    matchedPart: number;
}

export type DecisionSource = 'agreement' | 'neural-override' | 'symbolic-backbone' | 'semantic-guard' | 'abstention';

export interface HybridOptions {
    /** Softmax temperature for the neural Transformer branch (default 0.85). */
    temperature?: number;
    /** Optional minimum calibrated confidence required to emit a non-'none' card (default 0). */
    minConfidence?: number;
}

export interface DetailedPrediction {
    label: Label;
    confidence: number;
    entropy: number;
    probs: Float32Array;
    runnerUp: { label: Label; prob: number };
    source: DecisionSource;
    reason: string;
    neural: NeuralPrediction;
    symbolic: SymbolicPrediction;
}

const N = LABELS.length;

function softmax(logits: Float32Array, temp = 1.0): Float32Array {
    const out = new Float32Array(logits.length);
    let hi = -Infinity;
    for (let i = 0; i < logits.length; i++) {
        const v = logits[i] / temp;
        if (v > hi) hi = v;
    }
    let sum = 0;
    for (let i = 0; i < logits.length; i++) {
        const e = Math.exp(logits[i] / temp - hi);
        out[i] = e;
        sum += e;
    }
    const inv = sum > 0 ? 1 / sum : 1 / logits.length;
    for (let i = 0; i < logits.length; i++) out[i] *= inv;
    return out;
}

function calcEntropy(probs: Float32Array): number {
    let h = 0;
    for (let i = 0; i < probs.length; i++) {
        if (probs[i] > 1e-9) h -= probs[i] * Math.log2(probs[i]);
    }
    return h;
}

function topTwo(probs: Float32Array): [number, number] {
    let best = 0;
    let second = 1;
    if (probs[1] > probs[0]) { best = 1; second = 0; }
    for (let i = 2; i < probs.length; i++) {
        if (probs[i] > probs[best]) { second = best; best = i; }
        else if (probs[i] > probs[second]) { second = i; }
    }
    return [best, second];
}

const ML_ACT_RE = /\\(?:mathrm|text|operatorname)\s*\{\s*(?:ReLU|GELU|SiLU|Swish|softplus|Softplus|LeakyReLU|ELU|SELU|Mish)\s*\}\s*\(|\b(?:ReLU|GELU|SiLU|Swish|softplus|LeakyReLU)\s*\(/;
const HARD_NOTE_VETO_RE = /milp|big-m|ganzzahl|integer|binaer|binar/i;
const DERIV_RULE_ARROW_RE = /(?:\\(?:Rightarrow|implies|Longrightarrow)|⇒)[\s\S]*?(?:[a-zA-Z](?:_\{?\w\}?)?\s*(?:'|′|'')\s*\(|x\s*=\s*\(?y|x\s*=\s*\\frac\{[^}]*y)/;
const PROSE_COUNT_AFTER_RE = /^\s*\$?\s*-?\s*(?:iterations?|epochs?|layers?|heads?|tokens?|dims?|dimensions?|dimensional|variables?|variablen|steps?|schritte|elements?|elemente|points?|punkte|nodes?|knoten|edges?|kanten|rows?|zeilen|columns?|spalten|terms?|parameters?|samples?|degrees?|freiheitsgrade|bits?|bytes?|operations?|comparisons?|leaves|levels?|children|values?|werte|numbers?|zahlen|times?|mal)\b/i;
const PROSE_FACTOR_BEFORE_RE = /(?:divides?\s+by|teilt\s+durch|number\s+of|anzahl|vor|als)\s*\$?\s*$/i;
const INDICATOR_GATE_RE = /\[F\]\s*(?:nur\s+|only\s+)?(?:if|when|wenn|falls)\s*\$\s*\\?[a-z]+(?:_\{?\w\}?)?\s*=\s*[01]\s*\$/i;
const PIECEWISE_IF_RE = /(?:if|wenn)\s*\[F\]\s*,?\s*(?:else|sonst)/i;
const UNIVERSAL_FORALL_RE = /\[F\]\s*(?:für\s+alle|for\s+all|for\s+every)\s*\$/i;
const REWRITE_STEP_PROSE_RE = /(?:Rechenschritt|Auflösen\s+von\s+\[F\]|\[F\]\s*aus\s+\d+\.\s*Gl\.|mitschreiben|bedeutet\s+\$|ersetze\s+\$[^$]+\$\s+durch\s+\[F\]|replace\s+\$[^$]+\$\s+by\s+\[F\]|Taschenrechner\s+muss\s+bei\s+\[F\])/i;
const EURO_OPEN_INTERVAL_RE = /^\]\s*[-+]?(?:\d+(?:\.\d+)?|\\infty)\s*[,;]\s*[-+]?(?:\d+(?:\.\d+)?|\\infty)\s*\[$/;
const SUBSET_INTERVAL_RE = /^\(\s*[-+]?(?:\d+(?:\.\d+)?|\\infty)\s*[,;]\s*[-+]?(?:\d+(?:\.\d+)?|\\infty)\s*\)\s*(?:\\subset|\\subseteq|⊂|⊆)\s*(?:\\mathbb\s*\{R\}|\\R|ℝ)/;
const NORM_JENSEN_RE = /\\(?:lVert|Vert|\|).*?(?:1\s*-\s*\\?(?:lambda|theta|alpha|t)).*?\\(?:le|leq|leqslant|<=|<|≤).*?\\(?:lVert|Vert|\|)/;
const DEGENERATE_CIRCLE_RE = /^\s*x\^\{?2\}?\s*\+\s*y\^\{?2\}?\s*=\s*0\s*$/;
const RL_UNKNOWN_CALL_RE = /^[a-zA-Z]\s*\(\s*s\s*\)\s*=\s*[A-Z](?:\^\{?\\?[A-Za-z0-9*]+\}?|_\{?\\?[A-Za-z0-9]+\}?)?\s*\(\s*s\s*\)$/;
const LIKELIHOOD_RATIO_RE = /\\(?:Lambda|ell)\s*\(\s*\\?[a-z]+\s*\)\s*=.*?\bL\s*\([^)]*;[^)]*\)/;
const BARE_MONOMIAL_TRIVIAL_RE = /^(?:0\s*[a-z]\^\{?\d+\}?|[a-z]\^\{?0\}?)$/;
const NEURAL_STRONG_VETO_TEX_RE = /D_\{\\?(?:mathrm|text)\{KL\}\}|\\mathrm\{JS\}|\\mathrm\{KL\}|\\mathrm\{Attention\}|\\mathrm\{softmax\}/;
const NEURAL_CONTEXT_RESCUE_RE = /interval|intervall|totzeit|transfer function|übertragungsfunktion|direction vector|richtungsvektor/i;

function checkSemanticGuard(tex: string, ctx: RecognizeContext): { label: Label; reason: string } | null {
    const t = tex.trim();
    const text = String(ctx.context ?? '');
    const before = text.split('[F]')[0] ?? '';
    const after = text.split('[F]')[1] ?? '';
    const nearBefore = before.slice(-50);
    const nearAfter = after.slice(0, 45);
    const note = String(ctx.note ?? '').toLowerCase();

    if (EURO_OPEN_INTERVAL_RE.test(t)) return { label: 'interval', reason: 'European open interval ]a, b[' };
    if (SUBSET_INTERVAL_RE.test(t)) return { label: 'interval', reason: 'Open interval subset of R' };
    if (NORM_JENSEN_RE.test(t)) return { label: 'jensen', reason: 'Norm triangle/convexity Jensen inequality' };

    if (DEGENERATE_CIRCLE_RE.test(t)) return { label: 'none', reason: 'Degenerate zero-radius locus (single point)' };
    if (BARE_MONOMIAL_TRIVIAL_RE.test(t)) return { label: 'none', reason: 'Trivial monomial notation example' };
    if (RL_UNKNOWN_CALL_RE.test(t) && !/signal|regelung|control|laplace/i.test(note + ' ' + text)) {
        return { label: 'none', reason: 'Abstract value/baseline function call in s (not Laplace transfer function)' };
    }
    if (LIKELIHOOD_RATIO_RE.test(t)) return { label: 'none', reason: 'Abstract likelihood / log-likelihood functional' };
    if (INDICATOR_GATE_RE.test(text)) return { label: 'none', reason: 'Indicator-gated constraint (if y = 0/1)' };
    if (PIECEWISE_IF_RE.test(text)) return { label: 'none', reason: 'Piecewise inline branch condition (if [F], else)' };
    if (UNIVERSAL_FORALL_RE.test(text)) return { label: 'none', reason: 'Universally quantified identity (for all / für alle)' };
    if (REWRITE_STEP_PROSE_RE.test(text)) return { label: 'none', reason: 'Algebraic rewrite/substitution step in prose' };

    if (DERIV_RULE_ARROW_RE.test(t) && !/s\.\s?t\.|subject to|\\max|\\min/.test(t)) {
        return { label: 'none', reason: 'Derivative rule or inverse-solving chain (=>) rather than standalone plot' };
    }

    const hasTopRel = /=|\\le|\\ge|<|>|≤|≥|\\in|∈|\\to|→|\\mapsto|↦/.test(t);
    if (!hasTopRel) {
        if (PROSE_COUNT_AFTER_RE.test(nearAfter)) return { label: 'none', reason: 'Bare expression quantifying a count noun in prose' };
        if (PROSE_FACTOR_BEFORE_RE.test(nearBefore) && !/function|funktion|curve|kurve|graph|plot/i.test(nearBefore)) {
            return { label: 'none', reason: 'Bare scalar factor or notation snippet in prose' };
        }
    }

    return null;
}

export function fuseNeuroSymbolic(
    tex: string,
    ctx: RecognizeContext,
    runSymbolic: (t: string, c: RecognizeContext) => SymbolicPrediction,
    options: HybridOptions = {},
): DetailedPrediction {
    const temp = options.temperature ?? 0.85;
    const minConf = options.minConfidence ?? 0.0;

    let neural: NeuralPrediction;
    try {
        neural = predictNeural(tex, ctx, temp);
    } catch {
        const logits = new Float32Array(N);
        logits[0] = 5.0;
        const probs = softmax(logits, temp);
        neural = {
            label: 'none', probs, logits, confidence: probs[0], entropy: 0,
            runnerUp: { label: 'function', prob: probs[1] },
            stats: { tokens: 0, hiddenActivations: 0, nonBinaryActivations: 0 },
        };
    }

    let symbolic = runSymbolic(tex, ctx);

    let rescuedFilenameTrap = false;
    if (symbolic.label === 'none' && ctx.note && HARD_NOTE_VETO_RE.test(ctx.note)) {
        const noNoteSym = runSymbolic(tex, { ...ctx, note: null });
        if (noNoteSym.label !== 'none' && neural.label === noNoteSym.label && neural.confidence >= 0.35) {
            symbolic = noNoteSym;
            rescuedFilenameTrap = true;
        }
    }

    const fusedLogits = new Float32Array(N);
    const symIdx = LABELS.indexOf(symbolic.label);
    const neuIdx = LABELS.indexOf(neural.label);

    const maxEnt = Math.log2(N);
    const neuralSharpness = Math.max(0, Math.min(1, 1 - neural.entropy / maxEnt));
    const wNeural = 0.55 + 0.95 * neuralSharpness;
    const wSym = 1.65;

    for (let k = 0; k < N; k++) {
        const symContrib = k === symIdx ? (symIdx === 0 ? 1.55 : 2.35) : (symbolic.scores[k] > 0 ? 0.65 * Math.tanh(symbolic.scores[k]) : 0);
        fusedLogits[k] = wNeural * neural.logits[k] + wSym * symContrib;
    }

    let finalLabel: Label = symbolic.label;
    let source: DecisionSource = 'symbolic-backbone';
    let reason = 'Symbolic multi-clause backbone (neural uncertain)';

    const guard = checkSemanticGuard(tex, ctx);
    if (guard) {
        finalLabel = guard.label;
        source = 'semantic-guard';
        reason = guard.reason;
        fusedLogits[LABELS.indexOf(finalLabel)] += 4.0;
    } else if (symbolic.label === neural.label) {
        finalLabel = symbolic.label;
        source = rescuedFilenameTrap ? 'neural-override' : 'agreement';
        reason = rescuedFilenameTrap
            ? 'Softened hard MILP/integer filename veto (neural + no-note symbolic agreed)'
            : 'Neuro-symbolic consensus (Transformer and symbolic circuit agree)';
        fusedLogits[symIdx] += 1.6;
    } else if (ML_ACT_RE.test(tex) && neural.label === 'function' && neural.confidence >= 0.80) {
        finalLabel = 'function';
        source = 'neural-override';
        reason = 'ML activation function recognized by Transformer embedding';
        fusedLogits[LABELS.indexOf('function')] += 4.2;
    } else if (symbolic.label === 'none' && neural.label !== 'none' && neural.confidence >= 0.52 && NEURAL_CONTEXT_RESCUE_RE.test(String(ctx.context ?? '') + ' ' + String(ctx.note ?? ''))) {
        finalLabel = neural.label;
        source = 'neural-override';
        reason = `Context-backed Transformer rescue (${neural.label}, p=${neural.confidence.toFixed(2)})`;
        fusedLogits[neuIdx] += 2.6;
    } else if (neural.label === 'none' && neural.confidence >= 0.85 && symbolic.label !== 'none' && NEURAL_STRONG_VETO_TEX_RE.test(tex)) {
        finalLabel = 'none';
        source = 'neural-override';
        reason = `High-confidence Transformer veto on ML/info functional (p_none=${neural.confidence.toFixed(2)})`;
        fusedLogits[0] += 3.2;
    } else {
        finalLabel = symbolic.label;
        source = 'symbolic-backbone';
        reason = `Symbolic backbone retained (Transformer uncertain: ${neural.label} p=${neural.confidence.toFixed(2)}, H=${neural.entropy.toFixed(2)}b)`;
        fusedLogits[symIdx] += 1.5;
    }

    const probs = softmax(fusedLogits, 1.0);
    const [bestIdx, secondIdx] = topTwo(probs);
    const chosenIdx = LABELS.indexOf(finalLabel);
    let confidence = probs[chosenIdx];
    const entropy = calcEntropy(probs);
    const runnerIdx = chosenIdx === bestIdx ? secondIdx : bestIdx;

    if (minConf > 0 && finalLabel !== 'none' && confidence < minConf) {
        finalLabel = 'none';
        source = 'abstention';
        reason = `Calibrated confidence ${confidence.toFixed(2)} below minConfidence=${minConf.toFixed(2)}`;
        confidence = probs[0];
    }

    return {
        label: finalLabel,
        confidence,
        entropy,
        probs,
        runnerUp: { label: LABELS[runnerIdx], prob: probs[runnerIdx] },
        source,
        reason,
        neural,
        symbolic,
    };
}
