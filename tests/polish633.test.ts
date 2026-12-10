/*
 * 6.3.3, polish:
 *   - the dotted line under a formula of a note sits a fixed way under its
 *     baseline, and lower only under a formula that reaches lower (before:
 *     on the bottom edge of MathJax's box, 9 to 10 px under an inline
 *     formula and 0 px under a block formula);
 *   - a formula in x and y typed into the start field of an empty 2D chart
 *     is a surface (the chart goes to 3D for it);
 *   - a 3D point behind a filled surface is covered by it: the preview
 *     paints its dot in depth order, and the export draws it before the
 *     surfaces.
 *   - a polar curve written in φ, r(\varphi) = ... or r = 1 + \cos\varphi (as
 *     German and physics texts write the angle), is a polar curve: in the
 *     card of a formula (before: φ became a slider and the curve a circle,
 *     or no card), in chart lines (before: an error, or nothing drawn) and in
 *     the polar fields of the editor.
 * The card that did not open for the next formula of a line (the close of
 * the first card took the open of the second with it) needs a pointer: the
 * smoke test hovers three formulas in a row.
 */
import { test, assert, near } from './_lib';
import { DEFAULT_MARK_COLOUR, fillBox, lineUnder, markColour } from '../src/notes6/line';
import { DEFAULT_PLUGIN_DATA } from '../src/templates';
import { formulaLines, surfaceBody } from '../src/formula';
import { CoverSurface, Vec3, boxFactors, hiddenBySurface, toViewer } from '../src/box3d';
import { parseChartText } from '../src/text/parse';
import { SettingsManager } from '../src/settings';

type Data = Record<string, unknown>;

// ------------------------------------------------------------ the dotted line

test('polish 6.3.3: the line of a plain inline formula is 0.36 em under its baseline, inside the box', () => {
    // f(x) = x^2 at 16 px as Obsidian 1.15 draws it: the box is the font's line (26 px), the ink ends with the brackets (4 px under the baseline).
    const line = lineUnder({ top: 159.4, bottom: 185.4, base: 172.4, ink: 176.4, size: 16, pad: 1 });
    near(line.y, (172.4 + 0.36 * 16 - 159.4) / 16, 1e-9);
    assert.equal(line.deep, false);
    near(line.room, 1 / 16, 1e-9);
});

test('polish 6.3.3: two formulas of one text line have their lines at the same height, whatever their ink', () => {
    const brackets = lineUnder({ top: 100, bottom: 126, base: 113, ink: 117, size: 16, pad: 1 });
    const plain = lineUnder({ top: 100, bottom: 126, base: 113, ink: 116.3, size: 16, pad: 1 });
    const noDepth = lineUnder({ top: 100, bottom: 126, base: 113, ink: 113, size: 16, pad: 1 });
    near(brackets.y, plain.y, 1e-9);
    near(brackets.y, noDepth.y, 1e-9);
});

test('polish 6.3.3: under a fraction the line is 0.1 em under the lowest ink, and the box reaches down for it', () => {
    // y = \dfrac{1}{x} inline: its ink ends 18.6 px under the baseline, 1.9 px above the bottom of the box.
    const m = { top: 266.9, bottom: 292.9, base: 272.4, ink: 291, size: 16, pad: 1 };
    const line = lineUnder(m);
    near(line.y, (291 + 0.1 * 16 - 266.9) / 16, 1e-9);
    assert.equal(line.deep, true);
    // The room is the padding the box has plus what the line needs below it.
    near(line.room * 16, 1 + (291 + 0.1 * 16 + 1.5 - 292.9), 1e-9);
});

test('polish 6.3.3: a block formula, whose box ends with its ink, gets its line under the ink too (not on it)', () => {
    // y = x^3 - 3x as a block: MathJax's box is the formula itself.
    const line = lineUnder({ top: 315.7, bottom: 333.1, base: 329.8, ink: 333.1, size: 16, pad: 0 });
    assert.ok(line.y * 16 > 333.1 - 315.7, 'the line starts under the ink');
    assert.equal(line.deep, true);
    assert.ok(line.room > 0);
});

