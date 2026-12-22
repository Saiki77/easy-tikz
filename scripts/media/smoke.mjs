/* eslint-env browser, node */
// Real-Obsidian smoke test: run it before a release.
//
// Starts an isolated Obsidian (own profile, throwaway vault, never the
// user's), installs the plugin and checks what no node test can: the
// plugin loads, the editor opens, every example and every guide chart
// loads without an issue, the tabs work, drag to edit works with real
// mouse events, a chart can be inserted into a note, edited from the note
// and saved back, the "What's new" popup opens once for a user who updated
// (and never for a fresh install), and nothing is logged to the console as
// an error.
//
//   npm run media:smoke                 # plugin bundled from the current sources
//   npm run media:smoke -- --root       # the main.js / styles.css in the repository root (after npm run build)
//   npm run media:smoke -- --port 9350 --work /tmp/etz-smoke
//   npm run media:smoke -- --root --only 'phone|network-learns'   # only the checks whose name matches (checks that build on others may need them too)
//   npm run media:smoke -- --show       # visible test windows (by default they are invisible and never take the focus)
//
// Prints one PASS / FAIL line per check and exits non-zero when a check failed.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { PLUGIN_ID, PORTS, SHOW_WINDOWS, defaultWorkDir, importTs, launch } from './lib/obsidian.mjs';
import { connect } from './lib/cdp.mjs';

const { values: args } = parseArgs({
    options: {
        port: { type: 'string' },
        work: { type: 'string' },
        root: { type: 'boolean', default: false },
        only: { type: 'string' },
        // Show the test windows (also ETZ_SHOW=1). By default they are invisible and never take the focus (lib/obsidian.mjs, quiet windows).
        show: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
    },
});
if (args.help) {
    console.log('Usage: node scripts/media/smoke.mjs [--port 9341] [--work <dir>] [--root] [--only <pattern>] [--show]');
    process.exit(0);
}
const port = Number(args.port || process.env.ETZ_MEDIA_PORT || PORTS.smoke);
const workDir = path.resolve(args.work || defaultWorkDir(port));
const only = args.only ? new RegExp(args.only, 'i') : null;

let passed = 0;
let failed = 0;
let skipped = 0;
let obs = null;
let seenErrors = 0;

const pass = (name, detail = '') => {
    passed++;
    console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`);
};
const fail = (name, reason) => {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(reason).split('\n').join('\n      ')}`);
};
const skip = (name, reason) => {
    skipped++;
    console.log(`SKIP  ${name}  (${reason})`);
};
function assert(condition, message) {
    if (!condition) throw new Error(message);
}

/** Console errors logged since the last call. */
function newErrors() {
    if (!obs) return [];
    const fresh = obs.errors.slice(seenErrors);
    seenErrors = obs.errors.length;
    return fresh;
}

/**
 * Run one check. It fails when `fn` throws or when the app logged a
 * console error meanwhile. `fn` may return a short detail for the PASS line.
 */
async function check(name, fn) {
    // The first ones load what the others use and start the app: they always run.
    if (only && !only.test(name) && !/bundles? from|defined in|^Obsidian starts/.test(name)) {
        skipped++;
        return false;
    }
    let detail = '';
    try {
        detail = (await fn()) || '';
        if (obs) await obs.sleep(30);
        const errors = newErrors();
        assert(!errors.length, `console errors:\n${errors.map((e) => `${e.type}: ${e.text}`).join('\n')}`);
        pass(name, detail);
        return true;
    } catch (e) {
        newErrors();
        let shot = '';
        if (obs) {
            const file = path.join(workDir, 'smoke', `fail-${failed + 1}.png`);
            shot = await obs.screenshot(file).then(
                () => `\nscreenshot: ${file}`,
                () => ''
            );
        }
        fail(name, (e && e.message ? e.message : String(e)) + shot);
        return false;
    }
}

