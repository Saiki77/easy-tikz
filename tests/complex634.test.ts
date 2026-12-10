/*
 * 6.3.4, the imaginary unit i in formulas of a note:
 *   - a formula with i had no card at all (the reader dropped every formula
 *     with a lone i, and the network calls them none); r(\varphi) = |1 + i\varphi|
 *     made i a slider;
 *   - now a complex number opens the complex plane (an arrow from 0, its
 *     letters as sliders, the circle |z| in polar form), a complex curve z(t)
 *     its points for t from 0 to 2π, and a formula whose values are real
 *     (|1 + e^{i\theta}|) its usual chart, in both settings of Formula
 *     recognition;
 *   - i as an index (x_i, \sum_{i=1}, i = 1, \dots, n) opens nothing new;
 *   - a function field whose values are all complex (r(θ) = 2 + i) says so
 *     instead of drawing nothing;
 *   - a\varphi reads as a times phi (it was the name aphi).
 */
import { test, assert, near } from './_lib';
import { chartable, complexChart, formulaLines, freeNames, usesImaginaryUnit } from '../src/formula';
import { imaginaryCard } from '../src/notes6/recognize/decide';
import { latexToPlain } from '../src/latex';
import { parseChartText } from '../src/text/parse';
import { SettingsManager } from '../src/settings';
import type { Parameter } from '../src/types';

/** The math of chart lines, with their sliders at the start. */
function mathOf(lines: string[]) {
    const parsed = parseChartText(lines.join('\n'));
    assert.deepEqual(parsed.problems.map((p) => p.message), [], lines.join(' / '));
    const settings = SettingsManager.fromJSON(parsed.data);
    const math = settings.createMathContext({ memo: false });
    const params = settings.getValue('parameters');
    math.setParams(Array.isArray(params) ? (params as Parameter[]) : []);
    return { settings, math };
}

test('complex 6.3.4: i as the imaginary unit, never as an index', () => {
    for (const tex of ['z = 3 + 4i', 'z = a + bi', 'z = a + ib', 'z = re^{i\\varphi}', 'z = r(\\cos\\varphi + i\\sin\\varphi)', '\\omega = e^{2\\pi i/n}', 'f(x) = e^{ix}', 'r = |1 + e^{i\\theta}|', '1 + i', 'z = 1 + \\mathrm{i}', '\\bar z = a - bi']) {
        assert.equal(usesImaginaryUnit(tex), true, tex);
    }
    for (const tex of ['x_i = 2', '\\sum_{i=1}^n i^2', 'i = 1, \\dots, n', 'a_i = a_{i-1} + i', 'k = i + 1', '\\binom{n}{i} p^i (1-p)^{n-i}', 'f(x) = \\sin(x)', 'x^i', 'z \\in \\mathbb{C}', '\\pi i']) {
        assert.equal(usesImaginaryUnit(tex), false, tex);
    }
});