test('polish 6.3.3: the line keeps its place in em when the font is larger', () => {
    const small = lineUnder({ top: 0, bottom: 26, base: 13, ink: 17, size: 16, pad: 1 });
    const large = lineUnder({ top: 0, bottom: 52, base: 26, ink: 34, size: 32, pad: 1 });
    near(small.y, large.y, 1e-9);
});

// --------------------------------------------------------------- the highlight

test('formula highlight (6.3.3): plain formulas of one text line get highlights of one height, a line of text with brackets and a superscript', () => {
    // A superscript and brackets (f(x) = x^2) and neither (y = x) at 16 px: the same band, 0.9 em above the baseline to 0.25 em below, 0.12 em beyond.
    const brackets = fillBox({ top: 100, bottom: 126, base: 113, ink: 117, inkTop: 99.6, size: 16, pad: 1 });
    const none = fillBox({ top: 100, bottom: 126, base: 113, ink: 113, inkTop: 106, size: 16, pad: 1 });
    near(brackets.top, none.top, 1e-9);
    near(brackets.bottom, none.bottom, 1e-9);
    // In px: from 113 - 14.4 - 1.92 = 96.68 to 113 + 4 + 1.92 = 118.92: 22 px high, less than a line of text (24 px), so the highlights of two lines do not touch.
    near(brackets.top * 16, 96.68 - 100, 1e-9);
    assert.ok(126 - brackets.bottom * 16 - (100 + brackets.top * 16) < 24);
    near(brackets.bottom * 16, 126 - 118.92, 1e-9);
});

test('formula highlight (6.3.3): a vector, taller than its box, is covered to its highest and lowest ink', () => {
    // A 2-row vector inline: its brackets reach 17 px above the baseline and 13 px below; the box is the font's line.
    const m = { top: 100, bottom: 126, base: 113, ink: 126.4, inkTop: 96, size: 16, pad: 1 };
    const f = fillBox(m);
    near(f.top * 16, 96 - 0.12 * 16 - 100, 1e-9);
    near(f.bottom * 16, 126 - (126.4 + 0.12 * 16), 1e-9);
    assert.ok(f.top < 0 && f.bottom < 0, 'the highlight reaches beyond the box on both sides');
});

test('formula highlight (6.3.3): the settings start as the dotted underline in the theme colour with round corners', () => {
    assert.equal(DEFAULT_PLUGIN_DATA.formulaMarkStyle, 'underline');
    assert.equal(DEFAULT_PLUGIN_DATA.formulaMarkColour, '');
    assert.equal(DEFAULT_PLUGIN_DATA.formulaMarkRound, true);
});

test('formula highlight (6.3.3): a colour of the user is #rrggbb; anything else is the theme colour', () => {
    assert.equal(markColour('#F2C200'), '#f2c200');
    assert.equal(markColour(' #00aaff '), '#00aaff');
    for (const bad of ['', 'red', '#fff', '#12345g', 'rgb(1, 2, 3)', '#f2c200; background: url(x)', null, undefined, 7]) assert.equal(markColour(bad), '', String(bad));
    assert.equal(markColour(DEFAULT_MARK_COLOUR), DEFAULT_MARK_COLOUR);
});

// ------------------------------------------------------- a surface in the start field

const math = SettingsManager.fromJSON({}).createMathContext({ memo: false });
const isFunction = (body: string) => math.validate(body, 'fn1', 'cartesian').ok;
const isSurface = (body: string) => math.validate(body, 'fn2').ok;
const surface = (src: string) => surfaceBody(src, isFunction, isSurface);

test('polish 6.3.3: a formula in x and y typed into a 2D chart is a surface', () => {
    assert.equal(surface('x^2 + y^2'), 'x^2 + y^2');
    assert.equal(surface('sin(x) * cos(y)'), 'sin(x) * cos(y)');
    assert.equal(surface('  x*y  '), 'x*y');
});

