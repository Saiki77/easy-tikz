/*
 * 6.3: charts in notes. Rows under a chart (`text below:` and "textBelow")
 * read and print back the same in words, Full LaTeX and JSON, and a block
 * written again keeps them; the blocks after a chart, where a column stops
 * and how the `%% column end %%` line is placed, moved and removed; and the
 * resize rules: corners scale, edges change the paper while the canvas grows
 * with the shown size (letters keep their size on screen), a centred chart
 * grows on both sides, widths snap to half the note, and what a resize writes;
 * the setting Charts as columns keeps the value of Text beside narrow charts.
 */
import { test, assert, near } from './_lib';
import { readBlock } from '../src/blockjson';
import { canonical } from '../src/chartdata';
import { SettingsManager } from '../src/settings';
import { parseChartText } from '../src/text/parse';
import { printChartText, printFullText, printWordsText, writeChartText } from '../src/text/print';
import { ROWS_KEY, rowLines, safeRow, splitRows } from '../src/text/rows';
import { COLUMN_END, COLUMN_START, blocksFrom } from '../src/columns/text';
import { boundLines, placeBounds } from '../src/columns/plan';
import { SizeStart, canvasOf, columnFits, columnsSetting, handleShown, keyStep, previewFor, resized, resizedLevel, sizePatch } from '../src/columns/size';
import { DEFAULT_PLUGIN_DATA } from '../src/templates';
import { HANDLE_OUT, PLUS_OUT, PLUS_SIZE, clipMarginPx, handlesIn, plusPlace } from '../src/columns/edges';

type Data = Record<string, unknown>;

const CHART = ['show x from 0 to 5 and y from 0 to 25', 'size 8 x 7', 'title "Instantaneous speed"', 'plot $s(x) = x^2$ in teal, thick'];
const ROWS = ['- **x component:** $v_{0,x} = v_0 \\cos(\\alpha_0)$\n- **y component:** $v_{0,y} = v_0 \\sin(\\alpha_0)$', 'One more row with *emphasis*.'];
const TAGS: ReadonlySet<string> = new Set(['easy-tikz']);

const withRows = (rows: string[]) => [...CHART, ...rowLines(rows)].join('\n');

// ------------------------------------------------------------------ rows

test('rows: a block reads its rows after the chart lines, and none of their Markdown as chart lines', () => {
    const text = withRows(ROWS);
    const parsed = parseChartText(text);
    assert.deepEqual(parsed.problems, []);
    assert.deepEqual(parsed.data[ROWS_KEY], ROWS);
    const plain = parseChartText(CHART.join('\n')).data;
    assert.deepEqual({ ...parsed.data, [ROWS_KEY]: undefined }, { ...plain, [ROWS_KEY]: undefined });
    assert.equal(canonical(parsed.data), canonical({ ...plain, [ROWS_KEY]: ROWS }));
});

test('rows: print and parse round trip in words and in Full LaTeX', () => {
    const data = { ...parseChartText(CHART.join('\n')).data, [ROWS_KEY]: ROWS };
    for (const print of [printChartText, printWordsText, printFullText]) {
        const text = print(data);
        assert.match(text, /^text below:$/m);
        const back = parseChartText(text);
        assert.deepEqual(back.problems, [], text);
        assert.equal(canonical(back.data), canonical(data), text);
        assert.equal(print(back.data), text);
    }
});

test('rows: empty rows, blank lines inside a row and a row at the very start keep their place', () => {
    const rows = ['', 'first line\n\nthird line', ''];
    const text = withRows(rows);
    assert.deepEqual(parseChartText(text).data[ROWS_KEY], rows);
    const printed = printWordsText(parseChartText(text).data);
    assert.equal(printed.slice(printed.indexOf('\ntext below:')), text.slice(text.indexOf('\ntext below:')));
    assert.deepEqual(parseChartText(printed).data[ROWS_KEY], rows);
    const only = splitRows('text below:\nhello');
    assert.deepEqual([only.chart, only.rows, only.at], ['', ['hello'], 0]);
    assert.deepEqual(splitRows(CHART.join('\n')), { chart: CHART.join('\n'), rows: null, at: -1 });
});

