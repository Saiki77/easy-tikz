/* eslint-env browser, node */
/* global app */
// The pictures of a release: real captures of the plugin in the isolated
// Obsidian (lib/obsidian.mjs), light theme, for the README, docs/whats-new.md
// and the What's new popup. Writes raw captures and the finished pictures
// to --out (never into docs or src): look at every picture, then copy the
// ones to keep.
//
//   node scripts/media/release-shots.mjs --out /tmp/shots            # every scene of 6.3
//   node scripts/media/release-shots.mjs --out /tmp/shots --only columns,resize
//   node scripts/media/release-shots.mjs --out /tmp/shots --root     # the build in the repository root
//   node scripts/media/release-shots.mjs --out /tmp/shots --only popup --scale 2   # the popup as a Retina screen shows it
//
// --scale is the pixel density of the captures (default 3): the page lays itself out at that density
// (--force-device-scale-factor), so text and lines are drawn sharp, not enlarged. At 3 the note scenes
// are 2640 px wide, the editor 3864 px.
//
// Scenes of 6.3 (each a raw capture in <out>/raw, the pictures in <out>):
//   columns    a note with a chart aligned right, text beside it and two rows under it
//   section    (6.3.6) a long paragraph beside a chart that goes on under it, with the column's grips
//   resize     the same chart while its left edge is dragged: handles, the readout and the half-note guide
//   noteDrag   a sine in a note dragged up and right: the ghost, the hint and the reset icon
//   labels     the editor: the title dragged into place (its ring, the chart's own spot as a faint box)
//              while the ... menu of the card offers Numbers to sliders
//   extrema    a surface with its extrema and their values in a note
//   popup      What's new after an update from 6.2.5: every slide (light), the first and the last (dark)
//
// The pointer is not part of a capture: a drawn arrow (brand/pointer.mjs) marks where it is.
// Needs ImageMagick (magick) for the pictures: README WebPs in <out>/readme, the popup's 2560 x 1440 WebPs in <out>/popup.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { importTs, launch, sleep } from './lib/obsidian.mjs';
import { ARROW } from './brand/pointer.mjs';

const { values: args } = parseArgs({
    options: {
        out: { type: 'string' },
        only: { type: 'string' },
        port: { type: 'string', default: '9462' },
        root: { type: 'boolean', default: false },
        scale: { type: 'string', default: '3' },
        show: { type: 'boolean', default: false },
    },
});
if (!args.out) {
    console.error('Usage: node scripts/media/release-shots.mjs --out <dir> [--only columns,resize,...] [--root] [--show]');
    process.exit(2);
}
const OUT = path.resolve(args.out);
const RAW = path.join(OUT, 'raw');
fs.mkdirSync(RAW, { recursive: true });
const only = args.only ? new Set(args.only.split(',')) : null;
const want = (name) => !only || only.has(name);
const say = (text) => process.stderr.write(`[shots] ${text}\n`);
const SCALE = Number(args.scale);
if (!(SCALE >= 1 && SCALE <= 4)) {
    console.error(`--scale must be a number from 1 to 4, not "${args.scale}"`);
    process.exit(2);
}

// ------------------------------------------------------------------ notes

const PROJECTILE = [
    '```easy-tikz',
    'show x from 0 to 10.5 and y from 0 to 3.4',
    'size 10 x 7',
    'xlabel $x$ in m',
    'ylabel $h$ in m',
    'plot $h(x) = x - 0.0981x^2$ in teal, thick, from x = 0 to 10.19, with its extrema',
    'set displayAlign = "right"',
    'set displayWidth = 380',
    'text below:',
    '- **x component:** $v_{0,x} = v_0 \\cos(\\alpha_0)$',
    '- **y component:** $v_{0,y} = v_0 \\sin(\\alpha_0)$',
    'text below:',
    'The ball lands after $R = 10.2$ m.',
    '```',
].join('\n');

