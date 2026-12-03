/*
 * 6.3: labels put in place by hand (src/places.ts). A `place ... at (x, y)`
 * line per moved label: the title, the axis names, the legend and the
 * labels of objects (`the label of P1`, `label 2 of P1`). They read into
 * the chart field `places`, print back (after the objects), keep their
 * place in a rewritten block, work in Full LaTeX (\place[at={(x, y)}]{...})
 * and in a person's own words; the scene puts a placed label of an object
 * at its point and the other labels keep off it; the export puts every
 * placed label at the same point (axis cs).
 */
import { test, assert, near } from './_lib';
import { parseChartText } from '../src/text/parse';
import { printChartText, printFullText, printWordsText, writeChartText } from '../src/text/print';
import { wordsToFull, setChartLanguage } from '../src/text/full';
import { canonical, minimize } from '../src/chartdata';
import { setChartWords } from '../src/text/words';
import { SettingsManager } from '../src/settings';
import { computeScene2D, labelMetricsFor } from '../src/scene';
import { keepOuts, labelKey, labelPlaces, nearView, placeLine, placesOf, prunePlaces, readKey, readPlace, renamePlaces, roundPlace } from '../src/places';

type Data = Record<string, unknown>;

const BASE = [
    'show x from 0 to 10.5 and y from 0 to 3.4',
    'size 9 x 5',
    'title Symmetric projectile',
    'xlabel Position $x$ in m',
    'ylabel Height $y$ in m',
    'plot h(x) = x - 0.0981x^2 in teal, thick, from x = 0 to 10.19, with the legend "Trajectory"',
    'mark (0, 0), labelled "$P_0$"',
    'mark (5.1, 2.55) in red, labelled "$h_{max}$"',
];

const PLACED = [
    ...BASE,
    'place the title at (5.2, 3.2)',
    'place the x axis name at (9, 0.3)',
    'place the y axis name at (0.6, 3)',
    'place the legend at (8.5, 2.6)',
    'place the label of P2 at (6.4, 2.9)',
];

function parsed(text: string): Data {
    const r = parseChartText(text);
    assert.deepEqual(r.problems, [], text);
    return r.data;
}

const same = (a: Data, b: Data) => canonical(a) === canonical(b);

// ---------------------------------------------------------------- the key and the line

test('places: the keys of the chart labels and of object labels', () => {
    assert.deepEqual(readKey('title'), { kind: 'title' });
    assert.deepEqual(readKey('legend'), { kind: 'legend' });
    assert.deepEqual(readKey('label of P1'), { kind: 'label', name: 'P1', k: 1 });
    assert.deepEqual(readKey('label 3 of f'), { kind: 'label', name: 'f', k: 3 });
    assert.equal(readKey('label 1 of f'), null, 'label 1 is written `label of`');
    assert.equal(readKey('the title'), null);
    assert.equal(labelKey('P1'), 'label of P1');
    assert.equal(labelKey('P1', 2), 'label 2 of P1');
    assert.deepEqual(placesOf({ title: [1, 2], nonsense: [1, 2], legend: [1, 'a'], 'label of P1': [3, 4, 5] }), { title: [1, 2] });
});

test('places: a place line reads its key and its two numbers, `the` and the hyphen optional', () => {
    assert.deepEqual(readPlace('the title at (2.5, 27)'), { key: 'title', at: [2.5, 27] });
    assert.deepEqual(readPlace('title at (2.5,27)'), { key: 'title', at: [2.5, 27] });
    assert.deepEqual(readPlace('the x-axis name at (-1e-3, .5)'), { key: 'x axis name', at: [-0.001, 0.5] });
    assert.deepEqual(readPlace('the Y axis name at (0.3, 26)'), { key: 'y axis name', at: [0.3, 26] });
    const label = readPlace('label 2 of P1 at (4, 1.5)');
    assert.equal(label?.key, 'label 2 of P1');
    assert.equal(label?.name, 'P1');
    assert.equal('label 2 of P1 at (4, 1.5)'.slice(label?.nameAt ?? 0, (label?.nameAt ?? 0) + 2), 'P1');
    assert.equal(readPlace('the label 1 of P1 at (1, 2)')?.key, 'label of P1');
    assert.equal(readPlace('the title at (a, 2)'), null, 'numbers only');
    assert.equal(readPlace('the subtitle at (1, 2)'), null);
    assert.equal(readPlace('the title (1, 2)'), null);
    assert.equal(placeLine('label 2 of P1', [4, 1.5]), 'place label 2 of P1 at (4, 1.5)');
    assert.equal(placeLine('x axis name', [-0, 0.1]), 'place the x axis name at (0, 0.1)');
});

