/*
 * The text beside a chart when the column chooses by itself: it stays in the
 * chart's section, takes the text above where there is none below, keeps
 * blocks whole, lets a long paragraph go on under the chart, and stays as it
 * is while a person types.
 */
import { test, assert } from './_lib';
import { blockTraits, boundsOf, dragPlan, linesFor, placeBounds, planColumn, PlanBlock, PlanInput, Run, sameRun, sectionAround, sharedBelow, writtenBounds } from '../src/columns/plan';
import { blocksFrom, COLUMN_END, COLUMN_START } from '../src/columns/text';

const TAGS: ReadonlySet<string> = new Set(['easy-tikz']);
const LINE = 24;
const para = (lines: number, extra: Partial<PlanBlock> = {}): PlanBlock => ({ height: lines * LINE, space: LINE, flows: true, leads: false, ...extra });
const solid = (lines: number): PlanBlock => para(lines, { flows: false });
const plan = (above: PlanBlock[], below: PlanBlock[], rest: object = {}) => planColumn({ above, below, chart: 14 * LINE, line: LINE, ...rest });
const note = (...parts: string[]) => {
    const lines = parts.join('\n').split('\n');
    const open = lines.indexOf('```easy-tikz');
    return { lines, open, close: lines.indexOf('```', open + 1) };
};
const CHART = '```easy-tikz\nplot f(x) = x\n```';
const texts = (n: ReturnType<typeof note>) => {
    const s = sectionAround(n.lines, n.open, n.close, TAGS);
    const t = (b: { start: number }) => n.lines[b.start];
    return { above: s.above.map(t), below: s.below.map(t), start: s.start, end: s.end };
};

test('section: headings, rules and charts bound the text on both sides', () => {
    assert.deepEqual(texts(note('# A', 'old', '', '## B', 'one', '', 'two', '', CHART, '', 'three', '', '## C', 'four')), { above: ['two', 'one'], below: ['three'], start: null, end: null });
    assert.deepEqual(texts(note('one', '', '---', '', 'two', '', CHART, '', 'three', '', '---', 'four')), { above: ['two'], below: ['three'], start: null, end: null });
    assert.deepEqual(texts(note('## B', 'one', '', CHART, '', '## C', 'four')), { above: ['one'], below: [], start: null, end: null });
});

test('section: a chart with nothing above it and a heading under it opens that section', () => {
    assert.deepEqual(texts(note(CHART, '', '# A', 'one', '', '## B', 'two')).below, ['# A', 'one']);
    // Between two headings the chart belongs to neither text.
    assert.deepEqual(texts(note('# A', CHART, '## B', 'two')), { above: [], below: [], start: null, end: null });
});

test('section: start and end lines of the person, an end line also past a heading', () => {
    assert.deepEqual(texts(note('# A', 'one', '', '%% column start %%', '', 'two', '', CHART, '', 'three', '', '%% column end %%', '', 'four')), { above: ['two', 'one'], below: ['three', 'four'], start: 1, end: 1 });
    assert.deepEqual(texts(note('# A', CHART, '', 'one', '', '## B', 'two', '', '%% column end %%', '', '## C')), { above: [], below: ['one', '## B', 'two'], start: null, end: 3 });
});

test('plan: text below first, whole blocks, as close to the chart as they come', () => {
    assert.deepEqual(plan([para(12)], [para(13)]), { above: 0, below: 1, skip: 0, flows: false, textEnd: 13 * LINE });
    // The second paragraph has one line beside the chart: it stays below, at full width.
    assert.equal(plan([], [para(12), para(8)])?.below, 1);
    // One or two lines past the chart stay narrow.
    assert.deepEqual(plan([], [para(16)]), { above: 0, below: 1, skip: 0, flows: false, textEnd: 16 * LINE });
    assert.equal(plan([], []), null);
});

test('plan: text above where the section ends, and to fill up a short rest', () => {
    assert.deepEqual(plan([para(13), para(9)], []), { above: 1, below: 0, skip: 0, flows: false, textEnd: 13 * LINE });
    // Two short paragraphs above and one below: all three beside the chart.
    const p = plan([para(4), para(3)], [para(4)]);
    assert.deepEqual([p?.above, p?.below], [2, 1]);
});

test('plan: a short paragraph between the text and the chart goes under the chart', () => {
    // The long paragraph fills the chart; a new short one under it does not take its place.
    const p = plan([para(5), para(13)], []);
    assert.deepEqual([p?.above, p?.skip, p?.below], [1, 1, 0]);
    // A paragraph that announces the chart never comes after it.
    assert.equal(plan([para(5, { leads: true }), para(13)], [])?.skip, 0);
});

