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
import { SettingsManager } from '../src/settings';
import { namePlaceOf, namePlaces } from '../src/look';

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