test('places: rename, prune, round, and a point far outside the view comes to the edge of the band around it', () => {
    const p = { title: [1, 2], 'label of P1': [3, 4], 'label 2 of P1': [5, 6], 'label of f': [0, 0] } as Record<string, [number, number]>;
    assert.deepEqual(Object.keys(renamePlaces(p, 'P1', 'Q')), ['title', 'label of Q', 'label 2 of Q', 'label of f']);
    assert.deepEqual(Object.keys(prunePlaces(p, new Set(['f']))), ['title', 'label of f']);
    assert.deepEqual(roundPlace({ x: 2.34567, y: -0.0004 }, 2), [2.35, 0]);
    const v = { xmin: 0, xmax: 10, ymin: 0, ymax: 5 };
    assert.deepEqual(nearView({ x: 50, y: -50 }, v), { x: 12.5, y: -1.25 });
    assert.deepEqual(nearView({ x: 5, y: 2 }, v), { x: 5, y: 2 });
    assert.equal(labelPlaces(p).get('P1#2')?.x, 5);
});

// ---------------------------------------------------------------- words

test('places: the lines read into the field `places`, in the chart numbers', () => {
    const data = parsed(PLACED.join('\n'));
    assert.deepEqual(data.places, {
        title: [5.2, 3.2],
        'x axis name': [9, 0.3],
        'y axis name': [0.6, 3],
        legend: [8.5, 2.6],
        'label of P2': [6.4, 2.9],
    });
});

test('places: problems name the line and the column (a form it cannot read, an object the chart has not)', () => {
    const bad = parseChartText([...BASE, 'place the title at 2, 3', 'place the label of Q7 at (1, 2)', 'place label 2 of h at (1, 2)'].join('\n'));
    assert.equal(bad.problems.length, 2, JSON.stringify(bad.problems));
    assert.equal(bad.problems[0].line, BASE.length + 1);
    assert.equal(bad.problems[0].column, 1);
    assert.equal(bad.problems[1].line, BASE.length + 2);
    assert.equal(bad.problems[1].column, 'place the label of '.length + 1);
    assert.match(bad.problems[1].message, /Q7/);
    // A function called place is still a function.
    const fn = parsed('place(x) = x^2');
    assert.equal((fn.functions as Data[])[0].name, 'place');
});

test('places: printed after the objects, read back as the same chart; a rewrite keeps every other line', () => {
    const data = parsed(PLACED.join('\n'));
    const printed = printWordsText(data);
    const lines = printed.split('\n');
    assert.ok(same(parsed(printed), data), printed);
    const first = lines.findIndex((l) => l.startsWith('place '));
    assert.ok(first > lines.findIndex((l) => l.includes('labelled "$h_{max}$"')), printed);
    assert.deepEqual(lines.slice(first), PLACED.slice(BASE.length));
    // Unchanged: the block stays as written.
    assert.equal(writeChartText(PLACED.join('\n'), data), PLACED.join('\n'));
    // A new place goes at the end; a changed one stays where it was; a removed one goes.
    const moved = { ...data, places: { ...(data.places as Data), 'label of P1': [0.4, 0.3] } };
    const out = writeChartText(PLACED.join('\n'), moved);
    assert.ok(same(parsed(out), moved), out);
    assert.equal(out.split('\n').slice(0, BASE.length).join('\n'), BASE.join('\n'));
    assert.equal(out.split('\n').pop(), 'place the label of P1 at (0.4, 0.3)');
    const fresh = writeChartText(BASE.join('\n'), { ...parsed(BASE.join('\n')), places: { title: [5, 3] } });
    assert.deepEqual(fresh.split('\n'), [...BASE, 'place the title at (5, 3)']);
    const removed = { ...data, places: { title: [5.2, 3.2] } };
    assert.deepEqual(writeChartText(PLACED.join('\n'), removed).split('\n'), [...BASE, 'place the title at (5.2, 3.2)']);
    const none = { ...data };
    delete none.places;
    assert.deepEqual(writeChartText(PLACED.join('\n'), none).split('\n'), BASE);
});