test('polish 6.3.3: with a head, f(x, y) = ... or z = ..., the surface is the part after it', () => {
    assert.equal(surface('f(x, y) = x^2 + y^2'), 'x^2 + y^2');
    assert.equal(surface('g(x,y)=sin(x)*cos(y)'), 'sin(x)*cos(y)');
    assert.equal(surface('z = x*y'), 'x*y');
    // A head says two variables, also when the body uses one.
    assert.equal(surface('f(x, y) = x^2'), 'x^2');
});

test('polish 6.3.3: a formula a function takes stays a function, and a broken one stays an error', () => {
    assert.equal(surface('x^2 - 1'), null);
    assert.equal(surface('sin(x)'), null);
    assert.equal(surface('3'), null);
    assert.equal(surface(''), null);
    // Unknown names are no surface: the field shows "Unknown name" and offers the slider, as before.
    assert.equal(surface('a*x^2'), null);
    assert.equal(surface('x^2 + y^2 + q'), null);
    assert.equal(surface('f(x, y) ='), null);
});

// ------------------------------------------------------------------ 3D points

const DOME: CoverSurface = { fn: (x, y) => 4 - x * x - y * y, x: [-2, 2], y: [-2, 2] };
const BOX = { xmin: -2, xmax: 2, ymin: -2, ymax: 2, zmin: 0, zmax: 4 };
const FACTORS = boxFactors([4, 4, 4], 'equal');
const hidden = (p: Vec3, az = 45, el = 30, surfaces: CoverSurface[] = [DOME]) => hiddenBySurface(p, surfaces, BOX, FACTORS, toViewer(az, el), 5 / 40);

test('polish 6.3.3: a point inside a hill is hidden by it, from every side', () => {
    for (const az of [0, 45, 130, 200, 315]) assert.equal(hidden([0, 0, 1], az), true, `azimuth ${az}`);
    assert.equal(hidden([0.5, -0.5, 0.5]), true);
});

test('polish 6.3.3: a point above the surface, on its near slope, or in front of the hill is not hidden; one on the far slope or behind the hill is', () => {
    // toViewer(45, 30) looks from -x, -y: the slope and the corner there face the viewer, the opposite ones lie behind the hill.
    assert.equal(hidden([0, 0, 4]), false, 'the top of the hill, on the surface');
    assert.equal(hidden([-1, -1, 2]), false, 'on the near slope');
    assert.equal(hidden([0, 0, 3.9]), false, 'just under the top: within two facets of the surface');
    assert.equal(hidden([-1.5, -1.5, 0.2]), false, 'in front of the hill');
    assert.equal(hidden([1, 1, 2]), true, 'on the far slope');
    assert.equal(hidden([1.5, 1.5, 0.2]), true, 'behind the hill');
});

test('polish 6.3.3: seen from straight above, only what lies under the surface is hidden', () => {
    assert.equal(hidden([1, 0, 1], 45, 90), true);
    assert.equal(hidden([1, 0, 3.5], 45, 90), false, 'above the surface');
    assert.equal(hidden([1.9, 1.9, 0.5], 45, 90), false, 'the surface is below the box there');
});

test('polish 6.3.3: a surface hides nothing outside its own domain, and one that does not compile hides nothing', () => {
    const small: CoverSurface = { fn: (x, y) => 4 - x * x - y * y, x: [1, 2], y: [1, 2] };
    assert.equal(hidden([0, 0, 1], 45, 90, [small]), false);
    assert.equal(hidden([0, 0, 1], 45, 30, [{ fn: null, x: [-2, 2], y: [-2, 2] }]), false);
    assert.equal(hidden([0, 0, 1], 45, 30, []), false);
});

function tikz(text: string): string {
    const r = parseChartText(text);
    assert.deepEqual(r.problems, [], text);
    return SettingsManager.fromJSON(JSON.parse(JSON.stringify(r.data)) as Data).generateTikzCode();
}

