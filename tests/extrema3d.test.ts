/*
 * 6.3: the minima, maxima and saddle points of surfaces (src/extrema3d.ts).
 * The maths on known surfaces (and on planes, poles, NaN and degenerate
 * points, which mark nothing), the cap, the words and Full LaTeX both ways,
 * the JSON fields, the points of a chart (inside the box, hidden surfaces,
 * sliders), where the labels go, the export, and the range of a surface
 * that has none of its own (the view, not -5..5 as before).
 */
import { test, assert, near } from './_lib';
import { CriticalPoint, MAX_CRITICAL_POINTS, criticalLabel, criticalPoints, labelRect, labelWidth, LABEL_HEIGHT, placeLabels, surfaceExtrema, surfacePoints } from '../src/extrema3d';
import { parseChartText } from '../src/text/parse';
import { printChartText, writeChartText } from '../src/text/print';
import { fullToWords, wordsToFull } from '../src/text/full';
import { migrateSettings } from '../src/migrate';
import { SettingsManager } from '../src/settings';
import { convexHull, screenCamera, screenPoint } from '../src/box3d';
import { check } from '../src/ai/charttool';
import type { Function3DParameters } from '../src/types';

type Data = Record<string, unknown>;

const CUBIC = (x: number, y: number) => x ** 3 - 3 * x - y ** 3 + 3 * y;
const CUBIC_CHART = [
    '3d',
    'cube',
    'show x from -2 to 2, y from -2 to 2 and z from -5 to 5',
    'plot f(x, y) = x^3 - 3x - y^3 + 3y in viridis, with its extrema and their values',
].join('\n');

const kinds = (points: CriticalPoint[]) => points.map((p) => p.kind);
const at = (points: CriticalPoint[], kind: string, x: number, y: number) => points.find((p) => p.kind === kind && Math.abs(p.x - x) < 1e-4 && Math.abs(p.y - y) < 1e-4);

function chartOf(text: string): { settings: SettingsManager; data: Data } {
    const r = parseChartText(text);
    assert.deepEqual(r.problems, [], text);
    return { settings: SettingsManager.fromJSON(JSON.parse(JSON.stringify(r.data)) as Data), data: r.data };
}

const surfacesOf = (settings: SettingsManager) => settings.serialize().functions3D as Function3DParameters[];

function boxOf(settings: SettingsManager) {
    const math = settings.createMathContext({ memo: false });
    const c = settings.toRendererConfig(math);
    return { math, config: c, box: { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, zmin: c.zmin, zmax: c.zmax } };
}

// ------------------------------------------------------------ the maths

test('extrema3d: x^3 - 3x - y^3 + 3y on [-2, 2]^2 has 1 minimum, 1 maximum and 2 saddle points', () => {
    const r = criticalPoints(CUBIC, [-2, 2], [-2, 2]);
    assert.equal(r.found, 4);
    assert.deepEqual(kinds(r.points), ['min', 'max', 'saddle', 'saddle']);
    const expect: Array<[string, number, number, number]> = [
        ['min', 1, -1, -4],
        ['max', -1, 1, 4],
        ['saddle', 1, 1, 0],
        ['saddle', -1, -1, 0],
    ];
    for (const [kind, x, y, z] of expect) {
        const p = at(r.points, kind, x, y);
        assert.ok(p, `${kind} at (${x}, ${y}): ${JSON.stringify(r.points)}`);
        near(p.z, z, 1e-6, `${kind} z`);
    }
});

test('extrema3d: a bowl has one minimum, a saddle one saddle point, a Gaussian one maximum', () => {
    const bowl = criticalPoints((x, y) => x * x + y * y, [-2, 2], [-2, 2]);
    assert.deepEqual(kinds(bowl.points), ['min']);
    near(bowl.points[0].x, 0, 1e-6);
    near(bowl.points[0].y, 0, 1e-6);
    near(bowl.points[0].z, 0, 1e-9);
    const saddle = criticalPoints((x, y) => x * x - y * y, [-2, 2], [-2, 2]);
    assert.deepEqual(kinds(saddle.points), ['saddle']);
    const bump = criticalPoints((x, y) => Math.exp(-(x * x + y * y)), [-3, 3], [-3, 3]);
    assert.deepEqual(kinds(bump.points), ['max']);
    near(bump.points[0].z, 1, 1e-9);
    // Off the origin and at another scale: (x - 1000)^2 + (y + 500)^2.
    const far = criticalPoints((x, y) => (x - 1000) ** 2 + (y + 500) ** 2, [990, 1010], [-510, -490]);
    assert.deepEqual(kinds(far.points), ['min']);
    near(far.points[0].x, 1000, 1e-5);
    near(far.points[0].y, -500, 1e-5);
    // Large and tiny values: the same points.
    assert.deepEqual(kinds(criticalPoints((x, y) => 1e6 * CUBIC(x, y), [-2, 2], [-2, 2]).points), ['min', 'max', 'saddle', 'saddle']);
    assert.deepEqual(kinds(criticalPoints((x, y) => 1e-9 * (x * x - y * y), [-2, 2], [-2, 2]).points), ['saddle']);
});