test('places: JSON keeps them, minimize keeps them, a field the lines cannot say is a set line', () => {
    const data = parsed(PLACED.join('\n'));
    const json = JSON.parse(JSON.stringify(SettingsManager.fromJSON(data).serialize())) as Data;
    assert.deepEqual(json.places, data.places);
    assert.deepEqual(minimize(data).places, data.places);
    const odd = { ...parsed(BASE.join('\n')), places: { title: [1, 2], somewhere: [3, 4] } };
    const printed = printWordsText(odd);
    assert.ok(same(parsed(printed), odd), printed);
    assert.match(printed, /^set places = /m);
});

test('places: Full LaTeX writes \\place[at={(x, y)}]{...} and reads it back', () => {
    const data = parsed(PLACED.join('\n'));
    const full = printFullText(data);
    assert.match(full, /^\\place\[at=\{\(5\.2, 3\.2\)\}\]\{title\}$/m, full);
    assert.match(full, /^\\place\[at=\{\(6\.4, 2\.9\)\}\]\{label of P2\}$/m, full);
    assert.ok(full.indexOf('\\place') > full.indexOf('\\mark'), 'after the objects');
    assert.ok(same(parseChartText(full).data, data), full);
    assert.deepEqual(parseChartText(full).problems, []);
    // TikZ's way and a label number.
    const tikz = parseChartText(['\\begin{chart}', '\\mark{(1, 2)}', '\\place at (3, 1) {label of P1}', '\\place[at={(0.5, 0.5)}]{label 2 of P1}', '\\end{chart}'].join('\n'));
    assert.deepEqual(tikz.problems, []);
    assert.deepEqual(tikz.data.places, { 'label of P1': [3, 1], 'label 2 of P1': [0.5, 0.5] });
    // A Full LaTeX block keeps its form when a place changes.
    const moved = { ...data, places: { ...(data.places as Data), title: [5, 3.3] } };
    const out = writeChartText(full, moved);
    assert.match(out, /^\\place\[at=\{\(5, 3\.3\)\}\]\{title\}$/m, out);
    assert.ok(same(parseChartText(out).data, moved), out);
    // The words block in Full LaTeX.
    assert.ok(same(parseChartText(wordsToFull(PLACED.join('\n'))).data, data));
    setChartLanguage('full');
    try {
        assert.ok(printChartText(data).includes('\\place['));
    } finally {
        setChartLanguage('words');
    }
});

test('places: in a person\'s own words (place = put), read and written', () => {
    setChartWords({ words: { place: ['put'], at: ['bei'] }, bundles: [], write: 'yours' });
    try {
        const data = parseChartText([...BASE, 'put the title bei (5, 3)', 'put label 2 of P1 bei (1, 1)'].join('\n'));
        assert.deepEqual(data.problems, []);
        assert.deepEqual(data.data.places, { title: [5, 3], 'label 2 of P1': [1, 1] });
        const printed = printWordsText(data.data);
        assert.match(printed, /^put the title bei \(5, 3\)$/m, printed);
        assert.ok(same(parseChartText(printed).data, data.data));
    } finally {
        setChartWords(null);
    }
});

// ---------------------------------------------------------------- the scene

