/* eslint-disable @typescript-eslint/no-non-null-assertion */
/*
 * Drag in the note (6.3, src/notes6/noteDragCore.ts): a drag edits the
 * chart's lists as in the editor and writes nothing into the note; what it
 * changed is kept per chart while the note is open; the reset icon shows
 * while a drag's change is on screen; the reset glides back (formulas that
 * changed their form blend) and ends on the note's chart; a chart whose y
 * follows what it draws keeps its y range during a drag.
 */
import { test, assert, near } from './_lib';
import { EXAMPLES } from '../src/migrate';
import { SettingsManager } from '../src/settings';
import { DragSession, prepareDrag } from '../src/drag/session';
import { fieldText, resolveTarget } from '../src/drag/targets';
import type { ChartData } from '../src/drag/targets';
import type { FieldRef } from '../src/drag/types';
import { DEFAULT_PLUGIN_DATA } from '../src/templates';
import { FIT_Y } from '../src/notes6/yfit';
import {
    STATE_LIMIT,
    afterDrag,
    holdView,
    listsOf,
    noteDragClear,
    noteDragCount,
    noteDragGet,
    noteDragPeek,
    noteDragSet,
    pruneNoteDrags,
    putLists,
    releaseView,
    resetGlides,
    resetMix,
    restoreLists,
    sameLists,
    settle,
    showsReset,
    writeCommit,
    writeEdits,
} from '../src/notes6/noteDragCore';
import type { NoteDragState } from '../src/notes6/noteDragCore';
import { chartJson, hitByKey, makeChart } from './_drag';
import type { TestChart } from './_drag';

const F1: FieldRef = { kind: 'function', name: 'f1', field: 'expression' };
const C1: FieldRef = { kind: 'tool', id: 't1', field: 'equation' };

const lpJson = (): Record<string, unknown> => {
    const ex = EXAMPLES.find((e) => e.id === 'lp');
    if (!ex) throw new Error('no example lp');
    return JSON.parse(JSON.stringify(ex.data)) as Record<string, unknown>;
};

/** The chart's live lists, as noteDrag.ts hands them to the engine (the slider values on their own). */
function liveData(chart: TestChart): ChartData {
    return chart.data;
}

/** A drag as the note runs it: frames into the live lists, then the commit. Returns the slider values it set. */
function noteDrag(chart: TestChart, key: string, from: { x: number; y: number }, to: { x: number; y: number }, gesture: 'move' | 'pivot' = 'move', steps = 10) {
    const ctx = chart.ctx;
    const target = resolveTarget(hitByKey(ctx, key, from), ctx);
    const plan = prepareDrag(target, from, gesture, ctx);
    if ('lock' in plan) throw new Error(`locked: ${plan.lock.title}`);
    const mods = { shift: gesture === 'pivot', alt: false };
    const session = DragSession.start(plan, mods, ctx);
    const sliders = new Map<string, number>();
    for (let k = 1; k <= steps; k++) {
        const f = session.update({ x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps }, mods);
        writeEdits(liveData(chart), f.edits);
        for (const p of f.params) sliders.set(p.name, p.value);
    }
    const commit = session.commit();
    if (commit) for (const p of writeCommit(liveData(chart), commit)) sliders.set(p.name, p.value);
    return { commit, sliders };
}

test('the setting Drag charts in notes is on by default', () => {
    assert.equal(DEFAULT_PLUGIN_DATA.noteDrag, true);
});

test('a drag in the note changes the chart, never the note: the kept state holds the changed lists', () => {
    noteDragClear();
    const note = chartJson({ view: [-5, 5, -3, 3], functions: [{ expression: 'sin(x)' }] });
    const written = JSON.stringify(note);
    const chart = makeChart(JSON.parse(written) as Record<string, unknown>);
    const saved = listsOf(SettingsManager.fromJSON(JSON.parse(written) as Record<string, unknown>));
    const { commit, sliders } = noteDrag(chart, 'fn:f1#curve', { x: 0, y: 0 }, { x: 0.5, y: 0.5 });
    assert.ok(commit, 'the drag changed something');
    assert.equal(sliders.size, 0);
    assert.equal(fieldText(F1, chart.data), 'sin(x - 0.5) + 0.5');
    assert.equal(JSON.stringify(note), written, 'the block data is untouched');
    const now = listsOf(chart.settings);
    assert.ok(!sameLists(saved, now));
    const state = afterDrag(null, 'Note.md', saved, now, false, false);
    assert.ok(state && state.lists);
    assert.equal(state!.path, 'Note.md');
    assert.equal(state!.sliders, false);
    assert.ok(showsReset(state, false));
    noteDragSet('Note.md\nk1', state);
    // The kept lists are a copy: a later frame does not change them.
    writeEdits(chart.data, [{ ref: F1, text: 'x^2' }]);
    assert.equal((noteDragPeek('Note.md\nk1')!.lists!.functions[0] as { expression: string }).expression, 'sin(x - 0.5) + 0.5');
});