test('extrema3d: sin(x) cos(y): maxima where it is 1, minima where it is -1, saddle points on its zeros', () => {
    const small = criticalPoints((x, y) => Math.sin(x) * Math.cos(y), [-3, 3], [-3, 3]);
    assert.deepEqual(kinds(small.points), ['min', 'max', 'saddle', 'saddle']);
    assert.ok(at(small.points, 'max', Math.PI / 2, 0) && at(small.points, 'min', -Math.PI / 2, 0));
    assert.ok(at(small.points, 'saddle', 0, Math.PI / 2) && at(small.points, 'saddle', 0, -Math.PI / 2));
    // On [-4, 4]^2: x = ±pi/2 with y = 0, ±pi (6 extrema); x = 0, ±pi with y = ±pi/2 (6 saddle points).
    const big = criticalPoints((x, y) => Math.sin(x) * Math.cos(y), [-4, 4], [-4, 4]);
    assert.equal(big.found, 12);
    assert.equal(big.points.filter((p) => p.kind === 'saddle').length, 6);
    for (const p of big.points) {
        if (p.kind === 'saddle') near(p.z, 0, 1e-9);
        else near(p.z, p.kind === 'max' ? 1 : -1, 1e-9);
        // Extrema: cos x = 0 and sin y = 0; saddle points: sin x = 0 and cos y = 0.
        const [a, b] = p.kind === 'saddle' ? [Math.sin(p.x), Math.cos(p.y)] : [Math.cos(p.x), Math.sin(p.y)];
        near(a, 0, 1e-6, JSON.stringify(p));
        near(b, 0, 1e-6, JSON.stringify(p));
    }
});

test('extrema3d: a plane, a constant and degenerate points mark nothing; poles and NaN do not break it', () => {
    assert.equal(criticalPoints((x, y) => 2 * x - y + 100, [-2, 2], [-2, 2]).found, 0);
    assert.equal(criticalPoints(() => 3, [-2, 2], [-2, 2]).found, 0);
    // x^4 + y^4: det H = 0 at its minimum (degenerate); x^3 + y^3: a monkey-saddle-like flat point.
    assert.equal(criticalPoints((x, y) => x ** 4 + y ** 4, [-2, 2], [-2, 2]).found, 0);
    assert.equal(criticalPoints((x, y) => x ** 3 + y ** 3, [-2, 2], [-2, 2]).found, 0);
    // A pole on the unit circle: the maximum -1 at the origin, nothing on or next to the pole.
    const pole = criticalPoints((x, y) => 1 / (x * x + y * y - 1), [-2, 2], [-2, 2]);
    assert.deepEqual(kinds(pole.points), ['max']);
    near(pole.points[0].z, -1, 1e-9);
    // NaN outside the unit disc: the top of the hemisphere.
    const dome = criticalPoints((x, y) => Math.sqrt(1 - x * x - y * y), [-2, 2], [-2, 2]);
    assert.deepEqual(kinds(dome.points), ['max']);
    // NaN everywhere, infinite ranges, an empty range.
    assert.equal(criticalPoints(() => NaN, [-2, 2], [-2, 2]).found, 0);
    assert.equal(criticalPoints(CUBIC, [-Infinity, 2], [-2, 2]).found, 0);
    assert.equal(criticalPoints(CUBIC, [2, 2], [-2, 2]).found, 0);
});

test('extrema3d: points outside the domain or the z range are left out', () => {
    // Only x >= 0: the minimum (1, -1) and the saddle point (1, 1).
    assert.deepEqual(kinds(criticalPoints(CUBIC, [0, 2], [-2, 2]).points), ['min', 'saddle']);
    // z from -1 to 1: only the two saddle points at z = 0.
    assert.deepEqual(kinds(criticalPoints(CUBIC, [-2, 2], [-2, 2], { z: [-1, 1] }).points), ['saddle', 'saddle']);
    // On the border of the domain: x^2 + y^2 on [0, 2]^2 still has its minimum at the corner (0, 0).
    assert.deepEqual(kinds(criticalPoints((x, y) => x * x + y * y, [0, 2], [0, 2]).points), ['min']);
});