/** The scene of a text chart, as the preview and the export ask for it. */
function sceneOf(text: string, opts: { autoSpots?: boolean } = {}) {
    const settings = SettingsManager.fromJSON(parsed(text));
    const math = settings.createMathContext({ memo: false });
    const config = settings.toRendererConfig(math);
    const view = { xmin: config.xmin, xmax: config.xmax, ymin: config.ymin, ymax: config.ymax };
    const metrics = labelMetricsFor(config.paperWidthCm ?? 10, config.paperHeightCm ?? 10);
    const scene = computeScene2D({
        functions: config.functions,
        tools: config.tools,
        math,
        view,
        grid: { nx: 120, ny: 120 },
        axisStyle: config.axisStyle,
        polar: false,
        labelMetrics: metrics,
        places: labelPlaces(config.places),
        keepOut: keepOuts(config.places, { title: config.title }),
        autoSpots: opts.autoSpots,
    });
    return { scene, view, metrics };
}

const TWO = ['show x from 0 to 6 and y from 0 to 4', 'size 10 x 6', 'mark (1, 1), labelled "Alpha"', 'mark (3, 1), labelled "Beta"'];

test('places: the scene centres a placed label on its point and tells where it would go; the others keep their place', () => {
    const free = sceneOf(TWO.join('\n')).scene;
    const beta = free.items.find((i) => i.source === 'P2')?.texts[0];
    assert.ok(beta && !beta.placed && beta.nth === 1);
    const { scene } = sceneOf([...TWO, 'place the label of P1 at (5, 3.5)'].join('\n'), { autoSpots: true });
    const alpha = scene.items.find((i) => i.source === 'P1')?.texts[0];
    assert.ok(alpha);
    assert.equal(alpha.placed, true);
    assert.equal(alpha.anchor, 'center');
    assert.equal(alpha.offset, undefined);
    near(alpha.x, 5);
    near(alpha.y, 3.5);
    assert.ok(alpha.auto, 'where the chart would put it');
    const freeAlpha = free.items.find((i) => i.source === 'P1')?.texts[0];
    near(alpha.auto?.x ?? NaN, freeAlpha?.x ?? NaN);
    assert.equal(alpha.auto?.anchor, freeAlpha?.anchor);
    // Beta stays where it was: far from the placed label, nothing changed for it.
    const after = scene.items.find((i) => i.source === 'P2')?.texts[0];
    assert.equal(after?.anchor, beta.anchor);
    // Without autoSpots no second layout runs.
    assert.equal(sceneOf([...TWO, 'place the label of P1 at (5, 3.5)'].join('\n')).scene.items.find((i) => i.source === 'P1')?.texts[0].auto, undefined);
});

test('places: the other labels keep off a placed label and off a placed title', () => {
    const free = sceneOf(TWO.join('\n'));
    const beta = free.scene.items.find((i) => i.source === 'P2')?.texts[0];
    assert.ok(beta);
    // Alpha, or a title, put right on the spot Beta takes by itself: Beta goes elsewhere.
    for (const lines of [[`place the label of P1 at (${beta.x + 0.35}, ${beta.y + 0.18})`], [`title Beta Beta`, `place the title at (${beta.x + 0.35}, ${beta.y + 0.18})`]]) {
        const { scene } = sceneOf([...TWO, ...lines].join('\n'));
        const moved = scene.items.find((i) => i.source === 'P2')?.texts[0];
        assert.ok(moved);
        assert.ok(moved.anchor !== beta.anchor || JSON.stringify(moved.offset) !== JSON.stringify(beta.offset), `${lines.join(' / ')}: Beta did not move (${moved.anchor})`);
    }
});

// ---------------------------------------------------------------- the export