const NOTES = {
    'Projectile motion.md': [
        PROJECTILE,
        'A ball leaves the ground at $v_0 = 10$ m/s and an angle of $\\alpha_0 = 45^\\circ$. Without air resistance its path is a parabola.',
        '',
        'With $g = 9.81$ m/s², the height after a distance $x$ is',
        '',
        '$$h(x) = x - \\frac{g}{v_0^2}\\,x^2 = x - 0.0981\\,x^2.$$',
        '',
        'It is highest halfway: $h(5.1) = 2.55$ m.',
        '',
        '---',
        '',
        'With air resistance the path is no longer symmetric: the ball comes down more steeply than it went up.',
        '',
    ].join('\n'),
    'Word embeddings.md': [
        'An embedding turns every word into a list of numbers, a point in a space. Words with similar neighbours get similar points, so the space knows something about their meaning: king and queen are close, and so are man and woman. Steps between points carry meaning too. The step from man to woman is about the step from king to queen, so king minus man plus woman ends near queen. Nobody tells the model any of this. It reads a large amount of text, guesses the words it cannot see, and moves the points a little after each guess. The two axes of the picture have no names: only the distances and the steps between the points count.',
        '',
        '```easy-tikz',
        'show x from 0 to 5.5 and y from 0 to 4.6',
        'size 8 x 6.2',
        'draw an arrow from (1, 1) to (1, 3) in blue',
        'draw an arrow from (4, 1.5) to (4, 3.5) in blue',
        'mark (1, 1), (1, 3), (4, 1.5) in orange',
        'mark (4, 3.5) in red',
        'write "man" at (1.45, 0.75)',
        'write "woman" at (1.05, 3.4)',
        'write "king" at (4.5, 1.3)',
        'write "queen" at (4.1, 3.9)',
        'set displayAlign = "right"',
        'set displayWidth = 350',
        '```',
        '',
        '## How it learns',
        '',
        'One layer reads the words around a gap and guesses the missing one. The weights it learns on the way are the lists of numbers.',
        '',
    ].join('\n'),
    'Shifting a sine.md': [
        'A shift to the right by $c$ subtracts $c$ inside: $f(x) = 2\\sin(x - c)$. Drag the curve to try one before you write it down.',
        '',
        '```easy-tikz',
        'show x from -6.5 to 6.5 and y from -3 to 3',
        'size 12 x 5.5',
        'plot f(x) = 2sin(x) in blue, thick',
        '```',
        '',
    ].join('\n'),
    'Critical points.md': [
        'The surface $f(x, y) = x^3 - 3x - y^3 + 3y$ has four critical points.',
        '',
        '```easy-tikz',
        '3d',
        'show x from -2 to 2, y from -2 to 2 and z from -4.5 to 4.5',
        'size 8 x 8',
        'box 1 x 1 x 0.7',
        'set rotationX = 55',
        'set rotationZ = 35',
        'plot $f(x, y) = x^3 - 3x - y^3 + 3y$ in viridis, opacity 1, mesh 0, 60 samples, with its extrema and their values',
        '```',
        '',
    ].join('\n'),
};

/** The chart of the editor scenes: the throw, with its title and axis names to move (src/whatsnew.ts WHATS_NEW_LABELS_CHART). */
const THROW_TEXT = [
    'show x from 0 to 8.6 and y from 0 to 3',
    'size 12 x 7.5',
    'title "Path of a throw"',
    'xlabel Distance $x$ in m',
    'ylabel Height $h$ in m',
    'plot $h(x) = 1.2x - 0.15x^2$ in teal, thick, from x = 0 to 8, with its extrema',
].join('\n');
const { parseChartText } = await importTs('src/text/parse.ts');
const THROW = parseChartText(THROW_TEXT).data;

// ---------------------------------------------------------------- helpers

let obs = null;
const magick = (...a) => execFileSync('magick', a, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, MAGICK_TEMPORARY_PATH: process.env.TMPDIR || '/tmp' } });