test('plan: a long paragraph goes on under the chart; a table or a formula never does', () => {
    assert.deepEqual(plan([], [para(40)]), { above: 0, below: 1, skip: 0, flows: true, textEnd: 40 * LINE });
    assert.equal(plan([], [para(40)], { whole: true })?.flows, false);
    assert.equal(plan([], [solid(40)])?.flows, false);
    // A tall table after a paragraph stays out of the column.
    assert.equal(plan([], [para(9), solid(20)])?.below, 1);
});

test('plan: what a colon announces comes along', () => {
    // Alone the paragraph would fill the chart best; its list comes with it.
    const p = plan([], [para(9, { leads: true }), para(7)]);
    assert.equal(p?.below, 2);
});

test('plan: the run the column has now wins a near tie, so typing does not move the chart', () => {
    const run = (lines: number, now: Run | null) => {
        const p = plan([para(13)], [solid(lines)], { now });
        return [p?.above, p?.below];
    };
    // Ten lines below leave four blank: the text above is a little better, and the column starts there.
    assert.deepEqual(run(10, null), [1, 0]);
    // A column that already sits beside the text below stays there.
    assert.deepEqual(run(10, { above: 0, below: 1, skip: 0 }), [0, 1]);
    // Far from a tie the column does change.
    assert.deepEqual(run(3, { above: 0, below: 1, skip: 0 }), [1, 0]);
});

test('plan: a start or an end the person chose holds', () => {
    assert.deepEqual([plan([para(3), para(3)], [para(13)], { fixed: { above: 1 } })?.above], [1]);
    assert.equal(plan([], [para(3), para(3), para(30)], { fixed: { below: 2 } })?.below, 2);
    const p = plan([para(5), para(3), para(4)], [], { fixed: { above: 3, below: 0, skip: 1 } });
    assert.deepEqual([p?.above, p?.skip], [2, 1]);
});

test('traits: what can go on under the chart, and what announces the next block', () => {
    const of = (text: string) => blockTraits(text.split('\n'), { start: 0, end: text.split('\n').length - 1, kind: 'text' });
    assert.deepEqual(of('A paragraph.'), { flows: true, leads: false });
    assert.deepEqual(of('- one\n- two'), { flows: true, leads: false });
    assert.deepEqual(of('It follows:'), { flows: true, leads: true });
    assert.deepEqual(of('## Heading'), { flows: false, leads: true });
    assert.deepEqual(of('| a | b |\n| --- | --- |\n| 1 | 2 |'), { flows: false, leads: false });
    assert.deepEqual(of('$$\nx^2\n$$'), { flows: false, leads: false });
    assert.deepEqual(of('> [!note] N\n> t'), { flows: false, leads: false });
});

test('section: text a column of an earlier chart holds is not used again, and a start line ends that column', () => {
    const n = note('a', '', 'b', '', CHART, '', 'c');
    assert.deepEqual(sectionAround(n.lines, n.open, n.close, TAGS, 0).above.map((b) => b.start), [2]);
    // The start line of the next chart's column: its text is not this chart's.
    assert.deepEqual(texts(note(CHART, '', 'one', '', COLUMN_START, '', 'two', '', '```easy-tikz', '```')).below, ['one']);
    // A start line with text right under it stays a line of its own.
    assert.deepEqual(texts(note(COLUMN_START, 'one', '', CHART)), { above: ['one'], below: [], start: 1, end: null });
});

test('section: an end line above the chart is its own only after its start line', () => {
    const own = note('a', '', COLUMN_START, '', 'b', '', COLUMN_END, '', 'c', '', CHART, '', 'd');
    const s = sectionAround(own.lines, own.open, own.close, TAGS);
    assert.deepEqual([s.start, s.end, s.skip, s.above.length], [2, 0, 1, 3]);
    assert.deepEqual(writtenBounds(s), { above: 2, below: 0, skip: 1 });
    // The end of the column above: the text before it is not this chart's.
    assert.deepEqual(texts(note('a', '', COLUMN_END, '', 'c', '', CHART)), { above: ['c'], below: [], start: null, end: null });
});

test('plan: text may end beside the controls under the picture', () => {
    // 14 lines of picture, 3 of sliders: text of 16 lines neither leaves room nor sticks out.
    assert.deepEqual(plan([], [para(17)], { full: 17 * LINE }), { above: 0, below: 1, skip: 0, flows: false, textEnd: 17 * LINE });
    assert.equal(plan([], [para(20)], { full: 17 * LINE })?.flows, true);
});