/** Load a chart into the open editor and assert it drew without any issue. */
async function loadClean(chart, expect3D) {
    await obs.loadChart(chart);
    const [issues, chip, info, state] = [await obs.issues(), await obs.statusChip(), await obs.previewInfo(), await obs.editorState()];
    assert(!issues.length, `issues: ${issues.map((i) => `${i.source}${i.field ? ` ${i.field}` : ''}: ${i.message}`).join('; ')}`);
    assert(chip === null, `the status chip shows "${chip}"`);
    if (expect3D !== undefined) assert(state.is3D === expect3D, `expected a ${expect3D ? '3D' : '2D'} chart`);
    assert(info.shapes > (info.mode === '3d' ? 0 : 8), `the preview looks empty (${info.shapes} shapes)`);
    return info;
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ------------------------------------------------------------------ data

let EXAMPLES = [];
let GUIDES = [];
let V6_EXAMPLES = []; // 6.0 F2
await check('examples are defined in src/migrate.ts', async () => {
    ({ EXAMPLES } = await importTs('src/migrate.ts'));
    assert(Array.isArray(EXAMPLES) && EXAMPLES.length > 0, 'EXAMPLES is empty');
    return `${EXAMPLES.length} examples`;
});
let guidesLoaded = false;
await check('guides bundle from src/guides/index.ts', async () => {
    ({ GUIDES, V6_EXAMPLES } = await importTs('src/guides/index.ts'));
    assert(Array.isArray(GUIDES), 'GUIDES is not an array');
    assert(Array.isArray(V6_EXAMPLES), 'V6_EXAMPLES is not an array'); // 6.0 F2
    guidesLoaded = true;
    return `${GUIDES.length} guides, ${V6_EXAMPLES.length} examples of 6.0`;
});
const lp = EXAMPLES.find((e) => e.id === 'lp');
let TEXT = null;
await check('the text syntax bundles from src/text/parse.ts and src/chartdata.ts', async () => {
    const { parseChartText } = await importTs('src/text/parse.ts');
    const { canonical } = await importTs('src/chartdata.ts');
    TEXT = { parseChartText, canonical };
});
/** The chart a block body holds, written as text or as JSON. */
const blockChart = (body) => (body.trim().startsWith('{') ? JSON.parse(body) : TEXT.parseChartText(body).data);
/** The same chart, whatever form either side is in. */
const sameChart = (a, b) => TEXT.canonical(a) === TEXT.canonical(b);
let WHATS_NEW = null;
await check('the "What\'s new" popup is defined in src/whatsnew.ts', async () => {
    WHATS_NEW = await importTs('src/whatsnew.ts');
    assert(typeof WHATS_NEW.WHATS_NEW_VERSION === 'string', 'WHATS_NEW_VERSION is missing');
    return `version ${WHATS_NEW.WHATS_NEW_VERSION}`;
});

// ---------------------------------------------------------- what's new

/** The plugin's data.json in the capture vault. */
const dataFile = () => path.join(obs.vault, '.obsidian', 'plugins', PLUGIN_ID, 'data.json');
const readData = () => (fs.existsSync(dataFile()) ? JSON.parse(fs.readFileSync(dataFile(), 'utf8')) : null);

/** What the open "What's new" popups show (normally one), with the state of the slide on screen. */
const whatsNewState = () =>
    obs.call(() => {
        const modals = Array.from(document.querySelectorAll('.modal.etz-whatsnew'));
        const m = modals[0];
        if (!m) return { count: 0, players: Array.from(document.querySelectorAll('iframe')).map((f) => f.getAttribute('src')) };
        const slide = Array.from(m.querySelectorAll('.etz-whatsnew-slide')).find((x) => !x.classList.contains('tikz-hidden')) || null;
        const svg = slide ? slide.querySelector('.etz-whatsnew-chart svg') : null;
        const input = slide ? slide.querySelector('.etz-whatsnew-strip input[type=range]') : null;
        const play = slide ? slide.querySelector('.etz-live-play') : null;
        const canvas = svg ? svg.querySelector('foreignObject.etz-motion-layer canvas') : null;
        let frame = null;
        try {
            const url = canvas ? canvas.toDataURL() : '';
            let h = 0;
            for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
            frame = url ? `${url.length}:${h}` : null;
        } catch {
            frame = null;
        }
        return {
            count: modals.length,
            title: (m.querySelector('.etz-whatsnew-title') || { textContent: '' }).textContent.trim(),
            film: (m.querySelector('.etz-whatsnew-film') || { textContent: '' }).textContent.trim(),
            slides: m.querySelectorAll('.etz-whatsnew-dot').length,
            current: Array.from(m.querySelectorAll('.etz-whatsnew-dot')).findIndex((d) => d.getAttribute('aria-current') === 'step'),
            counter: (m.querySelector('.etz-whatsnew-counter') || { textContent: '' }).textContent.trim(),
            slideTitle: slide ? (slide.querySelector('.etz-whatsnew-slide-title') || { textContent: '' }).textContent.trim() : '',
            blankIcons: Array.from(m.querySelectorAll('.etz-whatsnew-film-dot, .etz-btn-icon, .etz-live-play, .etz-whatsnew-poster-play, .etz-whatsnew-youtube-icon')).filter((el) => !el.querySelector('svg')).length,
            // The fractal slide's chart paints the plane (a Julia set) on a canvas over the plot.
            painted: !!(svg && svg.querySelector('foreignObject.etz-pixels canvas')),
            // What moves by itself (particles, a frame of a script) is drawn on the live canvas: a picture of it, to compare.
            frame,
            value: input ? Number(input.value) : null,
            playing: play ? play.getAttribute('aria-pressed') === 'true' : null,
            // 6.3: a picture of the plugin (a data: URL inside main.js), and a live chart (the 3D surface).
            picture: slide && slide.querySelector('img.etz-whatsnew-picture') ? (() => {
                const img = slide.querySelector('img.etz-whatsnew-picture');
                return { width: img.naturalWidth, height: img.naturalHeight, src: img.getAttribute('src').slice(0, 23), alt: img.getAttribute('alt') || '' };
            })() : null,
            chart: !!(slide && slide.querySelector('.etz-whatsnew-chart svg, .etz-whatsnew-chart canvas')),
            tryIt: !!(slide && slide.querySelector('.etz-whatsnew-try')),
            // The film: its poster (a data: URL, nothing loaded) and, after Play, YouTube's player.
            poster: slide && slide.querySelector('img.etz-whatsnew-poster-img') ? slide.querySelector('img.etz-whatsnew-poster-img').getAttribute('src').slice(0, 23) : null,
            players: Array.from(document.querySelectorAll('iframe')).map((f) => f.getAttribute('src')),
        };
    });

/** Show slide `i` of the open popup with its dot. */
async function whatsNewSlide(i) {
    await obs.call((k) => document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-dot')[k].click(), i);
    await obs.sleep(400);
    const state = await whatsNewState();
    assert(state.current === i, `slide ${state.current} is shown, expected ${i}`);
    return state;
}

/** Requests to YouTube (the player and what it loads) the window makes while `watch` runs, as the protocol reports them. */
async function youTubeRequests(watch) {
    const seen = [];
    await obs.cdp.send('Network.enable').catch(() => {});
    const stop = obs.cdp.on((method, params) => {
        const url = method === 'Network.requestWillBeSent' && params.request ? params.request.url : '';
        if (/youtube|ytimg|googlevideo/.test(url)) seen.push(url);
    });
    try {
        await watch(seen);
    } finally {
        stop();
    }
    return seen;
}

/** Unload and load the plugin, as Obsidian does after an update, and give a popup time to open. */
async function reloadPlugin() {
    await obs.call(async (id) => {
        await app.plugins.disablePlugin(id);
        await app.plugins.enablePlugin(id);
    }, PLUGIN_ID);
    await obs.waitFor(() => obs.call((id) => !!app.plugins.plugins[id], PLUGIN_ID), { timeout: 10000, message: 'the plugin to load again' });
    await obs.sleep(700);
}

async function clickWhatsNewButton(text) {
    const ok = await obs.call((t) => {
        // Close is the window's own X; the other buttons are in the footer or under the slide on screen (Try it).
        const slide = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-slide')).find((x) => !x.classList.contains('tikz-hidden'));
        const buttons = [...document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-actions button'), ...(slide ? slide.querySelectorAll('.etz-whatsnew-buttons button') : [])];
        const button = t === 'Close' ? document.querySelector('.modal.etz-whatsnew .modal-header-button, .modal.etz-whatsnew .modal-close-button') : buttons.find((b) => (b.textContent || '').trim() === t);
        if (button) button.click();
        return !!button;
    }, text);
    assert(ok, `the popup has no button "${text}"`);
    await obs.waitFor(() => obs.call(() => !document.querySelector('.modal.etz-whatsnew')), { timeout: 5000, message: 'the popup to close' });
}

/** Notes of the vault that hold an easy-tikz block (what the plugin looks for when it has no stored data). */
const notesWithCharts = () =>
    obs.call(async () => {
        const out = [];
        for (const file of app.vault.getMarkdownFiles()) {
            if (/^[ \t>]*(?:`{3,}|~{3,})[ \t]*easy-tikz/m.test(await app.vault.cachedRead(file))) out.push(file.path);
        }
        return out;
    });

/** Turn every easy-tikz block of the vault into a json block (a vault without charts); returns the old texts. */
const hideCharts = () =>
    obs.call(async () => {
        const held = {};
        for (const file of app.vault.getMarkdownFiles()) {
            const text = await app.vault.read(file);
            const next = text.replace(/^([ \t>]*(?:`{3,}|~{3,})[ \t]*)easy-tikz/gm, '$1json');
            if (next === text) continue;
            held[file.path] = text;
            await app.vault.modify(file, next);
        }
        return held;
    });

/** Put back what hideCharts changed. */
const restoreCharts = (held) =>
    obs.call(async (texts) => {
        for (const [file, text] of Object.entries(texts)) {
            const note = app.vault.getAbstractFileByPath(file);
            if (note) await app.vault.modify(note, text);
        }
    }, held);

/** Choose a button of the editor's "Replace the current chart?" dialog. */
async function answerReplace(text) {
    await obs.waitFor(() => obs.call(() => !!document.querySelector('.modal.etz-dialog')), { timeout: 5000, message: 'the Replace dialog' });
    const ok = await obs.call((t) => {
        const dialog = Array.from(document.querySelectorAll('.modal.etz-dialog')).pop();
        const button = Array.from(dialog.querySelectorAll('.etz-dialog-actions button')).find((b) => (b.textContent || '').trim() === t);
        if (button) button.click();
        return !!button;
    }, text);
    assert(ok, `the Replace dialog has no button "${text}"`);
    await obs.waitFor(() => obs.call(() => !document.querySelector('.modal.etz-dialog')), { timeout: 5000, message: 'the Replace dialog to close' });
    await obs.sleep(150);
}

// ------------------------------------------------------------------ app

const started = await check('Obsidian starts and the plugin loads', async () => {
    obs = await launch({ port, workDir, plugin: args.root ? 'root' : 'source', width: 1440, height: 900, theme: 'light', show: args.show || SHOW_WINDOWS });
    const v = await obs.versions();
    return `Obsidian ${v.obsidian}, Easy Graphs Charts and TikZ ${v.plugin}, ${args.root ? 'repository root build' : 'built from source'}`;
});

if (started) {
    try {
        await check('no "What\'s new" popup at the start (the toolkit\'s data marks it seen)', async () => {
            await obs.sleep(300);
            const state = await whatsNewState();
            assert(state.count === 0, `the popup "${state.title}" is open`);
            const data = readData();
            assert(data && data.whatsNewSeen === WHATS_NEW.WHATS_NEW_VERSION, `data.json: whatsNewSeen is ${data && data.whatsNewSeen}`);
        });

        await check('the editor opens on an empty chart', async () => {
            await obs.openEditor();
            const state = await obs.editorState();
            assert(state.tab === 'build', `the editor opened on the ${state.tab} tab`);
            assert(state.cta === 'Insert into note', `the primary button says "${state.cta}"`);
            assert(!state.banner, `a banner shows: "${state.banner}"`);
            assert((await obs.statusChip()) === null, 'the status chip is visible on an empty chart');
            const tiles = await obs.call(() => document.querySelectorAll('.modal.tikz-modal .etz-build-example').length);
            // The examples and the Showcase guides (5.2), both open from the empty chart; 6.0 F2: and the examples of 6.0.
            const shown = EXAMPLES.length + GUIDES.filter((g) => g.category === 'Showcase').length + V6_EXAMPLES.length;
            assert(tiles === shown, `${tiles} example tiles for ${shown} examples and Showcase charts`);
        });

        // Math labels, before any chart is drawn in this run: the figure of a guide step in Help is drawn once,
        // and a `$...$` label nobody drew before is measured before MathJax has styled it. The figure has to
        // draw itself again with the label's real box (it used to keep a 1 px box with the text hanging off it).
        const mathStep = (() => {
            for (const guide of GUIDES) {
                const at = (guide.steps || []).findIndex((s) => s.chart && /:"\$[^"$]+\$"/.test(JSON.stringify(s.chart)));
                if (at >= 0) return { guide, at };
            }
            return null;
        })();
        if (!mathStep) skip('Help: math labels in a guide figure', 'no guide step has a $...$ label');
        else {
            await check('Help: a guide step draws new $...$ labels with their real box', async () => {
                await obs.showTab('help');
                // The Help (5.1) opens a guide from its search result, one step per screen.
                const opened = await obs.call((title) => {
                    const input = document.querySelector('.modal.tikz-modal .etz-help-search-input');
                    if (!input) return false;
                    input.value = title;
                    input.dispatchEvent(new Event('input'));
                    const tiles = Array.from(document.querySelectorAll('.modal.tikz-modal .etz-help-results .etz-help-tile'));
                    const tile = tiles.find((c) => {
                        const t = c.querySelector('.etz-help-tile-title');
                        return t && t.firstChild && t.firstChild.textContent === title;
                    });
                    if (tile) tile.click();
                    return !!tile;
                }, mathStep.guide.title);
                assert(opened, `the Help search finds no tile for the guide "${mathStep.guide.title}"`);
                for (let i = 0; i < mathStep.at; i++) {
                    await obs.call(() => {
                        const next = document.querySelector('.modal.tikz-modal .etz-help-page.mod-guide .etz-help-nav button.mod-cta');
                        if (next) next.click();
                    });
                    await obs.sleep(120);
                }
                // Measures the MathJax labels of the step's live chart.
                const measure = () =>
                    obs.call(() => {
                        const box = document.querySelector('.modal.tikz-modal .etz-help-page.mod-guide .etz-help-live');
                        if (!box) return null;
                        const px = (el) => Math.round(el.getBoundingClientRect().width * 10) / 10;
                        return Array.from(box.querySelectorAll('svg foreignObject')).map((f) => ({ text: f.getAttribute('data-export-text'), box: px(f), content: px(f.firstElementChild) }));
                    });
                const fits = (l) => l.content > 4 && Math.abs(l.box - l.content) <= 1.5;
                await obs.waitFor(async () => {
                    const list = await measure();
                    return Array.isArray(list) && list.length > 0;
                }, { timeout: 4000, interval: 100, message: 'the step chart to draw' }).catch(() => {});
                // Right after the first drawing box and label still agree (both unstyled). Judge the settled picture:
                // MathJax's rules and fonts arrive within a few frames, and the chart then draws again.
                await obs.sleep(1500);
                const labels = await measure();
                assert(Array.isArray(labels) && labels.length > 0, 'the step chart shows no MathJax label (did it draw, is MathJax loaded?)');
                const bad = labels.filter((l) => !fits(l));
                assert(!bad.length, bad.map((l) => `${l.text} is ${l.content} px wide but its box is ${l.box} px`).join('; '));
                // Leave Help as it was found: the home view without a query, and the Build tab in front.
                await obs.call(() => {
                    const back = document.querySelector('.modal.tikz-modal .etz-help-page.mod-guide .etz-help-back');
                    if (back) back.click();
                    const input = document.querySelector('.modal.tikz-modal .etz-help-search-input');
                    if (input) {
                        input.value = '';
                        input.dispatchEvent(new Event('input'));
                    }
                });
                await obs.showTab('build');
                return `${labels.length} labels in step ${mathStep.at + 1} of ${mathStep.guide.id}`;
            });
        }

        // The + Add picker (5.1): a search finds an item by another word, Enter adds it and closes the picker.
        // 6.0 A, C: "vector" also finds Vector arrow and the vector fields; "gradient" finds Arrow (6.0 E: and Gradient descent, after it).
        await check('Build: + Add searches (gradient finds Arrow) and Enter adds it', async () => {
            await obs.showTab('build');
            const before = await obs.call(() => document.querySelectorAll('.modal.tikz-modal .etz-card').length);
            await obs.call(() => document.querySelector('.modal.tikz-modal .etz-build-add').click());
            await obs.waitFor(async () => obs.call(() => !!document.querySelector('.etz-picker .etz-picker-input')), { timeout: 2000, interval: 50, message: 'the picker to open' });
            const found = await obs.call(() => {
                const input = document.querySelector('.etz-picker .etz-picker-input');
                input.value = 'gradient';
                input.dispatchEvent(new Event('input'));
                return Array.from(document.querySelectorAll('.etz-picker .etz-picker-item .etz-picker-label')).map((e) => e.textContent);
            });
            assert(found[0] === 'Arrow' && found.every((f) => f === 'Arrow' || f === 'Gradient descent'), `gradient finds ${JSON.stringify(found)}`);
            await obs.key('Enter');
            await obs.sleep(300);
            const after = await obs.call(() => ({ cards: document.querySelectorAll('.modal.tikz-modal .etz-card').length, open: !!document.querySelector('.etz-picker') }));
            assert(!after.open && after.cards === before + 1, `after Enter: ${JSON.stringify(after)}, ${before} cards before`);
            return `${before} -> ${after.cards} cards`;
        });

        // 6.0 A: values: let lines, vector arrows and the points of a list draw with no problem, and their cards show.
        await check('values: let, vector arrows and points of a list draw, with their cards', async () => {
            const text = [
                'show x from -3 to 3 and y from -3 to 3',
                'slider n from 3 to 12, starting at 6, in steps of 1',
                'let v = (2, 1)',
                'let $w = \\begin{pmatrix} -1 \\\\ 1.5 \\end{pmatrix}$',
                'let $f(x, y) = x^2 + 4y^2$',
                'draw v and w as arrows, labelled',
                'draw v + w tip to tail in red',
                'mark the points $\\{e^{2\\pi i k / n} : k = 0, \\dots, n - 1\\}$, joined',
                'plot $T(x) = \\sum_{k=0}^{n} \\frac{(-1)^k x^{2k+1}}{(2k+1)!}$',
                'draw the curve f(x, y) = 4',
            ].join('\n');
            const info = await loadClean(TEXT.parseChartText(text).data, false);
            await obs.showTab('build');
            const kinds = await obs.call(() => Array.from(document.querySelectorAll('.modal.tikz-modal .etz-layer-card.mod-value, .modal.tikz-modal .etz-layer-card.mod-vector, .modal.tikz-modal .etz-layer-card.mod-listPoints')).length);
            assert(kinds === 6, `${kinds} cards of values`);
            return `${info.shapes} shapes, ${kinds} cards`;
        });

        // 6.0 E: iterate and colour the plane: the new lines draw with no problem and their cards show; the plane is a
        // picture that a slider paints again; the LaTeX code draws it with \addplot graphics and Copy LaTeX saves its PNG.
        await check('iterate: orbits, cobwebs, Newton, circles and a coloured plane draw, with their cards; a slider repaints the plane', async () => {
            const text = [
                'show x from -2 to 2 and y from -1.5 to 1.5',
                'slider a from -1 to 1, starting at -0.8',
                'plot f(x) = x^2 - 1',
                'mark P at (-0.12, 0.75)',
                'colour the plane by $z_{n+1} = z_n^2 + c$, $z_0 = x + iy$, $c = a + 0.156i$, 100 steps',
                'draw the orbit of $z_{n+1} = z_n^2 + c$, $z_0 = 0$, $c = P$, 30 steps',
                "draw Newton's method for f from 1.8, 4 steps",
                'draw the cobweb of $x_{n+1} = \\cos(x_n)$ from 0.2, 20 steps',
                'draw the circles of $\\sum_{k=1}^{3} \\frac{e^{ikt}}{k}$',
            ].join('\n');
            const info = await loadClean(TEXT.parseChartText(text).data, false);
            const picture = () =>
                obs.call(() => {
                    // 6.0 F2: the preview's picture, not the one of a Help tile (the Showcase has coloured planes now).
                    const c = document.querySelector('.modal.tikz-modal .etz-stage foreignObject.etz-pixels canvas');
                    if (!c) return null;
                    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                    let sum = 0;
                    for (let k = 0; k < d.length; k += 97) sum = (sum * 31 + d[k]) % 1000000007;
                    return sum;
                });
            const before = await picture();
            assert(before !== null, 'no picture layer in the preview');
            await obs.setSlider('a', 0.25);
            await obs.waitForRender({ settle: 300 });
            const after = await picture();
            assert(after !== null && after !== before, 'the slider did not paint the plane again');
            await obs.showTab('build');
            const kinds = await obs.call(() => ['colourPlane', 'orbit', 'newton', 'cobweb', 'fourierCircles'].filter((k) => document.querySelector(`.modal.tikz-modal .etz-layer-card.mod-${k}`)).length);
            assert(kinds === 5, `${kinds} cards of part E`);
            const code = await obs.call(() => window.__etzMedia.editor().generateCode());
            assert(/\\addplot\[on layer=axis background, forget plot\] graphics\[[^\]]+\] \{plane-[0-9a-f]{8}\.png\};/.test(code), 'the LaTeX code has no \\addplot graphics');
            return `${info.shapes} shapes, ${kinds} cards`;
        });

        // Every example, through the modal's loadChart (the second load also answers the Replace dialog).
        for (const example of EXAMPLES) {
            await check(`example ${example.id}: ${example.title}`, async () => {
                const info = await loadClean(example.data, example.is3D);
                return `${info.mode}, ${info.shapes} shapes`;
            });
        }

        // 6.0 F2: every example of version 6 (src/guides/examples.ts), the same way.
        for (const example of V6_EXAMPLES) {
            await check(`example ${example.id}: ${example.title}`, async () => {
                const info = await loadClean(example.data, example.is3D);
                return `${info.mode}, ${info.shapes} shapes`;
            });
        }

        // 6.2.1 (issue #10): a chart pasted into the editor. The real Cmd+V is checked to reach the document as a paste event
        // (counted and stopped before anything reads it, so the clipboard of this computer is never read or written); the
        // chart then comes in the paste event Cmd+V hands the page, with the text of the issue.
        const ISSUE_TEXT = [
            'show x from -5 to 5 and y from -0.05 to 0.45',
            'axes in the middle',
            'with a grid',
            'title Student t PDF (df = {df})',
            'slider df from 1 to 30, starting at 5, in steps of 1',
            'plot f(x) = (gamma((df + 1) / 2) / (sqrt(df * pi) * gamma(df / 2))) * (1 + x^2 / df)^(-(df + 1) / 2) in blue, thick',
        ].join('\n');
        /** A paste event with `text` at the focused element, as Cmd/Ctrl+V delivers it. Returns whether the editor took it. */
        const pasteText = (text) =>
            obs.call((t) => {
                const dt = new DataTransfer();
                dt.setData('text/plain', t);
                const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
                (document.activeElement || document.body).dispatchEvent(e);
                return e.defaultPrevented;
            }, text);
        await check('paste (6.2.1): Cmd+V in an empty editor opens the issue\'s chart with its slider df and title, with Undo', async () => {
            await obs.openEditor();
            const focus = await obs.call(() => {
                const a = document.activeElement;
                return a && a.closest('.etz-build-start') ? 'start' : a ? a.tagName : 'none';
            });
            assert(focus === 'start', `an empty editor focuses Start a chart, not ${focus}`);
            await obs.call(() => {
                window.__etzPasteSeen = 0;
                window.__etzPasteStop = (e) => {
                    window.__etzPasteSeen++;
                    e.stopImmediatePropagation();
                    e.preventDefault();
                };
                document.addEventListener('paste', window.__etzPasteStop, true);
            });
            await obs.key('v', { mod: true, commands: ['paste'] });
            await obs.sleep(150);
            const seen = await obs.call(() => {
                document.removeEventListener('paste', window.__etzPasteStop, true);
                return window.__etzPasteSeen;
            });
            assert(seen === 1, `Cmd+V gave ${seen} paste events`);
            const taken = await pasteText(ISSUE_TEXT);
            assert(taken, 'the editor did not take the paste');
            await obs.sleep(200);
            await obs.waitForRender({ settle: 300 });
            const [issues, info] = [await obs.issues(), await obs.previewInfo()];
            assert(!issues.length, `issues: ${issues.map((i) => i.message).join('; ')}`);
            assert(info.shapes > 8, `the preview looks empty (${info.shapes} shapes)`);
            const got = await obs.call(() => {
                const m = window.__etzMedia.requireEditor();
                const curve = Array.from(m.modalEl.querySelectorAll('.etz-stage svg path')).map((p) => (p.getAttribute('d') || '').length);
                return {
                    sliders: (m.settings.getValue('parameters') || []).map((p) => `${p.name}=${p.value}`),
                    title: (m.modalEl.querySelector('.etz-stage svg') || {}).textContent || '',
                    bar: (m.modalEl.querySelector('.etz-undo:not(.tikz-hidden)') || {}).textContent || '',
                    longest: Math.max(0, ...curve),
                };
            });
            assert(got.sliders.join() === 'df=5', `sliders: ${got.sliders.join()}`);
            assert(got.title.includes('Student t PDF (df = 5)'), 'the title does not show df = 5');
            assert(got.bar.startsWith('Pasted the chart from the clipboard') && got.bar.endsWith('Undo'), `the bar says "${got.bar}"`);
            assert(got.longest > 1000, `the curve is short (${got.longest} characters of path)`);
            // The slider moves the curve and the title.
            await obs.setSlider('df', 1);
            await obs.waitForRender({ settle: 200 });
            const title1 = await obs.call(() => (window.__etzMedia.requireEditor().modalEl.querySelector('.etz-stage svg') || {}).textContent || '');
            assert(title1.includes('Student t PDF (df = 1)'), 'the slider did not change the title');
            // Undo brings the empty chart back.
            await obs.call(() => {
                const button = Array.from(window.__etzMedia.requireEditor().modalEl.querySelectorAll('.etz-undo button')).find((b) => b.textContent === 'Undo');
                if (button) button.click();
            });
            await obs.sleep(200);
            const after = await obs.call(() => (window.__etzMedia.requireEditor().settings.getValue('functions') || []).length);
            assert(after === 0, `after Undo the chart has ${after} functions`);
            return `${info.shapes} shapes, slider df, title, Undo`;
        });
        await check('paste (6.2.1): text that is no chart pastes as before, and a paste into a field stays in the field', async () => {
            await loadClean(TEXT.parseChartText('plot f(x) = x^2').data, false);
            await obs.blur();
            const prose = await pasteText('Just a sentence about statistics.');
            assert(!prose, 'the editor took a sentence');
            const field = await obs.reveal('f', 'expression');
            assert(field, 'no formula field to paste into');
            const focused = await obs.call(() => !!document.activeElement && document.activeElement.classList.contains('etz-expr-input'));
            assert(focused, 'the formula field has no focus');
            const inField = await pasteText(ISSUE_TEXT);
            assert(!inField, 'a paste into a formula field opened a chart');
            await obs.blur();
            const fns = await obs.call(() => window.__etzMedia.requireEditor().settings.getValue('functions').map((f) => f.expression));
            assert(fns.length === 1 && fns[0] === 'x^2', `functions now: ${JSON.stringify(fns)}`);
            return 'prose and field pastes left alone';
        });
        await check('formula field (6.2.2): a long formula wraps and shows typeset under its field, Enter keeps its old behaviour, a short one stays one line', async () => {
            await loadClean(TEXT.parseChartText(ISSUE_TEXT + '\nplot g(x) = sin(x) in red').data, false);
            /** The function cards' formula fields: lines, preview, header tooltip. */
            const fields = () =>
                obs.call(() =>
                    Array.from(window.__etzMedia.requireEditor().modalEl.querySelectorAll('.etz-fn-card')).map((card) => {
                        const box = card.querySelector('.etz-expr');
                        const area = box.querySelector('.etz-expr-input');
                        const math = box.querySelector('.etz-expr-math');
                        const lineH = parseFloat(getComputedStyle(area).lineHeight);
                        return {
                            tag: area.tagName,
                            value: area.value,
                            lines: Math.round((area.clientHeight - parseFloat(getComputedStyle(area).paddingTop) * 2) / lineH),
                            height: Math.round(area.getBoundingClientRect().height),
                            fits: area.scrollHeight <= area.clientHeight + 1,
                            math: !!math && !math.classList.contains('tikz-hidden') && !!math.querySelector('mjx-container'),
                            // MathJax draws glyphs with CSS: look for its fraction and root elements.
                            typeset: math ? ['mjx-mfrac', 'mjx-msqrt'].filter((tag) => !!math.querySelector(tag)).join() : '',
                            pairs: Array.from(box.querySelectorAll('.etz-expr-pair')).map((p) => p.textContent).join(''),
                            title: card.querySelector('.etz-card-summary').getAttribute('title') || '',
                        };
                    })
                );
            const [t, g] = await fields();
            assert(t.tag === 'TEXTAREA', `the formula field is a ${t.tag}`);
            assert(t.lines >= 2 && t.fits, `the Student t formula shows on ${t.lines} line(s), all of it: ${t.fits}`);
            assert(t.math && t.typeset === 'mjx-mfrac,mjx-msqrt', `no typeset preview under the long formula (${t.typeset})`);
            assert(t.title.endsWith(t.value), 'the card header has no tooltip with the whole formula');
            assert(g.lines === 1 && g.height === 28 && !g.math, `the short formula: ${g.lines} line(s), ${g.height} px, preview ${g.math}`);
            // Editing: the bracket that matches the one at the caret is marked; Enter adds no line and keeps the text.
            await obs.reveal('f', 'expression');
            await obs.call(() => {
                const el = document.activeElement;
                el.setSelectionRange(7, 7);
                el.dispatchEvent(new Event('keyup'));
            });
            await obs.frames(3);
            const marked = (await fields())[0].pairs;
            assert(marked === '()', `the brackets marked at the caret: "${marked}"`);
            await obs.key('Enter');
            await obs.key('Enter', { shift: true });
            await obs.frames(2);
            const after = await obs.call(() => ({ value: document.activeElement.value, cls: document.activeElement.className }));
            assert(after.value === t.value && /etz-expr-input/.test(after.cls), `after Enter the field holds "${after.value.slice(0, 40)}" (${after.cls})`);
            // A pasted line break becomes a space; a short formula shrinks the field back to one line.
            await obs.selectAll();
            await obs.type('x^2\n+ 1', { instant: true });
            await obs.frames(3);
            const short = (await fields())[0];
            assert(short.value === 'x^2 + 1' && short.lines === 1 && !short.math, `typed x^2 + 1: ${JSON.stringify({ value: short.value, lines: short.lines, math: short.math })}`);
            // Past six lines the field stops growing and scrolls.
            await obs.selectAll();
            await obs.type(Array.from({ length: 90 }, (_, i) => `${i % 9 + 1}*x`).join(' + '), { instant: true });
            await obs.frames(3);
            const long = (await fields())[0];
            assert(long.lines === 6 && !long.fits, `a very long formula: ${long.lines} lines, scrolls: ${!long.fits}`);
            await obs.selectAll();
            await obs.type(t.value, { instant: true });
            await obs.blur();
            await obs.waitForRender({ settle: 200 });
            const [issues, info] = [await obs.issues(), await obs.previewInfo()];
            assert(!issues.length, `issues: ${issues.map((i) => i.message).join('; ')}`);
            assert(info.shapes > 8, `the chart looks empty (${info.shapes} shapes)`);
            const back = (await fields())[0];
            assert(back.lines === t.lines && back.math, `back to the Student t formula: ${back.lines} lines, preview ${back.math}`);
            return `${t.lines} lines + typeset preview, the short one 1 line, 6 lines at most, Enter adds no line`;
        });
        await check('examples (6.2.1): Open an example searches every example and loads the one chosen', async () => {
            await obs.call(() => document.querySelector('.modal.tikz-modal .etz-header button[aria-label="Examples and templates"]').click());
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.menu')), { timeout: 2000, message: 'the menu' });
            await obs.call(() => Array.from(document.querySelectorAll('.menu .menu-item')).find((i) => i.textContent === 'Open an example...').click());
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.prompt .etz-example-suggestion')), { timeout: 3000, message: 'the example search' });
            const all = await obs.call(() => document.querySelectorAll('.prompt .suggestion-item').length);
            const input = await obs.call(() => !!document.querySelector('.prompt input.prompt-input'));
            assert(input && all >= 20, `the search shows ${all} examples`);
            await obs.call(() => {
                const el = document.querySelector('.prompt input.prompt-input');
                el.value = 'chi-square';
                el.dispatchEvent(new Event('input', { bubbles: true }));
            });
            await obs.sleep(300);
            const first = await obs.call(() => (document.querySelector('.prompt .suggestion-item .etz-example-suggestion-title') || {}).textContent || '');
            assert(/chi-square/i.test(first), `the first match for chi-square: ${first}`);
            await obs.call(() => document.querySelector('.prompt .suggestion-item').click());
            await obs.sleep(300);
            // A chart in the editor asks "Replace the current chart?" first, as the menu's examples always did.
            const asked = await obs.call(() => {
                const dialog = Array.from(document.querySelectorAll('.modal.etz-dialog')).pop();
                const button = dialog && dialog.querySelector('.etz-dialog-actions .mod-cta');
                if (button) button.click();
                return !!button;
            });
            if (asked) await obs.waitFor(() => obs.call(() => !document.querySelector('.modal.etz-dialog')), { timeout: 5000, message: 'the replace dialog to close' });
            await obs.waitForRender({ settle: 200 });
            const kinds = await obs.call(() => window.__etzMedia.requireEditor().settings.getValue('tools').map((t) => t.kind || t.type));
            assert(kinds.some((k) => /chi/i.test(String(k))), `loaded tools: ${kinds.join()}`);
            return `${all} examples in the search; "${first}" loaded`;
        });
        await check('paste (6.2.1): Paste a chart in the menu and the command New chart from the clipboard', async () => {
            // The clipboard of this computer stays untouched: readText answers with the chart for this check only.
            const stub = (text) =>
                obs.call((t) => {
                    window.__etzReadText = navigator.clipboard.readText;
                    navigator.clipboard.readText = () => Promise.resolve(t);
                }, text);
            const unstub = () =>
                obs.call(() => {
                    if (window.__etzReadText) navigator.clipboard.readText = window.__etzReadText;
                    delete window.__etzReadText;
                });
            try {
                await stub('```easy-tikz\nshow x from -4 to 4 and y from 0 to 0.45\nplot the t distribution with df = 3\nshade P(X >= 2), labelled\n```');
                await obs.call(() => document.querySelector('.modal.tikz-modal .etz-header button[aria-label="Examples and templates"]').click());
                await obs.waitFor(() => obs.call(() => !!document.querySelector('.menu')), { timeout: 2000, message: 'the menu' });
                const items = await obs.call(() => Array.from(document.querySelectorAll('.menu .menu-item-title')).map((t) => t.textContent));
                assert(items[0] === 'Paste a chart', `the menu starts with ${JSON.stringify(items.slice(0, 3))}`);
                // 6.2.1: a short menu; the examples are in a search box.
                assert(items.length <= 4 && items.includes('Open an example...'), `the menu holds ${items.length} items: ${JSON.stringify(items.slice(0, 6))}`);
                await obs.call(() => Array.from(document.querySelectorAll('.menu .menu-item')).find((i) => i.textContent === 'Paste a chart').click());
                await obs.sleep(300);
                await obs.waitForRender({ settle: 200 });
                const tools = await obs.call(() => window.__etzMedia.requireEditor().settings.getValue('tools').map((t) => t.kind || t.type));
                assert(tools.join() === 'studentT,probability', `tools: ${tools.join()}`);
                await stub('no chart here');
                await obs.call(() => document.querySelector('.modal.tikz-modal .etz-header button[aria-label="Examples and templates"]').click());
                await obs.waitFor(() => obs.call(() => !!document.querySelector('.menu')), { timeout: 2000, message: 'the menu' });
                await obs.call(() => Array.from(document.querySelectorAll('.menu .menu-item')).find((i) => i.textContent === 'Paste a chart').click());
                await obs.sleep(200);
                const bar = await obs.call(() => (document.querySelector('.modal.tikz-modal .etz-undo:not(.tikz-hidden)') || {}).textContent || '');
                assert(bar === 'No chart on the clipboard. Copy chart lines or an easy-tikz block.', `the bar says "${bar}"`);
                await obs.closeEditor();
                await stub('plot the Poisson distribution with mean 4\nshade P(X <= 2), labelled');
                const ran = await obs.call((id) => app.commands.executeCommandById(`${id}:new-chart-from-clipboard`), PLUGIN_ID);
                assert(ran !== false, 'the command does not exist');
                await obs.waitFor(() => obs.call(() => !!window.__etzMedia.editor() && window.__etzMedia.editor().ready === true), { timeout: 10000, message: 'the editor to open' });
                await obs.waitForRender({ settle: 200 });
                const opened = await obs.call(() => window.__etzMedia.requireEditor().settings.getValue('tools').map((t) => t.kind || t.type));
                assert(opened.join() === 'poisson,probability', `the command opened ${opened.join()}`);
            } finally {
                await unstub();
            }
            return 'menu item first, a chart and a message; the command opens a new editor';
        });
        await check('distributions (6.2.1): a t distribution and its shaded probability draw, the label shows 0.898', async () => {
            const text = ['show x from -5 to 5 and y from 0 to 0.45', 'slider df from 1 to 30, starting at 5, in steps of 1', 'plot the t distribution with df = df, thick', 'plot the normal distribution with mean 0 and sd 1 in gray, dashed', 'shade P(-2 <= X <= 2) of X1, labelled', 'plot the chi-square distribution with df = 1 in green', 'plot the Poisson distribution with mean 2 in purple'].join('\n');
            const info = await loadClean(TEXT.parseChartText(text).data, false);
            const label = () =>
                obs.call(() => {
                    const stage = window.__etzMedia.requireEditor().modalEl.querySelector('.etz-stage');
                    const texts = Array.from(stage.querySelectorAll('foreignObject[data-export-text], text')).map((e) => e.getAttribute('data-export-text') || e.textContent || '');
                    return texts.find((t) => t.includes('P(')) || '';
                });
            await obs.waitFor(async () => (await label()).includes('0.898'), { timeout: 5000, interval: 100, message: 'the label P(-2 ≤ X ≤ 2) = 0.898' });
            await obs.setSlider('df', 30);
            await obs.waitFor(async () => (await label()).includes('0.945'), { timeout: 5000, interval: 100, message: 'the label at df = 30 (0.945)' });
            await obs.showTab('build');
            const cards = await obs.call(() => Array.from(document.querySelectorAll('.modal.tikz-modal .etz-layer-card.mod-distribution')).map((c) => (c.querySelector('select') || {}).value));
            assert(cards.join() === 'studentT,normal,chiSquare,poisson', `distribution cards: ${cards.join()}`);
            const code = await obs.call(() => window.__etzMedia.editor().generateCode());
            assert(/P\(-2 \\le X \\le 2\) = 0\.945/.test(code), 'the LaTeX code has no label 0.945');
            return `${info.shapes} shapes, label 0.898 then 0.945, four distribution cards`;
        });

        // Every chart of every guide: the finished chart and each step.
        if (!guidesLoaded) skip('guide charts', 'src/guides did not bundle');
        else if (!GUIDES.length) skip('guide charts', 'src/guides defines no guides yet');
        for (const guide of GUIDES) {
            await check(`guide ${guide.id}: ${guide.title}`, async () => {
                const charts = [['finished chart', guide.chart]];
                (guide.steps || []).forEach((step, i) => {
                    if (step.chart) charts.push([`step ${i + 1}`, step.chart]);
                });
                const done = new Set();
                for (const [label, chart] of charts) {
                    const key = JSON.stringify(chart);
                    if (done.has(key)) continue;
                    done.add(key);
                    await loadClean(chart).catch((e) => {
                        throw new Error(`${label}: ${e.message}`);
                    });
                }
                return `${done.size} chart${done.size === 1 ? '' : 's'}`;
            });
        }

        await check('tabs: Build, Chart, Code and Help show their panels', async () => {
            await loadClean(lp.data, false);
            const seen = [];
            for (const tab of ['chart', 'code', 'help', 'build']) {
                await obs.showTab(tab);
                const shown = await obs.call((id) => {
                    const m = window.__etzMedia.requireEditor();
                    const panels = Array.from(m.modalEl.querySelectorAll('.etz-tabpanel')).filter((p) => !p.classList.contains('tikz-hidden'));
                    const active = m.modalEl.querySelector('.etz-tab.is-active .etz-tab-text');
                    return {
                        count: panels.length,
                        mine: panels.length === 1 && panels[0].classList.contains(`mod-${id}`),
                        text: panels.length ? (panels[0].textContent || '').trim().length : 0,
                        label: active ? active.textContent : null,
                    };
                }, tab);
                assert(shown.count === 1 && shown.mine, `tab ${tab}: ${shown.count} panels visible`);
                assert(shown.text > 20, `tab ${tab}: the panel is empty`);
                seen.push(shown.label);
                if (tab === 'code') {
                    const code = (await obs.codeText()) || '';
                    assert(code.includes('\\begin{tikzpicture}') && code.includes('\\end{document}'), 'the Code tab does not show a standalone tikzpicture');
                }
            }
            assert(sameJson(seen, ['Chart', 'Code', 'Help', 'Build']), `tab labels: ${seen.join(', ')}`);
        });

        await check('sliders dock: setting c redraws and stores the value', async () => {
            await obs.setSlider('c', 6);
            const chart = await obs.chart();
            assert(chart.parameters[0].value === 6, `c is ${chart.parameters[0].value}, expected 6`);
            assert((await obs.issues()).length === 0, 'issues after moving the slider');
            await obs.setSlider('c', 9);
        });

        // Drag to edit with real mouse events (the golden rows of the changelog).
        const lpState = async () => {
            const chart = await obs.chart();
            const tool = (name) => chart.tools.find((t) => t.name === name);
            return { c: chart.parameters[0].value, equation: tool('C1').equation, objective: tool('P1').objective };
        };
        await check('drag to edit: dragging the objective line moves slider c', async () => {
            await loadClean(lp.data, false);
            await obs.mouse.drag([[1.5, 2], [1.8, 2.2]], { steps: 12 });
            await obs.waitForRender();
            const after = await lpState();
            assert(after.equation === '2x + 3y = c', `the equation text changed to "${after.equation}"`);
            assert(Math.abs(after.c - 10.2) < 0.11, `c is ${after.c}, expected about 10.2`);
            assert(Math.abs((await obs.sliderValue('c')) - after.c) < 1e-9, 'the dock slider does not show the new value');
            const undo = (await obs.editorState()).undo || '';
            assert(/Moved C1/.test(undo), `the undo bar says "${undo}"`);
            await obs.key('z', { mod: true });
            await obs.waitForRender();
            const undone = await lpState();
            assert(undone.c === 9, `after undo c is ${undone.c}, expected 9`);
            return `c 9 to ${after.c}, undo back to 9`;
        });
        await check('drag to edit: Shift-drag turns the line around the optimum', async () => {
            await loadClean(lp.data, false);
            await obs.mouse.move([1.5, 2], { steps: 3 });
            await obs.keyDown('Shift');
            await obs.sleep(600);
            const hint = (await obs.editorState()).hint || '';
            await obs.keyUp('Shift');
            assert(/turns around/.test(hint) && /\(3, 1\)/.test(hint), `the hover tip says "${hint}"`);
            await obs.mouse.drag([[1.5, 2], [1.5, 2.5]], { shift: true, steps: 12 });
            await obs.waitForRender();
            const after = await lpState();
            assert(after.equation !== '2x + 3y = c', 'the equation did not change');
            const m = /^(-?[\d.]*)x \+ (-?[\d.]*)y = c$/.exec(after.equation);
            assert(m, `unexpected equation "${after.equation}"`);
            const [a, b] = [m[1] === '' ? 1 : Number(m[1]), m[2] === '' ? 1 : Number(m[2])];
            assert(Math.abs(a * 3 + b * 1 - after.c) < 1e-6, `"${after.equation}" with c = ${after.c} no longer passes through (3, 1)`);
            assert(after.objective === after.equation.replace(/ = c$/, ''), `P1's objective "${after.objective}" did not follow the line`);
            return `2x + 3y = c became ${after.equation}, c = ${after.c}`;
        });
        await check('drag to edit: Escape cancels a drag, also with Shift held', async () => {
            const condition = async () => (await obs.chart()).tools.find((t) => t.name === 'R1').conditions[1];
            for (const shift of [false, true]) {
                await loadClean(lp.data, false);
                // Constraint (2), x + 3y = 6, passes through (0.6, 1.8).
                await obs.mouse.drag([[0.6, 1.8], [0.6, 2.4]], { shift, hold: true, steps: 8 });
                const during = await condition();
                await obs.key('Escape', shift ? { shift: true } : {});
                await obs.frames(2);
                await obs.mouse.up();
                if (shift) await obs.keyUp('Shift');
                assert(await obs.call(() => !!window.__etzMedia.editor()), 'Escape closed the editor instead of cancelling the drag');
                await obs.waitForRender();
                const after = await condition();
                const undo = (await obs.editorState()).undo;
                assert(during !== 'x + 3y <= 6', `the ${shift ? 'Shift-' : ''}drag did not change the condition`);
                assert(after === 'x + 3y <= 6', `after Escape${shift ? ' with Shift held' : ''} the condition is "${after}", expected "x + 3y <= 6"`);
                assert(!undo, `a cancelled drag left an undo bar: "${undo}"`);
            }
            return 'condition (2) back to x + 3y <= 6 both times';
        });

        // 6.3: labels dragged into place with real mouse events.
        /** The box (client px) of what the preview draws for a place key, the chart's places and the overlay's ring and box. */
        const placeState = (key) =>
            obs.call((k) => {
                const m = window.__etzMedia.requireEditor();
                const els = Array.from(m.chartSvg.querySelectorAll('[data-etz-place]')).filter((e) => e.getAttribute('data-etz-place') === k);
                let b = null;
                for (const e of els) {
                    const r = e.getBoundingClientRect();
                    b = b ? { l: Math.min(b.l, r.left), t: Math.min(b.t, r.top), r: Math.max(b.r, r.right), bt: Math.max(b.bt, r.bottom) } : { l: r.left, t: r.top, r: r.right, bt: r.bottom };
                }
                const layer = m.modalEl.querySelector('.etz-drag-layer');
                return {
                    box: b && { x: (b.l + b.r) / 2, y: (b.t + b.bt) / 2 },
                    places: JSON.parse(JSON.stringify(m.settings.serialize().places ?? {})),
                    ring: !!(layer && layer.querySelector('.etz-drag-label-ring rect')),
                    ghost: !!(layer && layer.querySelector('.etz-drag-label-ghost rect')),
                };
            }, key);
        await check('labels (6.3): the title and the label of a point move by drag (a ring on hover, the chart\'s own spot while dragging), one undo step each; a double click gives a label back', async () => {
            await loadClean(TEXT.parseChartText(['show x from 0 to 6 and y from 0 to 4', 'title A title to move', 'mark (2, 1), labelled "A point"', 'plot f(x) = x/2 + 1'].join('\n')).data, false);
            const t0 = await placeState('title');
            assert(t0.box, 'the title carries no data-etz-place');
            await obs.mouse.move({ x: t0.box.x, y: t0.box.y }, { steps: 3 });
            await obs.frames(2);
            assert((await placeState('title')).ring, 'no ring around the title on hover');
            const to = { x: t0.box.x + 40, y: t0.box.y + 90 };
            await obs.mouse.drag([{ x: t0.box.x, y: t0.box.y }, to], { steps: 10, hold: true });
            await obs.frames(2);
            const during = await placeState('title');
            assert(during.ghost, 'no box at the title\'s own spot while it is dragged');
            await obs.mouse.up();
            await obs.waitForRender();
            const t1 = await placeState('title');
            assert(Array.isArray(t1.places.title), `the chart has no place for the title: ${JSON.stringify(t1.places)}`);
            assert(Math.hypot(t1.box.x - to.x, t1.box.y - to.y) < 3, `the title is drawn ${Math.hypot(t1.box.x - to.x, t1.box.y - to.y).toFixed(1)} px from where it was let go`);
            const undo = (await obs.editorState()).undo || '';
            assert(/Moved the title/.test(undo), `the undo bar says "${undo}"`);
            const l0 = await placeState('label of P1');
            await obs.mouse.drag([{ x: l0.box.x, y: l0.box.y }, { x: l0.box.x - 30, y: l0.box.y + 40 }], { steps: 8 });
            await obs.waitForRender();
            const l1 = await placeState('label of P1');
            assert(Array.isArray(l1.places['label of P1']), `no place for the label of P1: ${JSON.stringify(l1.places)}`);
            await obs.key('z', { mod: true });
            await obs.waitForRender();
            assert(!('label of P1' in (await placeState('label of P1')).places), 'Cmd+Z did not take the label\'s place back');
            const t2 = await placeState('title');
            await obs.mouse.click({ x: t2.box.x, y: t2.box.y }, { count: 2 });
            await obs.waitForRender();
            const t3 = await placeState('title');
            assert(!('title' in t3.places), `a double click left the title placed: ${JSON.stringify(t3.places)}`);
            assert(Math.hypot(t3.box.x - t0.box.x, t3.box.y - t0.box.y) < 2, 'the title is not back in its own place');
            await obs.mouse.move({ x: 5, y: 5 });
            return `title to ${JSON.stringify(t1.places.title)} and back, label of P1 to ${JSON.stringify(l1.places['label of P1'])} and undone`;
        });

        // 6.2.2: a pan or a zoom keeps the plot where it is (the room around it no longer follows the numbers at its edges frame by frame).
        /** The plot rectangle (viewBox units), the client point of the math point (x, y) and the render count. */
        const plotAt = (x, y) =>
            obs.call(
                (a, b) => {
                    const m = window.__etzMedia.requireEditor();
                    return { plot: { ...m.layout.plot }, p: window.__etzMedia.mathToClient(a, b), version: m.renderVersion };
                },
                x,
                y
            );
        /** Wait until the editor drew a frame after `version`. */
        const nextFrame = async (version) => {
            await obs.waitFor(() => obs.call((v) => window.__etzMedia.requireEditor().renderVersion !== v, version), { timeout: 5000, interval: 10, message: 'a new frame of the preview' });
            await obs.frames(1);
        };
        const samePlot = (a, b) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) < 0.01);
        const panCharts = () => [
            ['clean, axes in the middle', { ...TEXT.parseChartText('show x from -0.5 to 10 and y from -0.5 to 5\naxes in the middle\nplot f(x) = sin(x) + 2').data, look: 'clean' }],
            ['classic box', { ...TEXT.parseChartText('show x from -0.5 to 10 and y from -0.5 to 5\nplot f(x) = sin(x) + 2').data, look: 'classic', axis_style: 'box' }],
        ];
        await check('pan (6.2.2): 20 small steps keep the plot rectangle, a fixed math point moves by the pan each step, and letting go moves nothing', async () => {
            const out = [];
            for (const [name, chart] of panCharts()) {
                await loadClean(chart, false);
                // A new grid line comes in at the left and one leaves at the right: in 6.2.1 the plot shrank and shifted there.
                const start = await obs.point([5, 4.4]);
                const first = await plotAt(5, 2.25);
                await obs.mouse.move(start);
                await obs.mouse.down();
                let version = first.version;
                for (let i = 1; i <= 20; i++) {
                    await obs.mouse.move({ x: start.x + 7 * i, y: start.y });
                    await nextFrame(version);
                    const now = await plotAt(5, 2.25);
                    version = now.version;
                    assert(samePlot(now.plot, first.plot), `${name}, step ${i}: the plot moved from ${JSON.stringify(first.plot)} to ${JSON.stringify(now.plot)}`);
                    const dx = now.p.x - first.p.x;
                    assert(Math.abs(dx - 7 * i) < 0.25 && Math.abs(now.p.y - first.p.y) < 0.25, `${name}, step ${i}: the point (5, 2.25) moved by ${dx.toFixed(2)}, ${(now.p.y - first.p.y).toFixed(2)} px, the hand by ${7 * i}, 0`);
                }
                await obs.mouse.up();
                await obs.waitForRender();
                const after = await plotAt(5, 2.25);
                assert(samePlot(after.plot, first.plot), `${name}: letting go moved the plot from ${JSON.stringify(first.plot)} to ${JSON.stringify(after.plot)}`);
                assert(Math.abs(after.p.x - first.p.x - 140) < 0.25, `${name}: after letting go the point moved by ${(after.p.x - first.p.x).toFixed(2)} px, the hand by 140`);
                out.push(name);
            }
            return `${out.join(' and ')}: 20 steps of 7 px`;
        });
        await check('wheel zoom (6.2.2): the plot rectangle stays while the wheel turns, the point under the pointer stays under it, and the room settles after', async () => {
            const [name, chart] = panCharts()[0];
            await loadClean(chart, false);
            const at = await obs.point([5, 4.4]);
            const under = await obs.clientToMath(at.x, at.y);
            const first = await plotAt(under.x, under.y);
            let version = first.version;
            for (let i = 1; i <= 8; i++) {
                await obs.mouse.wheel(at, -60);
                await nextFrame(version);
                const now = await plotAt(under.x, under.y);
                version = now.version;
                assert(samePlot(now.plot, first.plot), `${name}, notch ${i}: the plot moved from ${JSON.stringify(first.plot)} to ${JSON.stringify(now.plot)}`);
                assert(Math.hypot(now.p.x - at.x, now.p.y - at.y) < 0.5, `${name}, notch ${i}: the point under the pointer moved ${Math.hypot(now.p.x - at.x, now.p.y - at.y).toFixed(2)} px away from it`);
            }
            // Zoomed in, the y-axis came to the left edge: its numbers need room there, and the room eases to it.
            await obs.waitForRender();
            const rest = await plotAt(under.x, under.y);
            const easing = await obs.call(() => window.__etzMedia.requireEditor().roomHold.easing());
            assert(!easing, 'the room is still easing after the preview went idle');
            return `8 notches, plot ${JSON.stringify(first.plot)}; at rest x ${rest.plot.x.toFixed(1)}, w ${rest.plot.w.toFixed(1)}`;
        });

        await check('typing a formula adds a function', async () => {
            await obs.openEditor();
            await obs.mouse.click({ selector: '.modal.tikz-modal .etz-build-start input, .modal.tikz-modal .etz-build-start textarea' });
            await obs.type('x^2 - 2');
            await obs.key('Enter');
            await obs.waitForRender();
            const chart = await obs.chart();
            assert(chart.functions.length === 1 && chart.functions[0].expression === 'x^2 - 2', `functions: ${JSON.stringify(chart.functions.map((f) => f.expression))}`);
            assert((await obs.issues()).length === 0, 'issues after adding the function');
            await obs.closeEditor();
        });

        await check('3D: a solid surface hides what lies behind it (a plateau in front of the floor)', async () => {
            await obs.openEditor();
            const surface = '-3 + 6*exp(-((x/2)^4 + (y/2)^4))';
            await loadClean(
                {
                    v: 4, dimension: true, boxAspect: 'equal', rotationX: 30, rotationZ: 45,
                    xmin: '-5', xmax: '5', ymin: '-5', ymax: '5', zmin: '-4', zmax: '4',
                    functions3D: [{ name: 'f1', expression: surface, xDomain: '-5:5', yDomain: '-5:5', color: 'blue', wireframe: false, opacity: 1, samples: 40 }],
                },
                true
            );
            // The plateau's front wall at (0, -1.8) covers the floor behind it on screen; the floor at the front corner lies open.
            const px = await obs.call(() => {
                const r = window.__etzMedia.requireEditor().renderer3d;
                const ctx = r.canvas.getContext('2d');
                // 6.0 F4: the canvas has one pixel per screen pixel as shown (canvasScale), not always the screen density.
                const [kx, ky] = r.canvasScale || [window.devicePixelRatio || 1, window.devicePixelRatio || 1];
                const z = (x, y) => -3 + 6 * Math.exp(-((x / 2) ** 4 + (y / 2) ** 4));
                const at = (x, y, zz) => {
                    const p = r.project(x, y, zz);
                    const d = ctx.getImageData(Math.round(p.sx * kx) - 2, Math.round(p.sy * ky) - 2, 5, 5).data;
                    let sum = 0;
                    for (let k = 0; k < d.length; k += 4) sum += d[k] + d[k + 1] + d[k + 2];
                    return Math.round(sum / 25);
                };
                return { wall: at(0, -1.8, z(0, -1.8)), floor: at(-4.5, -4.5, -3) };
            });
            assert(px.floor - px.wall > 50, `the plateau's wall (${px.wall}) is not darker than the open floor (${px.floor}): the floor is painted over it`);
            await obs.closeEditor();
            return `wall ${px.wall}, floor ${px.floor}`;
        });

        await check('3D (6.3.3): a point inside a hill is covered by the surface, a point on top of it shows', async () => {
            await obs.openEditor();
            await loadClean(
                {
                    v: 4, dimension: true, boxAspect: 'equal', rotationX: 30, rotationZ: 45,
                    xmin: '-2', xmax: '2', ymin: '-2', ymax: '2', zmin: '0', zmax: '4',
                    functions3D: [{ name: 'f1', expression: '4 - x^2 - y^2', xDomain: '-2:2', yDomain: '-2:2', color: 'blue', wireframe: false, opacity: 1, samples: 40 }],
                    tools: [
                        { type: 'points', name: 'A', points: '(0, 0, 1)', color: 'red', size: 'large' },
                        { type: 'points', name: 'B', points: '(0, 0, 4)', color: 'red', size: 'large' },
                    ],
                },
                true
            );
            const px = await obs.call(() => {
                const r = window.__etzMedia.requireEditor().renderer3d;
                const ctx = r.canvas.getContext('2d');
                const [kx, ky] = r.canvasScale || [window.devicePixelRatio || 1, window.devicePixelRatio || 1];
                // How red the picture is at a point: red less blue, over 3 x 3 pixels at its centre.
                const red = (x, y, z) => {
                    const p = r.project(x, y, z);
                    const d = ctx.getImageData(Math.round(p.sx * kx) - 1, Math.round(p.sy * ky) - 1, 3, 3).data;
                    let sum = 0;
                    for (let k = 0; k < d.length; k += 4) sum += d[k] - d[k + 2];
                    return Math.round(sum / 9);
                };
                return { inside: red(0, 0, 1), top: red(0, 0, 4), marks: r.markerMarks.length };
            });
            assert(px.marks === 2, `the chart has ${px.marks} points`);
            assert(px.top > 60, `the point on top of the hill is not red (${px.top})`);
            assert(px.inside < 0, `the point inside the hill shows through the solid surface (red less blue ${px.inside}; before 6.3.3 every point was painted over the surfaces)`);
            await obs.closeEditor();
            return `red less blue: on top ${px.top}, inside ${px.inside}`;
        });
        await check('3D: a box of its own lengths (Custom 1 : 2 : 0.6) in the preview, the Chart tab and a typed length', async () => {
            await obs.openEditor();
            await loadClean(
                {
                    v: 4, dimension: true, boxAspect: 'custom', boxRatio: [1, 2, 0.6], rotationX: 30, rotationZ: 45,
                    xmin: '-5', xmax: '5', ymin: '-5', ymax: '5', zmin: '-1', zmax: '1',
                    functions3D: [{ name: 'f1', expression: 'sin(sqrt(x^2 + y^2))', xDomain: '-5:5', yDomain: '-5:5', color: 'blue', wireframe: false, opacity: 1, samples: 30 }],
                },
                true
            );
            // The edges of the box in preview units (units per data unit times the range), as shares of the longest.
            const edges = () =>
                obs.call(() => {
                    const r = window.__etzMedia.requireEditor().renderer3d;
                    const e = [r.xNormFactor * 10, r.yNormFactor * 10, r.zNormFactor * 2];
                    return e.map((v) => Math.round((v / Math.max(...e)) * 1000) / 1000);
                });
            const before = await edges();
            assert(sameJson(before, [0.5, 1, 0.3]), `the box edges are ${before.join(' : ')}, not 0.5 : 1 : 0.3`);
            await obs.showTab('chart');
            const tab = await obs.call(() => {
                const row = window.__etzMedia.requireEditor().modalEl.querySelector('.etz-box-lengths');
                const active = row ? row.parentElement.querySelector('[aria-checked="true"]') : null;
                return {
                    shown: !!row && !row.classList.contains('tikz-hidden') && row.getClientRects().length > 0,
                    active: active ? (active.textContent || '').trim() : null,
                    values: row ? Array.from(row.querySelectorAll('input')).map((i) => i.value) : [],
                };
            });
            assert(tab.shown, 'the row of box lengths is not shown for a Custom box');
            assert(tab.active === 'Custom', `the Box choice is ${tab.active}, not Custom`);
            assert(sameJson(tab.values, ['1', '2', '0.6']), `the lengths read ${tab.values.join(' : ')}`);
            // A length typed in the Chart tab: z from 0.6 to 1.
            await obs.call(() => {
                const z = window.__etzMedia.requireEditor().modalEl.querySelectorAll('.etz-box-lengths input')[2];
                z.value = '1';
                z.dispatchEvent(new Event('input', { bubbles: true }));
            });
            await obs.waitFor(async () => sameJson(await edges(), [0.5, 1, 0.5]), { timeout: 4000, interval: 50, message: 'the box after the length z = 1' });
            await obs.closeEditor();
            return `${before.join(' : ')}, then 0.5 : 1 : 0.5`;
        });

        // 6.3: Numbers to sliders, at the top of a card's "..." menu, by real clicks.
        await check('Numbers to sliders: All numbers on a surface, Height to a slider on a plane, one undo each', async () => {
            await obs.openEditor();
            await loadClean(
                {
                    v: 4, dimension: true, xmin: '-3', xmax: '3', ymin: '-3', ymax: '3', zmin: '-4', zmax: '4',
                    functions3D: [{ name: 'f1', expression: '0.5x^2 - 0.3y^2', xDomain: '-3:3', yDomain: '-3:3', color: 'blue', wireframe: false, opacity: 1, samples: 30 }],
                    tools: [{ id: 'pl1', type: 'plane3D', name: 'PL1', color: 'orange', axis: 'z', value: '1', fillOpacity: 0.4 }],
                },
                true
            );
            const menu = () => obs.call(() => Array.from(document.querySelectorAll('.menu .menu-item')).map((el) => (el.classList.contains('is-disabled') ? '(off) ' : '') + (el.textContent || '').trim()));
            const open = async (card) => {
                await obs.mouse.click({ selector: `${card} .etz-card-more` });
                await obs.waitForSelector('.menu');
                await obs.sleep(200);
            };
            const pick = async (text) => {
                await obs.mouse.click({ selector: '.menu .menu-item', text });
                await obs.waitFor(() => obs.call(() => !document.querySelector('.menu')), { timeout: 3000, message: 'the menu to close' });
                await obs.sleep(150);
            };
            await open('.etz-fn-card.mod-surface');
            const items = await menu();
            assert(sameJson(items.slice(0, 4), ['Numbers to sliders', 'All numbers (0.5, 0.3)', '0.5 → slider a', '0.3 → slider b']), `the surface menu starts ${JSON.stringify(items.slice(0, 5))}`);
            await pick('All numbers (0.5, 0.3)');
            let chart = await obs.chart();
            assert(chart.functions3D[0].expression === 'a*x^2 - b*y^2', `the surface reads ${chart.functions3D[0].expression}`);
            const sliders = (chart.parameters || []).map((p) => `${p.name} ${p.value} ${p.min}:${p.max}:${p.step}`);
            assert(sameJson(sliders, ['a 0.5 0:1:0.01', 'b 0.3 0:1:0.01']), `sliders ${JSON.stringify(sliders)}`);
            const rows = await obs.call(() => document.querySelectorAll('.etz-dock .etz-dock-row').length);
            assert(rows === 2, `the dock shows ${rows} sliders, not the two new ones`);
            await open('.etz-layer-card.mod-plane');
            assert((await menu())[0] === 'Height to a slider', `the plane menu starts ${(await menu())[0]}`);
            await pick('Height to a slider');
            chart = await obs.chart();
            const h = (chart.parameters || []).find((p) => p.name === 'h');
            assert(chart.tools[0].value === 'h' && h && h.min === -4 && h.max === 4 && h.step === 0.1, `plane ${chart.tools[0].value}, slider ${JSON.stringify(h)}`);
            await open('.etz-layer-card.mod-plane');
            assert((await menu())[0] === '(off) The height is a slider', `the plane menu then starts ${(await menu())[0]}`);
            await obs.key('Escape');
            await obs.blur();
            await obs.key('z', { mod: true });
            await obs.key('z', { mod: true });
            await obs.sleep(200);
            chart = await obs.chart();
            assert(chart.functions3D[0].expression === '0.5x^2 - 0.3y^2' && chart.tools[0].value === '1' && !(chart.parameters || []).length, `after two undos: ${chart.functions3D[0].expression}, z = ${chart.tools[0].value}, ${(chart.parameters || []).length} sliders`);
            await obs.closeEditor();
            return 'a, b and h made and undone';
        });

        // 6.3.2 (issue 13): Copy PNG drew $...$ labels as plain text in the theme font; now they keep MathJax's TeX font.
        await check('Copy PNG (6.3.2): $...$ labels keep the TeX font of the preview', async () => {
            const text = ['show x from -3 to 3 and y from -1 to 9', 'title "Weights $\\alpha_{ij} = \\frac{1}{2}$"', 'xlabel Key $j$', 'ylabel $\\alpha_{ij}$', 'plot $f(x) = x^2$ in teal, thick', 'write "$\\sum_{k=1}^{n} x_k^2$" at (1.5, 6)'].join('\n');
            await obs.openEditor({ chart: TEXT.parseChartText(text).data });
            const got = await obs.call(async () => {
                // The clipboard of this computer stays untouched: write is answered here. The pictures drawn are counted.
                const pictures = [];
                const serialize = XMLSerializer.prototype.serializeToString;
                XMLSerializer.prototype.serializeToString = function (node) {
                    const s = serialize.call(this, node);
                    if (node && node.tagName === 'svg') pictures.push(s);
                    return s;
                };
                const write = navigator.clipboard.write;
                let item = null;
                navigator.clipboard.write = (items) => {
                    item = items[0];
                    return Promise.resolve();
                };
                try {
                    const m = window.__etzMedia.editor();
                    const shown = m.modalEl.querySelectorAll('foreignObject[data-export-text]').length;
                    const button = Array.from(m.modalEl.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Copy PNG');
                    if (!button) return { error: 'the editor has no Copy PNG button' };
                    button.click();
                    for (let i = 0; i < 100 && !item; i++) await new Promise((r) => setTimeout(r, 50));
                    if (!item) return { error: 'Copy PNG copied nothing' };
                    const blob = await item.getType('image/png');
                    const bitmap = await createImageBitmap(blob);
                    const svg = m.modalEl.querySelector('foreignObject[data-export-text]').ownerSVGElement;
                    return {
                        shown,
                        size: `${bitmap.width}x${bitmap.height}`,
                        want: `${Math.round(parseFloat(svg.getAttribute('width')) * 2)}x${Math.round(parseFloat(svg.getAttribute('height')) * 2)}`,
                        bytes: blob.size,
                        pictures: pictures.map((s) => ({ labels: (s.match(/<foreignObject[^>]*data-export-text/g) || []).length, mjx: (s.match(/<mjx-container/g) || []).length, fonts: (s.match(/url\("?data:/g) || []).length, appUrls: (s.match(/url\("?app:/g) || []).length })),
                    };
                } finally {
                    navigator.clipboard.write = write;
                    XMLSerializer.prototype.serializeToString = serialize;
                }
            });
            assert(!got.error, got.error);
            assert(got.shown === 4, `the preview shows ${got.shown} math labels, not 4`);
            assert(got.pictures.length === 1, `${got.pictures.length} pictures were drawn (2: the TeX picture failed and the plain one was copied)`);
            const [p] = got.pictures;
            assert(p.labels === 4 && p.mjx >= 4, `the PNG has ${p.labels} math labels (${p.mjx} MathJax elements), not 4`);
            assert(p.fonts >= 2 && p.appUrls === 0, `the PNG carries ${p.fonts} fonts as data and ${p.appUrls} links to the app's files`);
            assert(got.size === got.want && got.bytes > 5000, `the PNG is ${got.size} (${got.bytes} bytes), not ${got.want}`);
            await obs.closeEditor();
            return `${p.labels} labels in MathJax, ${p.fonts} fonts, ${got.size}`;
        });

        // Notes: insert, render, sliders, edit from the note, save back.
        const note = 'Smoke test';
        let inserted = null;
        await check('Insert into note writes an easy-tikz block', async () => {
            await obs.writeNote(note, 'A chart from the smoke test:\n\n');
            await obs.openNote(note, { mode: 'live' });
            await obs.openEditor({ chart: lp.data });
            inserted = await obs.chart();
            await obs.insertIntoNote();
            const text = await obs.readNote(note);
            const m = /```easy-tikz\n([\s\S]*?)\n```/.exec(text);
            assert(m, 'the note has no easy-tikz block');
            assert(!m[1].trim().startsWith('{'), 'a new chart is not written as text');
            assert(sameChart(blockChart(m[1]), inserted), `the block differs from the chart in the editor:\n${m[1]}`);
            return `${m[1].split('\n').length} lines of text`;
        });
        await check('the chart renders in the note with its slider strip', async () => {
            await obs.openNote(note, { mode: 'reading' });
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn, `rendered charts: ${JSON.stringify(charts)}`);
            assert(sameJson(charts[0].sliders, ['c']), `slider strip: ${JSON.stringify(charts[0].sliders)}`);
            assert(charts[0].issues === null, `the chart shows a problem line: "${charts[0].issues}"`);
            // 6.0.1, clean look: the strip has no box.
            const strip = await obs.call(() => {
                const el = document.querySelector('.workspace-leaf.mod-active .block-language-easy-tikz .etz-inline-strip');
                const cs = el ? getComputedStyle(el) : null;
                return cs ? { border: cs.borderTopStyle, background: cs.backgroundColor } : null;
            });
            assert(strip && strip.border === 'none' && strip.background === 'rgba(0, 0, 0, 0)', `the slider strip has a box: ${JSON.stringify(strip)}`);
            const before = await obs.readNote(note);
            await obs.setSlider('c', 6, { scope: 'note' });
            assert((await obs.sliderValue('c', { scope: 'note' })) === 6, 'the strip slider did not move');
            assert((await obs.readNote(note)) === before, 'moving a slider in the note changed the file');
        });
        await check('print and PDF export: the chart without its slider strip (5.2.6)', async () => {
            const shown = () =>
                obs.call(() => {
                    const block = document.querySelector('.workspace-leaf.mod-active .block-language-easy-tikz');
                    const strip = block && block.querySelector('.etz-inline-strip');
                    const chart = block && block.querySelector('.etz-inline-box svg');
                    return { strip: strip ? getComputedStyle(strip).display : null, chart: chart ? getComputedStyle(chart).display : null };
                });
            const screen = await shown();
            await obs.cdp.send('Emulation.setEmulatedMedia', { media: 'print' });
            let print;
            try {
                print = await shown();
            } finally {
                await obs.cdp.send('Emulation.setEmulatedMedia', { media: '' });
            }
            assert(screen.strip === 'flex', `on screen the slider strip is ${screen.strip}`);
            assert(print.strip === 'none', `in print the slider strip is ${print.strip}, not hidden`);
            assert(print.chart !== null && print.chart !== 'none', `in print the chart is ${print.chart}`);
            return `strip ${screen.strip} on screen, ${print.strip} in print`;
        });
        await check('clicking the chart reopens it in the editor, Save changes writes it back', async () => {
            await obs.editChartInNote(0);
            const state = await obs.editorState();
            assert(state.cta === 'Save changes', `the primary button says "${state.cta}"`);
            assert(sameChart(await obs.chart(), inserted), 'the reopened chart differs from the inserted one');
            assert((await obs.issues()).length === 0 && (await obs.statusChip()) === null, 'the reopened chart has issues');
            await obs.setSlider('c', 7.5);
            await obs.insertIntoNote();
            const text = await obs.readNote(note);
            const m = /```easy-tikz\n([\s\S]*?)\n```/.exec(text);
            assert(m && blockChart(m[1]).parameters[0].value === 7.5, 'the saved block does not hold c = 7.5');
            assert((text.match(/```easy-tikz/g) || []).length === 1, 'the note now has more than one block');
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && charts[0].issues === null, `after saving: ${JSON.stringify(charts)}`);
        });

        // 6.3: drag a chart's objects in the note, with real pointer input: nothing is written, the reset icon takes it back.
        const noteDragState = () =>
            obs.call(() => {
                // The visible chart: the leaf keeps the other mode's chart, hidden, in its page too.
                const c = window.__etzMedia.inlineCharts()[0];
                const reset = c && c.querySelector('.etz-note-reset');
                const input = c && c.querySelector('.etz-inline-strip input[type=range]');
                const ed = app.workspace.activeEditor && app.workspace.activeEditor.editor;
                return {
                    c: input ? Number(input.value) : null,
                    reset: !!reset && !reset.classList.contains('tikz-hidden'),
                    cursor: c ? c.querySelector('.etz-inline-box').className : '',
                    editor: !!window.__etzMedia.editor(),
                    caret: ed ? JSON.stringify([ed.getCursor('from'), ed.getCursor('to')]) : null,
                };
            });
        /** A client point on the objective line C1 of the chart in the note. */
        const objectiveLine = (along) =>
            obs.call((f) => {
                const c = window.__etzMedia.inlineCharts()[0];
                c.scrollIntoView({ block: 'center' });
                const line = Array.from(c.querySelectorAll('svg.etz-inline-svg path[data-etz-item="C1"]')).sort((a, b) => b.getTotalLength() - a.getTotalLength())[0];
                const at = line.getPointAtLength(line.getTotalLength() * f);
                const m = line.getScreenCTM();
                return { x: m.a * at.x + m.c * at.y + m.e, y: m.b * at.x + m.d * at.y + m.f };
            }, along);
        for (const mode of ['reading', 'live']) {
            await check(`drag in the note (6.3, ${mode === 'reading' ? 'Reading view' : 'Live Preview'}): the objective line moves c, writes nothing, opens no editor${mode === 'live' ? ', moves no cursor' : ''}; the reset icon takes it back`, async () => {
                await obs.openNote(note, { mode, cursor: 'start' });
                const before = await obs.readNote(note);
                const start = await noteDragState();
                const p = await objectiveLine(0.3);
                await obs.mouse.move(p, { steps: 3 });
                // A chart that just changed glides first; the grab cursor shows on the settled picture.
                await obs.waitFor(async () => /is-over-object/.test((await noteDragState()).cursor), { timeout: 3000, message: 'the grab cursor over the objective line' });
                await obs.mouse.drag([p, { x: p.x + 10, y: p.y - 30 }], { steps: 10 });
                await obs.sleep(300);
                const moved = await noteDragState();
                assert(moved.c !== start.c, `c stayed ${start.c}`);
                assert(moved.reset, 'no reset icon after the drag');
                assert(!moved.editor, 'the drag opened the editor');
                assert(moved.caret === start.caret, `the cursor moved: ${start.caret} -> ${moved.caret}`);
                assert((await obs.readNote(note)) === before, 'the drag changed the file');
                await obs.mouse.click('.workspace-leaf.mod-active .block-language-easy-tikz .etz-note-reset');
                await obs.sleep(500);
                const back = await noteDragState();
                assert(back.c === start.c && !back.reset, `after the reset: c = ${back.c}, icon ${back.reset}`);
                assert((await obs.readNote(note)) === before, 'the reset changed the file');
                return `c ${start.c} -> ${moved.c} -> ${back.c}`;
            });
        }

        // Charts written as text: drawn, problems named by line, saved back line by line, and moving when they change.
        const textNote = 'Text chart';
        const textBlock = (lines) => 'Written by hand:\n\n```easy-tikz\n' + lines.join('\n') + '\n```\n';
        const handWritten = ['% a parabola', 'view x -3..3, y -4..4', 'slider a = 1 in 0..2', 'f(x) = a x^2 - 2 | blue, sparkly'];
        await check('text: a text block draws, and its problem names the line and column', async () => {
            await obs.writeNote(textNote, textBlock(handWritten));
            await obs.openNote(textNote, { mode: 'reading' });
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn, `rendered charts: ${JSON.stringify(charts)}`);
            assert(sameJson(charts[0].sliders, ['a']), `slider strip: ${JSON.stringify(charts[0].sliders)}`);
            assert(/Line 4, column \d+: unknown option "sparkly"/.test(charts[0].issues || ''), `problem line: "${charts[0].issues}"`);
            return charts[0].issues;
        });
        await check('text: Save changes writes text back, keeping the comment and every unchanged line', async () => {
            await obs.editChartInNote(0);
            await obs.setSlider('a', 1.5);
            await obs.insertIntoNote();
            const m = /```easy-tikz\n([\s\S]*?)\n```/.exec(await obs.readNote(textNote));
            assert(m, 'the note lost its block');
            const lines = m[1].split('\n');
            assert(lines[0] === handWritten[0] && lines[1] === handWritten[1] && lines[3] === handWritten[3], `block:\n${m[1]}`);
            // The changed line is written in words.
            assert(/^slider a from 0 to 2, starting at 1\.5\b/.test(lines[2]), `slider line: ${lines[2]}`);
        });
        // 6.3.1: where an axis name stands, chosen by real clicks on the chips of the editor's Chart tab.
        await check('axis name places (6.3.1): real clicks on Below and At the end in the Chart tab move the x name under the numbers and stand the y name upright above its axis in the preview; Save changes writes the two lines and the note draws them there', async () => {
            const placeNote = 'Axis name places';
            const lines = ['show x from 0.5 to 4.5 and y from 0 to 1.1', 'set look = "clean"', 'xlabel Key index', 'ylabel Weight', 'plot f(x) = 0.2x + 0.1'];
            await obs.writeNote(placeNote, 'Bars from y = 0, so the x axis goes through 0 on the bottom edge:\n\n```easy-tikz\n' + lines.join('\n') + '\n```\n');
            await obs.openNote(placeNote, { mode: 'reading' });
            /** The boxes (client px) of the two names and of the plot's axis lines, in the editor's preview or in the note's chart. */
            const names = (where) =>
                obs.call((w) => {
                    // In the note: the chart on screen (the leaf keeps the other view, hidden, with a chart of its own).
                    const svg = w === 'editor' ? window.__etzMedia.requireEditor().chartSvg : Array.from(document.querySelectorAll('.workspace-leaf.mod-active .block-language-easy-tikz .etz-inline-box svg')).find((e) => e.getBoundingClientRect().width > 0);
                    if (!svg) return { x: null, y: null, xAxis: null, yAxis: null };
                    const box = (e) => {
                        if (!e) return null;
                        const r = e.getBoundingClientRect();
                        return { l: r.left, r: r.right, t: r.top, b: r.bottom, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, w: r.width, h: r.height };
                    };
                    const lines = Array.from(svg.querySelectorAll('.etz-axes line, .etz-axes path')).map(box).filter((b) => b && (b.w > 20 || b.h > 20));
                    const across = lines.filter((b) => b.w > b.h);
                    const up = lines.filter((b) => b.h > b.w);
                    return {
                        x: box(svg.querySelector('[data-etz-place="x axis name"]')),
                        y: box(svg.querySelector('[data-etz-place="y axis name"]')),
                        xAxis: across.length ? across[0] : null,
                        yAxis: up.length ? up[0] : null,
                    };
                }, where);
            await obs.editChartInNote(0);
            await obs.showTab('chart');
            const before = await names('editor');
            assert(before.x && before.y && before.xAxis && before.yAxis, `the preview has no names or axes: ${JSON.stringify(before)}`);
            // Auto: the x axis goes through 0 on the bottom edge, so its name stands at its end; the y axis lies at the left edge (0 is outside x), so its name is turned beside its numbers.
            assert(before.x.l >= before.xAxis.r - 1 && Math.abs(before.x.cy - before.xAxis.cy) < before.x.h, `Auto: the x name is not at the end of its axis: ${JSON.stringify(before)}`);
            assert(before.y.h > before.y.w && before.y.r <= before.yAxis.l + 1, `Auto: the y name is not turned left of its axis: ${JSON.stringify(before)}`);
            const checked = (axis) => obs.call((a) => {
                const b = window.__etzMedia.requireEditor().modalEl.querySelector(`.etz-name-place-${a} [aria-checked="true"]`);
                return b ? (b.textContent || '').trim() : null;
            }, axis);
            assert((await checked('x')) === 'Auto' && (await checked('y')) === 'Auto', `the rows show ${await checked('x')} and ${await checked('y')}`);
            await obs.mouse.click({ selector: '.modal.tikz-modal .etz-name-place-x .etz-seg', text: 'Below' });
            await obs.mouse.click({ selector: '.modal.tikz-modal .etz-name-place-y .etz-seg', text: 'At the end' });
            await obs.waitForRender();
            const after = await names('editor');
            assert((await checked('x')) === 'Below' && (await checked('y')) === 'At the end', `after the clicks the rows show ${await checked('x')} and ${await checked('y')}`);
            const plotMiddle = (after.xAxis.l + after.xAxis.r) / 2;
            assert(after.x.t > after.xAxis.b + 4 && Math.abs(after.x.cx - plotMiddle) < 6 && after.x.r < after.xAxis.r, `Below: the x name is not centred under the numbers: ${JSON.stringify(after)}`);
            assert(after.y.w > after.y.h && after.y.b <= after.yAxis.t + 1, `At the end: the y name is not upright above its axis: ${JSON.stringify(after)}`);
            await obs.insertIntoNote();
            const m = /```easy-tikz\n([\s\S]*?)\n```/.exec(await obs.readNote(placeNote));
            assert(m, 'the note lost its block');
            const saved = m[1].split('\n');
            assert(saved.includes('x axis name below') && saved.includes('y axis name at the end'), `the block:\n${m[1]}`);
            assert(lines.every((l) => saved.includes(l)), `Save changed other lines:\n${m[1]}`);
            await obs.openNote(placeNote, { mode: 'reading' });
            const note = await names('note');
            assert(note.x && note.xAxis && note.x.t > note.xAxis.b && note.y && note.y.w > note.y.h, `the note's chart: ${JSON.stringify(note)}`);
            return `x name ${Math.round(after.x.t - after.xAxis.b)} px under the axis, centred; y name upright ${Math.round(after.yAxis.t - after.y.b)} px above its axis; block +2 lines`;
        });
        await check('no axes: the chart draws no axis lines, numbers or names (6.2)', async () => {
            const noAxesNote = 'No axes';
            const block = (lines) => '```easy-tikz\n' + lines.join('\n') + '\n```\n';
            await obs.writeNote(noAxesNote, block(['show x from -2 to 2 and y from -1 to 3', 'no axes', 'plot f(x) = x^2']) + '\n' + block(['show x from -2 to 2 and y from -1 to 3', 'plot g(x) = x^2']));
            await obs.openNote(noAxesNote, { mode: 'reading' });
            const charts = await obs.noteCharts();
            assert(charts.length === 2 && charts.every((c) => c.drawn && c.issues === null), `rendered charts: ${JSON.stringify(charts)}`);
            const axes = await obs.call(() => Array.from(document.querySelectorAll('.workspace-leaf.mod-active .block-language-easy-tikz')).map((b) => b.querySelectorAll('.etz-axes').length));
            assert(axes[0] === 0 && axes[1] > 0, `axes groups per chart: ${JSON.stringify(axes)}`);
            return `axes groups: ${axes.join(', ')}`;
        });
        await check('labels on fills: math as math, a halo in the colour under it, no box (6.2.1)', async () => {
            const haloNote = 'Labels on fills';
            const block = (lines) => '```easy-tikz\n' + lines.join('\n') + '\n```\n';
            await obs.writeNote(haloNote, block(['show x from -2 to 2 and y from -1 to 3', 'shade where x^2 + y^2 <= 1.5 in purple, opacity 0.3', 'write "$x^* = 1/4$" at (0, 0.2), center', 'write "plain" at (0, -0.4), center']));
            await obs.openNote(haloNote, { mode: 'reading' });
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && charts[0].issues === null, `rendered charts: ${JSON.stringify(charts)}`);
            // MathJax may load only now (a note with no other math): the chart draws again when it has.
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.workspace-leaf.mod-active .block-language-easy-tikz .etz-labels foreignObject')), { timeout: 5000, message: 'the math label drawn by MathJax' });
            const got = await obs.call(() => {
                const labels = document.querySelector('.workspace-leaf.mod-active .block-language-easy-tikz .etz-labels');
                const fo = labels.querySelector('foreignObject');
                const math = fo && fo.firstElementChild;
                const plain = Array.from(labels.querySelectorAll('text')).find((t) => t.textContent === 'plain');
                return {
                    rects: labels.querySelectorAll('rect').length,
                    shadow: math ? math.style.textShadow : '',
                    exportHalo: fo ? fo.getAttribute('data-export-halo') : null,
                    plainStroke: plain ? plain.getAttribute('stroke') : null,
                };
            });
            assert(got.rects === 0, `backdrop boxes: ${got.rects}`);
            assert(/color-mix|rgb/.test(got.shadow), `math halo: ${got.shadow.slice(0, 120)}`);
            assert(got.exportHalo && got.exportHalo.includes('color-mix'), `copy halo: ${got.exportHalo}`);
            assert(got.plainStroke && got.plainStroke.includes('color-mix'), `plain halo: ${got.plainStroke}`);
            return 'math label drawn by MathJax, halos take the fill colour, no box';
        });
        await check('inside a chart\'s SVG: formulas fill their boxes at a low preview size, and nothing has a paint layer WebKit would misplace (6.3.7)', async () => {
            const legend = ['show x from -4.4 to 6 and y from -32 to 77', 'plot f1(x) = x^2, with a legend', 'plot f2(x) = x^3 - 3x in blue, with a legend'];
            // One chart per note (a chart below the fold draws when it is scrolled to): its lines, and what it must show.
            const charts = [
                { lines: [...legend, 'set previewSize = 300'], formulas: 2 },
                { lines: legend, formulas: 2 },
                { lines: ['show x from 0 to 6 and y from 0 to 4', 'point (1, 1) labelled "$\\\\overline{AB}$"', 'point (3, 1) labelled "area $\\\\frac{a}{b}$ here"', 'point (5, 1) labelled "$\\\\begin{pmatrix}1\\\\\\\\2\\\\\\\\3\\\\end{pmatrix}$"'], formulas: 3 },
                { lines: ['show x from -6 to 6 and y from -4 to 4', 'draw the vector field $F(x, y) = (y, -\\sin x)$, with moving particles'], canvas: '.etz-motion-layer' },
                { lines: ['show x from -2.4 to 1 and y from -1.15 to 1.15', 'set previewSize = 1400', 'colour the plane by $z_{n+1} = z_n^2 + c$, $z_0 = 0$, $c = x + i y$, 50 steps'], canvas: '.etz-pixels' },
            ];
            const look = () =>
                obs.call(() => {
                    const fos = Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .block-language-easy-tikz svg foreignObject'));
                    const layered = new Set();
                    for (const fo of fos) {
                        for (const el of fo.querySelectorAll('*')) {
                            const c = getComputedStyle(el);
                            const why = [c.clipPath !== 'none' && 'clip-path', c.position !== 'static' && 'position', c.transform !== 'none' && 'transform', c.opacity !== '1' && 'opacity', c.willChange !== 'auto' && 'will-change'].filter(Boolean);
                            if (why.length) layered.add(`${el.localName}: ${why.join(', ')}`);
                        }
                    }
                    const labels = fos.filter((f) => f.hasAttribute('data-export-text')).map((f) => {
                        const a = f.getBoundingClientRect();
                        const b = f.firstElementChild.getBoundingClientRect();
                        return { text: f.getAttribute('data-export-text'), low: Math.round((b.top - a.top) * 10) / 10, taller: Math.round((b.height - a.height) * 10) / 10 };
                    });
                    return { labels, layered: Array.from(layered), canvases: fos.filter((f) => f.querySelector('canvas')).map((f) => `.${f.getAttribute('class')}`) };
                });
            let formulas = 0;
            for (const [i, chart] of charts.entries()) {
                const note = `Labels and layers ${i + 1}`;
                await obs.writeNote(note, '```easy-tikz\n' + chart.lines.join('\n') + '\n```\n');
                await obs.openNote(note, { mode: 'reading' });
                const there = (l) => l.labels.length === (chart.formulas || 0) && (!chart.canvas || l.canvases.includes(chart.canvas));
                await obs.waitFor(async () => there(await look()), { timeout: 8000, message: `the formulas or the picture of chart ${i + 1}` });
                // MathJax's styles and fonts arrive within a few frames, and the chart draws again.
                await obs.sleep(700);
                const got = await look();
                const off = got.labels.filter((l) => Math.abs(l.low) > 0.6 || Math.abs(l.taller) > 0.8);
                assert(!off.length, off.map((l) => `chart ${i + 1}: ${l.text} starts ${l.low} px below its box and is ${l.taller} px taller`).join('; '));
                assert(!got.layered.length, `chart ${i + 1}, with a paint layer: ${got.layered.join('; ')}`);
                formulas += got.labels.length;
            }
            return `${formulas} formulas in their boxes, particles and a plane, no paint layers`;
        });
        await check('math labels (6.3.8, issue 14): after an update with the settings window open, and in a pop-out window, every new label keeps the math font and fills its box, and formulas open their cards', async () => {
            const lines = ['show x from -4.4 to 6 and y from -32 to 77', 'plot f1(x) = x^2, with a legend', 'plot f2(x) = x^3 - 3x in blue, with a legend'];
            const named = [...lines, 'title "Plot of $x^2$"', 'xlabel $x_1$', 'ylabel $\\frac{y}{2}$'];
            const block = (l) => '```easy-tikz\n' + l.join('\n') + '\n```\n\nend\n';
            const note = 'Labels after an update';
            // The charts of the note wherever it is open: how many labels are math, what is plain text, and what does not fill its box.
            const look = () =>
                obs.call((file) => {
                    const view = app.workspace.getLeavesOfType('markdown').map((l) => l.view).find((v) => v.file?.path === file);
                    const svg = view ? Array.from(view.containerEl.querySelectorAll('.etz-inline-box svg')).find((x) => x.getBoundingClientRect().width > 100) : null;
                    if (!svg) return null;
                    const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
                    const fos = Array.from(svg.querySelectorAll('foreignObject[data-export-text]'));
                    return {
                        popout: svg.ownerDocument !== document,
                        math: fos.length,
                        plain: Array.from(svg.querySelectorAll('text')).map((t) => t.textContent).filter((t) => !/^[-\u2212\d.,]+$/.test(t)),
                        off: fos.map((f) => ({ text: f.getAttribute('data-export-text'), by: Math.round((f.firstElementChild.getBoundingClientRect().height / k - Number(f.getAttribute('height'))) * 10) / 10 })).filter((l) => Math.abs(l.by) > 0.8),
                    };
                }, `${note}.md`);
            const drawn = async (l, math, what) => {
                await obs.call((file, text) => {
                    const e = app.workspace.getLeavesOfType('markdown').map((x) => x.view).find((v) => v.file?.path === file).editor;
                    e.setValue(text);
                    e.setCursor({ line: e.lastLine(), ch: 0 });
                }, `${note}.md`, block(l));
                await obs.sleep(1200);
                const got = await look();
                assert(got, `${what}: no chart`);
                assert(got.math === math && !got.plain.length, `${what}: ${got.math} of ${math} labels in math, as plain text: ${got.plain.join(', ')}`);
                assert(!got.off.length, `${what}: ${got.off.map((o) => `${o.text} is ${o.by} taller than its box`).join('; ')}`);
                return got;
            };
            await obs.writeNote(note, block(lines));
            await obs.openNote(note, { mode: 'live' });
            // As an update from the store: the settings window is the active one while the plugin loads again and draws.
            await obs.call(() => { app.setting.open(); app.setting.openTabById('community-plugins'); });
            await obs.waitFor(() => obs.call(() => activeDocument !== document), { timeout: 8000, message: 'the settings window to be the active one' });
            await obs.call(async (id) => { await app.plugins.disablePlugin(id); await app.plugins.enablePlugin(id); }, PLUGIN_ID);
            await obs.waitFor(async () => (await look())?.math === 2, { timeout: 8000, message: 'the chart after the update' });
            await obs.sleep(700);
            const first = await look();
            assert(!first.off.length, `drawn with the settings window open: ${first.off.map((o) => `${o.text} is ${o.by} taller than its box`).join('; ')}`);
            await obs.call(() => app.setting.close());
            await obs.waitFor(() => obs.call(() => activeDocument === document), { timeout: 8000, message: 'the main window to be the active one again' });
            await drawn([...lines, 'set previewSize = 1000'], 2, 'another preview size');
            await drawn(named, 5, 'a title and axis names');
            // The hover of formulas too: up to 6.3.7 only the window that was active at the load (the settings) had it.
            await obs.writeNote('Hover after an update', 'The parabola $f(x) = x^2$ in a line.\n');
            await obs.openNote('Hover after an update', { mode: 'reading' });
            await obs.sleep(600);
            const at = await obs.call(() => {
                const b = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view mjx-container').getBoundingClientRect();
                return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
            });
            await obs.mouse.move({ x: 5, y: 5 });
            await obs.mouse.move(at, { steps: 4 });
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.etz-formula-pop')), { timeout: 4000, message: 'the card of a formula after an update' });
            await obs.mouse.move({ x: 5, y: 5 });
            await obs.sleep(600);
            await obs.openNote(note, { mode: 'live' });
            // The same note in a window of its own.
            await obs.call(() => { app.workspace.moveLeafToPopout(app.workspace.getLeavesOfType('markdown')[0]); });
            try {
                await obs.sleep(1500);
                const out = await drawn([...named, 'set previewSize = 600'], 5, 'in a pop-out window');
                assert(out.popout, 'the note is not in a window of its own');
            } finally {
                await obs.call((file) => { for (const l of app.workspace.getLeavesOfType('markdown')) if (l.view.file?.path === file && l.view.containerEl.ownerDocument !== document) l.detach(); }, `${note}.md`);
                await obs.sleep(800);
            }
            await obs.openNote(note, { mode: 'live' });
            await drawn([...named, 'set previewSize = 900'], 5, 'after the pop-out window has closed');
            return 'update with the settings window open, another size, title and axis names, a formula card, a pop-out window';
        });
        await check('no axes in 3D: no box edges, ticks, numbers or names; a grid the chart asks for stays (6.2.1)', async () => {
            const noAxesNote = 'No axes 3D';
            const block = (lines) => '```easy-tikz\n' + lines.join('\n') + '\n```\n';
            const view = ['3d', 'show x from -2 to 2, y from -2 to 2 and z from 0 to 8'];
            const surface = 'plot z = x^2 + y^2 in viridis';
            await obs.writeNote(noAxesNote, [block([...view, 'no axes', surface]), block([...view, 'no axes', 'with a grid', surface]), block([...view, surface])].join('\n'));
            await obs.openNote(noAxesNote, { mode: 'reading' });
            const charts = await obs.noteCharts();
            assert(charts.length === 3 && charts.every((c) => c.drawn && c.issues === null), `rendered charts: ${JSON.stringify(charts)}`);
            // Back group: the grid and the back edges; front group: the outline, ticks, numbers and axis names.
            const parts = await obs.call(() =>
                Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .block-language-easy-tikz')).map((b) => ({
                    back: b.querySelectorAll('.tikz-3d-axes-back > *').length,
                    front: b.querySelectorAll('.tikz-3d-axes-front > *').length,
                    surface: b.querySelectorAll('.tikz-3d-surface path').length,
                }))
            );
            assert(parts.length === 3 && parts.every((p) => p.surface > 0), `surfaces: ${JSON.stringify(parts)}`);
            assert(parts[0].back === 0 && parts[0].front === 0, `no axes still draws axes: ${JSON.stringify(parts[0])}`);
            assert(parts[1].back > 0 && parts[1].front === 0, `no axes with a grid: ${JSON.stringify(parts[1])}`);
            assert(parts[2].back > 0 && parts[2].front > 0, `the chart with axes: ${JSON.stringify(parts[2])}`);
            return parts.map((p) => `${p.back}/${p.front}`).join(', ');
        });
        // 5.0: every formula is a chart, connected sliders, charts as SVG files.
        const formulaNote = 'Formulas';
        await check('formulas: resting on a formula opens its chart with a slider per letter, and Insert chart writes the block', async () => {
            await obs.writeNote(formulaNote, 'The parabola $y = a x^2 + b$ opens upwards.\n');
            await obs.openNote(formulaNote, { mode: 'reading' });
            await obs.sleep(800);
            const at = await obs.call(() => {
                const el = document.querySelector('.markdown-reading-view .math');
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            });
            assert(at, 'the note shows no formula');
            await obs.mouse.move({ x: 5, y: 5 });
            await obs.sleep(400);
            await obs.mouse.move(at, { steps: 3 });
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.etz-formula-pop .etz-formula-chart svg')), { timeout: 4000, message: 'the chart of the formula to open' });
            const sliders = await obs.call(() => Array.from(document.querySelectorAll('.etz-formula-pop .etz-formula-name')).map((n) => n.textContent));
            assert(sameJson(sliders, ['a', 'b']), `sliders: ${JSON.stringify(sliders)}`);
            // 6.0.1, clean look: no header row, close named without aria-label (no tooltip over the card), both buttons
            // always there, the vertex of x^2 + 1 as a dot.
            const card = await obs.call(() => {
                const pop = document.querySelector('.etz-formula-pop');
                const close = pop.querySelector('button.etz-formula-close');
                const shown = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0';
                return {
                    head: !!pop.querySelector('.etz-formula-head, .etz-formula-kind, .etz-formula-tex'),
                    labels: Array.from(pop.querySelectorAll('[aria-label]')).map((el) => el.className),
                    close: close ? (close.textContent || '').trim() : null,
                    buttons: Array.from(pop.querySelectorAll('.etz-formula-acts button')).filter(shown).map((b) => (b.textContent || '').trim()),
                    vertex: !!pop.querySelector('[data-etz-item="etzKeyExtrema"]'),
                };
            });
            assert(!card.head, 'the card still has its header row');
            assert(card.labels.length === 0, `elements with aria-label in the card: ${JSON.stringify(card.labels)}`);
            assert(card.close === 'Close', `the close button is named "${card.close}"`);
            assert(sameJson(card.buttons, ['Open in the editor', 'Insert chart']), `buttons: ${JSON.stringify(card.buttons)}`);
            assert(card.vertex, 'the card shows no dot on the vertex');
            await obs.mouse.click('.etz-formula-pop button.mod-cta');
            await obs.sleep(600);
            const text = await obs.readNote(formulaNote);
            const m = /```easy-tikz\n([\s\S]*?)\n```/.exec(text);
            assert(m && /plot /.test(m[1]) && /slider a /.test(m[1]) && /slider b /.test(m[1]), `the note after Insert chart:\n${text}`);
            // The framed view goes in with the chart, the dots do not.
            assert(/^show x from -2 to 2 and y from -1 to 3$/m.test(m[1]) && !/etzKey/.test(m[1]), `the inserted view:\n${m[1]}`);
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && charts[0].issues === null, `the inserted chart: ${JSON.stringify(charts)}`);
            return `${m[1].split('\n').length} lines`;
        });
        // 6.3.3, polish: one card after another, the dotted line, a surface from the start field.
        const polishNote = 'Polish 6.3.3';
        const polishText = 'In one line: $f(x) = x^2$ and $g(x) = \\sin(x)$ and $h(x) = e^{-x}$ and $y = \\dfrac{1}{x}$.\n\n$$y = x^3 - 3x$$\n';
        /** The drawn formulas of the open note (Reading view or Live Preview), with their centres. */
        const polishMaths = (root) =>
            obs.call((sel) => Array.from(document.querySelectorAll(`${sel} .math`)).map((m) => {
                const r = m.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            }), root);
        for (const [mode, root] of [['reading', '.workspace-leaf.mod-active .markdown-reading-view'], ['live', '.workspace-leaf.mod-active .cm-content']]) {
            await check(`formulas (6.3.3): the pointer on the next formula of a line opens its card, ${mode === 'reading' ? 'Reading view' : 'Live Preview'}`, async () => {
                await obs.writeNote(polishNote, polishText);
                await obs.openNote(polishNote, { mode, cursor: 'end' });
                await obs.sleep(1200);
                await obs.call(() => app.plugins.plugins['easy-tikz'].formulaHover.close());
                const maths = await polishMaths(root);
                assert(maths.length === 5, `the note shows ${maths.length} formulas`);
                await obs.mouse.move({ x: 5, y: 5 });
                await obs.sleep(300);
                const took = [];
                // Three in a row, and back to the first: the card of each, never the card before it (the cards stay open in between).
                for (const i of [0, 1, 2, 1, 0]) {
                    const t0 = Date.now();
                    await obs.mouse.move(maths[i], { steps: 5 });
                    await obs.waitFor(() => obs.call((sel, want) => {
                        const hover = app.plugins.plugins['easy-tikz'].formulaHover;
                        const pop = document.querySelector('.etz-formula-pop');
                        return !!pop && !!pop.querySelector('.etz-formula-chart svg') && Array.from(document.querySelectorAll(`${sel} .math`)).indexOf(hover.target) === want;
                    }, root, i), { timeout: 2500, message: `the card of formula ${i + 1} (the pointer came from another formula)` });
                    took.push(Date.now() - t0);
                    await obs.sleep(250);
                }
                const pops = await obs.call(() => document.querySelectorAll('.etz-formula-pop').length);
                assert(pops === 1, `${pops} cards are open`);
                await obs.call(() => app.plugins.plugins['easy-tikz'].formulaHover.close());
                await obs.mouse.move({ x: 5, y: 5 });
                return `5 cards in a row, ${Math.max(...took)} ms at most`;
            });
        }
        // 6.3.4: formulas with the imaginary unit i open the complex plane, in both views and both settings of Formula recognition
        // (the network calls them none); a formula with real values keeps its chart; i as an index opens nothing.
        const complexNote = 'Complex 6.3.4';
        const complexText = 'Polar form $z = r e^{i\\varphi}$, a number $z = 3 + 4i$, a curve $z(t) = e^{it}$, real values $r = |1 + e^{i\\theta}|$, an index $x_i$.\n';
        for (const [mode, root] of [['reading', '.workspace-leaf.mod-active .markdown-reading-view'], ['live', '.workspace-leaf.mod-active .cm-content']]) {
            await check(`formulas (6.3.4): a formula with i opens the complex plane (an arrow with sliders r and φ, a number, a curve), real values their chart, an index nothing, Smart and Rules, ${mode === 'reading' ? 'Reading view' : 'Live Preview'}`, async () => {
                await obs.writeNote(complexNote, complexText);
                const seen = [];
                try {
                    for (const recognition of ['smart', 'rules']) {
                        await obs.call((r) => {
                            const p = app.plugins.plugins['easy-tikz'];
                            p.data.formulaRecognition = r;
                            p.refreshFormulaMarks();
                        }, recognition);
                        await obs.openNote(complexNote, { mode, cursor: 'end' });
                        await obs.sleep(1200);
                        await obs.call(() => app.plugins.plugins['easy-tikz'].formulaHover.close());
                        const maths = await obs.call((sel) => Array.from(document.querySelectorAll(`${sel} .math`)).map((m) => {
                            const r = m.getBoundingClientRect();
                            return { x: r.left + Math.min(r.width / 2, 30), y: r.top + r.height / 2, mark: m.dataset.etzMark };
                        }), root);
                        assert(maths.length === 5, `${recognition}: the note shows ${maths.length} formulas`);
                        assert(maths.map((m) => m.mark).join('') === '11110', `${recognition}: the marks are ${maths.map((m) => m.mark).join('')}`);
                        const want = ['Complex number', 'Complex number', 'Complex curve', 'Polar curve'];
                        for (let i = 0; i < 5; i++) {
                            await obs.call(() => app.plugins.plugins['easy-tikz'].formulaHover.close());
                            await obs.mouse.move({ x: 5, y: 5 });
                            await obs.sleep(150);
                            await obs.mouse.move(maths[i], { steps: 4 });
                            if (i === 4) {
                                // The index: no card after the open delay and more.
                                await obs.sleep(900);
                                assert(!(await obs.call(() => !!document.querySelector('.etz-formula-pop'))), `${recognition}: x_i opened a card`);
                                continue;
                            }
                            await obs.waitFor(() => obs.call(() => !!document.querySelector('.etz-formula-pop .etz-formula-chart svg')), { timeout: 2500, message: `${recognition}: the card of formula ${i + 1}` });
                            const card = await obs.call(() => {
                                const pop = document.querySelector('.etz-formula-pop');
                                const id = pop.getAttribute('aria-labelledby');
                                return { kind: (id && document.getElementById(id)?.textContent) || '', sliders: Array.from(pop.querySelectorAll('.etz-formula-name')).map((n) => n.textContent) };
                            });
                            assert(card.kind.includes(`(${want[i]})`), `${recognition}: formula ${i + 1} opened "${card.kind}", not ${want[i]}`);
                            if (i === 0) assert(card.sliders.join(',') === 'r,φ', `${recognition}: the sliders of the polar form are ${JSON.stringify(card.sliders)}`);
                            seen.push(want[i]);
                        }
                    }
                } finally {
                    await obs.call(() => {
                        const p = app.plugins.plugins['easy-tikz'];
                        p.data.formulaRecognition = 'smart';
                        p.formulaHover.close();
                        p.refreshFormulaMarks();
                    });
                    await obs.mouse.move({ x: 5, y: 5 });
                }
                return `${seen.length} cards: ${seen.slice(0, 4).join(', ')}; sliders r and φ; x_i none`;
            });
        }
        await check('formulas (6.3.3): the dotted line is at one height under the formulas of a line, lower under a fraction, and under (not on) a block formula', async () => {
            await obs.writeNote(polishNote, polishText);
            await obs.openNote(polishNote, { mode: 'reading' });
            await obs.sleep(1500);
            const lines = await obs.call(() => Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .math')).map((m) => {
                const mm = m.querySelector('mjx-math');
                const boxes = mm.getClientRects();
                const box = boxes[boxes.length - 1];
                const style = getComputedStyle(mm);
                const size = parseFloat(style.fontSize);
                const y = parseFloat(style.getPropertyValue('--etz-line-y'));
                let ink = -Infinity;
                for (const c of mm.querySelectorAll('mjx-c, mjx-line')) {
                    const r = c.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) ink = Math.max(ink, r.bottom);
                }
                return { mark: m.dataset.etzMark, line: Number.isFinite(y) ? box.top + y * size : null, ink, bottom: box.bottom, image: style.backgroundImage !== 'none', position: style.backgroundPositionY };
            }));
            assert(lines.length === 5 && lines.every((l) => l.mark === '1' && l.image && l.line !== null), `the lines: ${JSON.stringify(lines)}`);
            const [f, g, h, frac, block] = lines;
            // One height for the three plain formulas of the line; the fraction's line is lower, under its ink.
            assert(Math.abs(f.line - g.line) < 0.2 && Math.abs(f.line - h.line) < 0.2, `plain formulas: ${f.line}, ${g.line}, ${h.line}`);
            assert(frac.line > f.line + 4, `the line under the fraction (${frac.line}) is not lower than the others (${f.line})`);
            for (const l of lines) {
                const under = l.line - l.ink;
                assert(under >= 1 && under <= 4.5, `a line is ${under.toFixed(1)} px under the ink of its formula (before 6.3.3: 9 to 10 px inline, 0 px in a block): ${JSON.stringify(l)}`);
                assert(l.line + 1.5 <= l.bottom + 0.6, `a line lies outside the box that draws it: ${JSON.stringify(l)}`);
            }
            return `plain ${(f.line - f.ink).toFixed(1)} px under the ink, fraction ${(frac.line - frac.ink).toFixed(1)} px, block ${(block.line - block.ink).toFixed(1)} px`;
        });
        await check('formula highlight (6.3.3): the settings window switches the dotted line to a highlight at once, then its corners and its colour, and back', async () => {
            await obs.writeNote(polishNote, polishText);
            await obs.openNote(polishNote, { mode: 'reading' });
            await obs.sleep(1200);
            /** What the first formula of the note shows: the body's classes and colour, its dotted line, its highlight. */
            const look = () =>
                obs.call(() => {
                    const mm = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .math[data-etz-mark="1"] mjx-math');
                    const own = getComputedStyle(mm);
                    const fill = getComputedStyle(mm, '::before');
                    const box = mm.getBoundingClientRect();
                    return {
                        classes: Array.from(document.body.classList).filter((c) => c.startsWith('etz-formula')).sort().join(' '),
                        colour: document.body.style.getPropertyValue('--etz-mark-colour'),
                        line: own.backgroundImage !== 'none',
                        fill: fill.content !== 'none' ? fill.backgroundColor : '',
                        radius: fill.borderTopLeftRadius,
                        // The highlight is a box of its own: MathJax's box keeps its size.
                        height: Math.round(box.height * 10) / 10,
                    };
                });
            const before = await look();
            assert(before.classes === 'etz-formula-marks' && before.line && before.fill === '', `the default look: ${JSON.stringify(before)}`);
            await obs.call((id) => { app.setting.open(); app.setting.openTabById(id); }, PLUGIN_ID);
            let win = null;
            try {
                win = await connect({ port, match: (t) => t.type === 'page' && /^Settings/.test(t.title || ''), timeout: 8000 });
            } catch {
                win = null;
            }
            assert(win, 'no settings window to click in');
            try {
                await win.send('Runtime.enable');
                /** A setting of the window by its name: where its toggle is, its dropdown value, its colour. */
                const row = (name) =>
                    win.call((n) => {
                        const item = Array.from(document.querySelectorAll('.setting-item')).find((x) => (x.querySelector('.setting-item-name')?.textContent || '').trim() === n);
                        if (!item || !item.isShown()) return null;
                        item.scrollIntoView({ block: 'center' });
                        const box = item.querySelector('.checkbox-container');
                        const b = box ? box.getBoundingClientRect() : null;
                        const select = item.querySelector('select');
                        const colour = item.querySelector('input[type="color"]');
                        return { toggle: b ? { x: b.left + b.width / 2, y: b.top + b.height / 2, on: box.classList.contains('is-enabled') } : null, value: select ? select.value : null, options: select ? Array.from(select.options).map((o) => o.textContent) : [], colour: colour ? colour.value : null };
                    }, name);
                /** Pick an option of a setting's dropdown, as a person does (the change event Obsidian's dropdown listens to). */
                const pick = (name, value) =>
                    win.call((n, v) => {
                        const item = Array.from(document.querySelectorAll('.setting-item')).find((x) => (x.querySelector('.setting-item-name')?.textContent || '').trim() === n);
                        const select = item.querySelector('select');
                        select.value = v;
                        select.dispatchEvent(new Event('change', { bubbles: true }));
                    }, name, value);
                const click = async (p) => {
                    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await win.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
                };
                await obs.waitFor(async () => !!(await row('Formula highlight style')), { timeout: 5000, message: 'the setting Formula highlight style in the settings window' });
                const style = await row('Formula highlight style');
                assert(style.value === 'underline' && sameJson(style.options, ['Dotted underline', 'Highlight']), `the style setting: ${JSON.stringify(style)}`);
                // The settings of the highlight show only with it.
                assert((await row('Highlight colour')) === null && (await row('Rounded highlight corners')) === null, 'the highlight settings show with the dotted line');
                await pick('Formula highlight style', 'highlight');
                await obs.waitFor(async () => (await look()).classes === 'etz-formula-fill etz-formula-marks', { timeout: 3000, message: 'the highlight in the note after the choice' });
                const filled = await look();
                // A colour mix reads as color(srgb r g b / a): a colour that is not fully see-through.
                const alpha = (c) => { const n = (c.match(/[\d.]+/g) || []).map(Number); return /^(?:rgba?|color)\(/.test(c) ? (n.length > 3 ? n[3] : 1) : 0; };
                assert(!filled.line && alpha(filled.fill) > 0.05 && filled.radius !== '0px' && filled.colour === '', `the highlight: ${JSON.stringify(filled)}`);
                assert(filled.height === before.height, `the formula's box changed with the highlight: ${before.height} to ${filled.height}`);
                await obs.waitFor(async () => !!(await row('Highlight colour')) && !!(await row('Rounded highlight corners')), { timeout: 3000, message: 'the settings of the highlight' });
                // Corners: a real click on the toggle, once the rows that just appeared stand still (row() scrolls the setting
                // into view; a click on a place read while the page still moved can miss the toggle, as in 1 of the 6.3.4 runs).
                let round = await row('Rounded highlight corners');
                for (let k = 0; k < 10; k++) {
                    await obs.sleep(100);
                    const again = await row('Rounded highlight corners');
                    const still = again && again.toggle && round.toggle && Math.abs(again.toggle.x - round.toggle.x) < 0.5 && Math.abs(again.toggle.y - round.toggle.y) < 0.5;
                    round = again;
                    if (still) break;
                }
                assert(round.toggle && round.toggle.on, `the corners toggle: ${JSON.stringify(round)}`);
                await click(round.toggle);
                let missed = false;
                try {
                    await obs.waitFor(async () => (await look()).radius === '0px', { timeout: 1500, message: 'square corners after the click' });
                } catch (e) {
                    // The toggle still on: the click missed it (a second click, said in the result). The toggle off and the corners round: a real failure.
                    const after = await row('Rounded highlight corners');
                    if (!after || !after.toggle || !after.toggle.on) throw new Error(`the toggle went off and the corners stayed round: ${JSON.stringify({ after, look: await look() })}`);
                    missed = true;
                    await click(after.toggle);
                    await obs.waitFor(async () => (await look()).radius === '0px', { timeout: 3000, message: 'square corners after a second click' });
                }
                if (missed) console.log('      note: the first click on the corners toggle missed it');
                assert((await look()).classes === 'etz-formula-fill etz-formula-marks etz-formula-square', `the classes: ${(await look()).classes}`);
                // Colour: Theme colour, then Custom with its picker.
                const colour = await row('Highlight colour');
                assert(colour.value === 'theme' && colour.colour === null && sameJson(colour.options, ['Theme colour', 'Custom']), `the colour setting: ${JSON.stringify(colour)}`);
                await pick('Highlight colour', 'custom');
                await obs.waitFor(async () => (await look()).colour === '#f2c200', { timeout: 3000, message: 'the first colour of Custom in the note' });
                await obs.waitFor(async () => ((await row('Highlight colour')) || {}).colour === '#f2c200', { timeout: 3000, message: 'the colour picker' });
                const yellow = await look();
                const rgb = (yellow.fill.match(/[\d.]+/g) || []).map(Number);
                // color-mix gives color(srgb r g b / a) or rgba: red and green well above blue for a yellow.
                assert(yellow.fill !== filled.fill && rgb.length >= 3 && rgb[0] > rgb[2] && rgb[1] > rgb[2], `the highlight in yellow: ${yellow.fill} (theme: ${filled.fill})`);
                await win.call(() => {
                    const input = document.querySelector('.setting-item input[type="color"]');
                    input.value = '#00aa55';
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                });
                await obs.waitFor(async () => (await look()).colour === '#00aa55', { timeout: 3000, message: 'the picked colour in the note' });
                await obs.waitFor(() => { const d = readData() || {}; return d.formulaMarkStyle === 'highlight' && d.formulaMarkColour === '#00aa55' && d.formulaMarkRound === false; }, { timeout: 3000, message: 'data.json to hold the three settings' });
                // The settings search finds them by their aliases.
                const found = [];
                for (const [q, name] of [['underline', 'Formula highlight style'], ['corners', 'Rounded highlight corners'], ['ハイライト', 'Highlight colour']]) {
                    const hits = await win.call((q) => {
                        const input = document.querySelector('input[type="search"]');
                        input.value = q;
                        input.dispatchEvent(new Event('input', { bubbles: true }));
                        return new Promise((r) => setTimeout(() => r(Array.from(document.querySelectorAll('.setting-item-name')).map((n) => (n.textContent || '').trim())), 300));
                    }, q);
                    assert(hits.includes(name), `the search "${q}" does not find ${name}: ${hits.slice(0, 8).join(', ')}`);
                    found.push(q);
                }
                await win.call(() => {
                    const input = document.querySelector('input[type="search"]');
                    input.value = '';
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                });
                await obs.sleep(300);
                // Back: Theme colour, round corners, the dotted line. The note is as before.
                await pick('Highlight colour', 'theme');
                await obs.waitFor(async () => (await look()).colour === '', { timeout: 3000, message: 'the theme colour again' });
                await click((await row('Rounded highlight corners')).toggle);
                await obs.waitFor(async () => (await look()).radius !== '0px', { timeout: 3000, message: 'round corners again' });
                await pick('Formula highlight style', 'underline');
                await obs.waitFor(async () => (await look()).classes === 'etz-formula-marks', { timeout: 3000, message: 'the dotted line again' });
                const after = await look();
                assert(sameJson(after, before), `back to the dotted line: ${JSON.stringify(after)} (before: ${JSON.stringify(before)})`);
                assert((await row('Highlight colour')) === null, 'the highlight settings stay with the dotted line');
                return `theme ${filled.fill}, square, yellow, #00aa55, and back; search: ${found.join(', ')}`;
            } finally {
                win.close();
                await obs.call(() => app.setting.close());
                // Whatever happened above: the checks after this one get the dotted line.
                await obs.call(async (id) => {
                    const plugin = app.plugins.plugins[id];
                    Object.assign(plugin.data, { formulaMarkStyle: 'underline', formulaMarkColour: '', formulaMarkRound: true });
                    plugin.applyFormulaMarks();
                    await plugin.saveSettings();
                }, PLUGIN_ID);
            }
        });
        await check('editor (6.3.3): a formula in x and y in the start field of an empty chart draws a surface in 3D', async () => {
            const tried = [];
            for (const [typed, want] of [['x^2 + y^2', 'x^2 + y^2'], ['f(x, y) = sin(x) * cos(y)', 'sin(x) * cos(y)']]) {
                await obs.openEditor();
                await obs.sleep(300);
                const focused = await obs.call(() => {
                    const el = document.querySelector('.etz-build-start input, input.etz-build-start, .etz-build-start textarea');
                    if (el) el.focus();
                    return !!el && document.activeElement === el;
                });
                assert(focused, 'the empty editor shows no start field');
                await obs.type(typed);
                await obs.sleep(900);
                // No error while it is typed (before: "y is not available here").
                const error = await obs.call(() => Array.from(document.querySelectorAll('.etz-build-empty .etz-field-error, .etz-build-empty [role="alert"]')).map((e) => (e.textContent || '').trim()).filter(Boolean));
                assert(error.length === 0, `the start field shows an error for ${typed}: ${JSON.stringify(error)}`);
                await obs.key('Enter');
                await obs.sleep(1000);
                const state = await obs.call(() => {
                    const m = window.__etzMedia.requireEditor();
                    return { is3D: m.settings.getValue('dimension') === true, functions: (m.settings.getValue('functions') || []).length, surfaces: (m.settings.getValue('functions3D') || []).map((f) => f.expression), drawn: !!m.renderer3d && !!m.renderer3d.canvas };
                });
                assert(state.is3D && state.functions === 0 && sameJson(state.surfaces, [want]), `after Enter on ${typed}: ${JSON.stringify(state)}`);
                assert((await obs.issues()).length === 0, `problems: ${JSON.stringify(await obs.issues())}`);
                tried.push(typed);
                await obs.closeEditor();
            }
            // A formula in x alone stays a 2D function.
            await obs.openEditor();
            await obs.sleep(300);
            await obs.call(() => document.querySelector('.etz-build-start input, input.etz-build-start, .etz-build-start textarea')?.focus());
            await obs.type('x^2 - 1');
            await obs.key('Enter');
            await obs.sleep(800);
            const plain = await obs.call(() => {
                const m = window.__etzMedia.requireEditor();
                return { is3D: m.settings.getValue('dimension') === true, functions: (m.settings.getValue('functions') || []).map((f) => f.expression) };
            });
            assert(!plain.is3D && sameJson(plain.functions, ['x^2 - 1']), `x^2 - 1: ${JSON.stringify(plain)}`);
            await obs.closeEditor();
            return tried.join('; ');
        });
        // 6.2: formula recognition (the setting Formula recognition: Smart by default, or Rules as 6.1).
        const recognitionNote = 'Formeln 6.2';
        const recognitionText =
            'Der Abstand zur Trennebene ist $\\lVert w\\rVert$ im Nenner.\n\nExponentielles Wachstum: $x(t) = x_0 e^{at}$ mit dem Startwert $x_0$.\n';
        /** The dotted mark of each drawn formula of the open note: TeX to data-etz-mark. */
        const marks = () => obs.call(() => Object.fromEntries(Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .math')).map((m) => [m.dataset.etzTex, m.dataset.etzMark])));
        /** Rest the pointer on the drawn formula with this TeX: the name of the card that opens ("Chart of the formula (Function)"), or null. */
        const cardOf = async (tex) => {
            await obs.mouse.move({ x: 5, y: 5 });
            await obs.sleep(500);
            await obs.call(() => document.querySelector('.etz-formula-pop')?.remove());
            const at = await obs.call((t) => {
                const el = Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .math')).find((m) => m.dataset.etzTex === t);
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            }, tex);
            assert(at, `the note shows no formula ${tex}`);
            await obs.mouse.move(at, { steps: 3 });
            const opened = await obs.waitFor(() => obs.call(() => !!document.querySelector('.etz-formula-pop .etz-formula-chart svg')), { timeout: 2500, message: 'a card' }).then(
                () => true,
                () => false
            );
            if (!opened) return null;
            return obs.call(() => (document.querySelector('.etz-formula-pop > .etz-sr-only')?.textContent || '').trim());
        };
        const setRecognition = (mode) =>
            obs.call((m) => {
                const p = app.plugins.plugins['easy-tikz'];
                p.data.formulaRecognition = m;
                p.refreshFormulaMarks();
            }, mode);
        await check('formula recognition (6.2): Smart gives notation the rules charted (a norm) no card and no dotted mark, and x(t) = x_0 e^{at} its function card', async () => {
            await obs.writeNote(recognitionNote, recognitionText);
            await obs.openNote(recognitionNote, { mode: 'reading' });
            await obs.sleep(800);
            const setting = await obs.call(() => app.plugins.plugins['easy-tikz'].data.formulaRecognition);
            assert(setting === 'smart', `the setting is ${setting} by default`);
            const m = await marks();
            // 6.2.4: the network of round 4 reads 1/(m-1) as a function (rule C1, a bare expression in one small letter): the notation here is a norm.
            assert(m['\\lVert w\\rVert'] === '0', `the mark of the norm: ${JSON.stringify(m)}`);
            assert(m['x(t) = x_0 e^{at}'] === '1', `the mark of x(t): ${JSON.stringify(m)}`);
            const none = await cardOf('\\lVert w\\rVert');
            assert(none === null, `the norm opened a card: ${none}`);
            const fn = await cardOf('x(t) = x_0 e^{at}');
            assert(fn && /Function/.test(fn), `the card of x(t): ${fn}`);
            const axis = await obs.call(() => Array.from(document.querySelectorAll('.etz-formula-pop .etz-formula-name')).map((n) => n.textContent));
            assert(axis.includes('a') && axis.includes('x_0'), `sliders of x(t): ${JSON.stringify(axis)}`);
            return `${JSON.stringify(m)}; ${fn}`;
        });
        await check('formula recognition (6.2): Rules is 6.1 again: the norm is marked and opens a function card, x(t) = x_0 e^{at} has none', async () => {
            await setRecognition('rules');
            try {
                await obs.sleep(300);
                const m = await marks();
                assert(m['\\lVert w\\rVert'] === '1', `the mark of the norm under Rules: ${JSON.stringify(m)}`);
                assert(m['x(t) = x_0 e^{at}'] === '0', `the mark of x(t) under Rules: ${JSON.stringify(m)}`);
                const card = await cardOf('\\lVert w\\rVert');
                assert(card && /Function/.test(card), `the card of the norm under Rules: ${card}`);
                const none = await cardOf('x(t) = x_0 e^{at}');
                assert(none === null, `x(t) opened a card under Rules: ${none}`);
                return JSON.stringify(m);
            } finally {
                await setRecognition('smart');
                await obs.mouse.move({ x: 5, y: 5 });
            }
        });
        await check('formula recognition (6.2.4): f(x)=e^{(x+1)} and a sum written \\sum^n_{k=0} get their dotted marks under Smart, and their cards draw (the sum with its value dashed)', async () => {
            const realNote = 'Formeln 6.2.4';
            const sum = '\\displaystyle \\sum^n_{k=0}q^k = \\frac{1-q^{n+1}}{1-q}';
            await obs.writeNote(realNote, `Wir betrachten die Funktion $f(x)=e^{(x+1)}$ auf ganz $\\mathbb{R}$.\n\nDie geometrische Summe ist $${sum}$ für $q \\ne 1$.\n`);
            await obs.openNote(realNote, { mode: 'reading' });
            await obs.sleep(800);
            const m = await marks();
            assert(m['f(x)=e^{(x+1)}'] === '1', `the mark of f(x)=e^{(x+1)}: ${JSON.stringify(m)}`);
            assert(m[sum] === '1', `the mark of the sum: ${JSON.stringify(m)}`);
            /** What the open card draws: its curves, its dots and its dashed strokes. */
            const drawn = () =>
                obs.call(() => {
                    const svg = document.querySelector('.etz-formula-pop .etz-formula-chart svg');
                    if (!svg) return null;
                    return { curves: svg.querySelectorAll('.etz-curves path, .etz-curves polyline').length, markers: svg.querySelectorAll('.etz-markers > *').length, dashed: svg.querySelectorAll('.etz-curves [stroke-dasharray]').length };
                });
            const fn = await cardOf('f(x)=e^{(x+1)}');
            assert(fn && /Function/.test(fn), `the card of f(x)=e^{(x+1)}: ${fn}`);
            const fd = await drawn();
            assert(fd && fd.curves >= 1, `the card of f(x)=e^{(x+1)} draws ${JSON.stringify(fd)}`);
            const sc = await cardOf(sum);
            assert(sc, 'the sum opened no card');
            const sd = await drawn();
            assert(sd && sd.markers >= 1 && sd.dashed >= 1, `the sum card draws ${JSON.stringify(sd)}`);
            await obs.mouse.move({ x: 5, y: 5 });
            return `${fn}: ${JSON.stringify(fd)}; ${sc}: ${JSON.stringify(sd)}`;
        });
        await check('formulas (6.2): money signs before a formula do not give it another TeX (dollars paired as Obsidian pairs them)', async () => {
            const moneyNote = 'Geld';
            await obs.writeNote(moneyNote, 'Ein Kaffee kostet 5$ und ein Buch 10$ im Laden. Es gilt $f(x) = x^2$.\n');
            await obs.openNote(moneyNote, { mode: 'reading' });
            await obs.sleep(800);
            const texs = await obs.call(() => Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .math')).map((m) => m.dataset.etzTex));
            assert(JSON.stringify(texs) === JSON.stringify(['f(x) = x^2']), `the drawn formulas read as ${JSON.stringify(texs)}`);
            const card = await cardOf('f(x) = x^2');
            assert(card && /Function/.test(card), `the card of f(x) = x^2: ${card}`);
            await obs.mouse.move({ x: 5, y: 5 });
            return card;
        });
        await check('formula card pan (6.2.4): a function card and a sequence card (y follows what is drawn) dragged 20 steps left, right, up and down keep the plot rectangle, a fixed math point follows the pointer within 1 px, a vertical drag moves y, and a double click goes home', async () => {
            const panNote = 'Card pan';
            await obs.writeNote(panNote, 'A parabola $f(x) = x^2$ here.\n\nA sequence $a_n = \\frac{1}{n}$ there.\n');
            await obs.openNote(panNote, { mode: 'reading' });
            await obs.sleep(800);
            /** The card's 2D frame drawn last: its plot in client px, its view, where math point P is on screen, and whether it is new. */
            const cardState = (P) =>
                obs.call((px, py) => {
                    const L = app.plugins.plugins['easy-tikz'].formulaHover.cardLayout;
                    const svg = document.querySelector('.etz-formula-pop .etz-formula-chart > svg');
                    if (!L || !svg) return null;
                    const r = svg.getBoundingClientRect();
                    const s = r.width / L.width;
                    const v = L.view;
                    const x = px ?? (v.xmin + v.xmax) / 2;
                    const y = py ?? (v.ymin + v.ymax) / 2;
                    const fresh = window.__etzCardSeen !== L;
                    window.__etzCardSeen = L;
                    return {
                        plot: { x: r.left + L.plot.x * s, y: r.top + L.plot.y * s, w: L.plot.w * s, h: L.plot.h * s },
                        view: { ...v },
                        P: { x, y },
                        p: { x: r.left + (L.plot.x + ((x - v.xmin) / (v.xmax - v.xmin)) * L.plot.w) * s, y: r.top + (L.plot.y + ((v.ymax - y) / (v.ymax - v.ymin)) * L.plot.h) * s },
                        fresh,
                    };
                }, P ? P.x : null, P ? P.y : null);
            const nextCardFrame = async () => {
                for (let i = 0; i < 40; i++) {
                    await obs.frames(1);
                    if (await obs.call(() => window.__etzCardSeen !== app.plugins.plugins['easy-tikz'].formulaHover.cardLayout)) return;
                }
                throw new Error('the card drew no new frame for a move');
            };
            const openCard = async (tex) => {
                await obs.call(() => app.plugins.plugins['easy-tikz'].formulaHover.close());
                await obs.mouse.move({ x: 5, y: 5 });
                await obs.sleep(300);
                const at = await obs.call((t) => {
                    const el = Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .math')).find((m) => m.dataset.etzTex === t);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                }, tex);
                assert(at, `the note shows no formula ${tex}`);
                // Rest on the formula once recognition has marked it.
                await obs.waitFor(() => obs.call((t) => Array.from(document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .math')).some((m) => m.dataset.etzTex === t && m.dataset.etzMark === '1'), tex), { timeout: 8000, message: `the mark of ${tex}` });
                await obs.mouse.move(at, { steps: 3 });
                await obs.waitFor(() => obs.call(() => !!document.querySelector('.etz-formula-pop .etz-formula-chart > svg')), { timeout: 4000, message: `the card of ${tex}` });
                await obs.sleep(300);
                const st = await cardState(null);
                assert(st, `the card of ${tex} has no 2D layout`);
                const centre = { x: st.plot.x + st.plot.w / 2, y: st.plot.y + st.plot.h / 2 };
                await obs.mouse.move(centre, { steps: 4 });
                await obs.sleep(100);
                return centre;
            };
            const out = [];
            const samePlot = (a, b) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) < 0.01);
            try {
                for (const tex of ['f(x) = x^2', 'a_n = \\frac{1}{n}']) {
                    const errs = [];
                    for (const [dir, d] of [['left', [-1, 0]], ['right', [1, 0]], ['up', [0, -1]], ['down', [0, 1]]]) {
                        const start = await openCard(tex);
                        const first = await cardState(null);
                        const P = first.P;
                        await obs.mouse.down();
                        await obs.frames(2);
                        let worst = 0;
                        for (let i = 1; i <= 20; i++) {
                            await obs.mouse._send('mouseMoved', start.x + d[0] * 5 * i, start.y + d[1] * 5 * i);
                            await nextCardFrame();
                            const now = await cardState(P);
                            assert(samePlot(now.plot, first.plot), `${tex}, ${dir}, step ${i}: the plot moved from ${JSON.stringify(first.plot)} to ${JSON.stringify(now.plot)}`);
                            const ex = now.p.x - first.p.x - d[0] * 5 * i;
                            const ey = now.p.y - first.p.y - d[1] * 5 * i;
                            worst = Math.max(worst, Math.abs(ex), Math.abs(ey));
                            assert(Math.abs(ex) < 1 && Math.abs(ey) < 1, `${tex}, ${dir}, step ${i}: the point moved ${(now.p.x - first.p.x).toFixed(2)}, ${(now.p.y - first.p.y).toFixed(2)} px, the hand ${d[0] * 5 * i}, ${d[1] * 5 * i}`);
                        }
                        await obs.mouse.up();
                        await obs.frames(30);
                        const after = await cardState(P);
                        const uy = (first.view.ymax - first.view.ymin) / first.plot.h;
                        if (d[1] !== 0) {
                            // The content follows the hand: a drag up shows lower y (the view goes down by 100 px of y).
                            const dy = after.view.ymin - first.view.ymin;
                            assert(Math.abs(dy - d[1] * 100 * uy) < 0.02 * (first.view.ymax - first.view.ymin), `${tex}, ${dir}: y went from ${first.view.ymin}..${first.view.ymax} to ${after.view.ymin}..${after.view.ymax}`);
                        } else assert(Math.abs(after.view.ymax - after.view.ymin - (first.view.ymax - first.view.ymin)) < 1e-6, `${tex}, ${dir}: a sideways drag changed the y span from ${first.view.ymin}..${first.view.ymax} to ${after.view.ymin}..${after.view.ymax}`);
                        if (dir === 'down') {
                            // A double click goes back to the card's home view (y following what is drawn again for the sequence).
                            await obs.mouse.click(start, { count: 2 });
                            await obs.frames(30);
                            const home = await cardState(P);
                            assert(['xmin', 'xmax', 'ymin', 'ymax'].every((k) => Math.abs(home.view[k] - first.view[k]) < 1e-6), `${tex}: the double click went to ${JSON.stringify(home.view)}, not ${JSON.stringify(first.view)}`);
                        }
                        errs.push(`${dir} ${worst.toFixed(2)}`);
                    }
                    out.push(`${tex}: max px off ${errs.join(', ')}`);
                }
            } finally {
                await obs.call(() => app.plugins.plugins['easy-tikz'].formulaHover.close());
                await obs.mouse.move({ x: 5, y: 5 });
            }
            return out.join('; ');
        });
        await check('formulas (6.2.1): a 3D card takes the default 3D chart set up in the editor, and Insert chart writes its look', async () => {
            const surfaceNote = 'Surface';
            const tex = 'f(x, y) = x^2 + y^2';
            /** Rest on the formula, then Insert chart: the lines of the block it writes. */
            const insert = async () => {
                await obs.writeNote(surfaceNote, `A bowl: $${tex}$ opens upwards.\n`);
                await obs.openNote(surfaceNote, { mode: 'reading' });
                await obs.sleep(800);
                const card = await cardOf(tex);
                assert(card && /Surface/.test(card), `the card of ${tex}: ${card}`);
                await obs.mouse.click('.etz-formula-pop button.mod-cta');
                await obs.sleep(600);
                const m = /```easy-tikz\n([\s\S]*?)\n```/.exec(await obs.readNote(surfaceNote));
                assert(m, 'Insert chart wrote no block');
                await obs.mouse.move({ x: 5, y: 5 });
                return m[1].split('\n');
            };
            const editorOpen = () => obs.call(() => !!window.__etzMedia.requireEditor().modalEl.isConnected).catch(() => false);
            try {
                const before = await insert();
                assert(before.includes('cube') && before.some((l) => /^plot .* in viridis/.test(l)) && !before.includes('no axes'), `before a 3D default:\n${before.join('\n')}`);
                // Settings, Default 3D chart for formulas, Edit: the editor on a surface. Box Proportional, Style None, Save as 3D default.
                await obs.call(() => app.plugins.plugins['easy-tikz'].editFormulaDefault(() => {}, true));
                await obs.waitFor(editorOpen, { timeout: 4000, message: 'the editor on the sample surface' });
                await obs.showTab('chart');
                const label = await obs.call(() => {
                    const ed = window.__etzMedia.requireEditor();
                    const pick = (text) => Array.from(ed.modalEl.querySelectorAll('.etz-segmented button')).find((b) => (b.textContent || '').trim() === text);
                    pick('Proportional').click();
                    pick('None').click();
                    return (ed.ctaBtn.el.textContent || '').trim();
                });
                assert(label === 'Save as 3D default', `the editor's button says "${label}"`);
                await obs.call(() => window.__etzMedia.requireEditor().ctaBtn.el.click());
                await obs.sleep(400);
                const saved = await obs.call(() => app.plugins.plugins['easy-tikz'].data.formulaDefault3D);
                assert(saved && saved.dimension === true && saved.showAxis === false && saved.boxAspect === 'true', `the saved 3D default: ${JSON.stringify(saved).slice(0, 200)}`);
                const flat = await obs.call(() => app.plugins.plugins['easy-tikz'].data.formulaDefault);
                assert(flat === null, 'saving the 3D default changed the default chart for formulas');
                const after = await insert();
                assert(after.includes('no axes') && !after.includes('cube') && after.some((l) => /^plot .* in viridis/.test(l)), `after the 3D default:\n${after.join('\n')}`);
                return `${before.length} lines, then ${after.length} with no axes and the Proportional box`;
            } finally {
                await obs.call(async () => {
                    const p = app.plugins.plugins['easy-tikz'];
                    p.data.formulaDefault3D = null;
                    await p.saveSettings();
                });
            }
        });
        await check('formulas (6.2.1, 6.2.4): a bound on x_1 opens, under Smart, the half-plane in the x_1 x_2 plane (round 4: a region) and, under Rules, a card with a ray on an axis named x_1; no MathJax error', async () => {
            const conditionNote = 'Schranke';
            await obs.writeNote(conditionNote, 'Die Schranke $x_1 \\ge \\tfrac18$ gilt für jeden zulässigen Punkt.\n');
            await obs.openNote(conditionNote, { mode: 'reading' });
            await obs.sleep(800);
            const m = await marks();
            assert(m['x_1 \\ge \\tfrac18'] === '1', `the mark of x_1 >= 1/8: ${JSON.stringify(m)}`);
            const drawnNow = () =>
                obs.call(() => {
                    const pop = document.querySelector('.etz-formula-pop');
                    const svg = pop.querySelector('.etz-formula-chart svg');
                    return {
                        errors: pop.querySelectorAll('mjx-merror, [data-mjx-error]').length,
                        bars: svg ? svg.querySelectorAll('.etz-strokes > *').length : 0,
                        dots: svg ? svg.querySelectorAll('.etz-markers > *').length : 0,
                        fills: svg ? svg.querySelectorAll('.etz-fills > *').length : 0,
                        text: (pop.querySelector('.etz-formula-chart')?.textContent || '').replace(/\s+/g, ' '),
                    };
                });
            const region = await cardOf('x_1 \\ge \\tfrac18');
            assert(region && /Region/.test(region), `the Smart card of x_1 >= 1/8: ${region}`);
            await obs.sleep(600);
            const shaded = await drawnNow();
            assert(shaded.errors === 0, `the region card shows ${shaded.errors} MathJax errors: ${shaded.text}`);
            assert(shaded.fills >= 1, `the region card shades nothing: ${JSON.stringify(shaded)}`);
            await setRecognition('rules');
            try {
                await obs.sleep(300);
                const card = await cardOf('x_1 \\ge \\tfrac18');
                assert(card && /Condition/.test(card), `the Rules card of x_1 >= 1/8: ${card}`);
                await obs.sleep(600);
                const drawn = await drawnNow();
                assert(drawn.errors === 0, `the card shows ${drawn.errors} MathJax errors: ${drawn.text}`);
                assert(drawn.bars >= 1 && drawn.dots >= 1, `the card draws no ray: ${JSON.stringify(drawn)}`);
                assert(!drawn.text.includes('\\x'), `the card shows the TeX of an axis name: ${drawn.text}`);
                return `${region}, ${shaded.fills} fill; ${card}; ${drawn.bars} bar, ${drawn.dots} dot`;
            } finally {
                await setRecognition('smart');
                await obs.mouse.move({ x: 5, y: 5 });
            }
        });
        await check('formulas (6.2.1): a vector opens the vector card that draws its arrow, and Insert chart writes a block that renders it', async () => {
            const vectorNote = 'Vektor';
            const tex = '\\vec v = \\begin{pmatrix} 2 \\\\ 1 \\end{pmatrix}';
            await obs.writeNote(vectorNote, `Der Vektor $${tex}$ zeigt nach rechts oben.\n`);
            await obs.openNote(vectorNote, { mode: 'reading' });
            await obs.sleep(800);
            const m = await marks();
            assert(m[tex] === '1', `the mark of the vector: ${JSON.stringify(m)}`);
            const card = await cardOf(tex);
            assert(card && /Vector/.test(card), `the card of the vector: ${card}`);
            await obs.sleep(600);
            const drawn = await obs.call(() => {
                const pop = document.querySelector('.etz-formula-pop');
                const svg = pop.querySelector('.etz-formula-chart svg');
                return {
                    arrows: svg ? svg.querySelectorAll('path[marker-end]').length : 0,
                    errors: pop.querySelectorAll('mjx-merror, [data-mjx-error]').length,
                    buttons: Array.from(pop.querySelectorAll('.etz-formula-acts button')).map((b) => (b.textContent || '').trim()),
                };
            });
            assert(drawn.arrows === 1 && drawn.errors === 0, `the vector card draws: ${JSON.stringify(drawn)}`);
            await obs.mouse.click('.etz-formula-pop button.mod-cta');
            await obs.sleep(600);
            const text = await obs.readNote(vectorNote);
            const block = /```easy-tikz\n([\s\S]*?)\n```/.exec(text);
            assert(block && /^let v = \(2, 1\)$/m.test(block[1]) && /^draw v as an arrow/m.test(block[1]), `the note after Insert chart:\n${text}`);
            await obs.sleep(400);
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && charts[0].issues === null, `the inserted chart: ${JSON.stringify(charts)}`);
            const inNote = await obs.call(() => document.querySelectorAll('.workspace-leaf.mod-active .block-language-easy-tikz svg path[marker-end]').length);
            assert(inNote === 1, `arrows in the inserted chart: ${inNote}`);
            await obs.mouse.move({ x: 5, y: 5 });
            return `${card}; ${drawn.arrows} arrow; ${block[1].split('\n').length} lines`;
        });
        const linkedNote = 'Connected';
        const linked = (body) => ['```easy-tikz', 'size 6 x 2.4', ...body, '```', ''].join('\n');
        await check('connected sliders: moving one moves the same name in the other connected chart of the note, never the file', async () => {
            const text = ['Two charts share a:', '', linked(['slider a from 0 to 2, starting at 1, connected', 'plot a x^2']), linked(['slider a from 0 to 2, starting at 1, connected', 'plot a sin(x)']), linked(['slider a from 0 to 2, starting at 1', 'plot a x'])].join('\n');
            await obs.writeNote(linkedNote, text);
            await obs.openNote(linkedNote, { mode: 'reading', charts: 3 });
            await obs.call(() => {
                const input = document.querySelector('.markdown-reading-view .etz-inline .etz-inline-strip input[type=range]');
                input.value = '1.5';
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
            });
            await obs.sleep(400);
            const values = await obs.call(() => Array.from(document.querySelectorAll('.markdown-reading-view .etz-inline .etz-inline-strip input[type=range]')).map((i) => Number(i.value)));
            assert(values[0] === 1.5 && values[1] === 1.5 && values[2] === 1, `slider values: ${JSON.stringify(values)}`);
            assert((await obs.readNote(linkedNote)) === text, 'moving connected sliders changed the file');
            return JSON.stringify(values);
        });
        await check('SVG files: the command writes one SVG per chart into the attachment folder, white and standalone', async () => {
            await obs.openNote(linkedNote, { mode: 'reading' });
            const ok = await obs.call((id) => app.commands.executeCommandById(`${id}:save-svg-files`), PLUGIN_ID);
            assert(ok !== false, 'the command easy-tikz:save-svg-files does not exist');
            await obs.sleep(800);
            const files = fs.readdirSync(obs.vault, { recursive: true }).map(String).filter((f) => f.endsWith('.svg') && path.basename(f).startsWith(`${linkedNote} · chart `)).sort();
            assert(files.length === 3, `SVG files: ${JSON.stringify(files)}`);
            const svg = fs.readFileSync(path.join(obs.vault, files[0]), 'utf8');
            assert(svg.startsWith('<?xml') && /fill="#ffffff"/.test(svg) && !svg.includes('var(--'), `the first file: ${svg.slice(0, 200)}`);
            return files.map((f) => path.basename(f)).join(', ');
        });
        await check('motion: a block that changes glides, and its new object pops in', async () => {
            await obs.openNote(textNote, { mode: 'reading' });
            await obs.sleep(400);
            const changed = (await obs.readNote(textNote)).replace('view x -3..3,', 'view x -3..4,').replace('sparkly\n```', 'sparkly\ng(x) = x | red\n```');
            await obs.writeNote(textNote, changed);
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.workspace-leaf.mod-active [data-etz-item="g"]')), {
                timeout: 8000,
                message: 'the new function to be drawn',
            });
            // The first drawing comes first; the next frame finds the old picture and starts the pop-in.
            const state = () =>
                obs.call(() => {
                    const leaf = document.querySelector('.workspace-leaf.mod-active');
                    const cls = (sel) => Array.from(leaf.querySelectorAll(sel)).map((e) => e.getAttribute('class') || '');
                    return { g: cls('[data-etz-item="g"]'), f: cls('.etz-curves [data-etz-item="f"]'), reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
                });
            const popped = await obs
                .waitFor(async () => (await state()).g.some((c) => /\betz-pop\b/.test(c)), { timeout: 3000, message: 'the pop-in' })
                .then(() => true, () => false);
            const now = await state();
            assert(popped, `the new function did not pop in: ${JSON.stringify(now.g)}${now.reduced ? ' (the system asks for reduced motion)' : ''}`);
            assert(!now.f.some((c) => /\betz-pop\b/.test(c)), 'the function that was there popped in again');
        });
        await check('chart words: a note in your own words draws, a bundle stands for its options, and a changed word can be rewritten', async () => {
            const field = (label, value) =>
                obs.call(
                    (l, v) => {
                        const input = Array.from(document.querySelectorAll('.modal.etz-words input')).find((i) => i.getAttribute('aria-label') === l);
                        if (!input) return `no field ${l}`;
                        input.value = v;
                        input.dispatchEvent(new Event('change'));
                        return input.parentElement.querySelector('.etz-words-note')?.textContent || '';
                    },
                    label,
                    value
                );
            const press = (text, scope = '.modal.etz-words') =>
                obs.call((t, s) => Array.from(document.querySelectorAll(`${s} button`)).find((b) => b.textContent === t || new RegExp(t).test(b.textContent)).click(), text, scope);
            await obs.call(() => app.plugins.plugins['easy-tikz'].openChartWords());
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.modal.etz-words')), { timeout: 3000, message: 'the chart words window' });
            assert((await field('Your words for plot', 'graph')) === '', 'the word graph was refused');
            assert(/already your word/.test(await field('Your words for shade', 'graph')), 'a clash was not named');
            await press('Add a word');
            await field('Your own word', 'objective');
            await field('What it stands for', 'in red, dashed');
            await press('Done');
            await obs.sleep(300);
            const wordsNote = 'My words';
            await obs.writeNote(wordsNote, 'Mine:\n\n```easy-tikz\nshow x from 0 to 5 and y from 0 to 4\ngraph f(x) = x^2/4 in blue\ndraw 2x + 3y = 6, objective\n```\n');
            await obs.openNote(wordsNote, { mode: 'reading' });
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && !charts[0].issues, `the chart in my words: ${JSON.stringify(charts)}`);
            const red = await obs.call(() => (document.querySelector('.workspace-leaf.mod-active [data-etz-item="C1"]')?.getAttribute('stroke') || '').includes('red'));
            assert(red, 'the bundle objective did not make the line red');
            // A changed word: the vault's charts that used it are offered for rewriting.
            await obs.call(() => app.plugins.plugins['easy-tikz'].openChartWords());
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.modal.etz-words')), { timeout: 3000, message: 'the chart words window' });
            await field('Your words for plot', 'curve of');
            await press('Done');
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.modal.etz-dialog')), { timeout: 5000, message: 'the offer to rewrite' });
            await press('Rewrite', '.modal.etz-dialog');
            await obs.waitFor(async () => /curve of f\(x\)/.test(await obs.readNote(wordsNote)), { timeout: 5000, message: 'the rewritten note' });
            assert(/draw 2x \+ 3y = 6, objective/.test(await obs.readNote(wordsNote)), 'the rewrite touched a line without the changed word');
            // Back to the built-in words only; the note keeps its words (Not now).
            await obs.call(() => app.plugins.plugins['easy-tikz'].openChartWords());
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.modal.etz-words')), { timeout: 3000, message: 'the chart words window' });
            await field('Your words for plot', '');
            await obs.call(() => document.querySelectorAll('.modal.etz-words .etz-words-bundle button')[0]?.click());
            await press('Done');
            await obs.waitFor(() => obs.call(() => !!document.querySelector('.modal.etz-dialog')), { timeout: 5000, message: 'the offer to rewrite' });
            await press('Not now', '.modal.etz-dialog');
            const left = await obs.call(() => app.plugins.plugins['easy-tikz'].data.chartWords);
            assert(!Object.keys(left.words).length && !left.bundles.length, `words left over: ${JSON.stringify(left)}`);
        });
        await check('live: an empty block shows nothing under it, and its first line makes the chart appear', async () => {
            const emptyNote = 'Empty block';
            // Lines 0-4; line 3 is the empty line in the block.
            await obs.writeNote(emptyNote, 'A chart to come:\n\n```easy-tikz\n\n```\n');
            await obs.openNote(emptyNote, { mode: 'live', cursor: 'end', charts: 0 });
            await obs.call(() => {
                const ed = app.workspace.activeEditor.editor;
                ed.setCursor({ line: 3, ch: 0 });
                ed.focus();
            });
            await obs.sleep(400);
            const under = () =>
                obs.call(() => {
                    const ed = document.querySelector('.workspace-leaf.mod-active .cm-editor');
                    return { chart: !!ed.querySelector('.etz-live .etz-inline svg'), error: !!ed.querySelector('.etz-live .tikz-block-error') };
                });
            const before = await under();
            assert(!before.chart && !before.error, `under the empty block: ${JSON.stringify(before)}`);
            await obs.type('size 12 x 6', { instant: true });
            await obs.waitFor(async () => (await under()).chart, { timeout: 4000, message: 'the chart under the block after its first line' });
        });
        await check('live: the chart sits under a block while you edit it, changes as you type, and hands over when you leave', async () => {
            const liveNote = 'Live chart';
            // Lines 0-8; line 5 is the empty line in the block.
            await obs.writeNote(liveNote, 'Typed in Live Preview:\n\n```easy-tikz\nshow x from 0 to 5 and y from 0 to 4.5\nshade where x + y <= 4 and x >= 0 and y >= 0\n\n```\n\nAfter.\n');
            await obs.openNote(liveNote, { mode: 'live', cursor: 'end' });
            const count = () =>
                obs.call(() => {
                    const ed = document.querySelector('.workspace-leaf.mod-active .cm-editor');
                    return { live: ed.querySelectorAll('.etz-live .etz-inline svg').length, all: ed.querySelectorAll('.etz-inline').length, optimum: !!ed.querySelector('.etz-live [data-etz-item="P1"]') };
                });
            let c = await count();
            assert(c.live === 0 && c.all === 1, `cursor outside the block: ${JSON.stringify(c)}`);
            await obs.call(() => {
                const ed = app.workspace.activeEditor.editor;
                ed.setCursor({ line: 5, ch: 0 });
                ed.focus();
            });
            await obs.waitFor(async () => (await count()).live === 1, { timeout: 4000, message: 'the chart under the block' });
            c = await count();
            assert(c.all === 1, `more than one chart while editing: ${JSON.stringify(c)}`);
            await obs.type('mark the maximum of 2x + 3y in the region', { instant: true });
            await obs.waitFor(async () => (await count()).optimum, { timeout: 4000, message: 'the typed optimum in the chart under the block' });
            await obs.call(() => {
                const ed = app.workspace.activeEditor.editor;
                ed.setCursor({ line: ed.lastLine(), ch: 0 });
            });
            await obs.waitFor(
                async () => {
                    const n = await count();
                    return n.live === 0 && n.all === 1;
                },
                { timeout: 4000, message: 'the chart Obsidian draws, alone again' }
            );
        });

        // 6.3.1: Charts as columns is off by default, also after an update from 6.3.0 (which saved its default, on, as
        // if chosen); switched on with the toggle it stays on after a reload. The column checks below run with it on.
        await check('setting (6.3.1): Charts as columns is off for a new install and after an update from 6.3.0 (an aligned chart only aligns, no + beside a centred one), and on once switched on, also after a reload', async () => {
            const note = 'Columns default';
            const block = ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 25', 'size 8 x 7', 'plot f(x) = x^2 in teal', 'set displayAlign = "right"', 'set displayWidth = 330', '```'].join('\n');
            await obs.writeNote(note, `${block}\nParagraph beside the chart, long enough to wrap over two or three lines of a column next to it.\n\nMore text.\n`);
            const state = () => obs.call((id) => ({ on: app.plugins.plugins[id].data.chartColumns, chosen: app.plugins.plugins[id].data.columnsChosen === true, columnsOn: app.plugins.plugins[id].columnsOn() }), PLUGIN_ID);
            const reload = async () => {
                await obs.call(async (id) => { await app.plugins.disablePlugin(id); await app.plugins.enablePlugin(id); }, PLUGIN_ID);
                await obs.waitFor(() => obs.call((id) => !!app.plugins.plugins[id]?.data, PLUGIN_ID), { timeout: 8000, message: 'the plugin loaded again' });
            };
            const fresh = await state();
            assert(fresh.on === false && !fresh.columnsOn, `a new install: ${JSON.stringify(fresh)}`);
            await obs.openNote(note, { mode: 'reading' });
            await obs.sleep(600);
            const parts = () => obs.call(() => document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .etz-col-text, .workspace-leaf.mod-active .markdown-reading-view .etz-col-host, .workspace-leaf.mod-active .etz-inline-stage.etz-col-addable').length);
            assert((await parts()) === 0, 'Reading view of a new install has column parts');
            // Data saved by 6.3.0: chartColumns true with no choice.
            await obs.call(async (id) => { const p = app.plugins.plugins[id]; const d = { ...p.data, chartColumns: true }; delete d.columnsChosen; await p.saveData(d); }, PLUGIN_ID);
            await reload();
            const updated = await state();
            assert(updated.on === false && !updated.columnsOn, `after an update from 6.3.0: ${JSON.stringify(updated)}`);
            // Switched on as the toggle does (the real click is in the setting check further down), then reloaded.
            await obs.call(async (id) => { const p = app.plugins.plugins[id]; p.data.chartColumns = true; p.data.columnsChosen = true; p.relayColumns(); await p.saveData(p.data); }, PLUGIN_ID);
            await reload();
            const chosen = await state();
            assert(chosen.on === true && chosen.chosen && chosen.columnsOn, `switched on and reloaded: ${JSON.stringify(chosen)}`);
            await obs.openNote(note, { mode: 'reading' });
            await obs.waitFor(async () => (await parts()) >= 1, { timeout: 5000, message: 'the column once switched on' });
            return `new ${JSON.stringify(fresh)}; from 6.3.0 ${JSON.stringify(updated)}; chosen ${JSON.stringify(chosen)}`;
        });

        // 6.3: resize like a pane, charts as columns, rows under a chart, through real pointer input.
        await check('columns (6.3): a chart aligned right is a column in Reading view and Live Preview; a drag on its left edge writes size, previewSize and the width once and keeps the letters\' size; the grip of the automatic end writes the end line, a double-click on its handle removes it; a row added with + is written as text below:', async () => {
            const note = 'Columns';
            const para = (n) => `Paragraph ${n} beside the chart, long enough to wrap over two or three lines of the column next to it.`;
            const block = ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 25', 'size 8 x 7', 'title "Beside"', 'plot f(x) = x^2 in teal', 'set displayAlign = "right"', 'set displayWidth = 330', '```'].join('\n');
            await obs.writeNote(note, `${block}\n${para(1)}\n\n${para(2)}\n\n${para(3)}\n\n---\n\nAfter the rule.\n`);
            await obs.openNote(note, { mode: 'reading' });
            const reading = '.workspace-leaf.mod-active .markdown-reading-view';
            const layout = () =>
                obs.call((root) => {
                    const sizer = document.querySelector(`${root} .markdown-preview-sizer`);
                    const host = sizer.querySelector('.etz-col-host');
                    const text = Array.from(sizer.querySelectorAll(':scope > div.etz-col-text'));
                    const box = sizer.querySelector('.etz-inline-box');
                    const tick = box ? Array.from(box.querySelectorAll('svg text')).find((t) => /^\d/.test(t.textContent || '')) : null;
                    return { host: !!host, hostHeight: host ? host.getBoundingClientRect().height : -1, text: text.length, narrow: text.length ? text[0].clientWidth : 0, full: sizer.getBoundingClientRect().width, tick: tick ? tick.getBoundingClientRect().height : 0, width: box ? box.getBoundingClientRect().width : 0 };
                }, reading);
            await obs.waitFor(async () => (await layout()).text >= 1, { timeout: 5000, message: 'the column in Reading view' });
            const a = await layout();
            assert(a.host && a.hostHeight === 0 && a.narrow < a.full - 300, `Reading view: ${JSON.stringify(a)}`);
            // A real drag on the left edge, 50 px further left.
            const box = await obs.call((root) => { const r = document.querySelector(`${root} .etz-inline`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 60 }; }, reading);
            await obs.mouse.move(box, { steps: 3 });
            await obs.sleep(200);
            const edge = await obs.call((root) => { const r = document.querySelector(`${root} .etz-resize-w`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, reading);
            await obs.mouse.drag([edge, { x: edge.x - 50, y: edge.y }], { steps: 10 });
            await obs.waitFor(async () => /displayWidth = 380/.test(await obs.readNote(note)), { timeout: 5000, message: 'the resize written into the note' });
            const text = await obs.readNote(note);
            assert(/^size 9\.2 x 7$/m.test(text) && /^set previewSize = \d+$/m.test(text), `the block after the drag: ${text.slice(0, 260)}`);
            await obs.waitFor(async () => Math.round((await layout()).width) === 380, { timeout: 5000, message: 'the chart drawn again at 380 px' });
            await obs.sleep(300);
            const b = await layout();
            assert(Math.abs(b.tick - a.tick) < 0.6, `the numbers changed size: ${a.tick} -> ${b.tick}`);
            // The column ends by itself: no end line, no handle, a grip at the bottom of the dividing line. Dragging the
            // grip up one block writes the end line; a double-click on the handle that then shows removes it.
            const ends = () =>
                obs.call((root) => {
                    const layer = document.querySelector(`${root} .etz-col-layer`);
                    const shown = (s) => !!layer && getComputedStyle(layer.querySelector(s)).display !== 'none';
                    return { end: shown('.etz-col-end'), handle: shown('.etz-col-handle'), grip: shown('.etz-col-end-grip') };
                }, reading);
            await obs.mouse.move({ x: box.x - 200, y: box.y + 40 }, { steps: 3 });
            await obs.sleep(250);
            const auto = await ends();
            assert(!auto.end && !auto.handle && auto.grip, `a column that ends by itself shows ${JSON.stringify(auto)}`);
            const grip = await obs.call((root) => { const r = document.querySelector(`${root} .etz-col-end-grip`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, reading);
            const beside = b.text;
            await obs.mouse.move(grip, { steps: 2 });
            await obs.mouse.down();
            for (let y = grip.y; y > grip.y - 400 && (await layout()).text >= beside; y -= 8) await obs.mouse.move({ x: grip.x, y }, { steps: 1 });
            await obs.mouse.up();
            await obs.waitFor(async () => /\n%% column end %%\n/.test(await obs.readNote(note)), { timeout: 5000, message: 'the end line written by the grip' });
            await obs.sleep(400);
            await obs.mouse.move({ x: box.x - 200, y: box.y + 40 }, { steps: 3 });
            await obs.sleep(250);
            const put = await ends();
            assert(put.end && put.handle && !put.grip, `a column with an end line shows ${JSON.stringify(put)}`);
            const handle = await obs.call((root) => { const r = document.querySelector(`${root} .etz-col-handle`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, reading);
            await obs.mouse.click(handle, { count: 2 });
            await obs.waitFor(async () => !/column end/.test(await obs.readNote(note)), { timeout: 5000, message: 'the end line removed by a double-click' });
            // Live Preview: the chart in the editor's layer, the lines beside it narrower.
            await obs.openNote(note, { mode: 'live', cursor: 'end' });
            const live = () =>
                obs.call(() => {
                    const ed = document.querySelector('.workspace-leaf.mod-active .markdown-source-view .cm-editor');
                    return { layer: ed.querySelectorAll('.etz-col-overlay .etz-inline-box > svg').length, lines: ed.querySelectorAll('.cm-line.etz-col-line').length };
                });
            await obs.waitFor(async () => { const l = await live(); return l.layer === 1 && l.lines >= 3; }, { timeout: 5000, message: 'the column in Live Preview' });
            // The + under the chart adds a row; typing and Escape write it.
            const chart = await obs.call(() => { const r = document.querySelector('.workspace-leaf.mod-active .etz-col-overlay .etz-inline').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 20 }; });
            await obs.mouse.move(chart, { steps: 3 });
            await obs.sleep(200);
            const plus = await obs.call(() => { const r = document.querySelector('.workspace-leaf.mod-active .etz-col-overlay .etz-rows-add').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
            await obs.mouse.move({ x: plus.x, y: plus.y - 10 }, { steps: 2 });
            await obs.mouse.click(plus);
            await obs.waitFor(() => obs.call(() => document.activeElement && document.activeElement.tagName === 'TEXTAREA'), { timeout: 3000, message: 'the new row open for writing' });
            await obs.type('A row with $x^2$.');
            await obs.key('Escape');
            await obs.waitFor(async () => (await obs.readNote(note)).includes('text below:\nA row with $x^2$.\n```'), { timeout: 5000, message: 'the row written into the block' });
            return `Reading view: text ${Math.round(a.narrow)} of ${Math.round(a.full)} px; numbers ${a.tick.toFixed(1)} -> ${b.tick.toFixed(1)} px`;
        });

        // 6.3.6: which text is beside a chart: whole paragraphs of its section, from below first, then from above.
        await check('columns (6.3.6): the text above a chart sits beside it when its section has none below, the next heading starts under the chart, a long paragraph goes on under the chart at the note\'s width, and the grip at the top writes the start line, which a double-click removes (Reading view and Live Preview)', async () => {
            const note = 'Columns section';
            const para = (n, k = 1) => `Paragraph ${n} ${'explains what the chart shows and runs over a few lines of the column beside it. '.repeat(k).trim()}`;
            const block = ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 25', 'size 8 x 7', 'plot f(x) = x^2 in teal', 'set displayAlign = "right"', 'set displayWidth = 340', '```'].join('\n');
            const above = `## First\n\n${para(1)}\n\n${para(2)}\n\n${para(3)}\n\n${block}\n\n## Second\n\n${para(4)}\n`;
            const long = `## First\n\n${block}\n\n${para('long', 14)}\n\n## Second\n\n${para(4)}\n`;
            // Where the chart is, and the rows of each block's text (the first line that starts with the words).
            const rows = (words) =>
                obs.call((words) => {
                    const view = document.querySelector('.workspace-leaf.mod-active .view-content');
                    const root = Array.from(view.querySelectorAll('.cm-content, .markdown-preview-sizer')).find((e) => e.offsetParent !== null);
                    const chart = Array.from(view.querySelectorAll('.etz-inline')).find((e) => e.offsetParent !== null);
                    if (!root || !chart) return null;
                    const c = chart.getBoundingClientRect();
                    const out = { chart: { top: c.top, bottom: c.bottom, left: c.left, right: c.right } };
                    for (const w of words) {
                        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
                        while (walk.nextNode()) {
                            const t = walk.currentNode;
                            if (!t.data.startsWith(w)) continue;
                            const range = document.createRange();
                            // The whole line: CodeMirror splits a long one into text nodes of 512 characters.
                            range.selectNodeContents(t.parentElement.closest('.cm-line, p, h2') ?? t);
                            const r = Array.from(range.getClientRects()).filter((x) => x.width > 1);
                            out[w] = { top: r[0].top, bottom: r[r.length - 1].bottom, beside: Math.max(...r.filter((x) => x.top < c.bottom - 4).map((x) => x.right), 0), under: Math.max(...r.filter((x) => x.top >= c.bottom - 4).map((x) => x.right), 0) };
                            break;
                        }
                    }
                    return out;
                }, words);
            const centre = (sel) =>
                obs.call((sel) => {
                    const el = Array.from(document.querySelectorAll(`.workspace-leaf.mod-active .view-content ${sel}`)).find((e) => e.offsetParent !== null);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                }, sel);
            const said = [];
            for (const mode of ['reading', 'live']) {
                const seen = [];
                await obs.writeNote(note, above);
                await obs.openNote(note, { mode, cursor: 'start' });
                const words = ['Paragraph 1', 'Paragraph 3', 'Second', 'Paragraph 4'];
                const level = (r) => !!r && !!r['Paragraph 1'] && Math.abs(r['Paragraph 1'].top - r.chart.top) < 14;
                await obs.waitFor(async () => level(await rows(words)), { timeout: 6000, message: `${mode}: the chart level with the first paragraph above it` });
                await obs.sleep(400);
                let r = await rows(words);
                assert(level(r) && r['Paragraph 3'].beside < r.chart.left && r['Second'].top >= r.chart.bottom - 4, `${mode}, text above: ${JSON.stringify(r)}`);
                // The grip at the top, one block down: the start line; the chart goes with it.
                await obs.mouse.move({ x: r.chart.left - 120, y: r.chart.top + 60 }, { steps: 3 });
                await obs.sleep(250);
                const grip = await centre('.etz-col-start-grip');
                assert(grip, `${mode}: no grip at the top of the column`);
                const first = r.chart.top;
                await obs.mouse.move(grip, { steps: 2 });
                await obs.mouse.down();
                for (let y = grip.y; y < grip.y + 300 && (await rows(words)).chart.top < first + 20; y += 8) await obs.mouse.move({ x: grip.x, y }, { steps: 1 });
                await obs.mouse.up();
                await obs.waitFor(async () => /\n\n%% column start %%\n\nParagraph 2/.test(await obs.readNote(note)), { timeout: 5000, message: `${mode}: the start line written by the grip` });
                await obs.sleep(900);
                r = await rows([...words, 'Paragraph 2']);
                assert(Math.abs(r['Paragraph 2'].top - r.chart.top) < 14 && r['Paragraph 1'].beside > r.chart.left, `${mode}, start line: ${JSON.stringify(r)}`);
                await obs.mouse.move({ x: r.chart.left - 120, y: r.chart.top + 60 }, { steps: 3 });
                await obs.sleep(250);
                await obs.mouse.click(await centre('.etz-col-start-grip'), { count: 2 });
                await obs.waitFor(async () => (await obs.readNote(note)) === above, { timeout: 5000, message: `${mode}: the note as it was after a double-click on the grip` });
                seen.push('above');
                // A long paragraph after the chart.
                await obs.mouse.move({ x: 4, y: 4 }, { steps: 2 });
                await obs.writeNote(note, long);
                await obs.openNote(note, { mode, cursor: 'start' });
                const flows = (q) => !!q && !!q['Paragraph long'] && q['Paragraph long'].under > q.chart.left + 40;
                await obs.waitFor(async () => flows(await rows(['Paragraph long', 'Second'])), { timeout: 6000, message: `${mode}: the long paragraph under the chart` });
                await obs.sleep(400);
                r = await rows(['Paragraph long', 'Second']);
                assert(r['Paragraph long'].beside < r.chart.left && r['Paragraph long'].top < r.chart.top + 14 && r['Second'].top >= r['Paragraph long'].bottom, `${mode}, long paragraph: ${JSON.stringify(r)}`);
                seen.push('long');
                said.push(`${mode}: ${seen.join(', ')}`);
            }
            return said.join('; ');
        });

        // 6.3.6: scrolling past columns moves the text by what is scrolled: no height of a column is guessed wrong.
        await check('columns (6.3.6): scrolling through a note with six columns moves the text exactly as far as the scroll, down and up (Reading view and Live Preview)', async () => {
            const note = 'Columns scroll';
            const para = 'The text of this part explains what its chart shows and runs over a few lines of the column beside it. '.repeat(5).trim();
            const block = (side) => ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 25', 'size 8 x 7', 'plot f(x) = x^2 in teal', `set displayAlign = "${side}"`, 'set displayWidth = 340', '```'].join('\n');
            const text = Array.from({ length: 6 }, (_, k) => `## Part ${k + 1}\n\n${k % 2 ? `${para}\n\n${block('left')}` : `${block('right')}\n\n${para} ${para}`}\n\n`).join('');
            await obs.writeNote(note, text);
            const out = [];
            for (const mode of ['reading', 'live']) {
                await obs.openNote(note, { mode, cursor: 'start', charts: 1 });
                await obs.sleep(1500);
                const jumps = [];
                for (const dir of [1, -1]) {
                    for (let k = 0; k < 24; k++) {
                        const off = await obs.call(async (live, d) => {
                            const box = document.querySelector(`.workspace-leaf.mod-active ${live ? '.cm-scroller' : '.markdown-reading-view .markdown-preview-view'}`);
                            const r = box.getBoundingClientRect();
                            let el = null;
                            for (let y = r.top + r.height / 2; y < r.bottom && !el; y += 9) {
                                const hit = document.elementFromPoint(r.left + r.width / 2, y)?.closest('.cm-line, .markdown-preview-sizer > div');
                                if (hit && hit.textContent.trim()) el = hit;
                            }
                            if (!el) return 0;
                            const top = el.getBoundingClientRect().top;
                            const from = box.scrollTop;
                            box.scrollTop += d;
                            for (let i = 0; i < 5; i++) await new Promise((ok) => requestAnimationFrame(ok));
                            const end = box.scrollTop < 1 || box.scrollTop > box.scrollHeight - box.clientHeight - 2 || box.scrollTop === from;
                            return end || !el.isConnected ? 0 : Math.round(el.getBoundingClientRect().top - top + d);
                        }, mode === 'live', dir * 150);
                        if (Math.abs(off) > 2) jumps.push(`${dir > 0 ? 'down' : 'up'} ${k}: ${off} px`);
                    }
                }
                // The first pass over drawn charts may correct a guess once (as without columns); more is a fault.
                assert(jumps.length <= 1, `${mode}: the text jumped while scrolling: ${jumps.join(', ')}`);
                out.push(`${mode}: ${jumps.length} jumps`);
            }
            return out.join(', ');
        });

        // 6.3: the text beside a chart keeps the column's width in every state, also under a theme's rules for the
        // note's blocks. Minimal's `.markdown-source-view.mod-cm6 .cm-embed-block:hover { border: 0 }` took the side
        // border of a $$ formula while the pointer was on it (the formula moved under the chart), and its
        // `margin-inline: auto !important` on Reading view's sections took their side margin. A stand-in for both rules
        // is loaded after the plugin's styles, as a theme is.
        await check('columns (6.3): a $$ formula, a table and a callout in a column keep its width when the pointer is on them, at rest and after it leaves, also under a theme that resets the border of hovered blocks and the margins of sections (Live Preview and Reading view)', async () => {
            const note = 'Column blocks';
            const block = ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 25', 'size 8 x 11', 'plot f(x) = x^2 in teal', 'set displayAlign = "right"', 'set displayWidth = 340', '```'].join('\n');
            const body = ['The speed at one moment is the derivative of the distance with respect to time:', '', '$$v(t) = \\frac{ds}{dt} = \\lim_{\\Delta t \\to 0} \\frac{\\Delta s}{\\Delta t}$$', '', '| t | s |', '|---|---|', '| 1 | 1 |', '', '> [!note] A callout', '> With $s(t) = t^2$ inside.', '', 'More text after the callout.', ''].join('\n');
            await obs.writeNote(note, `The chart and the blocks beside it.\n\n${block}\n${body}`);
            await obs.call(() => {
                const style = document.head.createEl('style', { attr: { id: 'etz-smoke-theme' } });
                style.textContent = '.markdown-source-view.mod-cm6 .cm-embed-block:hover { border: 0; } .markdown-preview-view.is-readable-line-width .markdown-preview-sizer > div { margin-inline: auto !important; }';
            });
            try {
                await obs.openNote(note, { mode: 'live', cursor: 'start' });
                // Each block widget beside the chart, with the right edge of its content and of the column's text.
                const widgets = () =>
                    obs.call(() => {
                        const ed = document.querySelector('.workspace-leaf.mod-active .markdown-source-view .cm-editor');
                        const line = ed.querySelector('.cm-content > .cm-line.etz-col-line');
                        const text = line ? line.getBoundingClientRect().right - parseFloat(getComputedStyle(line).borderRightWidth) : null;
                        const out = {};
                        for (const [kind, sel] of [['math', '.math-block'], ['table', '.cm-table-widget'], ['callout', '.cm-callout']]) {
                            const el = ed.querySelector(`.cm-content > ${sel}`);
                            if (!el) continue;
                            const inner = el.querySelector('mjx-math, table, .callout') || el;
                            const r = inner.getBoundingClientRect();
                            out[kind] = { column: el.classList.contains('etz-col-block'), right: Math.round(r.right), x: r.left + Math.min(r.width / 2, 40), y: r.top + Math.min(r.height / 2, 16), hover: el.matches(':hover') };
                        }
                        return { text: text === null ? null : Math.round(text), layer: ed.querySelectorAll('.etz-col-overlay .etz-inline').length, out };
                    });
                await obs.waitFor(async () => { const w = await widgets(); return w.layer === 1 && Object.values(w.out).filter((b) => b.column).length === 3; }, { timeout: 6000, message: 'the formula, the table and the callout in the column' });
                const inside = (w, kind, state) => {
                    const b = w.out[kind];
                    assert(b && b.column, `Live Preview, ${state}: the ${kind} is not in the column: ${JSON.stringify(w)}`);
                    assert(b.right <= w.text + 1, `Live Preview, ${state}: the ${kind} reaches ${b.right} px, past the column's text (${w.text} px)`);
                };
                const rest = await widgets();
                for (const kind of ['math', 'table', 'callout']) inside(rest, kind, 'at rest');
                for (const kind of ['math', 'table', 'callout']) {
                    const at = (await widgets()).out[kind];
                    await obs.mouse.move({ x: at.x - 60, y: at.y - 30 }, { steps: 2 });
                    await obs.mouse.move({ x: at.x, y: at.y }, { steps: 4 });
                    await obs.sleep(450);
                    const hovered = await widgets();
                    assert(hovered.out[kind].hover, `the pointer is not on the ${kind}`);
                    inside(hovered, kind, 'with the pointer on it');
                }
                await obs.mouse.move({ x: 4, y: 4 }, { steps: 2 });
                await obs.sleep(300);
                for (const kind of ['math', 'table', 'callout']) inside(await widgets(), kind, 'after the pointer left');
                // Reading view: the sections beside the chart, under the same stand-in.
                await obs.openNote(note, { mode: 'reading' });
                const reading = () =>
                    obs.call(() => {
                        const s = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .markdown-preview-sizer');
                        const chart = s.querySelector('.etz-inline');
                        const math = s.querySelector('mjx-container[display="true"] mjx-math');
                        const sec = math ? math.closest('.markdown-preview-section > div') : null;
                        const r = math ? math.getBoundingClientRect() : null;
                        return { chart: chart ? Math.round(chart.getBoundingClientRect().left) : null, right: r ? Math.round(r.right) : null, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, column: !!sec && sec.classList.contains('etz-col-text') };
                    });
                await obs.waitFor(async () => (await reading()).column, { timeout: 5000, message: 'the formula in the column in Reading view' });
                const r0 = await reading();
                assert(r0.right < r0.chart, `Reading view: the formula reaches ${r0.right} px, under the chart at ${r0.chart} px`);
                await obs.mouse.move({ x: r0.x, y: r0.y }, { steps: 4 });
                await obs.sleep(450);
                const r1 = await reading();
                assert(r1.column && r1.right === r0.right, `Reading view, with the pointer on the formula: ${JSON.stringify(r1)} (was ${JSON.stringify(r0)})`);
                await obs.mouse.move({ x: 4, y: 4 }, { steps: 2 });
                return `Live Preview: formula ${rest.out.math.right}, table ${rest.out.table.right}, callout ${rest.out.callout.right} px within ${rest.text} px; Reading view: formula ${r0.right} px, chart from ${r0.chart} px`;
            } finally {
                await obs.call(() => document.getElementById('etz-smoke-theme')?.remove());
            }
        });

        // 6.3: Charts as columns, the one switch for the column feature, by a real click in the settings window.
        await check('setting (6.3): Charts as columns, switched off and on by a real click in the settings window, removes and restores the whole column feature at once (columns, column lines, end lines, the + of a centred chart and the + that adds a row; rows still show), and the settings search finds it by its aliases', async () => {
            const note = 'Columns setting';
            const para = (n) => `Paragraph ${n} beside the chart, long enough to wrap over two or three lines of the column next to it.`;
            const aside = ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 25', 'size 8 x 7', 'plot f(x) = x^2 in teal', 'set displayAlign = "right"', 'set displayWidth = 330', 'text below:', 'A row with $x^2$.', '```'].join('\n');
            const alone = ['```easy-tikz', 'show x from 0 to 5 and y from 0 to 5', 'size 6 x 4', 'plot g(x) = x in blue', 'set displayWidth = 300', '```'].join('\n');
            await obs.writeNote(note, `${aside}\n${para(1)}\n\n${para(2)}\n\n%% column end %%\n\n${para(3)}\n\n---\n\n${alone}\nAfter the centred chart.\n`);
            await obs.openNote(note, { mode: 'live', cursor: 'end' });
            const live = () =>
                obs.call((id) => {
                    const ed = document.querySelector('.workspace-leaf.mod-active .markdown-source-view .cm-editor');
                    const add = ed.querySelector('.etz-rows-add');
                    return {
                        on: app.plugins.plugins[id].data.chartColumns,
                        layer: ed.querySelectorAll('.etz-col-overlay .etz-inline').length,
                        lines: ed.querySelectorAll('.cm-line.etz-col-line').length,
                        end: ed.querySelectorAll('.cm-line.etz-col-end-line').length,
                        rows: ed.querySelectorAll('.etz-row').length,
                        add: !!add && getComputedStyle(add).display !== 'none',
                        plus: ed.querySelectorAll('.etz-inline-stage.etz-col-addable').length,
                    };
                }, PLUGIN_ID);
            await obs.waitFor(async () => { const l = await live(); return l.layer === 1 && l.lines >= 2 && l.plus === 1; }, { timeout: 6000, message: 'the column and the + of the centred chart' });
            const on = await live();
            assert(on.on === true && on.end === 1 && on.rows === 1 && on.add, `with the setting on: ${JSON.stringify(on)}`);
            // The settings window is a page of its own (Obsidian 1.15): open the plugin's tab there and click the toggle.
            await obs.call((id) => { app.setting.open(); app.setting.openTabById(id); }, PLUGIN_ID);
            let win = null;
            try {
                win = await connect({ port, match: (t) => t.type === 'page' && /^Settings/.test(t.title || ''), timeout: 8000 });
            } catch {
                win = null;
            }
            assert(win, 'no settings window to click in');
            try {
                await win.send('Runtime.enable');
                const toggle = () =>
                    win.call((name) => {
                        const item = Array.from(document.querySelectorAll('.setting-item')).find((s) => (s.querySelector('.setting-item-name')?.textContent || '').trim() === name);
                        if (!item) return null;
                        item.scrollIntoView({ block: 'center' });
                        const box = item.querySelector('.checkbox-container');
                        const b = box.getBoundingClientRect();
                        return { x: b.left + b.width / 2, y: b.top + b.height / 2, on: box.classList.contains('is-enabled') };
                    }, 'Charts as columns');
                const click = async (p) => {
                    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await win.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
                };
                await obs.waitFor(async () => !!(await toggle()), { timeout: 5000, message: 'the setting Charts as columns in the settings window' });
                const t0 = await toggle();
                assert(t0.on, 'the toggle shows on (switched on in the 6.3.1 check above)');
                await click(t0);
                await obs.waitFor(async () => { const l = await live(); return l.layer === 0 && l.lines === 0; }, { timeout: 4000, message: 'no column after the click' });
                const off = await live();
                assert(off.on === false && off.end === 0 && off.rows === 1 && !off.add && off.plus === 0, `with the setting off: ${JSON.stringify(off)}`);
                // The settings search finds it by its aliases.
                const found = [];
                for (const q of ['side by side', 'rows', '段組み']) {
                    const hits = await win.call((q) => {
                        const input = document.querySelector('input[type="search"]');
                        input.value = q;
                        input.dispatchEvent(new Event('input', { bubbles: true }));
                        return new Promise((r) => setTimeout(() => r(Array.from(document.querySelectorAll('.setting-item-name')).map((n) => (n.textContent || '').trim())), 300));
                    }, q);
                    assert(hits.includes('Charts as columns'), `the search "${q}" does not find Charts as columns: ${hits.slice(0, 8).join(', ')}`);
                    found.push(q);
                }
                await win.call(() => {
                    const input = document.querySelector('input[type="search"]');
                    input.value = '';
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                });
                await obs.sleep(300);
                // Reading view, off: no section beside the chart.
                await obs.openNote(note, { mode: 'reading' });
                const text = await obs.call(() => document.querySelectorAll('.workspace-leaf.mod-active .markdown-reading-view .etz-col-text, .workspace-leaf.mod-active .markdown-reading-view .etz-col-host').length);
                assert(text === 0, `Reading view with the setting off has ${text} column parts`);
                await obs.openNote(note, { mode: 'live', cursor: 'end' });
                await click(await toggle());
                await obs.waitFor(async () => { const l = await live(); return l.layer === 1 && l.lines >= 2 && l.plus === 1 && l.end === 1 && l.add; }, { timeout: 5000, message: 'the column again after the second click' });
                return `on ${JSON.stringify(on)}; off ${JSON.stringify(off)}; search: ${found.join(', ')}`;
            } finally {
                win.close();
                await obs.call(() => app.setting.close());
            }
        });

        await check('dark theme: the editor opens and draws', async () => {
            await obs.setTheme('dark');
            await obs.openEditor({ chart: lp.data });
            assert((await obs.issues()).length === 0, 'issues in the dark theme');
            assert((await obs.previewInfo()).shapes > 8, 'the preview looks empty');
            await obs.closeEditor();
            await obs.setTheme('light');
        });

        await check('Japanese: the editor, a note\'s problem line and the settings speak Japanese, and the chart language stays English', async () => {
            const japanese = /[぀-ヿ一-龯]/;
            const setLanguage = async (value) => {
                fs.writeFileSync(dataFile(), JSON.stringify({ ...(readData() || {}), interfaceLanguage: value }, null, 2));
                await reloadPlugin();
            };
            await setLanguage('ja');
            try {
                await obs.openEditor({ chart: lp.data });
                const ui = await obs.call(() => {
                    const m = window.__etzMedia.requireEditor().modalEl;
                    return {
                        tabs: Array.from(m.querySelectorAll('.etz-tab .etz-tab-text')).map((t) => (t.textContent || '').trim()),
                        buttons: Array.from(m.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean),
                    };
                });
                assert(ui.tabs.includes('作成') && ui.tabs.includes('ヘルプ'), `tab labels: ${ui.tabs.join(', ')}`);
                assert(ui.buttons.includes('ノートに挿入'), `no button ノートに挿入 among: ${ui.buttons.slice(0, 12).join(', ')}`);
                assert((await obs.issues()).length === 0, 'the Linear program example has issues in Japanese');
                await obs.closeEditor();
                // A block in the chart language draws as in English; only what the plugin says about it is Japanese.
                await obs.writeNote('Japanese note', textBlock(handWritten));
                await obs.openNote('Japanese note', { mode: 'reading' });
                const charts = await obs.noteCharts();
                assert(charts.length === 1 && charts[0].drawn, `rendered charts: ${JSON.stringify(charts)}`);
                const problem = charts[0].issues || '';
                assert(japanese.test(problem) && problem.includes('sparkly') && !/unknown option/.test(problem), `problem line: "${problem}"`);
                // What the settings show: the definitions the plugin gives Obsidian's settings window.
                const settings = await obs.call((id) => {
                    const tab = (app.setting.pluginTabs || []).find((t) => t.id === id);
                    return tab && typeof tab.getSettingDefinitions === 'function' ? JSON.stringify(tab.getSettingDefinitions()) : '';
                }, PLUGIN_ID);
                assert(settings.includes('表示言語') && settings.includes('グラフの色'), `the settings do not show 表示言語 and グラフの色: ${settings.slice(0, 160)}`);
                return problem;
            } finally {
                await setLanguage('auto');
                await obs.openEditor({ chart: lp.data });
                const tab = await obs.call(() => (window.__etzMedia.requireEditor().modalEl.querySelector('.etz-tab.is-active .etz-tab-text') || { textContent: '' }).textContent.trim());
                await obs.closeEditor();
                assert(tab === 'Build', `back in English the first tab says "${tab}"`);
            }
        });

        // 6.2.1: the axes one by one, through the settings window's own path (setControlValue: saved, set, open charts drawn again).
        await check('axes one by one (6.2.1): Classic + Axis numbers Small draws smaller numbers than Classic alone, with its arrowheads and the names x and y', async () => {
            const note = 'Axes one by one';
            const block = ['```easy-tikz', 'show x from -3 to 3 and y from -1 to 5', 'axes in the middle', 'plot f(x) = x^2 in blue', 'plot t(x) = 2x - 1 in red, dashed', 'P: mark (1, 1), labelled "P"', '```'].join('\n');
            const setting = (key, value) => obs.call((id, k, v) => (app.setting.pluginTabs || []).find((t) => t.id === id).setControlValue(k, v), PLUGIN_ID, key, value);
            /** The axes of the chart in the note: the size and count of its numbers, its arrowheads and its names. */
            const axes = () =>
                obs.call(() => {
                    const g = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .etz-axes');
                    if (!g) return null;
                    const sizes = Array.from(g.querySelectorAll(':scope > text:not([data-etz-axis-name])')).map((t) => Number(t.getAttribute('font-size')));
                    return {
                        size: Math.max(...sizes),
                        numbers: sizes.length,
                        arrows: g.querySelectorAll('line[marker-end]').length,
                        names: Array.from(g.querySelectorAll('[data-etz-axis-name]')).map((e) => e.getAttribute('data-etz-axis-name')).sort().join(''),
                    };
                });
            await obs.writeNote(note, `Axes\n\n${block}\n`);
            try {
                await setting('chartLook', 'classic');
                await obs.openNote(note, { mode: 'reading' });
                await obs.waitFor(axes, { timeout: 5000, message: 'the chart in the note' });
                await obs.sleep(400);
                const classic = await axes();
                assert(classic.arrows === 2 && classic.names === 'xy' && classic.numbers >= 8, `Classic draws ${JSON.stringify(classic)}`);
                await setting('axisNumbers', 'small');
                assert((await obs.call((id) => app.plugins.plugins[id].data.axisNumbers, PLUGIN_ID)) === 'small', 'the setting is not stored');
                await obs.waitFor(async () => ((await axes()) || { size: Infinity }).size < classic.size, { timeout: 5000, message: 'the chart to draw again with smaller numbers' });
                await obs.sleep(400);
                const small = await axes();
                const ratio = small.size / classic.size;
                assert(Math.abs(ratio - 0.7) < 0.02, `numbers ${small.size} against ${classic.size} (${ratio.toFixed(2)}, 7 pt against 10 pt expected)`);
                assert(small.arrows === 2 && small.names === 'xy', `Classic + small numbers lost its arrowheads or names: ${JSON.stringify(small)}`);
                assert(small.numbers === classic.numbers, `the same numbers: ${small.numbers} against ${classic.numbers}`);
                // Back to As the look: the numbers of Classic again.
                await setting('axisNumbers', 'look');
                await obs.waitFor(async () => ((await axes()) || { size: 0 }).size === classic.size, { timeout: 5000, message: 'the numbers of Classic again' });
                return `numbers ${classic.size.toFixed(1)} -> ${small.size.toFixed(1)}, ${small.arrows} arrowheads, names ${small.names}`;
            } finally {
                await setting('axisNumbers', 'look');
                await setting('chartLook', 'clean');
            }
        });

        // 6.2.2: Covered numbers, through the settings window's own path, on the Student t density of the issue (y-axis in the
        // middle), square so its y numbers step by 0.05 and the curve covers 0.25 to 0.35 as in the developer's screenshot.
        await check('covered numbers (6.2.2): Hide leaves out the y numbers the t density covers; Show keeps every one, drawn over the curve with a halo; the chart\'s own line wins', async () => {
            const note = 'Covered numbers';
            const lines = [
                'show x from -5 to 5 and y from -0.05 to 0.45',
                'size 8 x 8',
                'axes in the middle',
                'with a grid',
                'title Student t PDF (df = {df})',
                'slider df from 1 to 30, starting at 5, in steps of 1',
                'plot f(x) = (gamma((df + 1) / 2) / (sqrt(df * pi) * gamma(df / 2))) * (1 + x^2 / df)^(-(df + 1) / 2) in blue, thick',
            ];
            const block = (extra) => ['```easy-tikz', ...lines, ...extra, '```'].join('\n');
            const setting = (key, value) => obs.call((id, k, v) => (app.setting.pluginTabs || []).find((t) => t.id === id).setControlValue(k, v), PLUGIN_ID, key, value);
            /** The y numbers of the chart in the note: those with the axes, those drawn over the curves (with their halo), and the order of the layers. */
            const numbers = () =>
                obs.call(() => {
                    const svg = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .block-language-easy-tikz svg');
                    const axes = svg && svg.querySelector(':scope > .etz-axes');
                    if (!axes) return null;
                    const y = (t) => t.getAttribute('text-anchor') === 'end';
                    const plain = Array.from(axes.querySelectorAll(':scope > text:not([data-etz-axis-name])')).filter(y).map((t) => t.textContent);
                    const front = svg.querySelector(':scope > .etz-covered-numbers');
                    const covered = front ? Array.from(front.querySelectorAll('text')).filter(y).map((t) => ({ text: t.textContent, halo: t.getAttribute('stroke'), order: t.getAttribute('paint-order'), width: Number(t.getAttribute('stroke-width')) })) : [];
                    const layers = Array.from(svg.children).map((c) => (c.getAttribute('class') || '').split(' ')[0]);
                    return { plain, covered, layers };
                });
            const num = (s) => Number(s.replace('\u2212', '-'));
            await obs.writeNote(note, `Covered numbers\n\n${block([])}\n`);
            try {
                await obs.openNote(note, { mode: 'reading' });
                await obs.waitFor(numbers, { timeout: 5000, message: 'the chart in the note' });
                await obs.sleep(400);
                // Hide (the default): some y numbers are left out, none is drawn over the curve.
                const hide = await numbers();
                assert(hide.covered.length === 0, `Hide draws covered numbers: ${JSON.stringify(hide.covered)}`);
                assert(!hide.plain.includes('0.3'), `Hide shows the 0.3 the curve covers: ${hide.plain}`);
                await setting('coveredNumbers', 'show');
                assert((await obs.call((id) => app.plugins.plugins[id].data.coveredNumbers, PLUGIN_ID)) === 'show', 'the setting is not stored');
                await obs.waitFor(async () => ((await numbers()) || { covered: [] }).covered.length > 0, { timeout: 5000, message: 'the chart to draw again with the covered numbers' });
                await obs.sleep(400);
                const show = await numbers();
                // Show: the numbers Hide left out are back, over the curve, each with a halo; together every y number but the 0 at the crossing.
                const all = [...show.plain, ...show.covered.map((c) => c.text)].map(num).sort((a, b) => a - b);
                const kept = hide.plain.map(num).sort((a, b) => a - b);
                assert(JSON.stringify(show.plain.map(num).sort((a, b) => a - b)) === JSON.stringify(kept), `Show moved the free numbers: ${show.plain} against ${hide.plain}`);
                assert(all.length === kept.length + show.covered.length && all.length > kept.length, `Hide left out ${all.length - kept.length} numbers: ${kept} against ${all}`);
                // With the 0 where the axes cross (left out in both), the y numbers of Show step evenly: none is missing.
                assert(all.every((v) => Math.abs(v) > 1e-9), 'the 0 where the axes cross stays out');
                const full = [...all, 0].sort((a, b) => a - b);
                const steps = full.slice(1).map((v, i) => Math.round((v - full[i]) * 1000) / 1000);
                assert(steps.every((d) => d === steps[0]), `a y number is missing in Show: ${all}`);
                for (const c of show.covered) assert(c.halo && c.order === 'stroke' && c.width > 0, `no halo on ${c.text}: ${JSON.stringify(c)}`);
                const at = (cls) => show.layers.indexOf(cls);
                assert(at('etz-covered-numbers') > at('etz-curves') && at('etz-curves') > at('etz-axes'), `layers: ${show.layers.join(', ')}`);
                // The chart's own line wins over the setting: hide covered numbers.
                await obs.writeNote(note, `Covered numbers\n\n${block(['hide covered numbers'])}\n`);
                await obs.waitFor(async () => ((await numbers()) || { covered: [1] }).covered.length === 0, { timeout: 5000, message: 'hide covered numbers to win over Show' });
                const own = await numbers();
                assert(JSON.stringify(own.plain.map(num).sort((a, b) => a - b)) === JSON.stringify(kept), `hide covered numbers draws ${own.plain}`);
                // Back to Hide: the same numbers as at first.
                await obs.writeNote(note, `Covered numbers\n\n${block([])}\n`);
                await setting('coveredNumbers', 'hide');
                await obs.waitFor(async () => {
                    const n = await numbers();
                    return n && n.covered.length === 0 && n.plain.length === hide.plain.length;
                }, { timeout: 5000, message: 'Hide again' });
                return `Hide: ${kept.length} y numbers; Show: ${all.length} (${show.covered.map((c) => c.text).join(', ')} over the curve)`;
            } finally {
                await setting('coveredNumbers', 'hide');
            }
        });

        // "What's new": who sees it, once, and what it does. Obsidian reloads a plugin after an update,
        // so each case writes data.json as that user would have it and reloads the plugin.
        const version = WHATS_NEW ? WHATS_NEW.WHATS_NEW_VERSION : null;
        const template = { name: 'Smoke parabola', is3D: false, expression: 'x^2', domain: '-2:2' };
        await check('what\'s new: data like a 3.x user\'s shows the popup once, with its title and all its slides', async () => {
            await obs.openNote('Start');
            // data.json as 3.19.x wrote it after a settings change: no record of the popup.
            fs.writeFileSync(dataFile(), JSON.stringify({ userTemplates: [template], invertDrag3D: false, maxSamples3D: 100, renderTikzBlocks: false, dragSensitivity2D: 1 }, null, 2));
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 5000, message: 'the popup to open after the plugin loaded' });
            const state = await whatsNewState();
            assert(state.count === 1, `${state.count} popups are open`);
            assert(state.title === WHATS_NEW.WHATS_NEW_TITLE, `the title is "${state.title}"`);
            // A slideshow of every slide (no record of a popup seen): one dot per slide, the newest first, and the film in the header.
            const all = WHATS_NEW.WHATS_NEW_SLIDES.length;
            assert(state.slides === 16 && state.slides === all && state.current === 0 && state.counter === `1 / ${all}`, `${state.slides} slides, slide ${state.current} shown, "${state.counter}"`);
            assert(state.slideTitle === 'Smarter chart columns', `the first slide is "${state.slideTitle}"`);
            assert(/^Watch the film\s*2:21$/.test(state.film), `the header's film button says "${state.film}"`);
            assert(state.blankIcons === 0, `${state.blankIcons} icons are blank (an icon id Obsidian does not know)`);
            // The pendulum's field (a slide of 6.0): its particles move on the live canvas.
            await whatsNewSlide(WHATS_NEW.WHATS_NEW_SLIDES.findIndex((x) => x.id === 'flow'));
            await obs.waitFor(async () => (await whatsNewState()).frame !== null, { timeout: 5000, message: 'the particles to be drawn' });
            const before = (await whatsNewState()).frame;
            await obs.sleep(400);
            const after = (await whatsNewState()).frame;
            assert(after !== before, 'the particles do not move');
            assert(state.players.length === 0, `a player is open: ${state.players.join(', ')}`);
            // Seen as soon as it opened, and nothing else of the user's data changed.
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            const data = readData();
            assert(data.maxSamples3D === 100 && data.userTemplates.length === 1 && data.userTemplates[0].name === template.name, `the user's data changed: ${JSON.stringify(data)}`);
            return `whatsNewSeen ${data.whatsNewSeen}`;
        });
        await check('what\'s new: the fractal slide responds to its slider and to play', async () => {
            const fractal = WHATS_NEW.WHATS_NEW_SLIDES.findIndex((x) => x.id === 'fractal');
            let state = await whatsNewSlide(fractal);
            assert(state.painted && state.value === -0.8, `the Julia set: painted ${state.painted}, a = ${state.value}`);
            const visible = '.modal.etz-whatsnew .etz-whatsnew-slide:not(.tikz-hidden)';
            const slide = (v) =>
                obs.call((value) => {
                    const input = document.querySelector('.modal.etz-whatsnew .etz-whatsnew-slide:not(.tikz-hidden) .etz-whatsnew-strip input[type=range]');
                    input.value = value;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }, String(v));
            await slide(-0.5);
            await obs.sleep(250);
            state = await whatsNewState();
            assert(state.value === -0.5 && state.painted, `at a = -0.5: value ${state.value}, painted ${state.painted}`);
            await slide(0.25);
            await obs.sleep(250);
            state = await whatsNewState();
            assert(state.value === 0.25 && state.painted, `at a = 0.25: value ${state.value}, painted ${state.painted}`);
            await obs.mouse.click(`${visible} .etz-live-play`);
            await obs.sleep(600);
            state = await whatsNewState();
            assert(state.playing === true, 'play is not pressed');
            assert(state.value !== 0.25, 'playing did not move the slider');
            await obs.mouse.click(`${visible} .etz-live-play`);
            await obs.sleep(250);
            state = await whatsNewState();
            const a = state.value;
            assert(state.playing === false, 'play is still pressed');
            assert(Number.isFinite(a) && Math.abs(a * 100 - Math.round(a * 100)) < 1e-9, `after play a = ${a} is not on the slider's step 0.01`);
            // A typed value outside -1..1 stops at the end.
            const typed = await obs.call(() => {
                const box = document.querySelector('.modal.etz-whatsnew .etz-whatsnew-slide:not(.tikz-hidden) .etz-whatsnew-strip .etz-slider-number');
                const range = document.querySelector('.modal.etz-whatsnew .etz-whatsnew-slide:not(.tikz-hidden) .etz-whatsnew-strip input[type=range]');
                box.focus();
                box.value = '5';
                box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                box.blur();
                return { box: box.value, max: range.max, value: range.value };
            });
            await obs.sleep(250);
            state = await whatsNewState();
            assert(typed.max === '1' && typed.value === '1' && typed.box === '1', `typing 5: ${JSON.stringify(typed)}`);
            assert(state.painted, 'at a = 1 the chart paints no plane');
            return `painted at -0.5 and 0.25, play stopped at a = ${a}, typing 5 gives 1`;
        });
        await check('what\'s new: Close removes it, and reloading the plugin does not show it again', async () => {
            await clickWhatsNewButton('Close');
            await obs.sleep(300);
            await reloadPlugin();
            const state = await whatsNewState();
            assert(state.count === 0, 'the popup opened a second time');
        });
        /** A picture of what the slide on screen draws (an SVG or a canvas), to tell whether it moves. */
        const stageFrame = () =>
            obs.call(() => {
                const slide = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-slide')).find((x) => !x.classList.contains('tikz-hidden'));
                const box = slide && slide.querySelector('.etz-whatsnew-chart');
                if (!box) return null;
                const canvas = box.querySelector('canvas');
                let text = '';
                try {
                    text = canvas ? canvas.toDataURL() : (box.querySelector('svg') || { outerHTML: '' }).outerHTML;
                } catch {
                    text = '';
                }
                let h = 0;
                for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
                return `${text.length}:${h}`;
            });
        // 6.3: an update shows only the slides newer than the popup the user saw last.
        // 6.3.6: an update from 6.3.4 or 6.3.5 shows the one slide of 6.3.6: the text beside a chart stays in its section (a picture).
        await check('what\'s new: an update from 6.3.5 (the popup of 6.3.4 seen) shows only the slide of 6.3.6, titled What\'s new in 6.3.6: smarter chart columns, with its picture', async () => {
            fs.writeFileSync(dataFile(), JSON.stringify({ userTemplates: [template], dragTipSeen: true, showWhatsNew: true, whatsNewSeen: '6.3.4' }, null, 2));
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 5000, message: 'the popup to open after the update from 6.3.5' });
            const news = WHATS_NEW.slidesFor('6.3.4');
            const state = await whatsNewState();
            assert(news.map((x) => x.id).join(',') === 'sectionText' && state.slides === 1, `${news.map((x) => x.id)}: ${state.slides} slides`);
            assert(state.title === "What's new in 6.3.6", `the title is "${state.title}"`);
            assert(state.slideTitle === 'Smarter chart columns' && !state.tryIt, `the slide: ${JSON.stringify({ title: state.slideTitle, tryIt: state.tryIt })}`);
            await obs.waitFor(async () => ((await whatsNewState()).picture || { width: 0 }).width > 0, { timeout: 3000, message: 'the picture of the slide to load' });
            const pic = (await whatsNewState()).picture;
            assert(pic.width === 2560 && pic.height === 1440 && pic.src === 'data:image/webp;base64,' && pic.alt.length > 30, `the picture: ${JSON.stringify(pic)}`);
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            await clickWhatsNewButton('Close');
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened a second time');
            return `${state.slideTitle}; ${pic.width} x ${pic.height}`;
        });
        // 6.3.3: an update from 6.3.1 or 6.3.2 shows the slides of 6.3.3, 6.3.4 and 6.3.6 (three pictures).
        await check('what\'s new: an update from 6.3.2 (the popup of 6.3.1 seen) shows the slides of 6.3.6, 6.3.4 and 6.3.3, titled What\'s new in 6.3, each with its picture', async () => {
            fs.writeFileSync(dataFile(), JSON.stringify({ userTemplates: [template], dragTipSeen: true, showWhatsNew: true, whatsNewSeen: '6.3.1' }, null, 2));
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 5000, message: 'the popup to open after the update from 6.3.2' });
            const news = WHATS_NEW.slidesFor('6.3.1');
            let state = await whatsNewState();
            assert(news.map((x) => x.id).join(',') === 'sectionText,complex,formulaMarks' && state.slides === 3 && state.counter === '1 / 3', `${news.map((x) => x.id)}: ${state.slides} slides, "${state.counter}"`);
            assert(state.title === "What's new in 6.3", `the title is "${state.title}"`);
            const titles = [];
            for (let k = 0; k < 3; k++) {
                state = await whatsNewSlide(k);
                assert(state.slideTitle === news[k].title && !state.tryIt, `slide ${k + 1}: ${JSON.stringify({ title: state.slideTitle, tryIt: state.tryIt })}`);
                await obs.waitFor(async () => ((await whatsNewState()).picture || { width: 0 }).width > 0, { timeout: 3000, message: `the picture of ${news[k].id} to load` });
                const pic = (await whatsNewState()).picture;
                assert(pic.width === 2560 && pic.height === 1440 && pic.src === 'data:image/webp;base64,' && pic.alt.length > 30, `${news[k].id}: ${JSON.stringify(pic)}`);
                titles.push(state.slideTitle);
            }
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            await clickWhatsNewButton('Close');
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened a second time');
            return titles.join(', ');
        });
        // 6.3.1: an update from 6.3.0 shows the slides of 6.3.1 too: axis name places (a live chart) and charts as columns (now a setting, off by default).
        await check('what\'s new: an update from 6.3.0 (its popup seen) shows only the slides after it, titled What\'s new in 6.3: the ones of 6.3.6, 6.3.4 and 6.3.3, then axis name places drawn live with the x name under the numbers, then charts as columns', async () => {
            fs.writeFileSync(dataFile(), JSON.stringify({ userTemplates: [template], dragTipSeen: true, showWhatsNew: true, whatsNewSeen: '6.3.0' }, null, 2));
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 5000, message: 'the popup to open after the update from 6.3.0' });
            const news = WHATS_NEW.slidesFor('6.3.0');
            let state = await whatsNewState();
            assert(news.map((x) => x.id).join(',') === 'sectionText,complex,formulaMarks,axisNames,columns' && state.slides === 5 && state.counter === '1 / 5', `${news.map((x) => x.id)}: ${state.slides} slides, "${state.counter}"`);
            assert(state.title === "What's new in 6.3", `the title is "${state.title}"`);
            assert(state.slideTitle === news[0].title, `slide 1 is "${state.slideTitle}"`);
            state = await whatsNewSlide(3);
            assert(state.slideTitle === news[3].title && state.chart && state.tryIt, `slide 4: ${JSON.stringify({ title: state.slideTitle, chart: state.chart, tryIt: state.tryIt })}`);
            // The x name of the live chart stands under the plot, the y name is turned.
            const placed = await obs.call(() => {
                const slide = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-slide')).find((x) => !x.classList.contains('tikz-hidden'));
                const svg = slide && slide.querySelector('.etz-whatsnew-chart svg');
                if (!svg) return null;
                const r = (e) => (e ? e.getBoundingClientRect() : null);
                const x = r(svg.querySelector('[data-etz-place="x axis name"]'));
                const y = r(svg.querySelector('[data-etz-place="y axis name"]'));
                const s = svg.getBoundingClientRect();
                return x && y ? { xBelow: (x.top - s.top) / s.height, xMiddle: ((x.left + x.right) / 2 - s.left) / s.width, yTurned: y.height > y.width } : null;
            });
            assert(placed && placed.xBelow > 0.8 && placed.xMiddle > 0.35 && placed.xMiddle < 0.65 && placed.yTurned, `the axis names of the slide: ${JSON.stringify(placed)}`);
            state = await whatsNewSlide(4);
            assert(state.slideTitle === news[4].title, `slide 5 is "${state.slideTitle}"`);
            await obs.waitFor(async () => ((await whatsNewState()).picture || { width: 0 }).width > 0, { timeout: 3000, message: 'the picture of the columns slide to load' });
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            await clickWhatsNewButton('Close');
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened a second time');
            return `${news.map((x) => x.title).join(', ')}; x name at ${Math.round(placed.xBelow * 100)} % of the height`;
        });
        await check('what\'s new: an update from 6.2.5 (the popup of 6.0 seen) shows only the nine slides of 6.3 and its patches, newest first, titled What\'s new in 6.3, without the film; each picture loads, the axis names chart draws and the surface turns', async () => {
            fs.writeFileSync(dataFile(), JSON.stringify({ userTemplates: [template], dragTipSeen: true, showWhatsNew: true, whatsNewSeen: '6.0.0' }, null, 2));
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 5000, message: 'the popup to open after the update' });
            const news = WHATS_NEW.slidesFor('6.0.0');
            let state = await whatsNewState();
            assert(news.length === 9 && state.slides === 9 && state.current === 0 && state.counter === '1 / 9', `${state.slides} slides, "${state.counter}"`);
            assert(state.title === "What's new in 6.3", `the title is "${state.title}"`);
            assert(state.film === '', `the header has the film: "${state.film}"`);
            assert(state.blankIcons === 0, `${state.blankIcons} icons are blank`);
            const seen = [];
            for (let i = 0; i < news.length; i++) {
                state = await whatsNewSlide(i);
                assert(state.slideTitle === news[i].title, `slide ${i + 1} is "${state.slideTitle}", expected "${news[i].title}"`);
                if (news[i].picture) {
                    await obs.waitFor(async () => ((await whatsNewState()).picture || { width: 0 }).width > 0, { timeout: 3000, message: `the picture of ${news[i].id} to load` });
                    const pic = (await whatsNewState()).picture;
                    assert(pic.width === 2560 && pic.height === 1440 && pic.src === 'data:image/webp;base64,', `${news[i].id}: ${JSON.stringify(pic)}`);
                    assert(pic.alt.length > 30, `${news[i].id}: alt text "${pic.alt}"`);
                    seen.push(news[i].id);
                } else if (news[i].id === 'axisNames') {
                    // 6.3.1: a still 2D chart.
                    assert(state.chart, `${news[i].id}: no live chart`);
                    seen.push(`${news[i].id} (drawn)`);
                } else {
                    assert(state.chart, `${news[i].id}: no live chart`);
                    const a = await stageFrame();
                    await obs.sleep(500);
                    const b = await stageFrame();
                    assert(a && b && a !== b, `${news[i].id}: the surface does not turn`);
                    seen.push(`${news[i].id} (turns)`);
                }
                // Try it opens the editor where the slide has a chart: the labels slide and the surface.
                assert(state.tryIt === !!news[i].chart, `${news[i].id}: Try it ${state.tryIt}`);
            }
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            const data = readData();
            assert(data.userTemplates.length === 1 && data.userTemplates[0].name === template.name, `the user's data changed: ${JSON.stringify(data)}`);
            await clickWhatsNewButton('Close');
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened a second time');
            return seen.join(', ');
        });
        await check('what\'s new: an update from 5.x (the popup of 5.0 seen) shows all slides, titled with the name', async () => {
            fs.writeFileSync(dataFile(), JSON.stringify({ userTemplates: [template], dragTipSeen: true, whatsNewSeen: '5.0.0' }, null, 2));
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 5000, message: 'the popup to open after the update' });
            const state = await whatsNewState();
            const all = WHATS_NEW.WHATS_NEW_SLIDES.length;
            assert(state.slides === all && state.counter === `1 / ${all}`, `${state.slides} slides, "${state.counter}"`);
            assert(state.title === WHATS_NEW.WHATS_NEW_TITLE && /^Watch the film/.test(state.film), `title "${state.title}", film "${state.film}"`);
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            await clickWhatsNewButton('Close');
            return `${state.slides} slides`;
        });
        // No data.json: 3.x saved one only after a settings change, so most 3.x users have none. Charts in the vault tell.
        await check('what\'s new: no data.json but a chart in a note (a 3.x user who never changed a setting) shows it once', async () => {
            await obs.writeNote('Made with 3.x', 'A chart from before version 4:\n\n```easy-tikz\n' + JSON.stringify(lp.data, null, 2) + '\n```\n');
            fs.rmSync(dataFile(), { force: true });
            await reloadPlugin();
            await obs.waitFor(async () => (await whatsNewState()).count > 0, { timeout: 8000, message: 'the popup to open after the vault check' });
            const state = await whatsNewState();
            assert(state.count === 1 && state.title === WHATS_NEW.WHATS_NEW_TITLE, `${state.count} popups, title "${state.title}"`);
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 3000, message: 'data.json to record the popup' });
            await clickWhatsNewButton('Close');
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened a second time');
            return `${(await notesWithCharts()).length} notes with charts`;
        });
        let held = null;
        await check('what\'s new: no data.json and no chart in the vault (a fresh install) shows none and records it as seen', async () => {
            held = await hideCharts();
            await obs.sleep(300);
            const left = await notesWithCharts();
            assert(!left.length, `notes still holding a chart: ${left.join(', ')}`);
            fs.rmSync(dataFile(), { force: true });
            await reloadPlugin();
            await obs.waitFor(() => (readData() || {}).whatsNewSeen === version, { timeout: 5000, message: 'data.json to record the popup as seen' });
            assert((await whatsNewState()).count === 0, 'a fresh install got the popup');
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened after the next start');
            return `${Object.keys(held).length} notes held back`;
        });
        await check('what\'s new: an unreadable data.json is left on disk as it is', async () => {
            const broken = '{ "userTemplates": [ broken';
            fs.writeFileSync(dataFile(), broken);
            await reloadPlugin();
            await obs.sleep(1200);
            assert((await whatsNewState()).count === 0, 'the popup opened');
            assert(fs.readFileSync(dataFile(), 'utf8') === broken, `data.json was rewritten: ${fs.readFileSync(dataFile(), 'utf8').slice(0, 80)}`);
            // Obsidian itself logs that it could not read the file: expected here, so it does not fail the run.
            for (let i = obs.errors.length - 1; i >= seenErrors; i--) if (/json/i.test(obs.errors[i].text)) obs.errors.splice(i, 1);
        });
        if (held) await restoreCharts(held);
        await check('what\'s new: the setting is on by default and switches it off, and loading writes nothing', async () => {
            const on = await obs.call((id) => app.plugins.plugins[id].data.showWhatsNew, PLUGIN_ID);
            assert(on === true, `showWhatsNew is ${on}`);
            const off = JSON.stringify({ userTemplates: [], showWhatsNew: false }, null, 2);
            fs.writeFileSync(dataFile(), off);
            await reloadPlugin();
            assert((await whatsNewState()).count === 0, 'the popup opened with the setting off');
            assert(fs.readFileSync(dataFile(), 'utf8') === off, 'data.json was written while the plugin loaded');
        });
        await check('what\'s new: the command opens it with all slides, and Try it opens the editor on the slide\'s chart', async () => {
            const ok = await obs.call((id) => app.commands.executeCommandById(`${id}:show-whats-new`), PLUGIN_ID);
            assert(ok !== false, 'the command easy-tikz:show-whats-new does not exist');
            await obs.waitFor(async () => (await whatsNewState()).count === 1, { timeout: 5000, message: 'the popup to open from the command' });
            const opened = await whatsNewState();
            assert(opened.slides === WHATS_NEW.WHATS_NEW_SLIDES.length && opened.title === WHATS_NEW.WHATS_NEW_TITLE, `the command shows ${opened.slides} slides, title "${opened.title}"`);
            await whatsNewSlide(WHATS_NEW.WHATS_NEW_SLIDES.findIndex((x) => x.id === 'fractal'));
            await clickWhatsNewButton('Try it');
            await obs.waitFor(() => obs.call(() => {
                const m = window.__etzMedia.editor();
                return !!m && m.ready === true;
            }), { timeout: 8000, message: 'the editor to open' });
            await obs.waitForRender();
            const chart = await obs.chart();
            assert(chart.parameters.length === 2 && chart.parameters[0].name === 'a' && chart.parameters[0].value === -0.8 && chart.parameters[1].name === 'b', `sliders: ${JSON.stringify(chart.parameters)}`);
            assert(chart.tools.length === 1 && chart.tools[0].type === 'colourPlane', `tools: ${JSON.stringify(chart.tools)}`);
            assert((await obs.issues()).length === 0 && (await obs.statusChip()) === null, 'the example has issues in the editor');
            await obs.closeEditor();
        });
        // An icon id Obsidian does not know draws nothing: every id must show up as a drawn icon (svg.lucide-<id>).
        const drawnIcons = (root) =>
            obs.call((selector) => {
                const out = new Set();
                for (const svg of document.querySelectorAll(`${selector} svg`)) {
                    for (const c of svg.classList) if (c.startsWith('lucide-')) out.add(c.slice('lucide-'.length));
                }
                return Array.from(out);
            }, root);
        await check('what\'s new: every icon it uses is one Obsidian draws', async () => {
            const seen = new Set();
            await obs.call((id) => app.commands.executeCommandById(`${id}:show-whats-new`), PLUGIN_ID);
            await obs.waitFor(async () => (await whatsNewState()).count === 1, { timeout: 5000, message: 'the popup to open from the command' });
            for (const icon of await drawnIcons('.modal.etz-whatsnew')) seen.add(icon);
            // Every slide, with Next: a slide is built when it is first shown.
            for (let i = 1; i < WHATS_NEW.WHATS_NEW_SLIDES.length; i++) {
                await obs.call(() => {
                    const next = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-actions button')).find((b) => (b.textContent || '').trim() === 'Next');
                    if (next) next.click();
                });
                await obs.sleep(250);
                const state = await whatsNewState();
                assert(state.current === i, `Next showed slide ${state.current}, expected ${i}`);
                for (const icon of await drawnIcons('.modal.etz-whatsnew')) seen.add(icon);
            }
            await clickWhatsNewButton('Close');
            await obs.openEditor();
            await obs.showTab('help');
            for (const icon of await drawnIcons('.modal.tikz-modal .etz-help-news')) seen.add(icon);
            await obs.closeEditor();
            const missing = WHATS_NEW.WHATS_NEW_ICONS.filter((icon) => !seen.has(icon));
            assert(!missing.length, `icons that did not draw (unknown ids?): ${missing.join(', ')}`);
            return `${WHATS_NEW.WHATS_NEW_ICONS.length} icons`;
        });
        await check('what\'s new: the Ask slide opens the questions of g, an answer goes into its chart, and Try it takes it to the editor', async () => {
            await obs.call((id) => app.commands.executeCommandById(`${id}:show-whats-new`), PLUGIN_ID);
            await obs.waitFor(async () => (await whatsNewState()).count === 1, { timeout: 5000, message: 'the popup to open from the command' });
            const at = WHATS_NEW.WHATS_NEW_SLIDES.findIndex((x) => x.id === 'ask');
            await obs.call((i) => document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-dot')[i].click(), at);
            await obs.sleep(400);
            // From the keyboard: Enter on the chart opens the questions of the first function, g.
            const opened = await obs.call(() => {
                const box = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-chart.etz-askable')).find((b) => b.offsetParent !== null);
                if (!box) return 'no chart';
                box.focus();
                box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                const menu = document.querySelector('.etz-ask-menu');
                return menu ? Array.from(menu.querySelectorAll('.etz-ask-item')).map((b) => (b.textContent || '').trim()) : 'no menu';
            });
            assert(Array.isArray(opened) && opened.some((q) => /g ≤ 0/.test(q)), `the menu: ${JSON.stringify(opened)}`);
            // Escape closes the menu, not the popup.
            await obs.key('Escape');
            await obs.sleep(250);
            let state = await obs.call(() => ({ menu: !!document.querySelector('.etz-ask-menu'), popup: !!document.querySelector('.modal.etz-whatsnew') }));
            assert(!state.menu && state.popup, `after Escape: ${JSON.stringify(state)}`);
            // Choose "Where is g ≤ 0?": the set on the x-axis is drawn.
            const chosen = await obs.call(() => {
                const box = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-chart.etz-askable')).find((b) => b.offsetParent !== null);
                box.focus();
                box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                const item = Array.from(document.querySelectorAll('.etz-ask-menu .etz-ask-item')).find((b) => /g ≤ 0/.test(b.textContent || ''));
                if (!item) return 'no question';
                item.click();
                return 'ok';
            });
            assert(chosen === 'ok', chosen);
            await obs.sleep(300);
            const labels = await obs.call(() => {
                const slide = Array.from(document.querySelectorAll('.modal.etz-whatsnew .etz-whatsnew-slide')).find((x) => !x.classList.contains('tikz-hidden'));
                const svg = slide ? slide.querySelector('.etz-whatsnew-chart svg') : null;
                return svg ? Array.from(svg.querySelectorAll('text, foreignObject')).map((t) => (t.textContent || '').trim()).join(' | ') : '';
            });
            // Try it: the chart with the answer, in the editor.
            await clickWhatsNewButton('Try it');
            await obs.waitFor(() => obs.call(() => {
                const m = window.__etzMedia.editor();
                return !!m && m.ready === true;
            }), { timeout: 8000, message: 'the editor to open' });
            await obs.waitForRender();
            const chart = await obs.chart();
            const names = chart.functions.map((f) => f.name).join(', ');
            assert(names === 'g, h' && chart.tools.length === 1, `the editor got functions ${names} and ${chart.tools.length} tools: ${JSON.stringify(chart.tools).slice(0, 200)}`);
            await obs.closeEditor();
            return `${chart.tools[0].type}; ${labels.slice(0, 100)}`;
        });
        await check('what\'s new: the film loads nothing before Play, Play puts YouTube\'s player there, leaving the slide or closing removes it', async () => {
            const errorsAt = obs.errors.length;
            // The run stays off the network: YouTube is blocked for this window (the player shows an error page instead of the film).
            await obs.cdp.send('Network.enable').catch(() => {});
            await obs.cdp.send('Network.setBlockedURLs', { urls: ['*youtube*', '*ytimg*', '*googlevideo*', '*doubleclick*', '*google.com*', '*gstatic*'] }).catch(() => {});
            const film = WHATS_NEW.WHATS_NEW_SLIDES.findIndex((x) => x.id === 'film');
            let before = [];
            const requests = await youTubeRequests(async (seen) => {
                await obs.call((id) => app.commands.executeCommandById(`${id}:show-whats-new`), PLUGIN_ID);
                await obs.waitFor(async () => (await whatsNewState()).count === 1, { timeout: 5000, message: 'the popup to open from the command' });
                let state = await whatsNewSlide(film);
                assert(state.slideTitle === 'Every idea deserves a picture', `the film slide is "${state.slideTitle}"`);
                assert(state.poster === 'data:image/jpeg;base64,', `the poster comes from ${state.poster}`);
                assert(state.players.length === 0, `a player before Play: ${state.players.join(', ')}`);
                before = seen.slice();
                // Play: the player in place of the poster.
                await obs.mouse.click('.modal.etz-whatsnew .etz-whatsnew-poster');
                await obs.waitFor(async () => (await whatsNewState()).players.length === 1, { timeout: 3000, message: 'the player after Play' });
                state = await whatsNewState();
                assert(state.players[0] === WHATS_NEW.WHATS_NEW_FILM.embed, `the player plays ${state.players[0]}`);
                // Leaving the slide removes it; the header's button comes back to the film and plays it.
                state = await whatsNewSlide(film - 1);
                assert(state.players.length === 0, 'the player stayed after the slide was left');
                await obs.mouse.click('.modal.etz-whatsnew .etz-whatsnew-film');
                await obs.waitFor(async () => (await whatsNewState()).players.length === 1, { timeout: 3000, message: 'the player after Watch the film' });
                state = await whatsNewState();
                assert(state.current === film, `Watch the film showed slide ${state.current}`);
                // Closing the popup removes it (and its sound).
                await clickWhatsNewButton('Close');
                state = await whatsNewState();
                assert(state.count === 0 && state.players.length === 0, `after Close: ${state.count} popups, players ${state.players.join(', ')}`);
            });
            await obs.cdp.send('Network.setBlockedURLs', { urls: [] }).catch(() => {});
            assert(before.length === 0, `loaded from YouTube before Play: ${before.join(', ')}`);
            assert(requests.length > 0, 'Play asked YouTube for nothing');
            // The blocked player logs its blocked loads: expected here, so they do not fail the run.
            for (let i = obs.errors.length - 1; i >= errorsAt; i--) if (/youtube|ytimg|googlevideo|gstatic|google\.com|ERR_BLOCKED/i.test(obs.errors[i].text)) obs.errors.splice(i, 1);
            return `${requests.length} requests to YouTube, all after Play (blocked)`;
        });
        await check('what\'s new: the link in the Help tab opens it, and its buttons stay in that editor', async () => {
            // An editor with a chart in it: Try it asks before replacing it.
            await obs.openEditor({ chart: lp.data });
            await obs.showTab('help');
            assert(await obs.call(() => !!document.querySelector('.modal.tikz-modal .etz-help-news-link .etz-btn-icon svg')), 'the link in the Help tab has no icon');
            const tryFromHelp = async (answer) => {
                await obs.mouse.click('.modal.tikz-modal .etz-help-news-link');
                await obs.waitFor(async () => (await whatsNewState()).count === 1, { timeout: 5000, message: 'the popup to open from the Help tab' });
                // The pendulum's field (the first slide of 6.0): the slides of 6.3 come first, and the pictures of notes have no Try it.
                await whatsNewSlide(WHATS_NEW.WHATS_NEW_SLIDES.findIndex((x) => x.id === 'flow'));
                await clickWhatsNewButton('Try it');
                await answerReplace(answer);
                await obs.waitForRender();
                return [await obs.editorState(), await obs.chart()];
            };
            // Cancel: the reader stays on the Help tab with the old chart.
            let [state, chart] = await tryFromHelp('Cancel');
            assert(state.tab === 'help', `after Cancel the editor shows the ${state.tab} tab`);
            assert(sameJson(chart.tools.map((t) => t.name), lp.data.tools.map((t) => t.name)), 'Cancel replaced the chart');
            // Replace: the example is in, on the Build tab.
            [state, chart] = await tryFromHelp('Replace');
            assert(state.tab === 'build', `after Replace the editor shows the ${state.tab} tab`);
            // The flow slide's chart: the pendulum's field with its particles, and its rest points.
            const types = chart.tools.map((t) => t.type).join(', ');
            assert(chart.functions.length === 0 && types === 'vectorField, restPoints' && chart.tools[0].particles === true, `the example did not load into this editor: ${types}`);
            const editors = await obs.call(() => document.querySelectorAll('.modal.tikz-modal').length);
            assert(editors === 1, `${editors} editors are open`);
            await obs.closeEditor();
        });

        // ---------------------------------------------------- AI access (src/ai)
        // A port of its own, away from 27150 where the user's own Obsidian may answer.
        const aiPort = 27190 + (port % 10);
        const aiToken = '5a0e0123456789abcdef0123456789ab';
        const ai = (pathname, init = {}) => fetch(`http://127.0.0.1:${aiPort}${pathname}`, init);
        const aiTool = async (name, args) => {
            const r = await ai(`/tools/${name}?token=${aiToken}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
            assert(r.status === 200, `${name}: HTTP ${r.status}`);
            return r.json();
        };

        await check('AI access: off by default, nothing listens', async () => {
            const off = await obs.call((id) => ({ on: app.plugins.plugins[id].data.aiServer, running: !!app.plugins.plugins[id].aiServer }), PLUGIN_ID);
            assert(off.on === false && off.running === false, `AI access is ${JSON.stringify(off)} in a new vault`);
            const reached = await ai('/').then(() => true, () => false);
            assert(!reached, `something answers on ${aiPort} before AI access is on`);
        });

        await check('AI access: switching it on starts the server; every request needs the token and JSON, and may not come from a web page', async () => {
            await obs.call(async (id, p, t) => {
                const plugin = app.plugins.plugins[id];
                Object.assign(plugin.data, { aiServer: true, aiPort: p, aiToken: t });
                await plugin.startAi();
            }, PLUGIN_ID, aiPort, aiToken);
            assert((await ai('/')).status === 401, 'GET / answered without a token');
            const info = await ai(`/?token=${aiToken}`);
            assert(info.status === 200 && (await info.json()).name === 'easy-tikz', 'GET / does not name the server');
            assert((await ai('/guide')).status === 401, 'the guide answered without a token');
            const form = await ai(`/tools/list_examples?token=${aiToken}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
            assert(form.status === 415, `a POST that is not JSON got ${form.status}`);
            const page = await ai('/guide', { headers: { Authorization: `Bearer ${aiToken}`, Origin: 'https://example.com' } });
            assert(page.status === 403, `a request with an Origin header got ${page.status}`);
            const guide = await ai('/guide', { headers: { Authorization: `Bearer ${aiToken}` } });
            assert(guide.status === 200 && (await guide.text()).startsWith('# Easy Graphs Charts and TikZ: guide for AI assistants'), 'the guide did not come back');
        });

        await check('AI access: MCP initialize and tools/list', async () => {
            const rpc = async (body) => (await ai(`/mcp?token=${aiToken}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) })).json();
            const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } });
            assert(init.result && init.result.serverInfo.name === 'easy-tikz' && /get_guide/.test(init.result.instructions), 'initialize did not answer as the server');
            const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
            const names = list.result.tools.map((t) => t.name);
            for (const want of ['check_chart', 'render_chart', 'add_chart', 'update_chart']) assert(names.includes(want), `tools/list lacks ${want}`);
        });

        const aiChart = { v: 4, xmin: '0', xmax: '5', ymin: '0', ymax: '4.5', tools: [{ type: 'region', name: 'R1', conditions: ['x + y <= 4', 'x + 3y <= 6', 'x >= 0', 'y >= 0'] }, { type: 'points', name: 'P1', source: 'region', regionName: 'R1', objective: '2x + 3y', label: 'z* = {val}' }] };

        await check('AI access: check_chart reports what the chart computes, and refuses mistakes', async () => {
            const good = await aiTool('check_chart', { chart: aiChart });
            assert(good.ok && /^OK/.test(good.text) && /\(3, 1\)/.test(good.text), `check_chart: ${good.text.slice(0, 200)}`);
            const bad = await aiTool('add_chart', { chart: { v: 4, functions: [{ name: 'f1', expression: 'ax^2' }] }, note: 'AI smoke', create: true });
            assert(!bad.ok && /Unknown name 'ax'/.test(bad.text), 'a chart with a problem was not refused');
        });

        await check('AI access: render_chart returns a PNG of the chart', async () => {
            const r = await aiTool('render_chart', { chart: aiChart });
            assert(r.ok && r.image && r.image.mimeType === 'image/png', 'no image came back');
            const bytes = Buffer.from(r.image.base64, 'base64');
            assert(bytes.length > 5000 && bytes.slice(1, 4).toString() === 'PNG', `not a PNG (${bytes.length} bytes)`);
        });

        await check('AI access (6.3.2): render_chart draws $...$ labels in the TeX font, as the note does', async () => {
            await obs.call(() => {
                window.__etzPictures = [];
                window.__etzSerialize = XMLSerializer.prototype.serializeToString;
                XMLSerializer.prototype.serializeToString = function (node) {
                    const s = window.__etzSerialize.call(this, node);
                    if (node && node.tagName === 'svg') window.__etzPictures.push(s);
                    return s;
                };
            });
            let r;
            let pictures = [];
            try {
                r = await aiTool('render_chart', { chart: 'show x from -3 to 3 and y from -1 to 9\ntitle "$\\alpha_{ij} = \\frac{1}{2}$"\nplot $f(x) = x^2$' });
            } finally {
                pictures = await obs.call(() => {
                    XMLSerializer.prototype.serializeToString = window.__etzSerialize;
                    return window.__etzPictures.map((s) => ({ labels: (s.match(/<foreignObject[^>]*data-export-text/g) || []).length, fonts: (s.match(/url\("?data:/g) || []).length }));
                });
            }
            assert(r.ok && r.image && r.image.mimeType === 'image/png', 'no image came back');
            assert(pictures.length === 1 && pictures[0].labels >= 1 && pictures[0].fonts >= 1, `the pictures drawn: ${JSON.stringify(pictures)}`);
        });

        await check('AI access: add_chart writes the chart into a note, which renders it', async () => {
            const missing = await aiTool('add_chart', { chart: aiChart, note: 'AI smoke' });
            assert(!missing.ok && /create/.test(missing.text), 'a missing note was made without "create"');
            const added = await aiTool('add_chart', { chart: aiChart, note: 'AI smoke', create: true });
            assert(added.ok, `add_chart: ${added.text.slice(0, 200)}`);
            await obs.openNote('AI smoke');
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && !charts[0].issues, `the note shows ${JSON.stringify(charts)}`);
            const listed = await aiTool('list_charts', { note: 'AI smoke' });
            assert(listed.ok && /1 chart/.test(listed.text), 'list_charts does not see the chart');
        });

        // 6.0 AI: a chart of version 6 (a coloured plane, an orbit, a matrix that plays, a script) through the tools.
        const aiChart6 = [
            'show x from -2.2 to 0.8 and y from -1.2 to 1.2',
            'equal scale',
            'colour the plane by $z_{n+1} = z_n^2 + c$, $z_0 = 0$, $c = x + iy$, 200 steps',
            'mark P at (-0.12, 0.75), large',
            'draw the orbit of $z_{n+1} = z_n^2 + c$, $z_0 = 0$, $c = P$, 40 steps, traced',
            'let A = [[1, 0.5], [0, 1]]',
            'then draw the eigenvectors of A, labelled',
            'python:',
            '    import numpy as np',
            '    k = np.linalg.det(np.array([[2, 1], [1, 2]]))',
        ].join('\n');

        await check('AI access: check_chart, render_chart and add_chart know a chart of version 6', async () => {
            const checked = await aiTool('check_chart', { chart: aiChart6 });
            assert(checked.ok && /^OK/.test(checked.text), `check_chart: ${checked.text.slice(0, 300)}`);
            for (const want of [/^CP1 coloured plane: escape time .*a picture/m, /^OR1 orbit of .*41 points from \(0, 0\)/m, /^EV1 eigenvectors of A: lambda1 = 1/m, /^PY1 python script .*gives the chart k/m, /^Values: k = 3/m, /^Steps: 2 /m, /^Moves on the clock: OR1/m]) {
                assert(want.test(checked.text), `check_chart lacks ${want}:\n${checked.text}`);
            }
            const r = await aiTool('render_chart', { chart: aiChart6 });
            assert(r.ok && r.image && r.image.mimeType === 'image/png', `render_chart: ${r.text}`);
            const bytes = Buffer.from(r.image.base64, 'base64');
            // The coloured plane is in the picture: a PNG of a plain chart is far smaller.
            assert(bytes.length > 150000, `the picture has no coloured plane (${bytes.length} bytes)`);
            const added = await aiTool('add_chart', { chart: aiChart6, note: 'AI smoke 6', create: true });
            assert(added.ok, `add_chart: ${added.text.slice(0, 200)}`);
            await obs.openNote('AI smoke 6');
            const charts = await obs.noteCharts();
            assert(charts.length === 1 && charts[0].drawn && !charts[0].issues, `the note shows ${JSON.stringify(charts)}`);
            const layer = await obs.call(() => !!document.querySelector('.workspace-leaf.mod-active .etz-inline foreignObject.etz-pixels'));
            assert(layer, 'the note does not draw the coloured plane');
            return `${Math.round(bytes.length / 1024)} KB picture`;
        });

        await check('AI access: switching it off stops the server', async () => {
            await obs.call(async (id) => {
                const plugin = app.plugins.plugins[id];
                plugin.data.aiServer = false;
                await plugin.stopAi();
            }, PLUGIN_ID);
            const reached = await ai('/').then(() => true, () => false);
            assert(!reached, 'the server still answers after it was switched off');
        });

        // Last: Obsidian's mobile mode reloads the app, which the helpers above do not survive.
        await check('phone: in mobile mode a text chart draws, the editor fills the screen, and the AI tab says AI apps need a computer', async () => {
            await obs.writeNote('Phone', 'On the phone:\n\n```easy-tikz\nview x -3..3, y -4..4\nslider a = 0.8 in -1.1..1.1 step 0.05\nf(x) = x^3 - 3x | blue, tangent at a\n```\n');
            await obs.setWindowSize(390, 844);
            await obs.call(() => app.emulateMobile(true));
            await obs.sleep(3000);
            const until = async (fn, what) => {
                const t = Date.now();
                while (Date.now() - t < 20000) {
                    if (await obs.call(fn).catch(() => false)) return;
                    await obs.sleep(150);
                }
                throw new Error(`timed out waiting for ${what}`);
            };
            await until(() => !!(window.app && app.workspace && app.workspace.layoutReady && app.plugins.plugins['easy-tikz']), 'the plugin in mobile mode');
            assert(await obs.call(() => app.isMobile && document.body.classList.contains('is-phone')), 'Obsidian is not in phone mode');
            await obs.call(async () => app.workspace.openLinkText('Phone', '', false));
            await until(() => !!document.querySelector('.workspace-leaf.mod-active .etz-inline svg'), 'the chart in the note');
            await obs.call(() => document.querySelector('.workspace-leaf.mod-active .etz-inline-box').click());
            await until(() => !!document.querySelector('.modal.tikz-modal .etz-chart svg'), 'the editor');
            const editor = await obs.call(() => {
                const r = document.querySelector('.modal.tikz-modal').getBoundingClientRect();
                return { w: Math.round(r.width), h: Math.round(r.height), narrow: !!document.querySelector('.etz-shell.is-narrow'), wide: document.documentElement.scrollWidth > innerWidth };
            });
            assert(editor.w === 390 && editor.h === 844 && editor.narrow && !editor.wide, `editor: ${JSON.stringify(editor)}`);
            const ai = await obs.call(() => {
                Array.from(document.querySelectorAll('.modal.tikz-modal [role="tab"]')).find((t) => /AI/.test(t.textContent || ''))?.click();
                return { titles: Array.from(document.querySelectorAll('.etz-ai-card-title')).map((e) => e.textContent), toggle: !!document.querySelector('.etz-ai-card .etz-chip') };
            });
            assert(ai.titles[0] === 'AI apps on a computer' && !ai.toggle, `AI tab: ${JSON.stringify(ai)}`);
            return `${editor.w} x ${editor.h}, stacked`;
        });

        // 6.3.9: every note with a wide chart scrolled sideways (a hidden label beside the chart), and a swipe that
        // began on a chart's edge resized the chart and wrote that into the note.
        await check('phone: a note with a chart does not scroll sideways, and a finger that starts on a chart\'s edge scrolls the note and writes nothing (6.3.9)', async () => {
            const chart = '```easy-tikz\nview x -3..3, y -4..4\nf(x) = x^3 - 3x | blue\n```\n';
            const words = 'Text above and below the chart, long enough for a few lines on a phone, so that the note has something to scroll.\n\n';
            const notes = {
                'Swipe chart': words + chart + '\n' + words.repeat(14),
                'Swipe callout': words + '> [!note] A callout\n' + chart.trimEnd().split('\n').map((l) => `> ${l}`).join('\n') + '\n\n' + words.repeat(14),
            };
            const until = async (fn, what) => {
                const t = Date.now();
                while (Date.now() - t < 20000) {
                    if (await obs.call(fn).catch(() => false)) return;
                    await obs.sleep(150);
                }
                throw new Error(`timed out waiting for ${what}`);
            };
            await obs.call(() => { for (const b of document.querySelectorAll('.modal-container :is(.modal-close-button, .modal-header-button)')) b.click(); });
            await until(() => !document.querySelector('.modal.tikz-modal'), 'the editor to close');
            await obs.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
            const seen = [];
            // A phone, an iPad mini and an iPad, upright.
            for (const [w, h] of [[390, 844], [744, 1100], [834, 1100]]) {
                await obs.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
                for (const [name, text] of Object.entries(notes)) {
                    await obs.call(async (path, body) => {
                        const had = app.vault.getAbstractFileByPath(path);
                        const file = had ?? (await app.vault.create(path, body));
                        if (had) await app.vault.modify(had, body);
                        const leaf = app.workspace.getLeaf(false);
                        await leaf.setViewState({ type: 'empty' });
                        await leaf.openFile(file, { active: true, state: { mode: 'preview' } });
                    }, `${name}.md`, text);
                    await until(() => !!document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .etz-inline-box svg'), `the chart of ${name}`);
                    await obs.sleep(300);
                    const wide = await obs.call(() => {
                        const view = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .markdown-preview-view');
                        return [view, ...view.querySelectorAll('.callout, .callout-content')].map((e) => {
                            e.scrollLeft = 9999;
                            const moved = e.scrollLeft;
                            e.scrollLeft = 0;
                            return moved;
                        });
                    });
                    assert(wide.every((x) => x === 0), `${name} at ${w} px scrolls sideways by ${JSON.stringify(wide)} px`);
                }
                // The callout's chart is on the page now; the plain one again for the finger.
                await obs.call(async () => app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Swipe chart.md'), { active: true, state: { mode: 'preview' } }));
                await until(() => !!document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .etz-inline-box svg') && !document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .callout'), 'the chart');
                await obs.sleep(300);
                const from = await obs.call(() => {
                    const r = document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .etz-inline-box').getBoundingClientRect();
                    return { x: r.left + r.width / 2, y: r.bottom + 1 };
                });
                const finger = (type, y) => obs.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === null ? [] : [{ x: from.x, y, id: 1 }] });
                await finger('touchStart', from.y);
                for (let i = 1; i <= 12; i++) {
                    await finger('touchMove', from.y - i * 14);
                    await obs.sleep(16);
                }
                await finger('touchEnd', null);
                await obs.sleep(900);
                const after = await obs.call(async () => ({
                    scrolled: document.querySelector('.workspace-leaf.mod-active .markdown-reading-view .markdown-preview-view').scrollTop,
                    text: await app.vault.read(app.vault.getAbstractFileByPath('Swipe chart.md')),
                }));
                assert(after.text === notes['Swipe chart'], `at ${w} px the swipe wrote into the note: ${JSON.stringify(after.text.slice(words.length, words.length + 160))}`);
                assert(after.scrolled > 60, `at ${w} px the swipe did not scroll the note (${after.scrolled} px)`);
                seen.push(w);
            }
            return `${seen.join(', ')} px wide, a chart alone and in a callout`;
        });

        await check('no console errors in the whole run', async () => {
            assert(!obs.errors.length, obs.errors.map((e) => `${e.type}: ${e.text}`).join('\n'));
        });

        await check('the test Obsidian never takes the focus', async () => {
            const taken = obs.focusTaken();
            if (!obs.quietWindows) return `visible windows (--show): front app ${taken} times, not checked`;
            assert(taken === 0, `it was the front app ${taken} times (checked every 250 ms)`);
            return 'invisible windows, checked every 250 ms for the whole run';
        });
    } finally {
        await obs.quit();
    }
}

console.log(`\n${failed ? 'FAILED' : 'PASSED'}: ${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ''}`);
process.exit(failed ? 1 : 0);