/** Draw the pointer (a macOS-like arrow, hot spot at x, y) over the page; null removes it. */
async function pointerAt(p, scale = 1.35) {
    await obs.call(
        (pt, s, d) => {
            document.getElementById('etz-shot-pointer')?.remove();
            if (!pt) return;
            const ns = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(ns, 'svg');
            svg.id = 'etz-shot-pointer';
            const w = 16 * s + 6;
            const h = 24 * s + 6;
            svg.setAttribute('width', String(w));
            svg.setAttribute('height', String(h));
            svg.setAttribute('viewBox', `-3 -3 ${w} ${h}`);
            svg.style.cssText = `position:fixed;left:${pt.x - 3}px;top:${pt.y - 3}px;z-index:2147483647;pointer-events:none;overflow:visible;`;
            const path = document.createElementNS(ns, 'path');
            path.setAttribute('d', d);
            path.setAttribute('transform', `scale(${s})`);
            path.setAttribute('fill', '#111');
            path.setAttribute('stroke', '#fff');
            path.setAttribute('stroke-width', String(1.3 / s));
            path.setAttribute('stroke-linejoin', 'round');
            svg.appendChild(path);
            document.body.appendChild(svg);
        },
        p,
        scale,
        ARROW
    );
}

/** A rect in client px around an element (selector in the active leaf), grown by pad. */
const rectOf = (selector, pad = 0) =>
    obs.call(
        (sel, p) => {
            const el = Array.from(document.querySelectorAll(sel)).find((e) => e.getBoundingClientRect().width > 0);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left - p, y: r.top - p, width: r.width + 2 * p, height: r.height + 2 * p };
        },
        selector,
        pad
    );

const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/**
 * A picture of `clip` (a rect in client px, a clip name or a selector, as obs.screenshot takes them): the
 * whole window, then cut. At a density other than the screen's, a picture of only a part of the window
 * makes the page lose its pointer capture, which ends a held drag (a resize, a curve, a label) before it
 * is pictured; a picture of the whole window does not.
 */
async function shot(name, clip) {
    await obs.call(() => document.querySelectorAll('.notice').forEach((n) => n.remove()));
    const rect = await obs.call((c) => window.__etzMedia.clipRect(c), clip);
    if (!rect) throw new Error(`${name}: nothing to show for ${JSON.stringify(clip)}`);
    const view = await obs.call(() => ({ w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio }));
    const x0 = Math.max(0, Math.floor(rect.x));
    const y0 = Math.max(0, Math.floor(rect.y));
    const x1 = Math.min(view.w, Math.ceil(rect.x + rect.width));
    const y1 = Math.min(view.h, Math.ceil(rect.y + rect.height));
    if (x1 <= x0 || y1 <= y0) throw new Error(`${name}: ${JSON.stringify(clip)} is outside the window`);
    const whole = path.join(RAW, `${name}.window.png`);
    await obs.screenshot(whole, { clip: 'window' });
    const d = view.dpr;
    const [w, h] = [Math.round((x1 - x0) * d), Math.round((y1 - y0) * d)];
    const file = path.join(RAW, `${name}.png`);
    magick(whole, '-crop', `${w}x${h}+${Math.round(x0 * d)}+${Math.round(y0 * d)}`, '+repage', file);
    fs.rmSync(whole, { force: true });
    say(`${name}: ${w} x ${h}`);
    return file;
}

// ------------------------------------------------------------------ scenes

/** The page of the active note: its text column and the top of its title. */
async function pageBox() {
    const page = await rectOf('.workspace-leaf.mod-active .markdown-preview-sizer');
    const title = await rectOf('.workspace-leaf.mod-active .inline-title');
    return { page, title };
}

/** A 16:9 frame 880 px wide around the text column, from just above the title. */
async function noteFrame(height = null) {
    const { page, title } = await pageBox();
    const width = 880;
    return { x: Math.round(page.x + page.width / 2 - width / 2), y: Math.round(title.y - 26), width, height: height ?? Math.round((width * 9) / 16) };
}

