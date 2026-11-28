import { test, assert } from './_lib';
import * as fs from 'node:fs';
import {
    LABELS,
    Label,
    RecognizeContext,
    neuralParameterSummary,
    predictNeural,
    recognize,
    recognizeHybrid,
    recognizeHybridDetailed,
} from '../src/notes6/recognize';

interface FixtureCase extends RecognizeContext {
    tex: string;
    label: Label;
}

const HARD_CASES: Array<{ tex: string; ctx: RecognizeContext; gold: Label }> = [
    // ML activations & deep learning
    { tex: '\\sigma(x) = \\frac{1}{1 + e^{-x}}', ctx: { note: 'ml/activations', context: 'The sigmoid activation [F] maps reals to (0,1).' }, gold: 'function' },
    { tex: '\\mathrm{ReLU}(x) = \\max(0, x)', ctx: { note: 'ml/activations', context: 'Rectified linear unit [F] .' }, gold: 'function' },
    { tex: 'y = \\mathrm{ReLU}(x)', ctx: { note: 'ml/activations', context: 'Output neuron [F] .' }, gold: 'function' },
    { tex: 'y = \\text{ReLU}(w x + b)', ctx: { note: 'ml/nn', context: 'Single neuron with activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\operatorname{GELU}(x)', ctx: { note: 'ml/transformers', context: 'MLP activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\mathrm{SiLU}(x)', ctx: { note: 'ml/activations', context: 'Swish activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\mathrm{softplus}(x)', ctx: { note: 'ml/activations', context: 'Smooth ReLU [F] .' }, gold: 'function' },
    { tex: '\\sigma(z) = \\frac{1}{1 + e^{-z}}', ctx: { note: 'ml/deep-learning', context: 'Pre-activation logistic function [F] .' }, gold: 'function' },
    { tex: 'L(w_1, w_2) = (w_1 - 1)^2 + 10(w_2 - w_1^2)^2', ctx: { note: 'ml/optimization', context: 'Rosenbrock loss surface [F] .' }, gold: 'surface' },
    { tex: '\\mathcal{L}(\\theta) = -\\frac{1}{N} \\sum_{i=1}^N y_i \\log \\hat{y}_i', ctx: { note: 'ml/loss', context: 'Cross-entropy loss [F] .' }, gold: 'none' },
    { tex: '\\mathrm{Attention}(Q, K, V) = \\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right) V', ctx: { note: 'ml/transformers', context: 'Scaled dot-product attention [F] .' }, gold: 'none' },
    { tex: 'D_{\\mathrm{KL}}(P \\| Q) = \\sum_x P(x) \\log \\frac{P(x)}{Q(x)}', ctx: { note: 'ml/info', context: 'KL divergence [F] .' }, gold: 'none' },
    { tex: '\\mathrm{JS}(p, q) = \\tfrac12 D_{\\mathrm{KL}}(p\\|m) + \\tfrac12 D_{\\mathrm{KL}}(q\\|m)', ctx: { note: 'cs-ml/info-theory', context: 'Jensen-Shannon divergence [F] .' }, gold: 'none' },
    { tex: 'b(s) = V^\\pi(s)', ctx: { note: 'cs-ml/rl', context: 'Baseline [F] reduces variance of policy gradient.' }, gold: 'none' },
    { tex: '\\theta_{t+1} = \\theta_t - \\eta \\nabla L(\\theta_t)', ctx: { note: 'ml/optimization', context: 'Gradient descent update [F] .' }, gold: 'none' },
    { tex: 'x_{n+1} = x_n - 0.1 (2 x_n)', ctx: { note: 'ml/optimization', context: 'Scalar GD step [F] .' }, gold: 'recurrence' },

    // Context & filename traps
    { tex: 'y = x^2', ctx: { note: 'math/integer-programming', context: 'Compare with the parabola [F] .' }, gold: 'function' },
    { tex: 'x + y \\le 4', ctx: { note: 'or/milp-basics', context: 'Linear relaxation constraint [F] .' }, gold: 'region' },
    { tex: 'x \\le 5', ctx: { note: 'or/modeling', context: 'Constraint [F] if $y = 1$.' }, gold: 'none' },
    { tex: 'n + 1', ctx: { note: 'cs/algorithms', context: 'The loop runs for [F] iterations.' }, gold: 'none' },
    { tex: '\\frac{1}{m-1}', ctx: { note: 'stats/variance', context: 'Bessel correction divides by [F] instead of $m$.' }, gold: 'none' },
    { tex: 'w = (2, -1)^\\top', ctx: { note: 'ml/svm', context: 'Normal vector [F] of the separating hyperplane.' }, gold: 'vector' },
    { tex: 'x = (1, 2)^\\top', ctx: { note: 'ml/svm', context: 'Training data point [F] with label $+1$.' }, gold: 'none' },
    { tex: '(1, 4)', ctx: { note: 'math/calc', context: 'The function is positive on the open interval [F] .' }, gold: 'interval' },
    { tex: '(1, 4)', ctx: { note: 'math/geom', context: 'The line passes through the point [F] .' }, gold: 'none' },
    { tex: '(1, 4)', ctx: { note: 'math/linalg', context: 'Add the direction vector [F] to the origin.' }, gold: 'vector' },
    { tex: 'A = \\begin{pmatrix} 12 & 3 \\\\ 1 & 19 \\end{pmatrix}', ctx: { note: 'ml/eval', context: 'The confusion matrix [F] on the test set.' }, gold: 'none' },
    { tex: 'A = \\begin{pmatrix} 2 & 1 \\\\ 1 & 3 \\end{pmatrix}', ctx: { note: 'math/linalg', context: 'The transformation matrix [F] shears the plane.' }, gold: 'matrix' },

    // Subtle disambiguations & new notation
    { tex: ']-3, 7[', ctx: { note: 'fr/topologie', context: 'Intervalle ouvert [F] .' }, gold: 'interval' },
    { tex: '(-2, 5) \\subset \\mathbb{R}', ctx: { note: 'math/real-analysis', context: 'Open neighborhood [F] .' }, gold: 'interval' },
    { tex: '\\lVert \\theta u + (1 - \\theta) v \\rVert \\le \\theta \\lVert u \\rVert + (1 - \\theta) \\lVert v \\rVert', ctx: { note: 'math/convex', context: 'Convexity of any norm [F] .' }, gold: 'jensen' },
    { tex: 'x^2 + y^2 = 0', ctx: { note: 'math/geom', context: 'Degenerate case [F] .' }, gold: 'none' },
    { tex: 'f(x) = \\sin(x) \\Rightarrow f\'(x) = \\cos(x)', ctx: { note: 'math/calc', context: 'Derivative rule [F] .' }, gold: 'none' },
    { tex: 'e^x > 0', ctx: { note: 'math/calc', context: 'Note that [F] for all $x \\in \\mathbb{R}$.' }, gold: 'none' },
    { tex: 'x \\ge 0', ctx: { note: 'dl/relu', context: 'Returns $x$ if [F] , else $0$.' }, gold: 'none' },
    { tex: 'y = \\mathrm{Swish}(x)', ctx: { note: 'dl/activations', context: 'Self-gated activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\operatorname{LeakyReLU}(x)', ctx: { note: 'dl/activations', context: 'Avoids dying neurons via [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\mathrm{ELU}(x)', ctx: { note: 'dl/activations', context: 'Exponential linear unit [F] .' }, gold: 'function' },
];

test('recognizeHybrid: matches 100% of tests/recognize-fixture.json (no regressions on home turf)', () => {
    const cases = JSON.parse(fs.readFileSync('tests/recognize-fixture.json', 'utf8')) as FixtureCase[];
    const wrong = cases.filter((c) => recognizeHybrid(c.tex, { defs: c.defs, context: c.context, note: c.note }) !== c.label);
    assert.deepEqual(
        wrong.map((c) => `${c.tex} (want=${c.label}, got=${recognizeHybrid(c.tex, { defs: c.defs, context: c.context, note: c.note })})`),
        [],
    );
});

test('recognizeHybrid: improves accuracy and reduces false positives on tests/readers-fixture.json', () => {
    const corpus = (JSON.parse(fs.readFileSync('tests/readers-fixture.json', 'utf8')) as { corpus: FixtureCase[] }).corpus;
    let symOk = 0, hybOk = 0, symFP = 0, hybFP = 0;
    for (const c of corpus) {
        const ctx: RecognizeContext = { defs: c.defs, context: c.context, note: c.note };
        const s = recognize(c.tex, ctx);
        const h = recognizeHybrid(c.tex, ctx);
        if (s === c.label) symOk++;
        else if (c.label === 'none') symFP++;
        if (h === c.label) hybOk++;
        else if (c.label === 'none') hybFP++;
    }
    assert.ok(hybOk > symOk + 15, `expected hybrid (${hybOk}/${corpus.length}) to beat symbolic (${symOk}/${corpus.length}) by >15 cases`);
    assert.ok(hybFP <= symFP - 15, `expected hybrid FP (${hybFP}) to drop by >=15 from symbolic FP (${symFP})`);
});

test('recognizeHybrid: resolves ML activations, filename traps, and semantic disambiguations', () => {
    const wrong = HARD_CASES.filter((c) => recognizeHybrid(c.tex, c.ctx) !== c.gold);
    assert.deepEqual(
        wrong.map((c) => `${c.tex} (want=${c.gold}, got=${recognizeHybrid(c.tex, c.ctx)})`),
        [],
    );
});

test('FormulaTransformer v2: continuous activations, calibrated probabilities, entropy, and optional abstention', () => {
    const summary = neuralParameterSummary();
    assert.ok(summary.nonZeroParams > 650 && summary.nonZeroParams < 850, `unexpected param count: ${summary.nonZeroParams}`);

    let totalHid = 0, nonBin = 0;
    for (const c of HARD_CASES) {
        const n = predictNeural(c.tex, c.ctx);
        totalHid += n.stats.hiddenActivations;
        nonBin += n.stats.nonBinaryActivations;

        const det = recognizeHybridDetailed(c.tex, c.ctx);
        assert.equal(det.probs.length, LABELS.length);
        let pSum = 0;
        for (const p of det.probs) {
            assert.ok(p >= 0 && p <= 1, `invalid probability ${p}`);
            pSum += p;
        }
        assert.ok(Math.abs(pSum - 1) < 1e-4, `probabilities did not sum to 1: ${pSum}`);
        assert.ok(det.entropy >= 0 && det.entropy <= Math.log2(LABELS.length) + 1e-4, `invalid entropy ${det.entropy}`);
    }
    const ratio = nonBin / Math.max(1, totalHid);
    assert.ok(ratio > 0.80, `expected >80% continuous non-binary activations, got ${(100 * ratio).toFixed(1)}%`);

    // Optional abstention threshold
    const strict = recognizeHybridDetailed('y = x^2', {}, { minConfidence: 0.9999 });
    assert.equal(strict.label, 'none');
    assert.equal(strict.source, 'abstention');
});

test('recognizeHybrid: never throws on malformed TeX and stays well under 0.5 ms/formula', () => {
    for (const tex of ['', '}', '\\frac{', '\\begin{pmatrix} 1 & 2', '$$', '^^^', '\\left(', 'x_{', '{{{{']) {
        assert.equal(recognizeHybrid(tex), 'none', tex);
    }
    const cases = JSON.parse(fs.readFileSync('tests/recognize-fixture.json', 'utf8')) as FixtureCase[];
    const t0 = performance.now();
    for (let r = 0; r < 5; r++) {
        for (const c of cases) recognizeHybrid(c.tex, { defs: c.defs, context: c.context, note: c.note });
    }
    const ms = (performance.now() - t0) / (5 * cases.length);
    console.log(`    hybrid: ${ms.toFixed(3)} ms per formula`);
    assert.ok(ms < 0.5, `${ms.toFixed(3)} ms per formula`);
});
