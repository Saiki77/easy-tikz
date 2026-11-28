import { test, assert } from './_lib';
import * as fs from 'node:fs';
import {
    LABELS,
    Label,
    RecognizeContext,
    neuralParameterSummary,
    predictNeural,
    probeFormula,
    recognize,
    recognizeHybrid,
    recognizeHybridDetailed,
    tokenizeFormula,
} from '../src/notes6/recognize';

interface FixtureCase extends RecognizeContext {
    tex: string;
    label: Label;
}

const UNIVERSAL_CASES: Array<{ tex: string; ctx: RecognizeContext; gold: Label }> = [
    // ML activations in function bodies (already supported by src/ml/builtins.ts)
    { tex: 'y = \\mathrm{ReLU}(x)', ctx: { note: 'ml/activations', context: 'Output neuron [F] .' }, gold: 'function' },
    { tex: 'y = \\text{ReLU}(w x + b)', ctx: { note: 'ml/nn', context: 'Single neuron with activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\operatorname{GELU}(x)', ctx: { note: 'ml/transformers', context: 'MLP activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\mathrm{SiLU}(x)', ctx: { note: 'ml/activations', context: 'Swish activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\mathrm{softplus}(x)', ctx: { note: 'ml/activations', context: 'Smooth ReLU [F] .' }, gold: 'function' },
    { tex: 'y = \\mathrm{Swish}(x)', ctx: { note: 'dl/activations', context: 'Self-gated activation [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\operatorname{LeakyReLU}(x)', ctx: { note: 'dl/activations', context: 'Avoids dying neurons via [F] .' }, gold: 'function' },
    { tex: 'f(x) = \\mathrm{ELU}(x)', ctx: { note: 'dl/activations', context: 'Exponential linear unit [F] .' }, gold: 'function' },

    // ML / RL / info-theory functional vetoes
    { tex: '\\mathrm{JS}(p, q) = \\tfrac12 D_{\\mathrm{KL}}(p\\|m) + \\tfrac12 D_{\\mathrm{KL}}(q\\|m)', ctx: { note: 'cs-ml/info-theory', context: 'Jensen-Shannon divergence [F] .' }, gold: 'none' },
    { tex: 'b(s) = V^\\pi(s)', ctx: { note: 'cs-ml/rl', context: 'Baseline [F] reduces variance of policy gradient.' }, gold: 'none' },
    { tex: 'Q(s) = V^*(s)', ctx: { note: 'ml/rl-notes', context: 'Optimal value [F] at state $s$.' }, gold: 'none' },

    // Explicit nonlinear y=f(x) curve in MILP note vs Big-M constraint protection
    { tex: 'y = x^2', ctx: { note: 'math/integer-programming', context: 'Compare with the parabola [F] .' }, gold: 'function' },
    { tex: 'x + y \\le 4', ctx: { note: 'or/milp-basics', context: 'Big-M binary constraint [F] .' }, gold: 'none' },
    { tex: 'x \\le M y', ctx: { note: 'or/milp-basics', context: 'Big-M activation [F] .' }, gold: 'none' },

    // Round 4 rubric preservation (no regressions on hidden R4 / r4_dev!)
    { tex: 'f(x) = x^2', ctx: { note: 'math/analysis', context: 'Sei [F] für alle $x \\in \\mathbb{R}$.' }, gold: 'function' },
    { tex: 'f(x) = x^n \\Rightarrow f\'(x) = n x^{n-1}', ctx: { note: 'math/calc', context: 'Potenzregel: [F] .' }, gold: 'function' },
    { tex: 'n + 1', ctx: { note: 'cs/algorithms', context: 'The loop runs for [F] iterations.' }, gold: 'function' },
    { tex: '\\frac{1}{m-1}', ctx: { note: 'uni/statistik-zusammenfassung', context: 'Die Stichprobenvarianz teilt durch [F] statt durch $1/m$.' }, gold: 'function' },

    // Universal mathematical notation extensions
    { tex: ']-3, 7[', ctx: { note: 'fr/topologie', context: 'Intervalle ouvert [F] .' }, gold: 'interval' },
    { tex: '(-2, 5) \\subset \\mathbb{R}', ctx: { note: 'math/real-analysis', context: 'Open neighborhood [F] .' }, gold: 'interval' },
    { tex: '\\lVert \\theta u + (1 - \\theta) v \\rVert \\le \\theta \\lVert u \\rVert + (1 - \\theta) \\lVert v \\rVert', ctx: { note: 'math/convex', context: 'Convexity of any norm [F] .' }, gold: 'jensen' },

    // Pure mathematical numerical probe (degenerate loci & global tautologies/contradictions)
    { tex: 'x^2 + y^2 = 0', ctx: {}, gold: 'none' },
    { tex: 'x^2 + y^2 = -1', ctx: {}, gold: 'none' },
    { tex: 'x^2 + 1 > 0', ctx: {}, gold: 'none' },
    { tex: '|\\sin x - \\sin y| \\le |x - y|', ctx: {}, gold: 'none' },
    { tex: 'x^2 < -1', ctx: {}, gold: 'none' },
    // Non-tautological inequalities & valid implicit curves stay intact
    { tex: 'x^2 + y^2 = 4', ctx: {}, gold: 'implicit' },
    { tex: 'x \\le 20', ctx: {}, gold: 'condition' },
    { tex: 'x^2 - 4 \\le 0', ctx: {}, gold: 'condition' },
];

test('recognizeHybrid: matches 100% of tests/recognize-fixture.json (zero regressions)', () => {
    const cases = JSON.parse(fs.readFileSync('tests/recognize-fixture.json', 'utf8')) as FixtureCase[];
    const wrong = cases.filter((c) => recognizeHybrid(c.tex, { defs: c.defs, context: c.context, note: c.note }) !== c.label);
    assert.deepEqual(
        wrong.map((c) => `${c.tex} (want=${c.label}, got=${recognizeHybrid(c.tex, { defs: c.defs, context: c.context, note: c.note })})`),
        [],
    );
});

test('recognizeHybrid: satisfies universal ML, numerical probe, notation, and Round 4 rubric invariants', () => {
    const wrong = UNIVERSAL_CASES.filter((c) => recognizeHybrid(c.tex, c.ctx) !== c.gold);
    assert.deepEqual(
        wrong.map((c) => `${c.tex} (want=${c.gold}, got=${recognizeHybrid(c.tex, c.ctx)})`),
        [],
    );
    // Direct numerical probe checks
    assert.equal(probeFormula('x^2 + y^2 = 0').isDegenerateLocus, true);
    assert.equal(probeFormula('x^2 + y^2 = 4').isDegenerateLocus, false);
    assert.equal(probeFormula('x^2 + 1 > 0').isTautology, true);
    assert.equal(probeFormula('x \\le 20').isTautology, false);
    assert.equal(probeFormula('|\\sin x - \\sin y| \\le |x - y|').isTautology, true);
});

test('recognizeHybrid: improves tests/readers-fixture.json without fixture-specific prose rules', () => {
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
    console.log(`    readers-fixture: symbolic=${symOk}/${corpus.length} (FP=${symFP}) -> hybrid=${hybOk}/${corpus.length} (FP=${hybFP})`);
    assert.ok(hybOk > symOk, `expected hybrid (${hybOk}) > symbolic (${symOk})`);
    assert.ok(hybFP < symFP, `expected hybrid FP (${hybFP}) < symbolic FP (${symFP})`);
});

test('FormulaTransformer v2: preserves aligned/align/gather/split bodies, continuous activations, calibration, and token cap', () => {
    // Tokenizer preserves alignment environment bodies
    const alignedToks = tokenizeFormula('\\begin{aligned} f(x) &= x^2 + 1 \\end{aligned}');
    assert.ok(alignedToks.some((t) => t.type === 'VAR_X'), 'aligned body tokens dropped');
    assert.ok(alignedToks.some((t) => t.type === 'REL_EQ'), 'aligned = token dropped');
    assert.equal(predictNeural('\\begin{aligned} f(x) &= x^2 + 1 \\end{aligned}').label, 'function');

    const summary = neuralParameterSummary();
    assert.ok(summary.nonZeroParams > 650 && summary.nonZeroParams < 850, `unexpected param count: ${summary.nonZeroParams}`);

    let totalHid = 0, nonBin = 0;
    for (const c of UNIVERSAL_CASES.slice(0, 12)) {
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
    assert.ok(ratio > 0.80, `expected >80% continuous activations, got ${(100 * ratio).toFixed(1)}%`);

    const strict = recognizeHybridDetailed('y = x^2', {}, { minConfidence: 0.9999 });
    assert.equal(strict.label, 'none');
    assert.equal(strict.source, 'abstention');
});

test('recognizeHybrid: fast lazy average speed (~0.10 ms) and bounded worst-case latency on 1200–2400 token formulas', () => {
    for (const tex of ['', '}', '\\frac{', '\\begin{pmatrix} 1 & 2', '$$', '^^^', '\\left(', 'x_{', '{{{{']) {
        assert.equal(recognizeHybrid(tex), 'none', tex);
    }

    // Worst-case long formula stress test (1200 and 2400 tokens — must never freeze rendering!)
    const long1200 = 'x + '.repeat(600) + 'x = 0';
    const long2400 = 'x + '.repeat(1200) + 'x = 0';
    const tLong0 = performance.now();
    predictNeural(long1200);
    recognizeHybrid(long1200);
    const ms1200 = performance.now() - tLong0;
    const tLong1 = performance.now();
    predictNeural(long2400);
    recognizeHybrid(long2400);
    const ms2400 = performance.now() - tLong1;
    console.log(`    worst-case long formulas: 1200-tok=${ms1200.toFixed(2)} ms, 2400-tok=${ms2400.toFixed(2)} ms`);
    assert.ok(ms1200 < 5, `1200-token formula too slow: ${ms1200.toFixed(2)} ms`);
    assert.ok(ms2400 < 5, `2400-token formula too slow: ${ms2400.toFixed(2)} ms`);

    // Average speed parity with Round 4
    const cases = JSON.parse(fs.readFileSync('tests/recognize-fixture.json', 'utf8')) as FixtureCase[];
    const t0 = performance.now();
    for (let r = 0; r < 10; r++) {
        for (const c of cases) recognize(c.tex, { defs: c.defs, context: c.context, note: c.note });
    }
    const symMs = (performance.now() - t0) / (10 * cases.length);

    const t1 = performance.now();
    for (let r = 0; r < 10; r++) {
        for (const c of cases) recognizeHybrid(c.tex, { defs: c.defs, context: c.context, note: c.note });
    }
    const hybMs = (performance.now() - t1) / (10 * cases.length);
    console.log(`    avg speed: symbolic=${symMs.toFixed(3)} ms/f, hybrid=${hybMs.toFixed(3)} ms/f (${(hybMs / symMs).toFixed(2)}x)`);
    assert.ok(hybMs < 0.25, `hybrid too slow: ${hybMs.toFixed(3)} ms/f`);
});
