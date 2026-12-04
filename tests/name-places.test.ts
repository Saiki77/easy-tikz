/*
 * 6.3.1: where the axis names stand. The chart fields axis_label_place_x
 * and axis_label_place_y: 'end' (at the end of the axis: x right of it,
 * y upright above it) or 'beside' (beside the numbers, outside the plot:
 * x centred below, y turned at the left); left out, Auto, as up to 6.3.0.
 * The export writes each place as the preview draws it, in both looks; a
 * name put in place by hand keeps its point and gets the turn of its place.
 */
import { test, assert } from './_lib';
import { parseChartText } from '../src/text/parse';
import { printChartText, printFullText, writeChartText } from '../src/text/print';
import { canonical, minimize } from '../src/chartdata';
import { readBlock } from '../src/blockjson';
import { ChartWords, NO_WORDS, clean, setChartWords } from '../src/text/words';
import { SettingsManager } from '../src/settings';
import { NAME_PLACE_CHOICES, namePlaceChoice, namePlaceOf, namePlaces } from '../src/look';

type Data = Record<string, unknown>;

function parsed(text: string): Data {
    const r = parseChartText(text);
    assert.deepEqual(r.problems, [], text);
    return r.data;
}

/** The user's bar chart in short: y from 0, so the x axis lies on the bottom edge (through 0), x from 0.5 (the y axis at the left edge). */
const BARS = ['show x from 0.5 to 4.5 and y from 0 to 1.1', 'size 11.5 x 4.6', 'xlabel Key $j$', 'ylabel Gewicht $\\alpha_{ij}$'];
/** Axes through the middle. */
const MIDDLE = ['show x from -3 to 3 and y from -2 to 4', 'size 8 x 6', 'xlabel Time $t$', 'ylabel Height $h$', 'plot f(x) = x^2 - 1'];

const tikz = (lines: string[], extra: Data) => SettingsManager.fromJSON({ ...parsed(lines.join('\n')), ...extra }).generateTikzCode();

test('Auto is the place of 6.3.0, the chart field wins', () => {
    const v = { xmin: 0.5, xmax: 4.5, ymin: 0, ymax: 1 };
    // Clean: the x axis through 0 (on the bottom edge) has its name at its end; the y axis at the left edge beside its numbers.
    assert.deepEqual(namePlaces(true, 'middle', v), { x: 'end', y: 'beside' });
    assert.deepEqual(namePlaces(true, 'middle', { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }), { x: 'end', y: 'end' });
    assert.deepEqual(namePlaces(true, 'axes', { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }), { x: 'beside', y: 'beside' });
    // Classic: middle axes at the ends, L axes and a box beside.
    assert.deepEqual(namePlaces(false, 'middle', v), { x: 'end', y: 'end' });
    assert.deepEqual(namePlaces(false, 'axes', v), { x: 'beside', y: 'beside' });
    assert.deepEqual(namePlaces(false, 'box', v), { x: 'beside', y: 'beside' });
    assert.deepEqual(namePlaces(true, 'middle', v, { x: 'beside', y: 'end' }), { x: 'beside', y: 'end' });
    assert.deepEqual(namePlaces(false, 'box', v, { x: 'end', y: null }), { x: 'end', y: 'beside' });
});

test('the chart fields read only end and beside', () => {
    assert.equal(namePlaceOf('end'), 'end');
    assert.equal(namePlaceOf('beside'), 'beside');
    for (const v of ['auto', 'below', '', 1, null, undefined, true]) assert.equal(namePlaceOf(v), null, String(v));
    const config = (extra: Data) => SettingsManager.fromJSON({ ...parsed(BARS.join('\n')), ...extra }).toRendererConfig();
    const set = config({ axis_label_place_x: 'beside', axis_label_place_y: 'end' });
    assert.equal(set.xLabelPlace, 'beside');
    assert.equal(set.yLabelPlace, 'end');
    const open = config({ axis_label_place_x: 'auto', axis_label_place_y: 'left' });
    assert.ok(!('xLabelPlace' in open) && !('yLabelPlace' in open), 'Auto and unknown values leave the fields out');
});

test('clean look: the x name of a bar chart goes below its numbers, the y name to the end', () => {
    const clean = { look: 'clean' };
    const auto = tikz(BARS, clean);
    assert.ok(auto.includes('xlabel style={at={(axis description cs:1,0)}, anchor=west, xshift=3pt}'), 'Auto: the x name at the end of the axis on the bottom edge');
    assert.ok(!auto.includes('rotate=-90'), 'Auto: the y name turned (pgfplots turns it itself)');

    const below = tikz(BARS, { ...clean, axis_label_place_x: 'beside' });
    assert.ok(!below.includes('anchor=west, xshift=3pt'), 'no name at the end any more');
    assert.match(below, /xlabel style=\{at=\{\(axis description cs:0\.5,0\)\}, anchor=north, yshift=-[\d.]+pt\}/);

    const top = tikz(BARS, { ...clean, axis_label_place_y: 'end' });
    assert.ok(top.includes('ylabel style={rotate=-90, at={(axis description cs:0,1)}, anchor=south'), 'upright above the left edge');
});