test('two charts: the text between them is the second one\'s when it has no other', () => {
    const shared = (...parts: string[]) => {
        const n = note(...parts);
        const all = blocksFrom(n.lines, 0, TAGS);
        return sharedBelow(sectionAround(n.lines, n.open, n.close, TAGS, -1, all), n.lines, TAGS, all);
    };
    const SECOND = '```easy-tikz\nplot g(x) = 1\nset displayAlign = "left"\n```';
    assert.equal(shared('one', '', CHART, '', 'two', '', SECOND, '', '# Next'), true);
    assert.equal(shared('one', '', CHART, '', 'two', '', SECOND, '', 'three'), false);
    assert.equal(shared(CHART, '', 'two', '', SECOND, '', '# Next'), false);
    // A centred chart has no column.
    assert.equal(shared('one', '', CHART, '', 'two', '', CHART, '', '# Next'), false);
    assert.equal(shared('one', '', CHART, '', 'two', '', '```easy-tikz\n{\n  "displayAlign": "right"\n}\n```'), true);
    // Then the text above is enough, also when it is shorter than the chart; with almost none, the text below comes too.
    assert.deepEqual([plan([para(9)], [para(14)], { shared: true })].map((p) => [p?.above, p?.below]), [[1, 0]]);
    assert.equal(plan([para(1)], [para(12)], { shared: true })?.below, 1);
});

test('drag: the places of each bound, from the top of the note down', () => {
    const input: PlanInput = { above: [para(4), para(3, { wide: 2 * LINE })], below: [para(4), para(5), para(30)], chart: 14 * LINE, line: LINE };
    const s = sectionAround(note('x', '', 'y', '', CHART).lines, 4, 6, TAGS);
    const now: Run = { above: 1, below: 1, skip: 0 };
    const end = dragPlan('end', now, input, s);
    assert.deepEqual(end.runs.map((r) => [r.above, r.below, r.skip]), [[1, 0, 0], [1, 1, 0], [1, 2, 0], [1, 3, 0]]);
    // The long paragraph goes on under the chart from its second line on: too little beside it, so it ends at its end.
    assert.deepEqual(end.at.slice(0, 3), [4 * LINE, 9 * LINE, 15 * LINE]);
    assert.equal(end.now, 1);
    const start = dragPlan('start', now, input, s);
    assert.deepEqual(start.runs.map((r) => r.above), [2, 1, 0]);
    assert.deepEqual(start.at, [0, 3 * LINE, 3 * LINE + 5 * LINE]);
    // Above its block, the end can go up to the column's first block; the start down to its last.
    const high: Run = { above: 2, below: 0, skip: 0 };
    assert.deepEqual(dragPlan('end', high, input, s).runs[0], { above: 1, below: 0, skip: 1 });
    assert.deepEqual(dragPlan('start', high, input, s).runs.map((r) => r.above), [2, 1]);
});

test('drag: what is written holds the column that was dropped, in as few lines as it takes', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let single = 0;
    for (let round = 0; round < 150; round++) {
        const up = rnd(4);
        const down = rnd(4);
        const words = Array.from({ length: up + down }, (_, i) => `text ${i}`);
        const n = note(['# Head', ...words.slice(0, up), CHART, ...words.slice(up), '# Next', 'after'].join('\n\n'));
        const size = new Map(words.map((w) => [w, para(1 + rnd(12), { flows: rnd(3) > 0 })]));
        const read = (lines: string[]) => {
            const open = lines.indexOf('```easy-tikz');
            const close = lines.indexOf('```', open + 1);
            const s = sectionAround(lines, open, close, TAGS);
            const of = (b: { start: number }) => size.get(lines[b.start]) ?? para(1);
            const input: PlanInput = { above: s.above.map(of), below: s.below.map(of), chart: 14 * LINE, line: LINE };
            return { s, open, close, input, run: planColumn({ ...input, fixed: writtenBounds(s) }) };
        };
        const first = read(n.lines);
        if (!first.run) continue;
        for (const edge of ['start', 'end'] as const) {
            const places = dragPlan(edge, first.run, first.input, first.s);
            assert.equal(places.now >= 0, true);
            for (const run of places.runs) {
                const need = linesFor(edge, run, first.input, first.s);
                if (need.start !== need.end) single++;
                const lines = placeBounds(n.lines, first.open, first.close, boundsOf(run, need, first.s, first.open, first.close), TAGS);
                const second = read(lines);
                assert.equal(sameRun(second.run, run), true, `${edge} ${JSON.stringify(run)} in\n${lines.join('\n')}\ngives ${JSON.stringify(second.run)}`);
                assert.equal(lines.filter((l) => l === COLUMN_START).length, need.start ? 1 : 0);
                assert.equal(lines.filter((l) => l === COLUMN_END).length, need.end ? 1 : 0);
                // Back to automatic: the note as it was.
                assert.deepEqual(placeBounds(lines, second.open, second.close, { start: null, end: null }, TAGS), n.lines);
                // A second drag moves the lines, and leaves no old ones.
                for (const next of dragPlan('start', run, second.input, second.s).runs) {
                    const again = placeBounds(lines, second.open, second.close, boundsOf(next, linesFor('start', next, second.input, second.s), second.s, second.open, second.close), TAGS);
                    assert.equal(sameRun(read(again).run, next), true, `start ${JSON.stringify(next)} in\n${again.join('\n')}`);
                }
            }
        }
    }
    assert.equal(single > 50, true);
});
