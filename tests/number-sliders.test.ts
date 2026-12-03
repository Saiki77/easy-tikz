/* 6.3: Numbers to sliders from a card's "..." menu (src/numberSliders.ts). */
import { assert, near, test } from './_lib';
import {
    NumberChart,
    NumberField,
    SliderPick,
    axisSliderRange,
    functionNumberFields,
    integerSliderRange,
    labelNumberFields,
    numberOffer,
    pickRange,
    planEdits,
    readNumberField,
    sliderEdit,
    sliderRangeFor,
    surfaceNumberFields,
    toolNumberFields,
    writeNumberField,
    writtenNumbers,
} from '../src/numberSliders';
import { MathContext } from '../src/mathcontext';
import type { Annotation, FunctionParameters, PlaneTool, PointsTool, RegionTool, RiemannTool, Tool } from '../src/types';
import { defaultFunction, defaultTool } from '../src/migrate';

const fn = (expression: string, name = 'f1'): FunctionParameters => ({ ...defaultFunction([]), name, expression });
const chartOf = (expression: string): NumberChart => ({ functions: [fn(expression)], functions3D: [], tools: [], annotations: [] });
const exprField = (text: string): NumberField => ({ ref: { kind: 'function', name: 'f1', field: 'expression' }, text, place: null });
const written = (text: string) => writtenNumbers(text).map((n) => n.written);

test('the demo surface: 0.5 and 0.3 in All numbers, the exponents after them', () => {
    const offer = numberOffer(surfaceNumberFields({ expression: '0.5x^2 - 0.3y^2', xDomain: '', yDomain: '', color: 'blue', wireframe: false, opacity: 1, samples: 30 }, 0), ['f1']);
    assert.ok(offer);
    assert.equal(offer.allLabel, 'All numbers (0.5, 0.3)');
    assert.deepEqual(
        offer.all.map((p) => [p.written, p.name]),
        [
            ['0.5', 'a'],
            ['0.3', 'b'],
        ]
    );
    assert.deepEqual(
        offer.items.map((i) => i.label),
        ['0.5 → slider a', '0.3 → slider b', '2 (exponent) in x^2 → slider c', '2 (exponent) in y^2 → slider d']
    );
    assert.deepEqual(
        offer.items.map((i) => i.exponent),
        [false, false, true, true]
    );
});

test('numbers inside names are never numbers', () => {
    assert.deepEqual(written('x2 + f1(3) + P1_x + x_{12} + a_1 + \\log_{10}(x) + \\text{t2}'), ['3']);
    assert.deepEqual(written('P1_x2 * 2'), ['2']);
    assert.equal(numberOffer([exprField('a*x + b')], []), null);
    assert.equal(numberOffer([exprField('')], []), null);
});

test('LaTeX: a fraction of two numbers folds into one, \\cdot, roots and exponents', () => {
    const half = writtenNumbers('\\frac{1}{2}x^2');
    assert.deepEqual(
        half.map((n) => [n.written, n.display, n.value, n.exponent]),
        [
            ['\\frac{1}{2}', '1/2', 0.5, false],
            ['2', '2', 2, true],
        ]
    );
    assert.equal(sliderEdit('\\frac{1}{2}x^2', half[0].span, 'a'), 'a*x^2');
    // 1/3 is no short decimal: its two numbers stay apart.
    assert.deepEqual(written('\\frac{1}{3}x'), ['1', '3']);
    assert.deepEqual(written('\\frac12 x'), ['\\frac12']);
    const dot = writtenNumbers('2\\cdot x');
    assert.equal(sliderEdit('2\\cdot x', dot[0].span, 'a'), 'a\\cdot x');
    const root = writtenNumbers('\\sqrt[3]{x}');
    assert.equal(root[0].exponent, true);
    const e = writtenNumbers('e^{-0.5x} + 2^x');
    assert.deepEqual(
        e.map((n) => [n.written, n.exponent]),
        [
            ['-0.5', true],
            ['2', false],
        ]
    );
    assert.equal(sliderEdit('2\\pi', writtenNumbers('2\\pi')[0].span, 'a'), 'a\\pi');
    const le = writtenNumbers('x \\le -2');
    assert.equal(le[0].value, -2);
    assert.equal(sliderEdit('x \\le -2', le[0].span, 'a'), 'x \\le a');
});

