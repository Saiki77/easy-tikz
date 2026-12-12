/*
 * 6.3 AI: layout in the note through the AI server's tools. add_chart and
 * update_chart take `layout` (alignment, width, rows, the column end) and
 * write it in the block's own form; update_chart keeps a chart's layout and
 * changes the layout alone; list_charts shows how each chart sits;
 * check_chart notes a chart aligned to a side that would not be a column
 * and refuses unsafe rows; the guide has the section, findable by "layout"
 * and "columns", and its example is what add_chart writes.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, assert } from './_lib';
import { ChartHost, INSTRUCTIONS, NoteInfo, callTool, toolList } from '../src/ai/mcp';
import { blocksOf, check } from '../src/ai/charttool';
import { readBlock } from '../src/blockjson';
import { setChartLanguage } from '../src/text/full';
import { agentsSection } from '../src/ai/connect';

/** A vault in memory, as in ai.test.ts: notes by path, one open note, and a log of notices. */
class FakeHost implements ChartHost {
    version = '6.3.0';
    notes = new Map<string, string>();
    notices: string[] = [];
    open: string | null = null;
    format: 'text' | 'json' = 'text';
    activeNote(): NoteInfo | null {
        return this.open ? { path: this.open, headings: [] } : null;
    }
    resolveNote(note: string) {
        const p = note.endsWith('.md') ? note : `${note}.md`;
        return { path: p, exists: this.notes.has(p) };
    }
    async read(p: string) {
        const t = this.notes.get(p);
        if (t === undefined) throw new Error(`There is no note ${p}.`);
        return t;
    }
    async write(p: string, update: (old: string) => string) {
        this.notes.set(p, update(this.notes.get(p) ?? ''));
    }
    blockFormat() {
        return this.format;
    }
    notify(message: string, p: string) {
        this.notices.push(`${message} to ${p}`);
    }
}

const textOf = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text || '').join('\n');
const guide = fs.readFileSync(path.join(process.cwd(), 'docs', 'ai.md'), 'utf8');

const BALL = 'show x from 0 to 10.5 and y from 0 to 3.4\nplot $h(x) = x - 0.0981x^2$ in teal, thick, from x = 0 to 10.19, with its extrema';
const PARA1 = 'A ball thrown at 45° with $v_0 = 10$ m/s follows the parabola on the right; air resistance is left out.';
const PARA2 = 'It is highest halfway, at $x = 5.1$ m, where $h = 2.55$ m.';
const BALL_NOTE = ['## Throwing a ball', '', PARA1, '', PARA2, '', '## Energy', ''].join('\n');

/** The body of chart `i` (0-based) of a note. */
function body(note: string, i = 0): string {
    return blocksOf(note)[i].text;
}

/** The chart of a block body; throws with the first problem. */
function data(text: string): Record<string, unknown> {
    const block = readBlock(text);
    if (typeof block === 'string') throw new Error(block);
    if (block.problems.length) throw new Error(`line ${block.problems[0].line}: ${block.problems[0].message}`);
    return block.data;
}