test('a chart drawn again takes its drags back; another chart does not', () => {
    noteDragClear();
    const note = chartJson({ view: [-5, 5, -3, 3], functions: [{ expression: 'sin(x)' }] });
    const chart = makeChart(JSON.parse(JSON.stringify(note)) as Record<string, unknown>);
    const saved = listsOf(chart.settings);
    noteDrag(chart, 'fn:f1#curve', { x: 0, y: 0 }, { x: 0.5, y: 0.5 });
    noteDragSet('A.md\nk1', afterDrag(null, 'A.md', saved, listsOf(chart.settings), false, false));
    // The block drawn again (scrolled back, Reading view and Live Preview): from the note's data, then the drags.
    const again = SettingsManager.fromJSON(JSON.parse(JSON.stringify(note)) as Record<string, unknown>);
    assert.equal(restoreLists(again, 'A.md\nk1'), true);
    assert.equal((again.getValue('functions') as Array<{ expression: string }>)[0].expression, 'sin(x - 0.5) + 0.5');
    // The chart's own data stays the note's: the editor opens on it.
    assert.equal((note.functions as Array<{ expression: string }>)[0].expression, 'sin(x)');
    const other = SettingsManager.fromJSON(JSON.parse(JSON.stringify(note)) as Record<string, unknown>);
    assert.equal(restoreLists(other, 'B.md\nk1'), false);
    assert.equal((other.getValue('functions') as Array<{ expression: string }>)[0].expression, 'sin(x)');
});

test('dragging back to the start leaves nothing kept and no reset icon', () => {
    const chart = makeChart(chartJson({ view: [-5, 5, -5, 5], functions: [{ expression: '2x + 1' }] }));
    const saved = listsOf(chart.settings);
    noteDrag(chart, 'fn:f1#curve', { x: 1, y: 3 }, { x: 1, y: 4 });
    assert.equal(fieldText(F1, chart.data), '2x + 2');
    const first = afterDrag(null, 'N.md', saved, listsOf(chart.settings), false, false);
    assert.ok(first && first.lists);
    noteDrag(chart, 'fn:f1#curve', { x: 1, y: 4 }, { x: 1, y: 3 });
    assert.equal(fieldText(F1, chart.data), '2x + 1');
    const second = afterDrag(first, 'N.md', saved, listsOf(chart.settings), false, false);
    assert.equal(second, null);
    assert.equal(showsReset(second, false), false);
});

test('a drag that moves only a slider: the reset icon shows while the sliders differ', () => {
    const lp = makeChart(lpJson());
    const saved = listsOf(lp.settings);
    const { sliders } = noteDrag(lp, 't1#level:0', { x: 1.5, y: 2 }, { x: 1.5, y: 2.3 });
    near(sliders.get('c') as number, 9.9, 1e-9);
    assert.equal(fieldText(C1, lp.data), '2x + 3y = c', 'the text keeps its slider');
    const state = afterDrag(null, 'LP.md', saved, listsOf(lp.settings), sliders.size > 0, true);
    assert.ok(state);
    assert.equal(state!.lists, null);
    assert.equal(state!.sliders, true);
    assert.ok(showsReset(state, true));
    // The strip's own reset put the sliders back: nothing of the drag is on screen.
    assert.equal(showsReset(state, false), false);
    assert.equal(settle(state, false), null);
    // A slider moved by hand alone never shows it.
    assert.equal(showsReset(afterDrag(null, 'LP.md', saved, saved, false, true), true), false);
});