test('complex 6.3.4: a complex number is an arrow in the complex plane, its letters sliders', () => {
    const a = complexChart('z = 3 + 4i');
    assert.ok(a, 'z = 3 + 4i');
    assert.equal(a.kind, 'complex');
    assert.ok(a.lines.includes('equal scale') && a.lines.includes('xlabel Re') && a.lines.includes('ylabel Im'));
    assert.ok(a.lines.includes('let $c = 3 + 4i$'), a.lines.join(' / '));
    assert.ok(a.lines.includes('draw c as an arrow, labelled "$z$"'));
    // The view holds 0 and 3 + 4i.
    const { settings, math } = mathOf(a.lines);
    assert.ok(Number(settings.getValue('xmin')) <= 0 && Number(settings.getValue('xmax')) >= 3);
    assert.ok(Number(settings.getValue('ymin')) <= 0 && Number(settings.getValue('ymax')) >= 4);
    near(math.value('re(c)'), 3);
    near(math.value('im(c)'), 4);

    // Polar form: r from 0, the angle once around, the circle |z|.
    const p = complexChart('z = re^{i\\varphi}');
    assert.ok(p);
    assert.ok(p.lines.includes('slider r from 0 to 3, starting at 2'), p.lines.join(' / '));
    assert.ok(p.lines.includes('slider phi from 0 to 6.28, starting at 1'));
    assert.ok(p.lines.some((l) => l.startsWith('draw $x^2 + y^2 = |c|^2$')));
    const pm = mathOf(p.lines).math;
    near(pm.value('abs(c)'), 2);
    near(pm.value('arg(c)'), 1);
    // The view holds the number wherever r and φ take it (r up to 3).
    const ps = mathOf(p.lines).settings;
    assert.ok(Number(ps.getValue('xmax')) >= 3 && Number(ps.getValue('ymin')) <= -3);

    // \cos + i\sin, the same number.
    const q = complexChart('z = r(\\cos\\varphi + i\\sin\\varphi)');
    assert.ok(q);
    near(mathOf(q.lines).math.value('re(c)'), 2 * Math.cos(1));

    // x + iy: x and y are the chart's axes, so the sliders are a and b.
    const xy = complexChart('z = x + iy');
    assert.ok(xy);
    assert.ok(xy.lines.includes('slider a from -3 to 3, starting at 1') && xy.lines.includes('slider b from -3 to 3, starting at 1'), xy.lines.join(' / '));

    // θ is the polar variable: a number's angle θ is the slider φ (label too).
    const euler = complexChart('e^{i\\theta} = \\cos\\theta + i\\sin\\theta');
    assert.ok(euler);
    assert.ok(euler.lines.includes('slider phi from 0 to 6.28, starting at 1'));
    assert.ok(euler.lines.includes('draw c as an arrow, labelled "$e^{i\\varphi}$"'), euler.lines.join(' / '));

    // A name of its own stays (z_1, \omega); n and k of the roots of unity are whole.
    assert.ok(complexChart('z_1 = 2 - 3i')?.lines.includes('draw c as an arrow, labelled "$z_1$"'));
    const w = complexChart('\\omega = e^{2\\pi i k/n}');
    assert.ok(w);
    assert.ok(w.lines.includes('let $omega = e^{2\\pi i k/n}$'), w.lines.join(' / '));
    assert.ok(w.lines.includes('slider n from 1 to 12, starting at 6, in steps of 1'));
    assert.ok(w.lines.includes('slider k from 0 to 11, starting at 1, in steps of 1'));
});

test('complex 6.3.4: a complex curve is its points in the plane', () => {
    for (const tex of ['z(t) = e^{it}', 'f(t) = e^{it}', 'z = e^{it}', 'f(x) = e^{ix}']) {
        const c = complexChart(tex);
        assert.ok(c, tex);
        assert.equal(c.kind, 'complexCurve', tex);
        const { settings, math } = mathOf(c.lines);
        const fns = settings.getValue('functions') as Array<{ expression: string; expressionY: string; parametric: boolean }>;
        assert.equal(fns.length, 1);
        assert.ok(fns[0].parametric);
        const X = math.fn1(fns[0].expression, 'parametric');
        const Y = math.fn1(fns[0].expressionY, 'parametric');
        near(X(1), Math.cos(1));
        near(Y(1), Math.sin(1));
    }
    const r = complexChart('z(t) = r e^{it}');
    assert.ok(r?.lines.includes('slider r from 0 to 3, starting at 2'));
});