test('a minus is the sign of a number only where it cannot subtract', () => {
    const at = (text: string) => writtenNumbers(text).map((n) => [n.written, n.value]);
    assert.deepEqual(at('-0.5x^2 + 1')[0], ['-0.5', -0.5]);
    assert.deepEqual(at('x^2 - 3')[1], ['3', 3]);
    assert.deepEqual(at('y >= -1'), [['-1', -1]]);
    assert.deepEqual(at('(-1, 2)'), [
        ['-1', -1],
        ['2', 2],
    ]);
    // -2^2 is -(2^2): the minus stays in the text.
    assert.deepEqual(at('-2^2')[0], ['2', 2]);
    assert.deepEqual(at('-3!')[0], ['3', 3]);
    assert.deepEqual(at('-\\frac{1}{2}x')[0], ['-\\frac{1}{2}', -0.5]);
});

test('points: a whole coordinate takes its axis, the place names the point', () => {
    const points = defaultTool('points', { is3D: false, tools: [], functions: [] }) as PointsTool;
    points.source = 'list';
    points.points = '(1, 2); (-3, 2*pi)';
    const offer = numberOffer(toolNumberFields(points), ['P1']);
    assert.ok(offer);
    assert.deepEqual(
        offer.items.map((i) => [i.label, i.pick.range.kind === 'axis' ? i.pick.range.axis : i.pick.range.kind]),
        [
            ['x of point 1: 1 → slider a', 'x'],
            ['y of point 1: 2 → slider b', 'y'],
            ['x of point 2: -3 → slider c', 'x'],
            ['Point 2: 2 → slider d', 'auto'],
        ]
    );
    points.points = '(1, 2)';
    const one = numberOffer(toolNumberFields(points), []);
    assert.ok(one);
    assert.deepEqual(
        one.items.map((i) => i.label),
        ['x: 1 → slider a', 'y: 2 → slider b']
    );
});

// ---------------------------------------------------------------- values stay

const FORMULAS_1 = [
    '0.5x^2 - 0.3x + 1',
    '-0.5x^2 + 2',
    'x^2 - 2x + 2',
    '-2^2 + x',
    '2sin(3x) + 0.5',
    '\\frac{1}{2}x^2 - \\frac{1}{4}',
    '-\\frac{3}{4}x + 1',
    '2\\cdot x + 3',
    '\\sqrt[3]{x + 2}',
    'e^{-0.5x} + 1',
    '3(x + 1)^2 - 4',
    'x^(1/2) + 2',
    '1.5e1 x / 10',
    '2^x - 1',
    '\\frac{1}{3}x^3',
    '(x - 1)(x + 2)/4',
    'abs(x - 2) + 0.25',
    '-x + 4',
    'x/2/3',
    '2\\pi x / 6',
    '3!x',
    '\\left(x - 1\\right)^2 + 0.5',
];
const FORMULAS_2 = ['0.5x^2 - 0.3y^2', '\\frac{1}{2}(x^2 + y^2)', 'sin(2x)cos(0.5y)', '-x^2 - y^2 + 4', '2x + 3y - 12'];
const XS = [-1.3, 0.4, 1.7, 2.9];

/** Equal values, NaN where the formula has none. */
function same(actual: number, expected: number, msg: string): void {
    if (Number.isNaN(expected)) assert.ok(Number.isNaN(actual), msg);
    else near(actual, expected, 1e-9 * Math.max(1, Math.abs(expected)), msg);
}

function valuesAgree(before: string, after: string, params: Array<{ name: string; value: number }>, two: boolean): void {
    const plain = MathContext.create({});
    const ctx = MathContext.create({ parameters: params.map((p) => ({ ...p, min: -100, max: 100, step: 0.01 })) });
    if (two) {
        const f = plain.fn2(before);
        const g = ctx.fn2(after);
        for (const x of XS) for (const y of XS) same(g(x, y), f(x, y), `${before} -> ${after} at (${x}, ${y})`);
    } else {
        const f = plain.fn1(before);
        const g = ctx.fn1(after);
        for (const x of XS) same(g(x), f(x), `${before} -> ${after} at ${x}`);
    }
}