test('places: the export centres each placed label on its point (axis cs), as the preview draws it', () => {
    const code = SettingsManager.fromJSON(parsed(PLACED.join('\n'))).generateTikzCode();
    assert.match(code, /title style=\{at=\{\(axis cs:5\.2,3\.2\)\}, anchor=center\}, every axis title shift=0pt/, code);
    assert.match(code, /xlabel style=\{at=\{\(axis cs:9,0\.3\)\}, anchor=center\}/);
    assert.match(code, /ylabel style=\{at=\{\(axis cs:0\.6,3\)\}, anchor=center\}/);
    assert.match(code, /legend style=\{font=\\footnotesize, at=\{\(axis cs:8\.5,2\.6\)\}, anchor=center\}/);
    assert.doesNotMatch(code, /legend pos=/);
    const node = /^\\node\[([^\]]*)\] at \(axis cs:6\.4,2\.9\) \{\$h_\{max\}\$\};$/m.exec(code);
    assert.ok(node, code);
    assert.match(node[1], /anchor=center/);
    assert.doesNotMatch(node[1], /shift/);
    // A placed label far outside the view comes to the edge of the band around it; it is never dropped.
    const far = SettingsManager.fromJSON(parsed([...BASE, 'place the label of P1 at (500, -40)', 'place the title at (5, 99)'].join('\n'))).generateTikzCode();
    assert.match(far, /^\\node\[[^\]]*anchor=center[^\]]*\] at \(axis cs:13\.125,-0\.85\) \{\$P_0\$\};$/m, far);
    assert.match(far, /title style=\{at=\{\(axis cs:5,4\.25\)\}/);
    // Without places the export is what it was.
    const plain = SettingsManager.fromJSON(parsed(BASE.join('\n'))).generateTikzCode();
    assert.doesNotMatch(plain, /axis cs:[^)]*\)\}, anchor=center/);
    assert.match(plain, /legend pos=/);
});

test('places: a clean look placed name drops its own place (no xshift, no title lift)', () => {
    const text = ['show x from -1 to 5 and y from -1 to 25', 'look clean', 'title Speed', 'xlabel Time $t$', 'ylabel Distance', 'plot f(x) = x^2', 'place the y axis name at (1, 20)', 'place the x axis name at (4, 2)', 'place the title at (2, 24)'];
    const r = parseChartText(text.join('\n'));
    const data = { ...r.data, look: 'clean' };
    const code = SettingsManager.fromJSON(data).generateTikzCode();
    assert.match(code, /ylabel style=\{at=\{\(axis cs:1,20\)\}, anchor=center\}/, code);
    assert.doesNotMatch(code, /axis description cs:[^)]*,1\)\}, anchor=south/);
    assert.doesNotMatch(code, /anchor=west, xshift=3pt/);
    assert.doesNotMatch(code, /title style=\{yshift/);
});

test('places: the labels of a function\'s extrema are label 1, 2, ... of the function, left to right', () => {
    const text = ['show x from -3 to 3 and y from -4 to 4', 'plot f(x) = x^3 - 3x with its extrema'];
    const free = sceneOf(text.join('\n')).scene.items.find((i) => i.source === 'f');
    assert.ok(free && free.texts.length === 2, JSON.stringify(free?.texts.map((t) => t.text)));
    assert.deepEqual(free.texts.map((t) => t.nth), [1, 2]);
    const { scene } = sceneOf([...text, 'place label 2 of f at (2, -3.5)'].join('\n'));
    const f = scene.items.find((i) => i.source === 'f');
    assert.ok(f);
    assert.equal(f.texts[0].placed, undefined);
    assert.equal(f.texts[1].placed, true);
    near(f.texts[1].x, 2);
    near(f.texts[1].y, -3.5);
});

test('places: a long y name over an axis at the left edge moves in (xshift), as the preview keeps it on its canvas; one over the middle stays', () => {
    const code = (lines: string[], extra: Data) => SettingsManager.fromJSON({ ...parsed(lines.join('\n')), ...extra }).generateTikzCode();
    const edge = ['show x from 0 to 5 and y from 0 to 25', 'ylabel Distance $s$ in m', 'plot f(x) = x^2'];
    const clean = code(edge, { look: 'clean' });
    const shift = /ylabel style=\{at=\{\(axis description cs:0,1\)\}, anchor=south, xshift=([\d.]+)pt, yshift=3pt\}/.exec(clean);
    assert.ok(shift && Number(shift[1]) > 10, clean);
    assert.match(code(edge, { look: 'classic', axis_style: 'middle' }), /ylabel style=\{anchor=south, xshift=[\d.]+pt\}/);
    const middle = ['show x from -5 to 5 and y from 0 to 25', 'ylabel Distance $s$ in m', 'plot f(x) = x^2'];
    assert.doesNotMatch(code(middle, { look: 'clean' }), /xshift=[\d.]+pt, yshift=3pt/);
    assert.match(code(middle, { look: 'classic', axis_style: 'middle' }), /ylabel style=\{anchor=south\}/);
});