test('extrema3d: at most 40 points; the minima and maxima first, the count of all', () => {
    const r = criticalPoints((x, y) => Math.sin(3 * x) * Math.cos(3 * y), [-5, 5], [-5, 5]);
    assert.equal(r.points.length, MAX_CRITICAL_POINTS);
    assert.ok(r.found > MAX_CRITICAL_POINTS, String(r.found));
    // Sorted: kinds in order, then from left to right.
    for (let i = 1; i < r.points.length; i++) {
        const order = { min: 0, max: 1, saddle: 2 };
        const [a, b] = [r.points[i - 1], r.points[i]];
        assert.ok(order[a.kind] < order[b.kind] || (order[a.kind] === order[b.kind] && a.x <= b.x), `${i}: ${JSON.stringify([a, b])}`);
    }
    assert.ok(r.points.every((p) => p.kind !== 'saddle'), 'the cap keeps the extrema');
});

test('extrema3d: labels say the kind, with values two decimals at most and no -0', () => {
    assert.equal(criticalLabel({ x: 1, y: -1, z: -4, kind: 'min' }, false), 'min');
    assert.equal(criticalLabel({ x: 1, y: -1, z: -4, kind: 'min' }, true), 'min (1, -1, -4)');
    assert.equal(criticalLabel({ x: Math.PI / 2, y: -1e-12, z: 1, kind: 'max' }, true), 'max (1.57, 0, 1)');
    assert.equal(criticalLabel({ x: 0, y: 0, z: 0, kind: 'saddle' }, true), 'saddle (0, 0, 0)');
});

// ------------------------------------------------------------ words, Full LaTeX, JSON

test('extrema3d: `with its extrema` and `and their values` on a surface, read and printed', () => {
    const line = 'plot f(x, y) = x^3 - 3x - y^3 + 3y in viridis, with its extrema';
    const r = parseChartText(`3d\n${line}`);
    assert.deepEqual(r.problems, []);
    const s = (r.data.functions3D as Data[])[0];
    assert.equal(s.extrema, true);
    assert.ok(!('extremaValues' in s));
    assert.ok(printChartText(r.data).split('\n').includes(line), printChartText(r.data));
    assert.equal(writeChartText(`3d\n${line}`, r.data), `3d\n${line}`);

    const both = 'plot f(x, y) = x^3 - 3x - y^3 + 3y for x from -2 to 2 and y from -2 to 2 in viridis, with its extrema and their values';
    const v = parseChartText(`3d\n${both}`);
    assert.deepEqual(v.problems, []);
    const sv = (v.data.functions3D as Data[])[0];
    assert.deepEqual([sv.extrema, sv.extremaValues, sv.xDomain], [true, true, '-2:2']);
    assert.ok(printChartText(v.data).split('\n').includes(both), printChartText(v.data));
    // The bar form, and `their values` alone (it marks the extrema too).
    const bar = parseChartText('3d\nplot z = x^2 + y^2 | extrema, their values');
    assert.deepEqual(bar.problems, []);
    assert.deepEqual([(bar.data.functions3D as Data[])[0].extrema, (bar.data.functions3D as Data[])[0].extremaValues], [true, true]);
    const alone = parseChartText('3d\nplot z = x^2 + y^2, with their values');
    assert.deepEqual(alone.problems, []);
    assert.equal((alone.data.functions3D as Data[])[0].extrema, true);
    // After other options joined by and: with 30 samples and its extrema and their values.
    const joined = parseChartText('3d\nplot z = x*y, with 30 samples and its extrema and their values');
    assert.deepEqual(joined.problems, []);
    assert.deepEqual([(joined.data.functions3D as Data[])[0].samples, (joined.data.functions3D as Data[])[0].extremaValues], [30, true]);
});

test('extrema3d: the help of a surface names the option; a 2D function still marks only its extrema', () => {
    const bad = parseChartText('3d\nplot z = x*y, sparkly');
    assert.match(bad.problems[0].message, /with its extrema, with its extrema and their values/);
    const twoD = parseChartText('plot f(x) = x^3 - 3x, with its extrema');
    assert.deepEqual(twoD.problems, []);
    assert.equal((twoD.data.functions as Data[])[0].extrema, true);
    assert.equal(parseChartText('plot f(x) = x^3 - 3x, with its extrema and their values').problems.length, 1);
});