test('every number to a slider keeps every value (one at a time and all at once)', () => {
    for (const [list, two] of [
        [FORMULAS_1, false],
        [FORMULAS_2, true],
    ] as const) {
        for (const src of list) {
            const offer = numberOffer([exprField(src)], []);
            assert.ok(offer, `no numbers in ${src}`);
            for (const item of offer.items) {
                const { edits } = planEdits([item.pick], chartOf(src), [item.pick.name]);
                assert.equal(edits.length, 1, `${src}: ${item.label}`);
                valuesAgree(src, edits[0].after, [{ name: item.pick.name, value: item.pick.value }], two);
            }
            const picks = offer.items.map((i) => i.pick);
            const { edits, made } = planEdits(picks, chartOf(src), picks.map((p) => p.name));
            assert.equal(made.length, picks.length, `${src}: every number made`);
            valuesAgree(
                src,
                edits[0].after,
                picks.map((p) => ({ name: p.name, value: p.value })),
                two
            );
        }
    }
});

test('a number that cannot become a name without changing the formula is not offered', () => {
    // \sin 2x is sin(2x); \sin a x would be sin(a) x.
    assert.equal(numberOffer([exprField('\\sin 2x')], []), null);
    assert.equal(sliderEdit('\\sin 2x', [5, 6], 'a'), null);
});

test('names: taken ones are skipped, exponents come after the numbers', () => {
    const offer = numberOffer([exprField('2x^3 + 5')], ['a', 'f1', 'b']);
    assert.ok(offer);
    assert.deepEqual(
        offer.items.map((i) => [i.pick.written, i.pick.name]),
        [
            ['2', 'c'],
            ['5', 'd'],
            ['3', 'k'],
        ]
    );
    // One number: no "All numbers" (the item itself says it).
    const single = numberOffer([exprField('x^2 + 1')], []);
    assert.ok(single);
    assert.equal(single.all.length, 1);
    assert.equal(single.items.length, 2);
    // Only an exponent: no "All numbers" item.
    const exp = numberOffer([exprField('x^2')], []);
    assert.ok(exp);
    assert.equal(exp.all.length, 0);
    assert.deepEqual(
        exp.items.map((i) => i.label),
        ['2 (exponent) → slider a']
    );
    const many = numberOffer([exprField('1 + 2x + 3x + 4x + 5x')], []);
    assert.ok(many);
    assert.equal(many.allLabel, 'All numbers (1, 2, 3, 4, …)');
});

test('ranges: a factor 0 to 2v, a negative one 2v to 0, a position the axis, a count whole numbers', () => {
    assert.deepEqual(sliderRangeFor(0.5), { min: 0, max: 1, step: 0.01 });
    assert.deepEqual(sliderRangeFor(0.3), { min: 0, max: 1, step: 0.01 });
    assert.deepEqual(sliderRangeFor(-2), { min: -5, max: 0, step: 0.05 });
    assert.deepEqual(sliderRangeFor(0), { min: -1, max: 1, step: 0.02 });
    assert.deepEqual(axisSliderRange(1, -4, 4), { min: -4, max: 4, step: 0.1 });
    assert.deepEqual(axisSliderRange(1.25, -4, 4), { min: -4, max: 4, step: 0.05 });
    // Outside the view: widened to hold the number.
    assert.deepEqual(axisSliderRange(7, -5, 5), { min: -5, max: 7, step: 0.1 });
    assert.deepEqual(integerSliderRange(4), { min: 1, max: 10, step: 1 });
    assert.deepEqual(integerSliderRange(30), { min: 1, max: 100, step: 1 });
    const axes = (axis: 'x' | 'y' | 'z'): [number, number] | null => (axis === 'z' ? [-4, 4] : null);
    assert.deepEqual(pickRange({ value: 1, range: { kind: 'axis', axis: 'z' } }, axes), { min: -4, max: 4, step: 0.1 });
    // No range on that axis: the rule of a factor.
    assert.deepEqual(pickRange({ value: 1, range: { kind: 'axis', axis: 'x' } }, axes), sliderRangeFor(1));
    for (const v of [0.5, 0.3, -2, 6.6, 1 / 8, 1500]) {
        const r = sliderRangeFor(v);
        assert.ok(r.min <= v && v <= r.max, `${v} in range`);
        near((v - r.min) / r.step, Math.round((v - r.min) / r.step), 1e-6, `${v} on the grid`);
    }
});