test('rows: writing a block again keeps its rows; a changed chart line leaves them as they are', () => {
    const text = withRows(ROWS);
    const data = parseChartText(text).data;
    data.title = 'Speed';
    const out = writeChartText(text, data);
    assert.equal(out, withRows(ROWS).replace('title "Instantaneous speed"', 'title Speed'));
    // The editor saves the chart it holds (rows included, as an unknown key of its settings).
    const editor = SettingsManager.fromJSON(parseChartText(text).data).serialize();
    assert.equal(writeChartText(text, editor), text);
});

test('rows: rows change, are added and removed through the chart field', () => {
    const text = CHART.join('\n');
    const data = parseChartText(text).data;
    const added = writeChartText(text, { ...data, [ROWS_KEY]: ['New row'] });
    assert.equal(added, `${text}\ntext below:\nNew row`);
    const changed = writeChartText(added, { ...parseChartText(added).data, [ROWS_KEY]: ['New row', 'Second'] });
    assert.equal(changed, `${text}\ntext below:\nNew row\ntext below:\nSecond`);
    const removed: Data = { ...parseChartText(changed).data };
    delete removed[ROWS_KEY];
    assert.equal(writeChartText(changed, removed), text);
    // A display line written after rows goes with the chart lines, before them.
    const wide = writeChartText(changed, { ...parseChartText(changed).data, displayWidth: 420 }).split('\n');
    assert.deepEqual(wide.slice(-4), ['text below:', 'New row', 'text below:', 'Second']);
    assert.ok(wide.indexOf('set displayWidth = 420') >= 0 && wide.indexOf('set displayWidth = 420') < wide.indexOf('text below:'), wide.join('\n'));
});

test('rows: a JSON block keeps "textBelow" as it is', () => {
    const json = JSON.stringify({ v: 4, functions: [{ name: 'f', expression: 'x^2' }], textBelow: ROWS }, null, 2);
    const block = readBlock(json);
    assert.ok(typeof block !== 'string');
    if (typeof block === 'string') return;
    assert.equal(block.format, 'json');
    assert.deepEqual(block.data[ROWS_KEY], ROWS);
    // Printed as text, the rows become `text below:` lines.
    assert.deepEqual(parseChartText(printChartText(block.data)).data[ROWS_KEY], ROWS);
});