const HILL = ['3d', 'cube', 'show x from -2 to 2, y from -2 to 2 and z from 0 to 4', 'plot z = 4 - x^2 - y^2 for x from -2 to 2 and y from -2 to 2 in blue'];

test('polish 6.3.3: the export draws a point inside a hill before the surface, and a point on top after it', () => {
    const code = tikz([...HILL, 'mark A at (0, 0, 1), large, labelled "A"', 'mark B at (0, 0, 4), large, labelled "B"'].join('\n'));
    const surf = code.indexOf('\\addplot3[surf');
    const a = code.indexOf('coordinates {(0,0,1)}');
    const b = code.indexOf('coordinates {(0,0,4)}');
    assert.ok(surf > 0 && a > 0 && b > 0, code);
    assert.ok(a < surf, 'the hidden point comes first');
    assert.ok(b > surf, 'the point on top comes after the surface');
    assert.match(code, /% points behind a surface\n\\addplot3\[only marks[^\n]*coordinates \{\(0,0,1\)\};/);
    // Both labels stay on top, as in the preview.
    assert.ok(code.indexOf('{A}') > surf && code.indexOf('{B}') > surf);
    // Each mark is written once.
    assert.equal(code.split('coordinates {(0,0,1)}').length - 1, 1);
});

test('polish 6.3.3: without a filled surface in front, the export of points is as before', () => {
    const open = tikz(['3d', 'show x from -2 to 2, y from -2 to 2 and z from 0 to 4', 'mark A at (0, 0, 1)'].join('\n'));
    assert.ok(!open.includes('% points behind a surface'));
    assert.match(open, /% points\n\\addplot3\[only marks/);
    // A mesh is see-through: it hides nothing.
    const mesh = tikz([...HILL.slice(0, 3), `${HILL[3]}, wireframe`, 'mark A at (0, 0, 1)'].join('\n'));
    assert.ok(!mesh.includes('% points behind a surface'), mesh);
});

// ------------------------------------------------------- a polar curve in phi

const cardLines = (tex: string) => formulaLines(tex)?.lines ?? null;

test('polish 6.3.3: the card of a polar formula in phi draws the curve in the angle, with no slider phi', () => {
    assert.deepEqual(cardLines('r = 1 + \\cos(\\varphi)'), ['plot $r(\\theta) = 1 + \\cos(\\theta)$ in blue, thick']);
    assert.deepEqual(cardLines('r = 1 + \\cos\\phi'), ['plot $r(\\theta) = 1 + \\cos\\theta$ in blue, thick']);
    assert.deepEqual(cardLines('r(\\varphi) = 2\\varphi'), ['plot $r(\\theta) = 2\\theta$ in blue, thick']);
    assert.deepEqual(cardLines('r(\\phi) = \\sin(3\\phi)'), ['plot $r(\\theta) = \\sin(3\\theta)$ in blue, thick']);
    assert.equal(formulaLines('r = 1 + \\cos(\\varphi)')?.kind, 'polar');
});

test('polish 6.3.3: the other letters of a polar formula in phi stay its sliders (a was taken for the variable)', () => {
    assert.deepEqual(cardLines('r = 2a\\cos(\\varphi)'), ['slider a from -5 to 5, starting at 1', 'plot $r(\\theta) = 2a\\cos(\\theta)$ in blue, thick']);
    // In theta, as before.
    assert.deepEqual(cardLines('r = 2a\\cos(\\theta)'), ['slider a from -5 to 5, starting at 1', 'plot $r(\\theta) = 2a\\cos(\\theta)$ in blue, thick']);
});

test('polish 6.3.3: with theta as the angle, phi is a letter of the formula as before (a phase)', () => {
    assert.deepEqual(cardLines('r = 1 + \\cos(\\theta + \\varphi)'), ['slider phi from -5 to 5, starting at 1', 'plot $r(\\theta) = 1 + \\cos(\\theta + \\varphi)$ in blue, thick']);
});

function polarChart(text: string) {
    const r = parseChartText(text);
    const settings = SettingsManager.fromJSON(JSON.parse(JSON.stringify(r.data)) as Data);
    const functions = (settings.getValue('functions') as Array<{ expression: string }>) || [];
    const ctx = settings.createMathContext({ memo: false });
    return { problems: r.problems.map((p) => p.message), polar: settings.getValue('coordinateSystem') === 'polar', functions: functions.map((f) => f.expression), valid: functions.map((f) => ctx.validate(f.expression, 'fn1', 'polar').ok) };
}

test('polish 6.3.3: a chart line r(phi) = ... is a polar curve, in plain text and in a formula', () => {
    for (const [line, body] of [
        ['plot r(phi) = 1 + cos(phi)', '1 + cos(theta)'],
        ['plot r(φ) = 2φ', '2theta'],
        ['plot $r(\\varphi) = 1 + \\cos(\\varphi)$', '1 + \\cos(\\theta)'],
        ['plot $r(\\phi) = 2\\phi$', '2\\theta'],
    ]) {
        const c = polarChart(line);
        assert.deepEqual(c, { problems: [], polar: true, functions: [body], valid: [true] }, line);
    }
    // Without a head the line stays as written: the math reads phi as the angle, and as the slider when the chart has one.
    assert.deepEqual(polarChart('plot r = 1 + cos(phi)'), { problems: [], polar: true, functions: ['1 + cos(phi)'], valid: [true] });
    assert.deepEqual(polarChart('slider phi from 0 to 3, starting at 1\nplot r = 1 + cos(phi)').functions, ['1 + cos(phi)']);
    // theta as before; r = ... with theta and a phase phi keeps phi as a name.
    assert.deepEqual(polarChart('plot r(theta) = 1 + cos(theta)'), { problems: [], polar: true, functions: ['1 + cos(theta)'], valid: [true] });
    assert.deepEqual(polarChart('slider phi from 0 to 3, starting at 1\nplot r = 1 + cos(theta + phi)').functions, ['1 + cos(theta + phi)']);
});

test('polish 6.3.3: in a polar field phi is the angle, unless the chart has a slider phi', () => {
    const plain = SettingsManager.fromJSON({ coordinateSystem: 'polar' }).createMathContext({ memo: false });
    assert.equal(plain.validate('1 + cos(phi)', 'fn1', 'polar').ok, true);
    assert.equal(plain.validate('1 + \\cos(\\varphi)', 'fn1', 'polar').ok, true);
    // The curve in phi is the curve in theta.
    const withPhi = parseChartText('polar\nplot r(theta) = 1 + cos(phi)');
    const ctx = SettingsManager.fromJSON(JSON.parse(JSON.stringify(withPhi.data)) as Data).createMathContext({ memo: false });
    const fn = ctx.functionInfo('r')?.fn;
    assert.ok(fn, 'the curve compiles');
    near(fn(1.2), 1 + Math.cos(1.2), 1e-12);
    // A slider phi keeps its meaning: the curve is a circle of radius 1 + cos(phi).
    const slider = parseChartText('polar\nslider phi from 0 to 3, starting at 1\nplot r(theta) = 1 + cos(phi)');
    const ctx2 = SettingsManager.fromJSON(JSON.parse(JSON.stringify(slider.data)) as Data).createMathContext({ memo: false });
    const fn2 = ctx2.functionInfo('r')?.fn;
    assert.ok(fn2, 'the curve with a slider compiles');
    near(fn2(0.3), 1 + Math.cos(1), 1e-12);
    near(fn2(2.5), 1 + Math.cos(1), 1e-12);
    // In a function of x, phi is no variable.
    const cartesian = SettingsManager.fromJSON({}).createMathContext({ memo: false });
    assert.equal(cartesian.validate('1 + cos(phi)', 'fn1', 'cartesian').ok, false);
});