test('extrema3d: Full LaTeX writes extrema and extrema values, and reads them back', () => {
    const words = `3d\nplot f(x, y) = x^2 - y^2 in heat, with its extrema and their values`;
    const full = wordsToFull(words);
    assert.match(full, /\\plot\[[^\]]*extrema, extrema values[^\]]*\]/, full);
    const back = parseChartText(full);
    assert.deepEqual(back.problems, []);
    const s = (back.data.functions3D as Data[])[0];
    assert.deepEqual([s.extrema, s.extremaValues, s.colormap], [true, true, 'heat']);
    assert.match(fullToWords(full), /their values/);
    // Only extrema.
    const one = parseChartText(wordsToFull('3d\nplot z = x*y, with its extrema'));
    assert.deepEqual(one.problems, []);
    assert.equal((one.data.functions3D as Data[])[0].extrema, true);
    assert.ok(!('extremaValues' in (one.data.functions3D as Data[])[0]));
});

test('extrema3d: the JSON fields: kept when true, dropped otherwise; old surfaces unchanged', () => {
    const m = migrateSettings({ v: 4, dimension: true, functions3D: [{ expression: 'x*y', extrema: true, extremaValues: true }, { expression: 'x', extrema: 'yes', extremaValues: false }] });
    const [a, b] = m.functions3D as Data[];
    assert.deepEqual([a.extrema, a.extremaValues], [true, true]);
    assert.ok(!('extrema' in b) && !('extremaValues' in b));
    // Values without extrema stay a field the words print as it is.
    const r = parseChartText('3d\nplot z = x*y, extremaValues=true');
    assert.deepEqual(r.problems, []);
    assert.ok(printChartText(r.data).includes('extremaValues=true'), printChartText(r.data));
});

// ------------------------------------------------------------ the range of a surface

test('extrema3d: a surface without a range of its own follows the view (6.2.5 read -5..5)', () => {
    const { data, settings } = chartOf(['3d', 'cube', 'show x from -2 to 2, y from -2 to 2 and z from -5 to 5', 'plot f(x, y) = x^3 - 3x - y^3 + 3y in viridis'].join('\n'));
    const s = (data.functions3D as Data[])[0];
    assert.ok(!('xDomain' in s) && !('yDomain' in s), JSON.stringify(s));
    assert.deepEqual([surfacesOf(settings)[0].xDomain, surfacesOf(settings)[0].yDomain], ['', '']);
    const code = settings.generateTikzCode();
    assert.match(code, /domain=-2:2, y domain=-2:2/, code);
    assert.ok(!/domain=-5:5/.test(code), code);
    // Its own range stays its own, and a stored -5:5 (an older full block) stays -5:5.
    const own = chartOf('3d\nshow x from -2 to 2, y from -2 to 2 and z from -5 to 5\nplot f(x, y) = x*y for x from -1 to 1 and y from 0 to 2');
    assert.match(own.settings.generateTikzCode(), /domain=-1:1, y domain=0:2/);
    const old = SettingsManager.fromJSON({ v: 4, dimension: true, xmin: -2, xmax: 2, functions3D: [{ expression: 'x*y', xDomain: '-5:5', yDomain: '-5:5' }] });
    assert.equal(surfacesOf(old)[0].xDomain, '-5:5');
    // The + Add recipe makes a surface that follows the view too, and prints no range.
    const printed = printChartText(parseChartText('3d\nplot z = x*y').data);
    assert.ok(!/from -5 to 5/.test(printed), printed);
});

// ------------------------------------------------------------ a chart's points