test('rows: a code fence of backticks in a row becomes tildes, so it cannot close the block', () => {
    assert.equal(safeRow('```python\nprint(1)\n```'), '~~~python\nprint(1)\n~~~');
    const text = writeChartText(CHART.join('\n'), { ...parseChartText(CHART.join('\n')).data, [ROWS_KEY]: ['```\ncode\n```'] });
    assert.doesNotMatch(text, /^```/m);
    assert.deepEqual(parseChartText(text).data[ROWS_KEY], ['~~~\ncode\n~~~']);
});

test('rows: traced lines cover the rows (one trace per line, none makes an object)', () => {
    const text = withRows(ROWS);
    const traced = parseChartText(text, { trace: true });
    const count = text.split('\n').length;
    assert.equal(traced.lines?.length, count);
    for (const t of (traced.lines ?? []).slice(CHART.length)) assert.equal(t.object, null);
});

// --------------------------------------------------------------- columns

const NOTE = [
    '# Kinematics', // 0
    '```easy-tikz', // 1
    'size 8 x 7', // 2
    'set displayAlign = "right"', // 3
    '```', // 4
    '### Instantaneous speed', // 5
    'The speed at one moment.', // 6
    'It is the derivative.', // 7
    '', // 8
    '$$', // 9
    'v = \\frac{ds}{dt}', // 10
    '$$', // 11
    '', // 12
    '- a list', // 13
    '- of two', // 14
    '', // 15
    'Text', // 16
    '---', // 17 (underlines "Text": a heading, not a rule)
    '', // 18
    '---', // 19 (a rule)
    'After the rule.', // 20
];

test('columns: the blocks after a chart, as Markdown splits them', () => {
    const blocks = blocksFrom(NOTE, 5, TAGS);
    assert.deepEqual(
        blocks.map((b) => [b.start, b.end, b.kind]),
        [
            [5, 5, 'text'],
            [6, 7, 'text'],
            [9, 11, 'text'],
            [13, 14, 'text'],
            [16, 17, 'text'],
            [19, 19, 'rule'],
            [20, 20, 'text'],
        ]
    );
});

test('columns: the lines of a column: up to a rule, the next chart, and the start line of its column', () => {
    const at = (lines: string[], open: number, close: number) => {
        const b = boundLines(lines, open, close, TAGS);
        return { start: b.start, end: b.end, all: [...b.all].sort((x, y) => x - y) };
    };
    const ended = [...NOTE.slice(0, 9), COLUMN_END, '', ...NOTE.slice(9)];
    assert.deepEqual(at(ended, 1, 4), { start: null, end: 9, all: [9] });
    // After the rule, or after the next chart, it is another column's line.
    assert.deepEqual(at([...NOTE, '', COLUMN_END], 1, 4), { start: null, end: null, all: [] });
    const charts = ['```easy-tikz', 'size 4 x 3', '```', 'Beside.', '', COLUMN_START, '', 'Next.', '', '```easy-tikz', 'size 4 x 3', '```', 'Last.', '', COLUMN_END];
    assert.deepEqual(at(charts, 0, 2), { start: null, end: null, all: [] });
    assert.deepEqual(at(charts, 9, 11), { start: 5, end: 14, all: [5, 14] });
});

test('columns: the end line is written after a block, moved, and removed with its blank line', () => {
    const place = (lines: string[], close: number, after: number | null) => placeBounds(lines, lines.indexOf('```easy-tikz'), close, { start: null, end: after === null ? null : after - close }, TAGS);
    const placed = place(NOTE, 4, 7);
    assert.deepEqual(placed.slice(5, 12), ['### Instantaneous speed', 'The speed at one moment.', 'It is the derivative.', '', COLUMN_END, '', '$$']);
    // Moved further down: the old line goes, the new one follows the list.
    const moved = place(placed, 4, 16);
    assert.equal(moved.filter((l) => l === COLUMN_END).length, 1);
    const end = moved.indexOf(COLUMN_END);
    assert.deepEqual([moved[end - 2], moved[end - 1], moved[end + 1]], [placed[16], '', '']);
    // Removed: the note is as it was.
    assert.deepEqual(place(placed, 4, null), NOTE);
    assert.deepEqual(place(moved, 4, null), NOTE);
    // After the last line of the note.
    const tail = ['```easy-tikz', 'size 4 x 3', '```', 'Only text.'];
    assert.deepEqual(place(tail, 2, 3), [...tail, '', COLUMN_END]);
    assert.deepEqual(place([...tail, '', COLUMN_END], 2, null), tail);
    // Right before the next block, with no blank line between: blank lines keep the end line a block of its own.
    const tight = ['```easy-tikz', '```', '# A', 'b'];
    assert.deepEqual(place(tight, 1, 2), ['```easy-tikz', '```', '# A', '', COLUMN_END, '', 'b']);
});

test('size: the bottom edge snaps to the end of the text beside the chart', () => {
    const start: SizeStart = { wCm: 8, hCm: 7, canvasW: 760, canvasH: 665, shownW: 380, avail: 800, align: 'right' };
    // The picture is 332.5 px high; the text ends at 300 and at 420.
    const near = resizedLevel(start, 's', 0, -28, [300, 420]);
    assert.equal(near.level, true);
    assert.equal(near.hCm, 6.3);
    assert.equal(resizedLevel(start, 's', 0, -15, [300, 420]).level, undefined);
    assert.equal(resizedLevel(start, 's', 0, 84, [300, 420]).hCm, 8.8);
    // The other handles do not look at the text.
    assert.deepEqual(resizedLevel(start, 'w', -20, 5, [300]), resized(start, 'w', -20, 5));
});

// ------------------------------------------------------------------ size

const START: SizeStart = { wCm: 8, hCm: 7, canvasW: 760, canvasH: 665, shownW: 380, avail: 800, align: 'right' };

test('size: the canvas of previewSize is the one the settings draw', () => {
    for (const [w, h, p] of [
        [8, 7, 760],
        [7, 8, 760],
        [12, 4, 900],
        [3, 9, 500],
    ]) {
        const m = SettingsManager.fromJSON({ v: 4, size_x_cm: w, size_y_cm: h, previewSize: p });
        const c = m.previewCanvas();
        assert.deepEqual(canvasOf(p, w, h), { w: c.width, h: c.height });
        near(previewFor(c.width, w, h), p, 1);
    }
});

test('size: a corner scales the picture: same paper, same canvas, a new shown width', () => {
    const now = resized(START, 'sw', -60, 30);
    assert.deepEqual([now.wCm, now.hCm, now.preview, now.shownW], [8, 7, 760, 440]);
    assert.deepEqual(sizePatch(START, now, 'sw', false), { displayWidth: 440 });
});

test('size: an edge changes the paper and grows the canvas with the shown width, so letters keep their size', () => {
    const now = resized(START, 'w', -95, 0);
    assert.equal(now.shownW, 475);
    near(now.wCm, 10, 1e-9);
    assert.equal(now.hCm, 7);
    // Canvas px per shown px as before: 760 / 380 = 2.
    const c = canvasOf(now.preview, now.wCm, now.hCm);
    near(c.w / now.shownW, 2, 0.01);
    // The shown height stays: 380 * 7 / 8 = 332.5.
    near((now.shownW * c.h) / c.w, 332.5, 2);
    assert.deepEqual(sizePatch(START, now, 'w', true), { size_x_cm: 10, previewSize: now.preview, displayWidth: 475 });
});

test('size: the bottom edge changes the height only, the width and the letters stay', () => {
    const now = resized(START, 's', 0, 95);
    assert.equal(now.shownW, 380);
    near(now.hCm, 9, 1e-9);
    const c = canvasOf(now.preview, now.wCm, now.hCm);
    near(c.w / now.shownW, 2, 0.01);
    near((now.shownW * c.h) / c.w, 427.5, 2);
    const patch = sizePatch(START, now, 's', true);
    assert.equal(patch.size_y_cm, 9);
    assert.equal(patch.size_x_cm, undefined);
});

test('size: a centred chart grows on both sides; widths snap to half the note and stay in it', () => {
    const centred: SizeStart = { ...START, align: 'center', shownW: 300 };
    assert.equal(resized(centred, 'e', 20, 0).shownW, 340);
    assert.equal(resized(centred, 'w', -20, 0).shownW, 340);
    const snap = resized(START, 'e', 15, 0);
    assert.deepEqual([snap.shownW, snap.snapped], [400, true]);
    assert.equal(resized(START, 'e', 2000, 0).shownW, 800);
    assert.equal(resized(START, 'e', -2000, 0).shownW, 200);
});

test('size: a chart at its canvas width writes no displayWidth (the width it takes by itself)', () => {
    const natural: SizeStart = { ...START, shownW: 760, canvasW: 760, avail: 1000 };
    const now = resized(natural, 'e', 100, 0);
    const patch = sizePatch(natural, now, 'e', false);
    assert.equal('displayWidth' in patch, true);
    assert.equal(patch.displayWidth, undefined);
    assert.equal(patch.size_x_cm, now.wCm);
});

test('size: handles on the free side only; arrow keys move 10 px per press', () => {
    assert.deepEqual(
        (['nw', 'ne', 'sw', 'se', 'e', 'w', 's'] as const).filter((h) => handleShown(h, 'left')),
        ['ne', 'se', 'e', 's']
    );
    assert.deepEqual(
        (['nw', 'ne', 'sw', 'se', 'e', 'w', 's'] as const).filter((h) => handleShown(h, 'right')),
        ['nw', 'sw', 'w', 's']
    );
    assert.deepEqual(keyStep('e', 'ArrowRight', 'left'), { dx: 10, dy: 0 });
    assert.deepEqual(keyStep('w', 'ArrowLeft', 'right'), { dx: -10, dy: 0 });
    const wide: SizeStart = { ...START, avail: 1000 };
    assert.equal(resized(wide, 'w', keyStep('w', 'ArrowLeft', 'right')?.dx ?? 0, 0).shownW, 390);
    assert.equal(resized({ ...wide, align: 'center' }, 'e', keyStep('e', 'ArrowRight', 'center')?.dx ?? 0, 0).shownW, 390);
    assert.deepEqual(keyStep('s', 'ArrowDown', 'right'), { dx: 0, dy: 10 });
    assert.equal(keyStep('s', 'ArrowLeft', 'right'), null);
    assert.deepEqual(keyStep('se', 'ArrowDown', 'left'), { dx: 10, dy: 0 });
});

test('size: a chart is a column when aligned to a side with 240 px of text beside it', () => {
    assert.equal(columnFits('right', 380, 800), true);
    assert.equal(columnFits('left', 560, 800), true);
    assert.equal(columnFits('left', 561, 800), false);
    assert.equal(columnFits('center', 200, 800), false);
});

// ---------------------------------------------------------------- setting

test('setting: Charts as columns is off by default and on only when the person switched it on (6.3.1)', () => {
    assert.equal(DEFAULT_PLUGIN_DATA.chartColumns, false);
    assert.ok(!('textBeside' in DEFAULT_PLUGIN_DATA), 'the old key is gone from the defaults');
    // A new install, or data from before 6.3.
    assert.equal(columnsSetting(null), false);
    assert.equal(columnsSetting(undefined), false);
    assert.equal(columnsSetting({}), false);
    // 6.3.0 saved its default (on) with every other setting: no choice, so off.
    assert.equal(columnsSetting({ chartColumns: true }), false);
    // Builds before 6.3.0 had textBeside: no choice either.
    assert.equal(columnsSetting({ textBeside: true } as { chartColumns?: unknown }), false);
    // Switched on with the toggle (6.3.1 marks it): on. Switched off: off.
    assert.equal(columnsSetting({ chartColumns: true, columnsChosen: true }), true);
    assert.equal(columnsSetting({ chartColumns: false, columnsChosen: true }), false);
    // Anything but true counts as off.
    assert.equal(columnsSetting({ chartColumns: 'yes', columnsChosen: true }), false);
});

// ------------------------------------------------------------------ edges

test('edges (6.3.1): the + and the handles stay whole where little room is left beside a chart', () => {
    // Room enough: the + at its place outside the edge.
    assert.deepEqual(plusPlace(Infinity), { side: 'out', offset: PLUS_OUT });
    assert.deepEqual(plusPlace(PLUS_OUT + 2), { side: 'out', offset: PLUS_OUT });
    assert.deepEqual(plusPlace(300), { side: 'out', offset: PLUS_OUT });
    // Less room: nearer the chart, always whole and with a gap of 4 px to the edge.
    for (const room of [PLUS_SIZE + 6, 30, 32, 39.5]) {
        const p = plusPlace(room);
        assert.equal(p.side, 'out', `room ${room}`);
        if (p.side !== 'out') continue;
        assert.ok(p.offset <= room, `whole at room ${room}`);
        assert.ok(p.offset - PLUS_SIZE >= 4, `gap at room ${room}`);
    }
    // No room: inside the edge.
    for (const room of [PLUS_SIZE + 5, 10, 0, -20, NaN]) assert.deepEqual(plusPlace(room), { side: 'in' }, `room ${room}`);
    // Handles move in only when they would be cut.
    assert.equal(handlesIn(HANDLE_OUT), false);
    assert.equal(handlesIn(Infinity), false);
    assert.equal(handlesIn(HANDLE_OUT - 1), true);
    assert.equal(handlesIn(0), true);
    // The computed overflow-clip-margin.
    assert.equal(clipMarginPx('40px'), 40);
    assert.equal(clipMarginPx('content-box 12.5px'), 12.5);
    assert.equal(clipMarginPx('0px'), 0);
    assert.equal(clipMarginPx(''), 0);
});