const SCENES = {
    async columns() {
        await obs.openNote('Projectile motion', { mode: 'reading' });
        await obs.mouse.move({ x: 4, y: 4 });
        await sleep(600);
        // The popup: down to the rows, above the rule.
        await shot('columns', await noteFrame(482));
        // The README: down to the paragraph after the rule, full width again.
        await shot('columns-tall', await noteFrame(640));
    },

    async section() {
        await obs.openNote('Word embeddings', { mode: 'reading' });
        await sleep(600);
        const text = await rectOf('.workspace-leaf.mod-active .etz-col-flow, .workspace-leaf.mod-active .etz-col-text');
        // On the text: the boundary shows, with its two grips.
        await obs.mouse.move({ x: text.x + 200, y: text.y + 120 }, { steps: 4 });
        await sleep(400);
        await shot('section', await noteFrame());
    },

    async resize() {
        await obs.openNote('Projectile motion', { mode: 'reading' });
        const chart = await rectOf('.workspace-leaf.mod-active .etz-inline');
        await obs.mouse.move({ x: chart.x + chart.width / 2, y: chart.y + 80 }, { steps: 4 });
        await sleep(300);
        const edge = centre(await rectOf('.workspace-leaf.mod-active .etz-resize-w'));
        await obs.mouse.move(edge, { steps: 3 });
        await obs.mouse.down();
        for (let i = 1; i <= 8; i++) await obs.mouse.move({ x: edge.x - i * 4, y: edge.y + i }, { steps: 1 });
        await sleep(350);
        await pointerAt({ x: obs.mouse.x, y: obs.mouse.y });
        await shot('resize', await noteFrame());
        await pointerAt(null);
        // Put the chart back: Escape cancels the resize, nothing is written.
        await obs.key('Escape');
        await obs.mouse.up();
        await sleep(300);
    },

    async noteDrag() {
        const curve = (f) =>
            obs.call((at) => {
                const c = window.__etzMedia.inlineCharts()[0];
                const line = Array.from(c.querySelectorAll('svg.etz-inline-svg path[data-etz-item="f"]')).sort((a, b) => b.getTotalLength() - a.getTotalLength())[0];
                if (!line) return null;
                const pt = line.getPointAtLength(line.getTotalLength() * at);
                const m = line.getScreenCTM();
                return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f };
            }, f);
        const state = () =>
            obs.call(() => {
                const c = window.__etzMedia.inlineCharts()[0];
                const reset = c && c.querySelector('.etz-note-reset');
                const hint = c && c.querySelector('.etz-drag-hint');
                return {
                    over: !!c && /is-over-object/.test(c.querySelector('.etz-inline-box').className),
                    reset: !!reset && !reset.classList.contains('tikz-hidden'),
                    hint: !!hint && !hint.classList.contains('tikz-hidden') ? (hint.textContent || '').trim() : '',
                };
            });
        /** Rest the pointer on the curve until the chart shows it can be grabbed (a chart that just changed glides first). */
        const grab = async () => {
            const p = await curve(0.62);
            if (!p) throw new Error('noteDrag: no curve f in the chart');
            await obs.mouse.move({ x: p.x - 20, y: p.y + 20 }, { steps: 2 });
            await obs.mouse.move(p, { steps: 4 });
            await obs.waitFor(async () => (await state()).over, { timeout: 4000, message: 'the grab cursor over the curve' });
            return p;
        };
        for (let attempt = 1; attempt <= 3; attempt++) {
            await obs.openNote('Shifting a sine', { mode: 'reading' });
            try {
                // A first drag, let go: the reset icon shows.
                let p = await grab();
                await obs.mouse.drag([p, { x: p.x + 26, y: p.y - 6 }], { steps: 12 });
                await obs.waitFor(async () => (await state()).reset, { timeout: 3000, message: 'the reset icon after the first drag' });
                await sleep(700);
                // A second drag, held: the ghost and the hint.
                p = await grab();
                await obs.mouse.down();
                for (let i = 1; i <= 14; i++) await obs.mouse.move({ x: p.x + i * 2.4, y: p.y - i * 0.9 }, { steps: 1 });
                await sleep(400);
                const now = await state();
                if (!now.hint) throw new Error('no hint during the second drag');
                await pointerAt({ x: obs.mouse.x, y: obs.mouse.y });
                await shot('note-drag', await noteFrame());
                await pointerAt(null);
                await obs.mouse.up();
                await sleep(300);
                say(`noteDrag: hint "${now.hint}"`);
                return;
            } catch (e) {
                await obs.mouse.up().catch(() => {});
                await pointerAt(null);
                say(`noteDrag attempt ${attempt}: ${e.message}`);
                // Drop what the drags changed: reopen the note from another one.
                await obs.openNote('Projectile motion', { mode: 'reading' });
            }
        }
        throw new Error('noteDrag: no picture after 3 attempts');
    },

    async labels() {
        // A smaller window: the whole editor, card, menu and chart, fits the popup's 16:9 picture.
        await obs.setWindowSize(1400, 788);
        try {
            for (let attempt = 1; attempt <= 4; attempt++) {
                await obs.openEditor();
                await obs.loadChart(THROW);
                await obs.waitForRender();
                // The title: a ring on hover, then a drag into the empty upper left of the plot, held: the ring
                // follows it and a faint box shows where the chart would put it.
                const title = await obs.call(() => {
                    const svg = document.querySelector('.modal.tikz-modal .etz-chart svg');
                    const t = Array.from(svg.querySelectorAll('text, foreignObject')).find((e) => /Path of a throw/.test(e.textContent || ''));
                    if (!t) return null;
                    const r = t.getBoundingClientRect();
                    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                });
                if (!title) throw new Error('labels: no title in the preview');
                await obs.mouse.move(title, { steps: 4 });
                await sleep(400);
                await obs.mouse.down();
                const to = await obs.mathToClient(1.9, 2.72);
                for (let i = 1; i <= 16; i++) await obs.mouse.move({ x: title.x + ((to.x - title.x) * i) / 16, y: title.y + ((to.y - title.y) * i) / 16 }, { steps: 1 });
                await sleep(300);
                // Meanwhile the ... menu of the card, with Numbers to sliders (opened from the page: the pointer stays on the label).
                await obs.call(() => document.querySelector('.modal.tikz-modal .etz-card .etz-card-more').click());
                await obs.waitForSelector('.menu');
                await sleep(350);
                // The drag must still run: its ring and the faint box of the chart's own place.
                const live = await obs.call(() => ({
                    ring: document.querySelectorAll('.modal.tikz-modal .etz-drag-label-ring *').length,
                    ghost: document.querySelectorAll('.modal.tikz-modal .etz-drag-label-ghost *').length,
                }));
                if (live.ring && live.ghost) {
                    await pointerAt({ x: obs.mouse.x, y: obs.mouse.y });
                    // The whole editor: the README and the popup.
                    await shot('labels-editor', 'editor');
                    await pointerAt(null);
                    await obs.key('Escape');
                    await obs.mouse.up();
                    await obs.waitForRender({ settle: 200 });
                    await obs.closeEditor();
                    return;
                }
                say(`labels attempt ${attempt}: the drag ended when the menu opened (${JSON.stringify(live)})`);
                await obs.key('Escape');
                await obs.mouse.up();
                await obs.closeEditor();
            }
            throw new Error('labels: the drag never lasted until the menu was open');
        } finally {
            await obs.setWindowSize(1728, 1117);
        }
    },

    async extrema() {
        await obs.openNote('Critical points', { mode: 'reading' });
        await obs.mouse.move({ x: 4, y: 4 });
        await sleep(1500);
        // The chart alone; the compose step trims the white around the box.
        await shot('extrema', '.workspace-leaf.mod-active .etz-inline-box');
    },
    /** What's new after an update from 6.2.5 (the popup of 6.0 seen): every slide in the light theme, the first and the last in the dark one. */
    async popup() {
        const dataFile = path.join(obs.vault, '.obsidian', 'plugins', 'easy-tikz', 'data.json');
        const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
        fs.writeFileSync(dataFile, JSON.stringify({ ...data, whatsNewSeen: '6.0.0' }, null, 2));
        // Obsidian loads a plugin again after an update.
        await obs.call(async (id) => {
            await app.plugins.disablePlugin(id);
            await app.plugins.enablePlugin(id);
        }, 'easy-tikz');
        await obs.waitForSelector('.modal.etz-whatsnew', { timeout: 10000 });
        await sleep(900);
        // How large a picture shows: the popup's stage in CSS px, and in device px at this density.
        const stage = await obs.call(() => {
            const r = document.querySelector('.modal.etz-whatsnew .etz-whatsnew-stage').getBoundingClientRect();
            return { width: r.width, height: r.height, window: `${window.innerWidth} x ${window.innerHeight}`, dpr: window.devicePixelRatio };
        });
        say(`popup: the stage is ${stage.width.toFixed(1)} x ${stage.height.toFixed(1)} CSS px in a ${stage.window} window, ${Math.round(stage.width * stage.dpr)} x ${Math.round(stage.height * stage.dpr)} device px at ${stage.dpr}x`);
        const slides = await obs.call(() => Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-dot')).map((d) => d.getAttribute('aria-label')));
        const heights = [];
        // The focus as the popup set it (Next), before any dot is clicked: the first shot shows it as a reader sees it.
        const focus = await obs.call(() => (document.activeElement ? document.activeElement.className : ''));
        say(`popup: the focus is on "${focus}"`);
        const show = async (i) => {
            // A click on a dot, as the reader's: from the page, then the focus leaves the dot (no ring in the pictures).
            await obs.call((k) => {
                const dot = document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-dot')[k];
                dot.click();
                dot.blur();
            }, i);
            await sleep(1100);
            heights.push(Math.round((await rectOf('.modal.etz-whatsnew')).height));
        };
        for (let i = 0; i < slides.length; i++) {
            await show(i);
            // A picture slide: the size it is drawn at, and that it is shown whole and unscaled by CSS (contain, no transform left).
            const pic = await obs.call(() => {
                const slide = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-slide')).find((x) => !x.classList.contains('tikz-hidden'));
                const img = slide && slide.querySelector('img.etz-whatsnew-picture');
                if (!img) return null;
                const r = img.getBoundingClientRect();
                const css = getComputedStyle(img);
                return { natural: `${img.naturalWidth} x ${img.naturalHeight}`, box: `${r.width.toFixed(1)} x ${r.height.toFixed(1)}`, fit: css.objectFit, rendering: css.imageRendering, transform: css.transform };
            });
            if (pic) say(`popup ${i + 1}: picture ${pic.natural} shown in ${pic.box} CSS px (object-fit ${pic.fit}, image-rendering ${pic.rendering}, transform ${pic.transform})`);
            await shot(`popup-${i + 1}`, '.modal.etz-whatsnew');
        }
        await obs.setTheme('dark');
        for (const i of [0, slides.length - 1]) {
            await show(i);
            await shot(`popup-dark-${i + 1}`, '.modal.etz-whatsnew');
        }
        await obs.setTheme('light');
        say(`popup: ${slides.length} slides (${slides.join(' | ')}), heights ${heights.join(', ')} px`);
        await obs.key('Escape');
        await obs.waitFor(() => obs.call(() => !document.querySelector('.modal.etz-whatsnew')), { timeout: 5000, message: 'the popup to close' });
    },

};