test('extrema3d: the points of a chart: shown surfaces with Extrema on, inside the box, sliders read', () => {
    const { settings } = chartOf(CUBIC_CHART);
    const { math, box } = boxOf(settings);
    const { list, issues } = surfaceExtrema(surfacesOf(settings), math, box);
    assert.deepEqual(issues, []);
    assert.equal(list.length, 1);
    assert.deepEqual(kinds(list[0].points), ['min', 'max', 'saddle', 'saddle']);
    assert.equal(list[0].source, 'f');
    // A smaller z range leaves the extrema at -4 and 4 out; a hidden surface or one without Extrema marks nothing.
    assert.deepEqual(kinds(surfaceExtrema(surfacesOf(settings), math, { ...box, zmin: -1, zmax: 1 }).list[0].points), ['saddle', 'saddle']);
    const surfaces = surfacesOf(settings);
    assert.equal(surfaceExtrema([{ ...surfaces[0], hidden: true }], math, box).list.length, 0);
    assert.equal(surfaceExtrema([{ ...surfaces[0], extrema: false }], math, box).list.length, 0);
    // A surface on x from 0 to 5 within a view from -2 to 2: only x in [0, 2].
    assert.deepEqual(kinds(surfaceExtrema([{ ...surfaces[0], xDomain: '0:5' }], math, box).list[0].points), ['min', 'saddle']);
    // A slider moves the points: the bowl (x - a)^2 + y^2 has its minimum at x = a.
    for (const a of [-1, 0.5, 1.25]) {
        const { settings: s2 } = chartOf(`3d\nslider a from -2 to 2, starting at ${a}\nshow x from -2 to 2, y from -2 to 2 and z from -1 to 9\nplot g(x, y) = (x - a)^2 + y^2, with its extrema`);
        const b2 = boxOf(s2);
        const p = surfaceExtrema(surfacesOf(s2), b2.math, b2.box).list[0].points;
        assert.deepEqual(kinds(p), ['min'], String(a));
        near(p[0].x, a, 1e-6, `slider a = ${a}`);
    }
    // Many points: an info problem says how many were found.
    const { settings: many } = chartOf('3d\nshow x from -5 to 5, y from -5 to 5 and z from -2 to 2\nplot w(x, y) = sin(3x) cos(3y), with its extrema');
    const mb = boxOf(many);
    const capped = surfaceExtrema(surfacesOf(many), mb.math, mb.box);
    assert.equal(capped.list[0].points.length, MAX_CRITICAL_POINTS);
    assert.equal(capped.issues.length, 1);
    assert.equal(capped.issues[0].severity, 'info');
    assert.match(capped.issues[0].message, /critical points found; the first 40 are marked/);
});

test('extrema3d: the points are cached by formula, ranges and the sliders the formula reads', () => {
    const { settings } = chartOf(CUBIC_CHART);
    const { math, box } = boxOf(settings);
    const surface = surfacesOf(settings)[0];
    const a = surfacePoints(surface, math, box);
    const b = surfacePoints(surface, math, box);
    assert.ok(a && a === b, 'the same result object from the cache');
    const c = surfacePoints(surface, math, { ...box, xmin: 0 });
    assert.ok(c && c !== a);
    assert.equal(surfacePoints({ ...surface, expression: '' }, math, box), null);
    assert.equal(surfacePoints({ ...surface, expression: 'x +* y' }, math, box), null);
});

// ------------------------------------------------------------ labels

test('extrema3d: labels keep off each other, off the dots and inside the chart', () => {
    // Two points side by side: the second label goes elsewhere.
    const items = [
        { x: 100, y: 100, r: 5.5, text: 'saddle (1, 1, 0)' },
        { x: 110, y: 104, r: 5.5, text: 'saddle (-1, -1, 0)' },
    ];
    const sides = placeLabels(items, { x0: 0, y0: 0, x1: 400, y1: 300 });
    assert.equal(sides[0], 'ne');
    assert.notEqual(sides[1], 'ne');
    const boxes = items.map((it, i) => labelRect(it, sides[i], labelWidth(it.text), LABEL_HEIGHT));
    const meet = (a: typeof boxes[0], b: typeof boxes[0]) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    assert.ok(!meet(boxes[0], boxes[1]), JSON.stringify(boxes));
    // At the right edge of the chart a label goes to the left.
    assert.equal(placeLabels([{ x: 395, y: 150, r: 5.5, text: 'max' }], { x0: 0, y0: 0, x1: 400, y1: 300 })[0], 'nw');
    // At the top: below.
    assert.equal(placeLabels([{ x: 200, y: 4, r: 5.5, text: 'min' }], { x0: 0, y0: 0, x1: 400, y1: 300 })[0], 'se');
});