test('clean look: names of middle axes beside their numbers, outside the plot', () => {
    const clean = { look: 'clean' };
    const code = tikz(MIDDLE, { ...clean, axis_label_place_x: 'beside', axis_label_place_y: 'beside' });
    // The x axis is far from the bottom: only the half of the lowest y number that hangs past the edge (0.55 x 7 pt) and the gap (3 pt).
    assert.match(code, /xlabel style=\{at=\{\(axis description cs:0\.5,0\)\}, anchor=north, yshift=-6\.85pt\}/);
    assert.match(code, /ylabel style=\{at=\{\(axis description cs:-0\.0\d+,0\.5\)\}, rotate=90, anchor=south\}/);
    assert.ok(!code.includes('title style={yshift='), 'no title lift without a name above the plot');
    // Explicit places equal to Auto write what Auto writes.
    assert.equal(tikz(MIDDLE, { ...clean, axis_label_place_x: 'end', axis_label_place_y: 'end' }), tikz(MIDDLE, clean));
});

test('Classic: a box names its axes at their ends, middle axes beside the numbers', () => {
    const box = { look: 'classic', axis_style: 'box' };
    const auto = tikz(BARS, box);
    assert.equal(tikz(BARS, { ...box, axis_label_place_x: 'beside', axis_label_place_y: 'beside' }), auto, 'beside is the place of a box');
    const ends = tikz(BARS, { ...box, axis_label_place_x: 'end', axis_label_place_y: 'end' });
    assert.ok(ends.includes('xlabel style={at={(axis description cs:1,0)}, anchor=west, xshift=3pt}'));
    assert.ok(ends.includes('ylabel style={rotate=-90, at={(axis description cs:0,1)}, anchor=south, yshift=3pt}'));

    const middle = { look: 'classic', axis_style: 'middle' };
    assert.ok(tikz(MIDDLE, middle).includes('axis lines=middle, xlabel style={anchor=west}, ylabel style={anchor=south}'), 'Auto as in 6.3.0');
    const beside = tikz(MIDDLE, { ...middle, axis_label_place_x: 'beside', axis_label_place_y: 'beside' });
    assert.match(beside, /axis lines=middle, xlabel style=\{at=\{\(axis description cs:0\.5,0\)\}, anchor=north, yshift=-[\d.]+pt\}, ylabel style=\{at=\{\(axis description cs:-0\.\d+,0\.5\)\}, rotate=90, anchor=south\}/);
});

test('a name put in place by hand keeps its point and gets the turn of its place', () => {
    const placed = { look: 'clean', places: { 'y axis name': [-2.5, 1] }, axis_label_place_y: 'beside' };
    const code = tikz(MIDDLE, placed);
    assert.ok(code.includes('ylabel style={rotate=90}'), 'turned, as beside the numbers');
    assert.ok(code.includes('ylabel style={at={(axis cs:-2.5,1)}, anchor=center}'));
    assert.ok(!code.includes('rotate=90, anchor=south'), 'no own spot');
    const upright = tikz(BARS, { look: 'clean', places: { 'y axis name': [1, 1] }, axis_label_place_y: 'end' });
    assert.ok(upright.includes('ylabel style={rotate=-90}'), 'pgfplots turns the name of an axis at an edge: turned back');
});

// ------------------------------------------------------------ the chart text

const LINES: Array<[string, string, string]> = [
    ['x axis name at the end', 'axis_label_place_x', 'end'],
    ['x axis name below', 'axis_label_place_x', 'beside'],
    ['y axis name at the end', 'axis_label_place_y', 'end'],
    ['y axis name beside', 'axis_label_place_y', 'beside'],
];