// -------------------------------------------------------------------- run

/**
 * Scenes that take a picture while the mouse button is held (a resize, a drag in a note, a label
 * being dragged) run with quiet windows that stay opaque: in an invisible window, taking a picture
 * ends the drag (the chart loses its pointer capture), so the picture would show the chart after it.
 * Neither kind takes the focus. --show runs all of them with visible windows.
 */
const HELD = new Set(['resize', 'noteDrag', 'labels']);
const failed = [];
const work = path.join(OUT, 'work');

async function session(names, { show = false, opaque = false } = {}) {
    if (!names.length) return;
    obs = await launch({
        port: Number(args.port),
        workDir: work,
        plugin: args.root ? 'root' : 'source',
        width: 1728,
        height: 1117,
        scale: SCALE,
        theme: 'light',
        show,
        opaque,
        notes: NOTES,
        // Charts as columns is off by default since 6.3.1.
        pluginData: { chartColumns: true, columnsChosen: true },
        appConfig: { propertiesInDocument: 'hidden' },
    });
    try {
        // The page must really lay itself out at the density asked for (not a 2x page enlarged afterwards).
        const dpr = await obs.call(() => window.devicePixelRatio);
        if (dpr !== SCALE) throw new Error(`the page draws at ${dpr}x, not at ${SCALE}x`);
        say(`${show ? 'visible' : opaque ? 'quiet opaque' : 'quiet'} windows at ${dpr}x: ${names.join(', ')}`);
        for (const name of names) {
            try {
                say(`scene ${name}`);
                await SCENES[name]();
                await obs.closeEditor().catch(() => {});
            } catch (e) {
                failed.push(name);
                say(`scene ${name} failed: ${e && e.stack ? e.stack : e}`);
                await obs.mouse.up().catch(() => {});
                await obs.closeEditor().catch(() => {});
            }
        }
        if (obs.errors.length) say(`console errors:\n${obs.errors.map((e) => `${e.type}: ${e.text}`).join('\n')}`);
        say(`focus taken ${obs.focusTaken()} times`);
    } finally {
        await obs.quit();
    }
}