test('extrema3d: the export marks the same points in the kind colours, labels on the preview sides', () => {
    const { settings } = chartOf(CUBIC_CHART);
    const code = settings.generateTikzCode();
    assert.match(code, /% f: its extrema/);
    const marks = code.split('\n').filter((l) => l.startsWith('\\addplot3[only marks, mark=*, mark size=2.8pt'));
    assert.equal(marks.length, 4, code);
    assert.ok(marks[0].includes('etBlue') && marks[0].includes('{(1,-1,-4)}'), marks[0]);
    assert.ok(marks[1].includes('etRed') && marks[1].includes('{(-1,1,4)}'), marks[1]);
    assert.ok(marks[2].includes('etOrange') && marks[3].includes('etOrange'), marks.join('\n'));
    for (const label of ['{min (1, -1, -4)}', '{max (-1, 1, 4)}', '{saddle (-1, -1, 0)}', '{saddle (1, 1, 0)}']) assert.ok(code.includes(label), `${label}\n${code}`);
    // The anchors follow placeLabels on the preview's camera.
    const { math, config } = boxOf(settings);
    const cam = screenCamera(config);
    const pts = surfaceExtrema(config.functions3D, math, config).list[0].points;
    const sides = placeLabels(
        pts.map((p) => {
            const q = screenPoint(cam, p.x, p.y, p.z);
            return { x: q.sx, y: q.sy, r: 5.5, text: criticalLabel(p, true) };
        }),
        { x0: 0, y0: 0, x1: config.width, y1: config.height }
    );
    const anchors = code.split('\n').filter((l) => l.startsWith('\\node') && /\{(min|max|saddle) \(/.test(l)).map((l) => /anchor=([a-z ]+),/.exec(l)?.[1]);
    const ANCHOR: Record<string, string> = { ne: 'south west', nw: 'south east', se: 'north west', sw: 'north east', e: 'west', w: 'east', n: 'south', s: 'north' };
    assert.deepEqual(anchors, sides.map((s) => ANCHOR[s]));
    // Without values: the kind words only. Without Extrema: no marks.
    const plain = chartOf(CUBIC_CHART.replace(' and their values', '')).settings.generateTikzCode();
    assert.ok(plain.includes('{min}') && plain.includes('{saddle}') && !plain.includes('{min ('), plain);
    assert.ok(!chartOf(CUBIC_CHART.replace(', with its extrema and their values', '')).settings.generateTikzCode().includes('its extrema'));
});

test('extrema3d: the screen camera is the preview camera of the export (same direction to the viewer)', () => {
    const { settings } = chartOf(CUBIC_CHART);
    const { config } = boxOf(settings);
    const cam = screenCamera(config);
    // The middle of the box lands in the middle of the chart (20 below it, room for the title).
    const mid = screenPoint(cam, 0, 0, 0);
    near(mid.sx, config.width / 2, 1e-9);
    near(mid.sy, config.height / 2 + 20, 1e-9);
    // A higher point is higher on screen.
    assert.ok(screenPoint(cam, 0, 0, 4).sy < mid.sy);
});

test('extrema3d: the AI checker lists the points it marks', () => {
    const report = check(parseChartText(CUBIC_CHART).data);
    const text = report.lines.join('\n');
    assert.match(text, /f with its extrema: min \(1, -1, -4\); max \(-1, 1, 4\); saddle \(-1, -1, 0\); saddle \(1, 1, 0\)/, text);
    assert.deepEqual(report.errors, []);
    assert.ok(![...report.errors, ...report.infos].some((n) => /extrema/.test(n)), [...report.errors, ...report.infos].join('\n'));
});

test('extrema3d: surfaces are clipped to the outline of the box: the hull of its corners on screen', () => {
    const { settings } = chartOf(CUBIC_CHART);
    const { config } = boxOf(settings);
    const cam = screenCamera(config);
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => screenPoint(cam, c & 1 ? 2 : -2, c & 2 ? 2 : -2, c & 4 ? 5 : -5));
    const hull = convexHull(corners);
    // Seen from a general view a box shows six corners on its outline; the other two are inside it.
    assert.equal(hull.length, 6);
    const inside = (p: { sx: number; sy: number }) =>
        hull.every((a, i) => {
            const b = hull[(i + 1) % hull.length];
            return (b.sx - a.sx) * (p.sy - a.sy) - (b.sy - a.sy) * (p.sx - a.sx) >= -1e-9;
        });
    for (const c of corners) assert.ok(inside(c), JSON.stringify(c));
    // The middle of the box is inside, a point far above it is not.
    assert.ok(inside(screenPoint(cam, 0, 0, 0)));
    assert.ok(!inside(screenPoint(cam, 0, 0, 40)));
    assert.equal(convexHull([{ sx: 0, sy: 0 }, { sx: NaN, sy: 1 }]).length, 1);
});