test('All numbers is one edit of the field, from the right; a field edited since is left alone', () => {
    const chart = chartOf('0.5x^2 - 0.3x');
    const offer = numberOffer([exprField('0.5x^2 - 0.3x')], []);
    assert.ok(offer);
    const { edits, made } = planEdits(offer.all, chart, ['a', 'b']);
    assert.deepEqual(made, [0, 1]);
    assert.deepEqual(edits, [{ ref: { kind: 'function', name: 'f1', field: 'expression' }, before: '0.5x^2 - 0.3x', after: 'a*x^2 - b*x' }]);
    // The number moved since the menu opened: nothing to do.
    const stale = planEdits(offer.all, chartOf('1 + 0.5x^2 - 0.3x'), ['a', 'b']);
    assert.equal(stale.edits.length, 0);
});

test('fields of tools and labels, read and written by reference', () => {
    const region = defaultTool('region', { is3D: false, tools: [], functions: [] }) as RegionTool;
    region.conditions = ['x + y <= 4', 'x >= 0'];
    const curve = defaultTool('curve', { is3D: false, tools: [], functions: [] });
    const plane = defaultTool('plane3D', { is3D: true, tools: [], functions: [] }) as PlaneTool;
    plane.value = '1';
    const riemann = { ...(defaultTool('riemann', { is3D: false, tools: [], functions: [] }) as RiemannTool), from: '0', to: '2', parts: '4' };
    const label: Annotation = { x: '1', y: '2', text: 'P', color: 'black', size: 'normal', anchor: 'above' };
    const chart: NumberChart = { functions: [fn('x^2')], functions3D: [], tools: [region, curve, plane, riemann] as Tool[], annotations: [label] };

    const regionOffer = numberOffer(toolNumberFields(region), []);
    assert.ok(regionOffer);
    assert.deepEqual(
        regionOffer.items.map((i) => i.label),
        ['Condition 1: 4 → slider a', 'Condition 2: 0 → slider b']
    );
    const planeOffer = numberOffer(toolNumberFields(plane), []);
    assert.ok(planeOffer);
    assert.deepEqual(planeOffer.items[0].pick.range, { kind: 'axis', axis: 'z' });
    const riemannOffer = numberOffer(toolNumberFields(riemann), []);
    assert.ok(riemannOffer);
    assert.deepEqual(
        riemannOffer.items.map((i) => [i.label, i.pick.range.kind]),
        [
            ['From: 0 → slider a', 'axis'],
            ['To: 2 → slider b', 'axis'],
            ['Parts: 4 → slider c', 'integer'],
        ]
    );
    const labelOffer = numberOffer(labelNumberFields(label, 0, false), []);
    assert.ok(labelOffer);
    assert.deepEqual(
        labelOffer.items.map((i) => i.label),
        ['x: 1 → slider a', 'y: 2 → slider b']
    );

    const pick = (offer: typeof regionOffer, i: number): SliderPick => offer.items[i].pick;
    const { edits } = planEdits([pick(regionOffer, 1), pick(planeOffer, 0), pick(labelOffer, 0)], chart, ['b', 'h', 'a']);
    for (const e of edits) assert.ok(writeNumberField(e.ref, chart, e.after));
    assert.deepEqual(region.conditions, ['x + y <= 4', 'x >= b']);
    assert.equal(plane.value, 'h');
    assert.equal(label.x, 'a');
    assert.equal(readNumberField({ kind: 'tool', id: plane.id, field: 'value' }, chart), 'h');
    assert.equal(readNumberField({ kind: 'tool', id: 'gone', field: 'value' }, chart), null);
    assert.equal(readNumberField({ kind: 'label', index: 3, field: 'x' }, chart), null);
    assert.deepEqual(functionNumberFields({ ...fn('t', 'f2'), parametric: true, expressionY: '2t' }).map((f) => f.place), ['x(t)', 'y(t)']);
});

test('the same number twice in one place: its neighbours say which', () => {
    const offer = numberOffer([exprField('x^2 - 2x + 2')], []);
    assert.ok(offer);
    assert.deepEqual(
        offer.items.map((i) => i.label),
        ['2 in 2x → slider a', '2 in + 2 → slider b', '2 (exponent) in x^2 → slider c']
    );
});