test('Shift-drag in the note turns the line and its objective twin, the slider follows', () => {
    const lp = makeChart(lpJson());
    const saved = listsOf(lp.settings);
    const { commit, sliders } = noteDrag(lp, 't1#level:0', { x: 0, y: 3 }, { x: 0, y: 3.5 }, 'pivot');
    assert.equal(commit!.label, "Turned C1 and P1's objective");
    assert.equal(fieldText(C1, lp.data), '2.5x + 3y = c');
    assert.equal(fieldText({ kind: 'tool', id: 't3', field: 'objective' }, lp.data), '2.5x + 3y');
    near(sliders.get('c') as number, 10.5, 1e-9);
    const state = afterDrag(null, 'LP.md', saved, listsOf(lp.settings), true, true);
    assert.ok(state && state.lists && state.sliders);
});

test('Escape: the start texts of the session give the chart back as before the drag', () => {
    const chart = makeChart(chartJson({ view: [-5, 5, -5, 5], functions: [{ expression: 'x^2 - 1' }] }));
    const ctx = chart.ctx;
    const target = resolveTarget(hitByKey(ctx, 'fn:f1#curve', { x: 1, y: 0 }), ctx);
    const plan = prepareDrag(target, { x: 1, y: 0 }, 'move', ctx);
    if ('lock' in plan) throw new Error('locked');
    const s = DragSession.start(plan, { shift: false, alt: false }, ctx);
    for (let k = 1; k <= 5; k++) writeEdits(chart.data, s.update({ x: 1 + k * 0.1, y: k * 0.2 }, { shift: false, alt: false }).edits);
    assert.notEqual(fieldText(F1, chart.data), 'x^2 - 1');
    assert.equal(writeEdits(chart.data, s.cancel().edits), 1);
    assert.equal(fieldText(F1, chart.data), 'x^2 - 1');
});

test('a label drag keeps the moved label in the kept lists', () => {
    const chart = makeChart(chartJson({ view: [-5, 5, -5, 5], annotations: [{ text: 'A', x: '1', y: '1', color: 'auto', anchor: 'center', fontSize: 'normal' }] }));
    const saved = listsOf(chart.settings);
    const ctx = chart.ctx;
    const target = resolveTarget({ label: 0, at: { x: 1, y: 1 } }, ctx);
    const plan = prepareDrag(target, { x: 1, y: 1 }, 'move', ctx);
    if ('lock' in plan) throw new Error(`locked: ${plan.lock.title}`);
    const s = DragSession.start(plan, { shift: false, alt: false }, ctx);
    writeEdits(chart.data, s.update({ x: 2, y: -1 }, { shift: false, alt: false }).edits);
    const commit = s.commit();
    assert.ok(commit);
    writeCommit(chart.data, commit!);
    const now = listsOf(chart.settings);
    const label = now.annotations[0] as { x: string; y: string };
    assert.deepEqual([label.x, label.y], ['2', '-1']);
    assert.ok(afterDrag(null, 'L.md', saved, now, false, false)?.lists);
});

test('kept states: at most STATE_LIMIT, the least recently used go first', () => {
    noteDragClear();
    const state = (path: string): NoteDragState => ({ path, lists: { functions: [], tools: [], annotations: [] }, sliders: false });
    for (let i = 0; i < STATE_LIMIT; i++) noteDragSet(`k${i}`, state('N.md'));
    assert.equal(noteDragCount(), STATE_LIMIT);
    // Using the oldest keeps it; the next one is dropped instead.
    assert.ok(noteDragGet('k0'));
    noteDragSet('new', state('N.md'));
    assert.equal(noteDragCount(), STATE_LIMIT);
    assert.ok(noteDragPeek('k0'), 'the one just used stays');
    assert.equal(noteDragPeek('k1'), null, 'the least recently used went');
    noteDragSet('k0', null);
    assert.equal(noteDragPeek('k0'), null);
    noteDragClear();
    assert.equal(noteDragCount(), 0);
});

test('prune: the drags of a closed note go, an open note and a chart still on the page keep theirs', () => {
    noteDragClear();
    const lists = { functions: [], tools: [], annotations: [] };
    noteDragSet('Open.md\na', { path: 'Open.md', lists, sliders: false });
    noteDragSet('Closed.md\nb', { path: 'Closed.md', lists, sliders: false });
    noteDragSet('Embedded.md\nc', { path: 'Embedded.md', lists, sliders: false });
    const open = new Set(['Open.md']);
    const shown = new Set(['Embedded.md\nc']);
    assert.equal(
        pruneNoteDrags((key, s) => open.has(s.path) || shown.has(key)),
        1
    );
    assert.ok(noteDragPeek('Open.md\na'));
    assert.equal(noteDragPeek('Closed.md\nb'), null);
    assert.ok(noteDragPeek('Embedded.md\nc'));
    noteDragClear();
});