test('the four lines in words, Full LaTeX and JSON: the field they set, printed and read back the same', () => {
    const data = new SettingsManager().serialize();
    assert.equal(data.axis_label_place_x, 'auto');
    assert.equal(data.axis_label_place_y, 'auto');
    for (const [line, key, value] of LINES) {
        const text = [...BARS, line].join('\n');
        const parsed = parseChartText(text);
        assert.deepEqual(parsed.problems, [], line);
        assert.equal(parsed.data[key], value, line);
        const chart = SettingsManager.fromJSON(parsed.data).serialize();
        // Words: the line prints back as written (after the axis names) and reads back the same.
        const printed = printChartText(chart);
        assert.ok(printed.split('\n').includes(line), `${line} in\n${printed}`);
        assert.ok(printed.indexOf(line) > printed.indexOf('ylabel'), `after the axis names:\n${printed}`);
        assert.equal(canonical(parseChartText(printed).data), canonical(parsed.data), line);
        // Full LaTeX: a flag of \axis, read back the same.
        const full = printFullText(chart);
        assert.ok(new RegExp(`\\\\axis\\[[^\\n]*\\b${line}\\b`).test(full), `${line} in\n${full}`);
        const back = readBlock(full);
        assert.ok(typeof back !== 'string', String(back));
        if (typeof back !== 'string') {
            assert.deepEqual(back.problems, [], full);
            assert.equal(canonical(back.data), canonical(parsed.data), full);
        }
        // JSON: the field as it is, read back the same.
        const json = readBlock(JSON.stringify(minimize(chart)));
        assert.ok(typeof json !== 'string' && json.data[key] === value, line);
    }
    // Both in one chart, typed in Full LaTeX by hand and in words in any order; `set` lines reach the same fields.
    const words = parseChartText(['y axis name at the end', ...BARS, 'x axis name below'].join('\n'));
    const latex = readBlock(['\\begin{chart}', '\\axis[xmin=0.5, xmax=4.5, ymin=0, ymax=1.1, x axis name below, y axis name at the end]', '\\addplot{x}', '\\end{chart}'].join('\n'));
    assert.ok(typeof latex !== 'string' && !latex.problems.length, JSON.stringify(latex));
    if (typeof latex !== 'string') assert.deepEqual([latex.data.axis_label_place_x, latex.data.axis_label_place_y], ['beside', 'end']);
    assert.deepEqual([words.data.axis_label_place_x, words.data.axis_label_place_y], ['beside', 'end']);
    const set = parseChartText([...BARS, 'set axis_label_place_x = beside', 'set axis_label_place_y = end'].join('\n'));
    assert.deepEqual([set.data.axis_label_place_x, set.data.axis_label_place_y], ['beside', 'end']);
    // The x name also takes `beside`; other words are a problem that names the two forms.
    assert.equal(parseChartText('x axis name beside\nplot f(x) = x').data.axis_label_place_x, 'beside');
    for (const bad of ['x axis name left', 'y axis name below', 'x axis name']) {
        const r = parseChartText(`${bad}\nplot f(x) = x`);
        assert.ok(r.problems.length > 0, bad);
    }
    assert.match(parseChartText('y axis name below\nplot f(x) = x').problems[0].message, /y axis name at the end or y axis name beside/);
});

test('a person\'s own chart words: the lines read and print with their words for the pieces in them', () => {
    // `at` is a piece of its own (`x numbers at`, `with its tangent at`): renamed, it is renamed here too.
    const own: ChartWords = clean({ words: { at: ['bei'], xlabel: ['x-Achse'], ylabel: ['y-Achse'] }, bundles: [] });
    setChartWords(own);
    try {
        const text = ['show x from 0.5 to 4.5 and y from 0 to 1.1', 'x-Achse Key $j$', 'y-Achse Gewicht', 'x axis name below', 'y axis name bei the end'].join('\n');
        const r = parseChartText(text);
        assert.deepEqual(r.problems, []);
        assert.deepEqual([r.data.axis_label_place_x, r.data.axis_label_place_y], ['beside', 'end']);
        assert.equal(writeChartText(text, r.data), text, 'written back with the person\'s words');
        const printed = printChartText(SettingsManager.fromJSON(r.data).serialize());
        assert.ok(printed.includes('y axis name bei the end'), printed);
    } finally {
        setChartWords(NO_WORDS);
    }
});

test('the Chart tab: Auto writes nothing, a place writes its line', () => {
    assert.deepEqual(NAME_PLACE_CHOICES.x.map(([v]) => v), ['auto', 'end', 'beside']);
    assert.deepEqual(NAME_PLACE_CHOICES.y.map(([v]) => v), ['auto', 'end', 'beside']);
    assert.equal(NAME_PLACE_CHOICES.x[2][1], 'panels.chart.namePlaceBelow');
    assert.equal(NAME_PLACE_CHOICES.y[2][1], 'panels.chart.namePlaceBeside');
    const settings = SettingsManager.fromJSON(parseChartText(BARS.join('\n')).data);
    assert.equal(namePlaceChoice(settings.getValue('axis_label_place_x')), 'auto');
    // What a click on a segment does (src/ui/chartPanel.ts namePlaceRow): the field takes the choice's value.
    settings.setValue('axis_label_place_x', 'beside');
    settings.setValue('axis_label_place_y', 'end');
    let text = printChartText(settings.serialize());
    assert.ok(text.includes('x axis name below') && text.includes('y axis name at the end'), text);
    assert.equal(namePlaceChoice(settings.getValue('axis_label_place_x')), 'beside');
    settings.setValue('axis_label_place_x', 'auto');
    settings.setValue('axis_label_place_y', 'auto');
    text = printChartText(settings.serialize());
    assert.ok(!/axis name|axis_label_place/.test(text), text);
    assert.ok(!('axis_label_place_x' in minimize(settings.serialize())), 'Auto is the default: the block leaves it out');
});