const names = Object.keys(SCENES).filter(want);
if (args.show) await session(names, { show: true });
else {
    await session(names.filter((n) => !HELD.has(n)));
    await session(names.filter((n) => HELD.has(n)), { opaque: true });
}
// ---------------------------------------------------------------- compose

const raw = (name) => path.join(RAW, `${name}.png`);
const has = (name) => fs.existsSync(raw(name));

/**
 * The popup's picture: fit into a white 2560 x 1440 stage, WebP at quality 90 (lower only when a picture
 * would pass 250 KB). The popup shows it in at most 924 x 519 CSS px (a 960 px popup), which a Retina
 * screen draws with 1848 x 1038 device px: the picture is larger than that, so it is only ever made
 * smaller on screen, never enlarged. Captures at 3x are 2640 px wide or more, so the picture itself is
 * made smaller too, never enlarged.
 */
function popupPicture(file, out) {
    for (const q of [90, 86, 82]) {
        magick(file, '-filter', 'Lanczos', '-resize', '2560x1440', '-background', 'white', '-gravity', 'center', '-extent', '2560x1440', '-quality', String(q), '-define', 'webp:method=6', out);
        if (fs.statSync(out).size <= 250 * 1024) return q;
    }
    return 82;
}

const README = path.join(OUT, 'readme');
const POPUP = path.join(OUT, 'popup');
fs.mkdirSync(README, { recursive: true });
fs.mkdirSync(POPUP, { recursive: true });
try {
    // The surface: the white around the box trimmed, an even margin.
    if (has('extrema')) magick(raw('extrema'), '-fuzz', '1%', '-trim', '+repage', '-bordercolor', 'white', '-border', '48', raw('extrema-trimmed'));
    // README: WebP, quality 88, at most 1800 px wide.
    for (const [from, to] of [['columns-tall', 'columns'], ['section', 'columns-section'], ['resize', 'resize'], ['note-drag', 'note-drag'], ['labels-editor', 'labels'], ['extrema-trimmed', 'extrema']]) {
        if (!has(from)) continue;
        magick(raw(from), '-resize', '1800x>', '-quality', '88', path.join(README, `${to}.webp`));
        say(`readme/${to}.webp: ${Math.round(fs.statSync(path.join(README, `${to}.webp`)).size / 1024)} KB`);
    }
    // The popup: 2560 x 1440 WebPs for src/ui/assets.
    for (const [from, to] of [['columns', 'whatsnew-columns'], ['section', 'whatsnew-section-text'], ['resize', 'whatsnew-resize'], ['note-drag', 'whatsnew-note-drag'], ['labels-editor', 'whatsnew-labels']]) {
        if (!has(from)) continue;
        const q = popupPicture(raw(from), path.join(POPUP, `${to}.webp`));
        say(`popup/${to}.webp: ${Math.round(fs.statSync(path.join(POPUP, `${to}.webp`)).size / 1024)} KB at quality ${q}`);
    }
    // Contact sheet of the raw captures, to look at in one go.
    const files = fs.readdirSync(RAW).filter((f) => f.endsWith('.png')).map((f) => path.join(RAW, f));
    if (files.length) magick('montage', ...files, '-tile', '3x', '-geometry', '600x600+8+8', '-background', '#ddd', path.join(OUT, 'sheet.png'));
} catch (e) {
    say(`compose failed: ${e.message}`);
    failed.push('compose');
}
if (failed.length) {
    say(`failed: ${failed.join(', ')}`);
    process.exit(1);
}