test('a chart whose y follows what it draws keeps its y range while a drag runs, and follows again after', () => {
    const settings = SettingsManager.fromJSON({ v: 4, xmin: '-3', xmax: '3', [FIT_Y]: true, functions: [{ name: 'f1', expression: 'x^2' }] });
    const fitted = settings.resolveView(settings.createMathContext({ memo: false })).view;
    assert.ok(fitted.ymax > 5, `y fits the parabola: ${fitted.ymin}..${fitted.ymax}`);
    const yBefore = [settings.getValue('ymin'), settings.getValue('ymax')];
    const held = holdView(settings, { ymin: fitted.ymin, ymax: fitted.ymax });
    assert.ok(held);
    assert.equal(settings.getValue(FIT_Y), false);
    // The function moves up during the drag: the view stays.
    putLists(settings, { ...listsOf(settings), functions: [{ ...(listsOf(settings).functions[0] as object), expression: 'x^2 + 5' }] });
    const during = settings.resolveView(settings.createMathContext({ memo: false })).view;
    near(during.ymin, fitted.ymin, 1e-9);
    near(during.ymax, fitted.ymax, 1e-9);
    releaseView(settings, held);
    assert.equal(settings.getValue(FIT_Y), true);
    assert.deepEqual([settings.getValue('ymin'), settings.getValue('ymax')], yBefore);
    const after = settings.resolveView(settings.createMathContext({ memo: false })).view;
    assert.ok(after.ymax > fitted.ymax, 'y follows the moved curve again');
    // A chart with its own y range is left alone.
    const fixed = SettingsManager.fromJSON({ v: 4, xmin: '-3', xmax: '3', ymin: '-1', ymax: '4', functions: [{ name: 'f1', expression: 'x^2' }] });
    assert.equal(holdView(fixed, { ymin: -1, ymax: 4 }), null);
});

test('reset: numbers glide, a formula that changed its form blends, and the end is the note\'s chart', () => {
    const fn = (expression: string) => ({ name: 'f1', expression, domain: '', color: 'blue' });
    const from = { v: 4, functions: [fn('sin(x - 0.5) + 0.5')], tools: [{ id: 't0', name: 'R1', type: 'region', conditions: ['x + 3y <= 6.6'] }], parameters: [{ name: 'c', value: 10 }] };
    const to = { v: 4, functions: [fn('sin(x)')], tools: [{ id: 't0', name: 'R1', type: 'region', conditions: ['x + 3y <= 6'] }], parameters: [{ name: 'c', value: 9 }] };
    assert.ok(resetGlides(from, to));
    assert.equal(resetGlides(to, JSON.parse(JSON.stringify(to)) as Record<string, unknown>), false);
    const half = resetMix(from, to, 0.5);
    const f = (half.functions as Array<{ expression: string }>)[0].expression;
    assert.equal(f, '0.5*(sin(x - 0.5) + 0.5) + 0.5*(sin(x))');
    // The blend computes halfway between the two curves.
    const math = SettingsManager.fromJSON({ v: 4, functions: [fn(f)] }).createMathContext({ memo: false });
    const info = math.functions()[0];
    assert.ok(!info.error, `the blend compiles: ${info.error}`);
    for (const x of [-2, 0, 1.3]) near(info.fn(x), 0.5 * (Math.sin(x - 0.5) + 0.5) + 0.5 * Math.sin(x), 1e-12);
    // Same form: the numbers glide as when a block changes.
    assert.equal((half.tools as Array<{ conditions: string[] }>)[0].conditions[0], 'x + 3y <= 6.3');
    near((half.parameters as Array<{ value: number }>)[0].value, 9.5, 1e-12);
    // The ends: the dragged chart, then exactly the note's.
    assert.equal(JSON.stringify(resetMix(from, to, 1)), JSON.stringify(to));
    const start = resetMix(from, to, 0);
    assert.equal((start.functions as Array<{ expression: string }>)[0].expression, 'sin(x - 0.5) + 0.5');
    // LaTeX formulas are never blended (drags do not change them).
    const tex = resetMix({ functions: [fn('$x^2$')] }, { functions: [fn('$x^3$')] }, 0.5);
    assert.equal((tex.functions as Array<{ expression: string }>)[0].expression, '$x^3$');
});