test('complex 6.3.4: real values keep their chart, i is never a slider', () => {
    // |1 + e^{iθ}| is real: a polar curve, as before for formulas without i.
    const polar = formulaLines('r = |1 + e^{i\\theta}|');
    assert.equal(polar?.kind, 'polar');
    assert.equal(chartable('r = |1 + e^{i\\theta}|'), true);
    assert.equal(complexChart('r = |1 + e^{i\\theta}|'), null);
    // i was a slider here.
    const phi = formulaLines('r(\\varphi) = |1 + i\\varphi|');
    assert.ok(phi && !phi.lines.some((l) => l.startsWith('slider i ')), phi?.lines.join(' / '));
    for (const tex of ['f(x) = |e^{ix} + 1|', 'f(x) = \\Re(e^{ix})', 'f(x) = e^{ix} + e^{-ix}']) {
        assert.equal(formulaLines(tex)?.kind, 'function', tex);
        assert.equal(chartable(tex), true, tex);
        assert.equal(complexChart(tex), null, tex);
    }
    // A complex function has no chart of real values: it draws nothing there.
    assert.equal(chartable('f(x) = e^{ix}'), false);
    assert.equal(chartable('z = a + bi'), false);
    assert.equal(freeNames('|1 + i\\theta|').includes('i'), false);
});

test('complex 6.3.4: the card of a formula with i, whatever the network says', () => {
    assert.equal(imaginaryCard('z = re^{i\\varphi}', undefined, 'z = re^{i\\varphi}')?.kind, 'complex');
    assert.equal(imaginaryCard('z(t) = e^{it}', undefined, 'z(t) = e^{it}')?.kind, 'complexCurve');
    assert.equal(imaginaryCard('r = |1 + e^{i\\theta}|', undefined, 'r = |1 + e^{i\\theta}|')?.kind, 'polar');
    // A row of an aligned block.
    const block = '\\begin{aligned} z &= 3 + 4i \\\\ w &= 1 - i \\end{aligned}';
    assert.ok(imaginaryCard(block, 1, 'w = 1 - i')?.lines.includes('draw w as an arrow, labelled "$w$"'));
    // No card: i as an index, identities of numbers, a lone i, relations of z.
    for (const tex of ['x_i = 2', '\\sum_{i=1}^n i^2', 'e^{i\\pi} + 1 = 0', 'i^2 = -1', 'i', 'z^n = 1', 'w = \\bar z', 'z = |z| e^{i \\arg z}']) {
        assert.equal(imaginaryCard(tex, undefined, tex), null, tex);
    }
});

test('complex 6.3.4: a function field with complex values says so', () => {
    const { math } = mathOf(['polar', 'plot r(theta) = 1']);
    const two = math.validate('2 + i', 'fn1', 'polar');
    assert.equal(two.ok, false);
    assert.ok(!two.ok && /complex numbers/.test(two.message), JSON.stringify(two));
    assert.equal(math.validate('e^{i\\theta}', 'fn1', 'polar').ok, false);
    assert.equal(math.validate('e^{i x}', 'fn1', 'cartesian').ok, false);
    // Real values with i in them, and formulas without i, stay fine.
    assert.equal(math.validate('\\vert 1 + e^{i\\theta}\\vert', 'fn1', 'polar').ok, true);
    assert.equal(math.validate('abs(1 + i*theta)', 'fn1', 'polar').ok, true);
    assert.equal(math.validate('\\sqrt{-1 - \\theta^2}', 'fn1', 'polar').ok, true);
    assert.equal(math.validate('sin(x)', 'fn1', 'cartesian').ok, true);
});

test('complex 6.3.4: \\varphi after a letter is a word of its own', () => {
    assert.equal(latexToPlain('a\\varphi').trim().split(/\s+/).join(' '), 'a phi');
    assert.deepEqual(freeNames('a\\varphi'), ['a', 'phi']);
});

test('complex 6.3.4: Greek slider names show as their letters', async () => {
    const { shownName } = await import('../src/greek');
    assert.equal(shownName('phi'), 'φ');
    assert.equal(shownName('lambda_1'), 'λ_1');
    assert.equal(shownName('Omega'), 'Ω');
    assert.equal(shownName('a'), 'a');
    assert.equal(shownName('r'), 'r');
    assert.equal(shownName('phix'), 'phix');
    assert.equal(shownName('pi'), 'pi');
});