test('ai63: the instructions name 6.3, and get_guide finds the layout section by "layout" and "columns"', async () => {
    assert.match(INSTRUCTIONS, /6\.3 adds layout in the note: charts as columns beside the text, Markdown rows under a chart, resizing, labels placed by hand and the extrema of 3D surfaces/);
    assert.match(INSTRUCTIONS, /get_guide "Layout"/);
    assert.match(agentsSection('.config', 27150), /6\.3 `add_chart` and `update_chart` take `"layout"`/);
    const host = new FakeHost();
    const layout = textOf(await callTool('get_guide', { section: 'Layout' }, host));
    assert.match(layout, /^## Layout in the note \(6\.3\)/);
    for (const want of [/### Charts as columns/, /### Rows under a chart/, /### Size/, /### Labels placed by hand/, /### Extrema of surfaces/, /### Interactive numbers/, /%% column end %%\n\n## Energy\n````/]) assert.match(layout, want);
    assert.ok(!/## Recipes/.test(layout), 'the section only');
    assert.match(textOf(await callTool('get_guide', { section: 'columns' }, host)), /^## Layout in the note/);
    // A heading inside the example note is part of the example, not a section of the guide.
    assert.ok((await callTool('get_guide', { section: 'Energy' }, host)).isError);
    assert.match(textOf(await callTool('get_guide', { section: 'rules' }, host)), /^## Rules that prevent most mistakes/);
});

test('ai63: add_chart and update_chart offer layout; update_chart needs only index', () => {
    const tools = toolList();
    for (const name of ['add_chart', 'update_chart']) {
        const schema = tools.find((t) => t.name === name)?.inputSchema as { properties: Record<string, { properties?: Record<string, unknown> }>; required: string[] };
        assert.deepEqual(Object.keys(schema.properties.layout.properties ?? {}), ['align', 'width', 'rows', 'columnEndAfter', 'columnEnd'], name);
    }
    const update = tools.find((t) => t.name === 'update_chart')?.inputSchema as { required: string[] };
    assert.deepEqual(update.required, ['index']);
});

test('ai63: the guide example is what add_chart writes: a chart at the right, half wide, a row, the column ended after a paragraph', async () => {
    const host = new FakeHost();
    host.notes.set('Ball.md', BALL_NOTE);
    const r = await callTool('add_chart', { chart: BALL, note: 'Ball', after: 'Throwing a ball', layout: { align: 'right', width: 'half', rows: ['The range is $R = 10.2$ m.'], columnEndAfter: PARA2 } }, host);
    assert.ok(!r.isError, textOf(r));
    const note = host.notes.get('Ball.md') || '';
    const want = ['## Throwing a ball', '', '```easy-tikz', 'show x from 0 to 10.5 and y from 0 to 3.4', 'set displayAlign = "right"', 'set displayWidth = 350', 'plot $h(x) = x - 0.0981x^2$ in teal, thick, from x = 0 to 10.19, with its extrema', 'text below:', 'The range is $R = 10.2$ m.', '```', '', PARA1, '', PARA2, '', '%% column end %%', '', '## Energy', ''].join('\n');
    assert.equal(note, want);
    assert.ok(guide.includes('````markdown\n' + want + '````'), 'docs/ai.md shows the note add_chart writes');
    assert.match(textOf(r), /Added to Ball\.md below line 1; the chart starts at line 3\.\nLayout: aligned right, width 350 px, 1 row, a column: 350 px of text beside it in a 700 px note, %% column end %% at line 16\.\n\nOK/);
    assert.equal(host.notices.length, 1);
});

test('ai63: add_chart writes the layout as JSON fields in a JSON block, and in Full LaTeX for a person who writes it', async () => {
    const host = new FakeHost();
    host.format = 'json';
    host.notes.set('J.md', BALL_NOTE);
    const r = await callTool('add_chart', { chart: BALL, note: 'J', after: 'Throwing a ball', layout: { align: 'left', width: 380, rows: ['one', 'two\n- a list'], columnEndAfter: PARA1 } }, host);
    assert.ok(!r.isError, textOf(r));
    const note = host.notes.get('J.md') || '';
    const chart = data(body(note));
    assert.equal(chart.displayAlign, 'left');
    assert.equal(chart.displayWidth, 380);
    assert.deepEqual(chart.textBelow, ['one', 'two\n- a list']);
    assert.match(note, /```\n\nA ball thrown[^\n]*\n\n%% column end %%\n\nIt is highest/, 'the end after the first paragraph');

    setChartLanguage('full');
    try {
        const full = new FakeHost();
        full.notes.set('F.md', '# F\n');
        const r2 = await callTool('add_chart', { chart: BALL, note: 'F', layout: { align: 'right', width: 'half', rows: ['R'] } }, full);
        assert.ok(!r2.isError, textOf(r2));
        const text = body(full.notes.get('F.md') || '');
        assert.match(text, /^\\begin\{chart\}\n/);
        assert.match(text, /displayAlign="right"/);
        assert.match(text, /displayWidth=350/);
        assert.match(text, /\\end\{chart\}\ntext below:\nR$/);
        assert.equal(data(text).displayWidth, 350);
    } finally {
        setChartLanguage('words');
    }
});

test('ai63: update_chart with a layout alone changes only the layout, in a text block and a JSON block', async () => {
    const host = new FakeHost();
    const text = ['% my parabola', 'show x from 0 to 10.5 and y from 0 to 3.4', 'plot h(x) = x - 0.0981x^2 in teal', 'text below:', 'old row'];
    host.notes.set('T.md', ['Intro', '', '```easy-tikz', ...text, '```', '', 'Beside.', ''].join('\n'));
    let r = await callTool('update_chart', { note: 'T', index: 1, layout: { align: 'right', width: 320, rows: ['new row', 'second'] } }, host);
    assert.ok(!r.isError, textOf(r));
    assert.match(textOf(r), /^The layout of chart 1 of T\.md changed; the chart itself is as it was\.\nLayout: aligned right, width 320 px, 2 rows, a column: 380 px of text beside it in a 700 px note, the column ends by itself\.$/);
    let lines = body(host.notes.get('T.md') || '').split('\n');
    assert.deepEqual(lines, ['% my parabola', 'show x from 0 to 10.5 and y from 0 to 3.4', 'set displayAlign = "right"', 'set displayWidth = 320', 'plot h(x) = x - 0.0981x^2 in teal', 'text below:', 'new row', 'text below:', 'second']);
    r = await callTool('update_chart', { note: 'T', index: 1, layout: { align: 'center', width: 'auto', rows: [] } }, host);
    assert.ok(!r.isError, textOf(r));
    lines = body(host.notes.get('T.md') || '').split('\n');
    assert.deepEqual(lines, text.slice(0, 3), 'center, auto and [] remove the lines');
    assert.equal(host.notices.length, 2);

    const json = new FakeHost();
    json.notes.set('J.md', '```easy-tikz\n{"v": 4, "xmin": "0", "xmax": "5", "functions": [{"name": "f", "expression": "x^2"}]}\n```\n\nText.\n');
    r = await callTool('update_chart', { note: 'J', index: 1, layout: { align: 'left', width: 'half' } }, json);
    assert.ok(!r.isError, textOf(r));
    const chart = data(body(json.notes.get('J.md') || ''));
    assert.equal(chart.displayAlign, 'left');
    assert.equal(chart.displayWidth, 350);
    assert.deepEqual(chart.functions, [{ name: 'f', expression: 'x^2' }], 'the chart as it was');
});

test('ai63: update_chart keeps the layout of the note unless the chart or the layout sets it', async () => {
    const host = new FakeHost();
    host.notes.set('K.md', '```easy-tikz\nshow x from 0 to 5 and y from 0 to 5\nset displayAlign = "right"\nset displayWidth = 300\nplot f(x) = x in blue\ntext below:\nMy row\n```\n');
    let r = await callTool('update_chart', { note: 'K', index: 1, chart: 'show x from 0 to 5 and y from 0 to 5\nplot f(x) = x^2 in red' }, host);
    assert.ok(!r.isError, textOf(r));
    assert.match(textOf(r), /Kept its layout from the note: displayAlign, displayWidth, textBelow/);
    assert.equal(body(host.notes.get('K.md') || ''), 'show x from 0 to 5 and y from 0 to 5\nset displayAlign = "right"\nset displayWidth = 300\nplot f(x) = x^2 in red\ntext below:\nMy row');
    r = await callTool('update_chart', { note: 'K', index: 1, chart: { v: 4, xmin: 0, xmax: 5, ymin: 0, ymax: 5, displayAlign: 'left', functions: [{ name: 'f', expression: 'x^2', color: 'red' }] }, layout: { rows: [] } }, host);
    assert.ok(!r.isError, textOf(r));
    const chart = data(body(host.notes.get('K.md') || ''));
    assert.equal(chart.displayAlign, 'left', 'the chart sets it');
    assert.equal(chart.displayWidth, 300, 'kept');
    assert.equal(chart.textBelow, undefined, 'the layout removes the rows');
});

test('ai63: columnEndAfter writes, moves and keeps one end line; columnEnd "auto" removes it; other columns stay', async () => {
    const host = new FakeHost();
    const chartA = '```easy-tikz\nshow x from 0 to 5 and y from 0 to 5\nset displayAlign = "right"\nset displayWidth = 300\nplot f(x) = x\n```';
    const chartB = '```easy-tikz\nshow x from 0 to 5 and y from 0 to 5\nset displayAlign = "left"\nset displayWidth = 300\nplot g(x) = 2x\n```';
    host.notes.set('C.md', [chartA, '', 'One.', 'still one.', '', '- a', '- list', '', '%% column end %%', '', 'Three.', '', '## Sub', '', 'Four.', '', '---', '', 'After the rule.', '', chartB, '', 'B text.', '', '%% column end %%', '', 'Below B.', ''].join('\n'));
    const ends = (note: string) => note.split('\n').map((l, i) => (l === '%% column end %%' ? i + 1 : 0)).filter((n) => n);
    // A line inside a paragraph ends the column after the paragraph; the old end line moves.
    let r = await callTool('update_chart', { note: 'C', index: 1, layout: { columnEndAfter: 'One.' } }, host);
    assert.ok(!r.isError, textOf(r));
    let note = host.notes.get('C.md') || '';
    assert.match(note, /One\.\nstill one\.\n\n%% column end %%\n\n- a\n- list\n\nThree\./);
    assert.equal(ends(note).length, 2, 'one end per column');
    assert.match(textOf(r), /%% column end %% at line 11\./);
    // A heading's text, further down: the heading is the column's last block.
    r = await callTool('update_chart', { note: 'C', index: 1, layout: { columnEndAfter: 'sub' } }, host);
    assert.ok(!r.isError, textOf(r));
    note = host.notes.get('C.md') || '';
    assert.match(note, /- list\n\nThree\.\n\n## Sub\n\n%% column end %%\n\nFour\./);
    // Text after the rule is not in the column.
    const beyond = await callTool('update_chart', { note: 'C', index: 1, layout: { columnEndAfter: 'After the rule.' } }, host);
    assert.ok(beyond.isError && /no heading and no whole line of the text after the chart is "After the rule\."/.test(textOf(beyond)), textOf(beyond));
    assert.equal(host.notes.get('C.md'), note, 'nothing written');
    // The list shows each chart's end.
    const list = textOf(await callTool('list_charts', { note: 'C' }, host));
    const at = ends(note);
    assert.match(list, new RegExp(`Chart 1 \\(line 1, text, ok\\), layout: aligned right, width 300 px, no rows, a column: 400 px of text beside it in a 700 px note, %% column end %% at line ${at[0]}:`));
    assert.match(list, new RegExp(`Chart 2 \\(line \\d+, text, ok\\), layout: aligned left, width 300 px, no rows, a column: 400 px of text beside it in a 700 px note, %% column end %% at line ${at[1]}:`));
    // auto: chart 1's end goes, chart 2's stays.
    r = await callTool('update_chart', { note: 'C', index: 1, layout: { columnEnd: 'auto' } }, host);
    assert.ok(!r.isError, textOf(r));
    note = host.notes.get('C.md') || '';
    assert.equal(ends(note).length, 1);
    assert.match(note, /## Sub\n\nFour\./);
    assert.match(note, /B text\.\n\n%% column end %%\n\nBelow B\./);
    assert.match(textOf(r), /the column ends by itself\.$/);
});

test('ai63: the start line a person dragged: list_charts names it, columnEndAfter keeps it, columnEnd "auto" removes both lines', async () => {
    const host = new FakeHost();
    const chart = '```easy-tikz\nshow x from 0 to 5 and y from 0 to 5\nset displayAlign = "right"\nset displayWidth = 300\nplot f(x) = x\n```';
    const plain = ['## Part', '', 'Above one.', '', 'Above two.', '', chart, '', 'Below one.', '', 'Below two.', '', '## Next', '', 'Other text.', ''].join('\n');
    host.notes.set('S.md', plain.replace('Above two.', '%% column start %%\n\nAbove two.'));
    assert.match(textOf(await callTool('list_charts', { note: 'S' }, host)), /%% column start %% at line 5/);
    let r = await callTool('update_chart', { note: 'S', index: 1, layout: { columnEndAfter: 'Below one.' } }, host);
    assert.ok(!r.isError, textOf(r));
    assert.match(host.notes.get('S.md') || '', /Above one\.\n\n%% column start %%\n\nAbove two\.[^]*Below one\.\n\n%% column end %%\n\nBelow two\./);
    assert.match(textOf(r), /%% column start %% at line 5.*%% column end %% at line 18/);
    // auto: the note as it was, and the chart is found again where its block is now.
    r = await callTool('update_chart', { note: 'S', index: 1, layout: { columnEnd: 'auto' } }, host);
    assert.ok(!r.isError, textOf(r));
    assert.equal(host.notes.get('S.md'), plain);
    assert.match(textOf(r), /the column ends by itself\.$/);
});

test('ai63: layout mistakes are refused with what to give instead, and nothing is written', async () => {
    const host = new FakeHost();
    const before = '# N\n\n```easy-tikz\nshow x from 0 to 5 and y from 0 to 5\nplot f(x) = x\n```\n\nText.\n\n```js\nInside code.\n```\n';
    host.notes.set('N.md', before);
    host.notes.set('Bad.md', '```easy-tikz\nshow x from 0 to 5\nplot f(x) = x | sparkly\n```\n');
    host.notes.set('Q.md', '> [!note]\n> ```easy-tikz\n> show x from 0 to 5 and y from 0 to 5\n> plot f(x) = x\n> ```\n\nText.\n');
    const cases: Array<[string, Record<string, unknown>, RegExp]> = [
        ['N', { align: 'middle' }, /"layout\.align" must be "left", "center" or "right"; got "middle"/],
        ['N', { width: 150 }, /"layout\.width" is a width in px from 200 to 2000, "half" \(350 px: half of a 700 px note\), "full" \(700 px\) or "auto"/],
        ['N', { width: 'wide' }, /"layout\.width" is a width in px/],
        ['N', { rows: 'one row' }, /"layout\.rows" must be a list of Markdown texts/],
        ['N', { rows: ['ok', '~~~dataviewjs\ndv.paragraph(1)\n~~~'] }, /layout\.rows\[1\] line 1 opens a code block \(~~~\): rows from AI apps hold no code blocks/],
        ['N', { rows: ['> ```js'] }, /opens a code block \(```\)/],
        ['N', { rows: ['Total: `$= dv.pages().length`'] }, /holds an inline query/],
        ['N', { rows: ['a\ntext below:\nb'] }, /layout\.rows\[0\] line 2 is "text below:", which starts another row/],
        ['N', { colour: 'red' }, /"layout" has no "colour"\. Its keys: align, width, rows, columnEndAfter, columnEnd/],
        ['N', {}, /"layout" is empty/],
        ['N', { columnEndAfter: 'Text.', columnEnd: 'auto' }, /not both/],
        ['N', { columnEnd: 'manual' }, /"layout\.columnEnd" takes only "auto"/],
        ['N', { columnEndAfter: 'Inside code.' }, /no heading and no whole line of the text after the chart is "Inside code\."/],
        ['N', { columnEndAfter: 'a\nb' }, /takes one whole line/],
        ['Q', { columnEndAfter: 'Text.' }, /in a callout, a quote or a list: such a chart is never a column/],
        ['Bad', { align: 'right' }, /Chart 1 has problems in its text, so its layout is not changed alone[\s\S]*PROBLEM line 2/],
    ];
    for (const [note, layout, want] of cases) {
        const was = host.notes.get(`${note}.md`);
        const r = await callTool('update_chart', { note, index: 1, layout }, host);
        assert.ok(r.isError, `${JSON.stringify(layout)}: ${textOf(r)}`);
        assert.match(textOf(r), want);
        assert.equal(host.notes.get(`${note}.md`), was, `${JSON.stringify(layout)} wrote the note`);
    }
    const none = await callTool('update_chart', { note: 'N', index: 1 }, host);
    assert.ok(none.isError && /"chart" is required/.test(textOf(none)), textOf(none));
    const notObject = await callTool('add_chart', { chart: 'plot f(x) = x', note: 'N', layout: 'right' }, host);
    assert.ok(notObject.isError && /"layout" must be an object/.test(textOf(notObject)), textOf(notObject));
    // add_chart at the end of a note has no text after it to end a column at.
    const end = await callTool('add_chart', { chart: 'plot f(x) = x', note: 'N', layout: { align: 'right', width: 'half', columnEndAfter: 'Text.' } }, host);
    assert.ok(end.isError, textOf(end));
    assert.equal(host.notes.get('N.md'), before);
    assert.equal(host.notices.length, 0);
});

test('ai63: check_chart notes a chart at a side that would not be a column, and refuses wrong layout fields and unsafe rows', async () => {
    const host = new FakeHost();
    const wide = textOf(await callTool('check_chart', { chart: 'show x from 0 to 5 and y from 0 to 5\nset displayAlign = "right"\nplot f(x) = x' }, host));
    assert.match(wide, /^OK/);
    assert.match(wide, /NOTE not a column: aligned right at its own width, 760 px, it leaves 0 px of a 700 px note beside it, and text beside a chart needs 240 px, so it stands alone and the text follows below it\. A width of at most 460 px \(layout "width": "half", or set displayWidth = 350\) makes it a column/);
    const tall = textOf(await callTool('check_chart', { chart: 'show x from 0 to 5 and y from 0 to 5\nsize 5 x 10\nset displayAlign = "left"\nplot f(x) = x' }, host));
    assert.ok(!/not a column/.test(tall), 'a tall chart is 380 px wide: a column');
    assert.ok(!/not a column/.test(textOf(await callTool('check_chart', { chart: 'show x from 0 to 5 and y from 0 to 5\nset displayAlign = "right"\nset displayWidth = 460\nplot f(x) = x' }, host))));
    const bad = check({ v: 4, xmin: 0, xmax: 5, displayAlign: 'middle', displayWidth: '300', textBelow: ['```js', 7] });
    const all = bad.errors.join('\n');
    assert.match(all, /"displayAlign": "middle" is not valid here \(allowed: "left", "center", "right"\)/);
    assert.match(all, /"displayWidth": "300" is not valid here: a number of px/);
    assert.match(all, /"textBelow" must be a list of texts/);
    // Text with a fence is refused as it comes (ai.test.ts); rows in a JSON chart are checked.
    const fenced = await callTool('add_chart', { chart: { v: 4, xmin: 0, xmax: 5, ymin: 0, ymax: 5, textBelow: ['~~~dataviewjs\ndv.paragraph("x")\n~~~'] }, note: 'X', create: true }, host);
    assert.ok(fenced.isError, textOf(fenced));
    assert.match(textOf(fenced), /Not written: the chart has problems[\s\S]*textBelow\[0\] line 1 opens a code block/);
    assert.ok(!host.notes.has('X.md'));
});

test('ai63: list_charts shows how each chart sits: alone, a column, in a callout', async () => {
    const host = new FakeHost();
    host.notes.set('L.md', ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 5', 'plot f(x) = x', '```', '', '> [!note]', '> ```easy-tikz', '> show x from 0 to 5 and y from 0 to 5', '> set displayAlign = "right"', '> set displayWidth = 300', '> plot f(x) = x', '> ```', '', '```easy-tikz', '{"v": 4, "xmin": 0, "xmax": 5, "displayAlign": "left", "displayWidth": 900, "textBelow": ["a"], "functions": [{"name": "f", "expression": "x"}]}', '```', ''].join('\n'));
    const list = textOf(await callTool('list_charts', { note: 'L' }, host));
    assert.match(list, /Chart 1 \(line 1, text, ok\), layout: centred, own width 760 px, no rows, stands alone:\nshow x/);
    assert.match(list, /Chart 2 \(line 7, text, ok\), layout: aligned right, width 300 px, no rows, in a callout, quote or list: never a column:/);
    assert.match(list, /Chart 3 \(line 14, JSON, ok\), layout: aligned left, width 900 px, 1 row, stands alone: 0 px beside it in a 700 px note, text needs 240 \(width at most 460 px makes it a column\):/);
});

test('ai63: with the setting Charts as columns off, list_charts says that an aligned chart only aligns and an end line does nothing', async () => {
    const host = new FakeHost();
    let on = true;
    (host as ChartHost).columnsOn = () => on;
    host.notes.set('O.md', ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 5', 'set displayAlign = "right"', 'set displayWidth = 300', 'plot f(x) = x', '```', 'Beside the chart.', '', '%% column end %%', '', 'Below.', ''].join('\n'));
    let list = textOf(await callTool('list_charts', { note: 'O' }, host));
    assert.match(list, /layout: aligned right, width 300 px, no rows, a column: 400 px of text beside it in a 700 px note, %% column end %% at line 9:/);
    on = false;
    list = textOf(await callTool('list_charts', { note: 'O' }, host));
    assert.match(list, /layout: aligned right, width 300 px, no rows, stands alone: the setting Charts as columns is off, so an aligned chart only aligns, %% column end %% at line 9 \(does nothing while Charts as columns is off\):/);
});
