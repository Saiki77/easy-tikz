import { App, Component, Editor, MarkdownPostProcessorContext, MarkdownPreviewRenderer, MarkdownRenderChild, MarkdownView, Notice, Platform, Plugin, PluginSettingTab, SettingDefinitionItem, SettingGroupItem, TFile, getLanguage, normalizePath, setIcon } from 'obsidian';
import { TikzModal } from './src/modal';
import { SettingsManager } from './src/settings';
import { SVGRenderer } from './src/renderer';
import { MATH_REDRAW_LIMIT } from './src/mathlabel';
import { SVG3DRenderer } from './src/renderer3d';
import { SceneCache, SceneIssue } from './src/scene';
import { MathContext } from './src/mathcontext';
import { normalizeParameters } from './src/migrate';
import { Parameter, RendererConfig } from './src/types';
import { ChartDraft, DEFAULT_PLUGIN_DATA, PluginData, UserTemplate } from './src/templates';
import { PluginHost } from './src/ui/host';
import { issueText, mergeViewErrors } from './src/issues';
import { cloneData, errorText, fitPixelScale } from './src/util';
import { IconButtonHandle, LiveSliderHandle, confirmDialog, iconButton, liveSlider, textButton, uniqueId, visuallyHidden } from './src/ui/kit';
import { WhatsNewActions, WhatsNewModal } from './src/ui/whatsNewModal';
import { WHATS_NEW_VERSION, chartScanRank, hasEasyTikzBlock, needsVaultCheck, seenVersion, shouldShowWhatsNew, whatsNewSeen } from './src/whatsnew';
import { AiServer, Http } from './src/ai/server';
import { VaultChartHost } from './src/ai/vaultHost';
import { AI_APPS, agentsSection, mcpUrl, mergeAgentsSection, newToken, shownSnippet } from './src/ai/connect';
import AI_GUIDE from './docs/ai.md';
import { BlockFormat, readBlock } from './src/blockjson';
import { TextProblem } from './src/text/parse';
import { printChartText, writeChartText } from './src/text/print';
import { applyFormulaDefault, formulaAt, formulaBlock, formulaChart } from './src/formula';
import { parseChartText } from './src/text/parse';
import { FormulaHover } from './src/ui/formulaHover';
import { DEFAULT_MARK_COLOUR, markColour } from './src/notes6/line'; // 6.3.3
import { recognitionSetting } from './src/notes6/recognize/decide';
import { SvgFiles } from './src/svgFiles';
import { GLIDE_MS, PopIn, PopInState, drawnNames, ease, glides, mixCharts, reducedMotion } from './src/motion';
import { LiveHost, editingCharts } from './src/live';
import { NoteTable, tableAbove, tableKey } from './src/beyond/table';
import { noteLines, readsTable, tableForBlock } from './src/beyond/note';
import { ChartWords, NO_WORDS, clean, guideWithWords, setChartWords } from './src/text/words';
import { guideWithLanguage, setChartLanguage } from './src/text/full';
import { rewordNote } from './src/text/reword';
import { ChartWordsModal } from './src/ui/wordsModal';
import { readClipboardText } from './src/ui/clipboard'; // 6.2.1
import { pasteMessage, readPasted } from './src/text/paste'; // 6.2.1
import { LANGUAGE_NAMES, languageSetting, resolveLanguage, setLanguage, t } from './src/i18n';
import type { Extension } from '@codemirror/state';
// 6.0 C
import { MotionPlayer } from './src/motion6/player';
import { playerFor } from './src/motion6/host';
import { setStepEntrances } from './src/motion6/entrances'; // 6.0 entrances
import { axisSettingsOf, lookSetting, setAxisSettings, setChartLook, AS_THE_LOOK } from './src/look'; // 6.1 clean look, 6.2.1 the axes
import { atStep } from './src/motion6/steps';
// 6.0 F4: the live canvas of a moving 2D chart, the turn of a turning 3D chart.
import { LiveLayer } from './src/motion6/live';
import { TURN_DRAG_DEG_PER_PX, Turn, turnSpeed } from './src/motion6/clock';
// 6.0 B: Ask the curve under a block in Live Preview.
import { AskController, svgBoxOf } from './src/notes6/askHost';
import { LongPress } from './src/notes6/press'; // 6.0 F1
import { writeAnswerIntoBlock } from './src/notes6/liveAsk';
import type { DrawnScene, RenderLayout } from './src/renderer';
// 6.3: drag a chart's objects in the note, without saving.
import { NoteDrag, pruneClosedNotes } from './src/notes6/noteDrag';
import { listsOf, noteDragClear, noteDragPeek, resetGlides, resetMix, restoreLists } from './src/notes6/noteDragCore';
// 6.3: resize like a pane, charts as columns, rows under a chart
import { ResizeHandles } from './src/columns/resize';
import { ChartRows } from './src/columns/rowsView';
import { ColumnChart, ReadingColumns, columnCharts, readingColumnsFor } from './src/columns/reading';
import { Handle, MIN_TEXT_BESIDE, SizeNow, SizeStart, canvasOf, columnFits, columnsSetting, isCorner, sizePatch } from './src/columns/size';
import { ColumnBounds, placeBounds } from './src/columns/plan';
import { clipEdges, handlesIn, plusPlace } from './src/columns/edges';
import { liveColumns } from './src/columns/live';
import { ROWS_KEY, rowsOf } from './src/text/rows';

type FenceTag = 'easy-tikz' | 'tikz';
type Align = 'left' | 'center' | 'right';

/** Slider rows shown in a note before "Show N more". */
const STRIP_ROWS = 3;
/** Slider drags: full-quality render this long after the last input (draft frames in between). */
const FULL_RENDER_DELAY_MS = 150;
/** Width bounds for charts in notes (px). */
const MIN_NOTE_WIDTH = 200;
const MAX_NOTE_WIDTH = 2000;
/** Charts whose slider state is remembered for the session (oldest dropped first). */
const SESSION_LIMIT = 200;

/**
 * Slider positions changed in a note, kept for the session only: a
 * re-render (an edit nearby in Live Preview, scrolling the block out of
 * view) keeps them, and they never write the file. Keyed by sourceKey().
 */
interface SessionState {
    values: Record<string, number>;
    /** "Show N more" is open. */
    expanded: boolean;
}

const sessionStates = new Map<string, SessionState>();

function sessionGet(key: string): SessionState | undefined {
    const state = sessionStates.get(key);
    if (state) {
        // Re-insert so the Map's insertion order doubles as least-recently-used order.
        sessionStates.delete(key);
        sessionStates.set(key, state);
    }
    return state;
}

function sessionSet(key: string, state: SessionState | null) {
    sessionStates.delete(key);
    if (!state) return;
    sessionStates.set(key, state);
    while (sessionStates.size > SESSION_LIMIT) {
        const oldest = sessionStates.keys().next();
        if (oldest.done) break;
        sessionStates.delete(oldest.value);
    }
}

// ---------------------------------------------------------------- motion

/**
 * How long a chart's last picture waits for its block to come back: Live
 * Preview shows the source while the cursor is in the block and draws the
 * chart again when it leaves.
 */
const MOTION_MEMORY_MS = 10 * 60 * 1000;

/**
 * A chart's last picture, so the block's next drawing can move from it
 * (src/motion.ts). It holds data only: the chart itself is let go when its
 * block leaves the page.
 */
interface ChartMemory {
    /** The chart while it is on the page; null once its block was removed. */
    chart: InlineChart | null;
    /** The chart as text lines (JSON blocks printed as text), to find the same block again. */
    lines: string;
    /** The chart as it was on screen (in the middle of a glide, where the glide was). */
    state: Record<string, unknown>;
    names: Set<string>;
    /** Pop-ins that were under way, to carry on. */
    pop?: PopInState;
    at: number;
}

/** Most pictures kept per note. */
const MEMORY_PER_NOTE = 40;

/** Per note: the charts drawn lately. */
const chartMemory = new Map<string, ChartMemory[]>();

/** Charts in notes, so a theme change can redraw them (3D shading and mixed label inks use concrete colours). */
const liveCharts = new Set<InlineChart>();

/**
 * Connected sliders (5.0), per note: the value each connected slider name
 * has now, so a chart that is drawn later (or again) starts there too.
 * Session only, like the slider positions.
 */
const connectedValues = new Map<string, Map<string, number>>();

function connectedGet(path: string, name: string): number | undefined {
    return connectedValues.get(path)?.get(name);
}

function connectedSet(path: string, name: string, value: number) {
    let values = connectedValues.get(path);
    if (!values) {
        values = new Map();
        connectedValues.set(path, values);
    }
    values.set(name, value);
}

/** A chart that reads the table above its block reads it again this long after the note last changed (5.0). */
const TABLE_PAUSE_MS = 400;

/** Lines two block bodies share, as a share of the longer one (1: the same block). */
function sharedLines(a: string, b: string): number {
    const la = a.split('\n').map((l) => l.trim()).filter((l) => l);
    const lb = new Set(b.split('\n').map((l) => l.trim()).filter((l) => l));
    const n = Math.max(la.length, lb.size);
    return n ? la.filter((l) => lb.has(l)).length / n : 0;
}

/** A picture whose block has left the page. */
const gone = (m: ChartMemory) => !m.chart || !m.chart.onPage();

/** Drop the pictures that are too old, and the oldest beyond MEMORY_PER_NOTE. */
function pruneMemory(sourcePath: string) {
    const now = Date.now();
    const kept = (chartMemory.get(sourcePath) ?? []).filter((m) => !gone(m) || now - m.at < MOTION_MEMORY_MS);
    const away = kept.filter(gone).sort((a, b) => b.at - a.at).slice(MEMORY_PER_NOTE);
    const list = kept.filter((m) => !away.includes(m));
    if (list.length) chartMemory.set(sourcePath, list);
    else chartMemory.delete(sourcePath);
}

/**
 * The picture a chart that just appeared comes from: a chart of the same
 * note that has left the page, most like it. It is used up.
 */
function takePredecessor(sourcePath: string, chart: InlineChart, lines: string): ChartMemory | null {
    pruneMemory(sourcePath);
    const list = chartMemory.get(sourcePath) ?? [];
    let best: ChartMemory | null = null;
    let score = 0.34;
    for (const m of list) {
        if (m.chart === chart || !gone(m)) continue;
        const s = sharedLines(m.lines, lines);
        if (s >= score) {
            best = m;
            score = s;
        }
    }
    if (best) chartMemory.set(sourcePath, list.filter((m) => m !== best));
    return best;
}

/** FNV-1a over the UTF-16 code units, plus the length: a cheap, stable fingerprint. */
function hashText(text: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36) + '.' + text.length.toString(36);
}

/**
 * Session key of a block: note path + hash of its chart data. The display
 * options are left out, so resizing or re-aligning the chart (which
 * rewrites the block) does not snap the sliders back.
 */
function sourceKey(sourcePath: string, data: Record<string, unknown>): string {
    const chart: Record<string, unknown> = { ...data };
    // 6.3: and the size a resize writes, and the rows under the chart.
    for (const k of NOTE_KEYS) delete chart[k];
    return sourcePath + '\n' + hashText(JSON.stringify(chart));
}

/** Fields the note's own controls write (width, alignment, size, rows): a block that changed only in them keeps its sliders. */
const NOTE_KEYS = ['displayWidth', 'displayAlign', 'size_x_cm', 'size_y_cm', 'previewSize', ROWS_KEY];

/** 6.3: a resize handle focused when its block was written, to focus again in the chart drawn from the new block. */
let focusAfterWrite: { key: string; handle: Handle; at: number } | null = null;

/** 6.3: the side of a chart's column when it was laid out last, so the chart drawn again after a write starts as a column. */
const columnMemory = new Map<string, { side: 'left' | 'right'; top: number }>();

/** The fenced block exactly as the note stores it (trailing whitespace of the body dropped). */
function blockText(fenceTag: FenceTag, body: string): string {
    return '```' + fenceTag + '\n' + body.replace(/\s+$/, '') + '\n```';
}

function isDraft(value: unknown): value is ChartDraft {
    if (!value || typeof value !== 'object') return false;
    const draft = value as Partial<ChartDraft>;
    return typeof draft.savedAt === 'number' && Number.isFinite(draft.savedAt) && !!draft.data && typeof draft.data === 'object';
}

// ------------------------------------------------- the chart under a block

/** How long the first chart of a block takes to fade up (ms). */
const APPEAR_MS = 380;
/** Problems under the chart wait this long after the last key (ms). */
const QUIET_MS = 700;

/**
 * The first chart under a block that had none fades up and rises into
 * place. Frame-driven like the pop-ins (src/motion.ts): the variables follow
 * the time of the animation frames, and they sit on the block's element, so
 * the next key (which draws the chart again) does not start it over.
 */
function appearIn(el: HTMLElement) {
    let start: number | null = null;
    el.addClass('etz-live-appear');
    const frame = (t: number) => {
        if (start === null) start = t;
        const k = Math.min(1, (t - start) / APPEAR_MS);
        const e = 1 - Math.pow(1 - k, 3);
        el.setCssProps({ '--etz-appear-o': String(e), '--etz-appear-y': `${(1 - e) * 10}px` });
        if (k < 1 && el.isConnected) window.requestAnimationFrame(frame);
        else el.removeClass('etz-live-appear');
    };
    el.setCssProps({ '--etz-appear-o': '0', '--etz-appear-y': '10px' });
    window.requestAnimationFrame(frame);
}

/** Per element under a block: since when (frame time) no key was typed, and the frame that checks. */
const quiet = new WeakMap<HTMLElement, { since: number | null; raf: number | null }>();

/**
 * While you type, the problem line under the chart waits: a line is wrong at
 * almost every key until it is whole. It shows once no key came for
 * QUIET_MS, measured in the time of the animation frames. Its room stays.
 */
function quietWhileTyping(el: HTMLElement) {
    let state = quiet.get(el);
    if (!state) {
        state = { since: null, raf: null };
        quiet.set(el, state);
    }
    const s = state;
    s.since = null;
    el.addClass('etz-live-typing');
    if (s.raf !== null) return;
    const frame = (t: number) => {
        if (s.since === null) s.since = t;
        if (t - s.since >= QUIET_MS || !el.isConnected) {
            s.raf = null;
            el.removeClass('etz-live-typing');
            return;
        }
        s.raf = window.requestAnimationFrame(frame);
    };
    s.raf = window.requestAnimationFrame(frame);
}

/** Node's http module for the AI server, on a computer only: phones and tablets have no Node. */
async function loadHttp(): Promise<Http | null> {
    if (!Platform.isDesktop) return null;
    const http: unknown = await import('http');
    return http as Http;
}

function showBlockError(el: HTMLElement, message: string) {
    el.createDiv({ cls: 'tikz-block-error', text: message });
}

/**
 * Obsidian's table of code block languages (not in the public API; Obsidian's own registerMarkdownCodeBlockProcessor
 * adds to it and removes from it). Read here only so that a load does not fail on a language that is taken.
 */
const blockLanguages = MarkdownPreviewRenderer as unknown as {
    codeBlockPostProcessors?: Record<string, unknown>;
    unregisterCodeBlockPostProcessor?: (language: string) => void;
};
const languageTaken = (language: string) => !!blockLanguages.codeBlockPostProcessors && Object.prototype.hasOwnProperty.call(blockLanguages.codeBlockPostProcessors, language);

export default class EasyTikzPlugin extends Plugin implements PluginHost {
    data: PluginData = { ...DEFAULT_PLUGIN_DATA };
    /** Charts as SVG files (5.0): writes a note's files after it changed, with the setting on. */
    readonly svgFiles = new SvgFiles(this.app, () => new Set(this.data.renderTikzBlocks ? ['easy-tikz', 'tikz'] : ['easy-tikz']));
    /** The open "What's new" popup, closed when the plugin unloads. */
    private whatsNew: WhatsNewModal | null = null;
    private unloaded = false;
    /** The editor extensions: the chart under a block being edited, while that setting is on (see syncLiveCharts). */
    private readonly editorExtensions: Extension[] = [];
    /** Charts under blocks being edited (src/live.ts), by the element they draw in. */
    private readonly liveDrawn = new Map<HTMLElement, InlineChart>();

    /**
     * Every cleanup runs when the plugin unloads, even after one of them fails. Obsidian runs them last first and
     * stops at the first that throws: the one that removes the easy-tikz block handler (registered early, so run
     * late) was skipped, and the next load (an update, the plugin turned on again) failed with "Code block
     * postprocessor for language easy-tikz is already registered".
     */
    register(cb: () => unknown): void {
        super.register(() => {
            try {
                cb();
            } catch (e) {
                console.error('Easy Graphs Charts and TikZ: a cleanup failed', e);
            }
        });
    }

    onunload() {
        this.unloaded = true;
    }

    /**
     * 6.3.8: `act` once on the page of every window: the main one, the
     * active one, the windows of notes that were open before the plugin
     * loaded, and each window opened later. Up to 6.3.7 the first was the
     * active window alone, which is the settings window during an update:
     * formulas in the main window had no hover card until Obsidian started
     * again.
     */
    private inEachWindow(act: (doc: Document) => void) {
        const done = new WeakSet<Document>();
        const once = (doc: Document) => {
            if (this.unloaded || done.has(doc)) return;
            done.add(doc);
            act(doc);
        };
        once(window.document);
        once(activeDocument);
        this.registerEvent(this.app.workspace.on('window-open', (_w, win) => once(win.document)));
        this.app.workspace.onLayoutReady(() => this.app.workspace.iterateAllLeaves((leaf) => once(leaf.view.containerEl.ownerDocument)));
    }

    async onload() {
        const stored = (await this.loadData()) as Partial<PluginData> | null;
        // Turned off while its data was read (an update or a second toggle meanwhile): a later load does the work,
        // and what this one would register now would never be removed.
        if (this.unloaded) return;
        const storedTemplates = stored?.userTemplates;
        const storedDraft = stored?.draft;
        this.data = {
            ...DEFAULT_PLUGIN_DATA,
            ...(stored ?? {}),
            userTemplates: Array.isArray(storedTemplates) ? storedTemplates : [],
            // A damaged draft is dropped instead of offered for restore.
            draft: isDraft(storedDraft) ? storedDraft : null,
            chartWords: clean(stored?.chartWords ?? NO_WORDS),
            chartLanguage: stored?.chartLanguage === 'full' ? 'full' : 'words',
            interfaceLanguage: languageSetting(stored?.interfaceLanguage),
            chartLook: lookSetting(stored?.chartLook), // 6.1
            ...axisData(stored), // 6.2.1
            formulaRecognition: recognitionSetting(stored?.formulaRecognition), // 6.2
            chartColumns: columnsSetting(stored), // 6.3
        };
        // 6.3: Text beside narrow charts (textBeside, a key of builds before 6.3.0) became Charts as columns.
        delete (this.data as { textBeside?: unknown }).textBeside;
        // 6.3.1: Charts as columns is off by default; the stored value of 6.3.0, its default, is no choice.
        if (!this.data.chartColumns) delete this.data.columnsChosen;
        // The interface in the reader's language (src/i18n): Obsidian's, unless the setting fixes one. Set before
        // anything is built, so every text the plugin makes from here on is in it.
        setLanguage(resolveLanguage(this.data.interfaceLanguage, getLanguage()));
        this.register(() => setLanguage('en'));
        // Their own words for the chart language (src/text/words.ts): read in every block, written by the editor and the AI tools.
        setChartWords(this.data.chartWords);
        this.register(() => setChartWords(NO_WORDS));
        // The form new charts are written in (src/text/full.ts): words with LaTeX math, or Full LaTeX. Both are always read.
        setChartLanguage(this.data.chartLanguage);
        this.register(() => setChartLanguage('words'));
        // 6.0 entrances: the objects of a step enter by kind, unless the setting turns it off for every chart.
        setStepEntrances(this.data.stepEntrances !== false);
        this.register(() => setStepEntrances(true));
        // 6.1: the chart look (src/look.ts): Clean or Classic, for what a chart leaves open.
        setChartLook(this.data.chartLook);
        this.register(() => setChartLook('clean'));
        // 6.2.1: the axes of either look, one by one (As the look by default).
        setAxisSettings(axisSettingsOf(this.data));
        this.register(() => setAxisSettings(AS_THE_LOOK));

        this.addRibbonIcon('square-function', 'Easy Graphs Charts and TikZ', () => {
            new TikzModal(this.app, this).open();
        });

        // Command palette entry so users who hide the ribbon (or prefer
        // Cmd/Ctrl+P) can still launch the editor. Reported in #2.
        this.addCommand({
            id: 'open-editor',
            name: t('plugin.command.openEditor'),
            callback: () => {
                new TikzModal(this.app, this).open();
            },
        });
        // 6.2.1 (issue #10): the chart on the clipboard (lines, Full LaTeX, a whole block or JSON) in a new editor.
        this.addCommand({
            id: 'new-chart-from-clipboard',
            name: t('plugin.command.newFromClipboard'),
            callback: () => void this.newChartFromClipboard(),
        });

        // Render `easy-tikz` blocks inline via the same SVG renderers the
        // modal uses for its live preview: no external TeX engine needed.
        // A handler left by an earlier load of this plugin that could not clean up (before 5.2.4, see register)
        // would make this load fail: the language is this plugin's own, so this load takes it over.
        if (languageTaken('easy-tikz')) blockLanguages.unregisterCodeBlockPostProcessor?.('easy-tikz');
        this.registerMarkdownCodeBlockProcessor('easy-tikz', (source, el, ctx) => {
            this.renderEasyTikzBlock(source, el, ctx);
        });

        // Optionally also render plain `tikz` blocks the same way. Off by
        // default to coexist with `obsidian-tikzjax` and friends.
        if (this.data.renderTikzBlocks) {
            // Another plugin that renders `tikz` blocks keeps them; the rest of this plugin loads.
            if (languageTaken('tikz')) {
                console.warn('Easy Graphs Charts and TikZ: another plugin renders tikz blocks, so this one leaves them to it');
            } else {
                this.registerMarkdownCodeBlockProcessor('tikz', (source, el, ctx) => {
                    this.renderEasyTikzBlock(source, el, ctx, /* fromTikzTag */ true);
                });
            }
        }

        // While a block is edited in Live Preview, its chart sits under its lines and moves as you type.
        this.syncLiveCharts(false);
        this.registerEditorExtension(this.editorExtensions);
        this.register(() => {
            for (const chart of this.liveDrawn.values()) chart.unload();
            this.liveDrawn.clear();
        });
        // 6.3: what drags changed in a note is the note's again once the note closes, and all of it when the plugin unloads.
        const prune = () => window.setTimeout(() => pruneClosedNotes(this.app), 0);
        this.registerEvent(this.app.workspace.on('layout-change', prune));
        this.registerEvent(this.app.workspace.on('file-open', prune));
        this.register(() => noteDragClear());

        this.addCommand({
            id: 'show-whats-new',
            name: t('plugin.command.whatsNew'),
            callback: () => this.showWhatsNew(),
        });

        this.addCommand({
            id: 'copy-ai-guide',
            name: t('plugin.command.copyAiGuide'),
            callback: () => void this.copyAiGuide(),
        });

        // Every formula in a note is a chart (5.0): the chart of the formula under the pointer (a tap on
        // phones), and a command and a right-click item for the formula at the cursor.
        const hover = new FormulaHover(this.app, {
            enabled: () => this.data.formulaHover !== false,
            sliders: () => this.data.formulaSliders !== false,
            formulaDefault: () => this.data.formulaDefault ?? null,
            formulaDefault3D: () => this.data.formulaDefault3D ?? null, // 6.2.1
            invertDrag3D: () => !!this.data.invertDrag3D,
            recognition: () => this.data.formulaRecognition, // 6.2
            openChart: (data, file) => new TikzModal(this.app, this, { data, sourceFile: file }).open(),
        });
        this.formulaHover = hover;
        this.registerMarkdownPostProcessor((el, ctx) => hover.tag(el, ctx));
        this.registerEditorExtension(hover.editorMarks());
        // The highlight under formulas with a chart: a class on the body of each window.
        this.inEachWindow((doc) => this.applyFormulaMarks(doc));
        this.register(() => {
            for (const doc of this.markDocs) {
                doc.body.removeClass('etz-formula-marks', 'etz-formula-fill', 'etz-formula-square');
                doc.body.setCssProps({ '--etz-mark-colour': '' });
            }
        });
        this.inEachWindow((doc) => {
            this.registerDomEvent(doc, 'mouseover', (e) => hover.over(e));
            this.registerDomEvent(doc, 'pointerdown', (e) => hover.press(e));
            if (Platform.isMobile) this.registerDomEvent(doc, 'click', (e) => hover.tap(e));
            this.registerDomEvent(doc, 'keydown', (e) => {
                if (e.key === 'Escape') hover.close();
            });
        });
        this.register(() => hover.close());
        this.addCommand({
            id: 'plot-formula',
            name: t('plugin.command.plotFormula'),
            editorCallback: (editor) => this.plotFormulaAt(editor),
        });

        // Charts as SVG files (5.0): a note's files follow it when it is saved, with the setting on.
        this.registerEvent(
            this.app.vault.on('modify', (file) => {
                if (this.data.svgFiles && file instanceof TFile) this.svgFiles.schedule(file);
            })
        );
        this.register(() => this.svgFiles.cancel());
        this.addCommand({
            id: 'save-svg-files',
            name: t('plugin.command.saveSvgFiles'),
            checkCallback: (checking) => {
                const file = this.app.workspace.getActiveFile();
                if (!file || file.extension !== 'md') return false;
                if (!checking) void this.saveSvgFiles(file);
                return true;
            },
        });
        this.registerEvent(
            this.app.workspace.on('editor-menu', (menu, editor) => {
                const cur = editor.getCursor();
                if (!formulaAt(editor.getLine(cur.line), cur.ch)) return;
                menu.addItem((item) => item.setTitle(t('plugin.menu.plotFormula')).setIcon('square-function').onClick(() => this.plotFormulaAt(editor)));
            })
        );

        this.addSettingTab(new EasyTikzSettingTab(this.app, this));

        // Chart colours: the theme's or the export's (styles.css), in the main window and every popout.
        this.inEachWindow((doc) => this.applyChartColours(doc));
        this.register(() => {
            for (const doc of this.colourDocs) doc.body.removeClass('etz-export-colours');
        });
        // Charts that read the table above their block follow it when the note changes (5.0).
        this.registerEvent(
            this.app.workspace.on('editor-change', (editor, info) => {
                const file = info.file;
                if (file) this.followTables(file.path, () => editor.getValue());
            })
        );
        this.registerEvent(
            this.app.vault.on('modify', (file) => {
                if (file instanceof TFile && file.extension === 'md') this.followTables(file.path, () => this.app.vault.cachedRead(file));
            })
        );
        this.register(() => {
            for (const timer of this.tableTimers.values()) window.clearTimeout(timer);
            this.tableTimers.clear();
        });
        // A theme change: 2D charts follow by themselves; redraw for what holds concrete colours.
        this.registerEvent(
            this.app.workspace.on('css-change', () => {
                for (const chart of liveCharts) {
                    if (chart.onPage()) chart.redraw();
                    else liveCharts.delete(chart);
                }
            })
        );

        this.register(() => {
            this.unloaded = true;
            this.whatsNew?.close();
        });

        // The local AI server, when switched on (Settings > AI access).
        if (this.data.aiServer) this.app.workspace.onLayoutReady(() => void this.startAi());
        this.register(() => void this.stopAi());

        // "What's new" for people who updated (src/whatsnew.ts). Nothing is written during onload.
        const enabled = this.data.showWhatsNew !== false;
        if (shouldShowWhatsNew(stored, WHATS_NEW_VERSION, enabled)) {
            // Stored data without a record of this popup: an update. Only the slides newer than the popup seen last show.
            const seen = seenVersion(stored);
            this.app.workspace.onLayoutReady(() => {
                if (!this.unloaded && !this.whatsNew) this.showWhatsNew(undefined, seen);
            });
        } else if (needsVaultCheck(stored, WHATS_NEW_VERSION, enabled)) {
            // No stored data: a fresh install, or a 3.x user who never changed a setting. Charts in the vault tell.
            this.app.workspace.onLayoutReady(() => void this.checkEarlierUse(stored));
        } else if (!whatsNewSeen(stored, WHATS_NEW_VERSION)) {
            // Switched off: recorded in memory only; the next save of any kind (a setting, a draft) stores it.
            this.data.whatsNewSeen = WHATS_NEW_VERSION;
        }
    }

    /**
     * No stored data at this load: show the popup if the vault holds an
     * easy-tikz block from before (most 3.x users), otherwise record it as
     * seen (a fresh install). Runs once: the record creates data.json.
     */
    private async checkEarlierUse(stored: unknown) {
        // A data file that exists but could not be read stays on disk as it is: only the popup (if any) writes.
        const unreadable = await this.dataFileExists();
        let used = false;
        try {
            used = await this.vaultHasCharts();
        } catch {
            // Unknown: treated as a fresh install.
        }
        if (this.unloaded || whatsNewSeen(this.data, WHATS_NEW_VERSION)) return;
        if (shouldShowWhatsNew(stored, WHATS_NEW_VERSION, this.data.showWhatsNew !== false, used)) {
            if (!this.whatsNew) this.showWhatsNew();
            return;
        }
        if (unreadable) this.data.whatsNewSeen = WHATS_NEW_VERSION;
        else await this.markWhatsNewSeen();
    }

    /** The vault holds at least one easy-tikz block. Reads notes most likely to hold one first, and stops at the first. */
    private async vaultHasCharts(): Promise<boolean> {
        const { vault, metadataCache } = this.app;
        const ranked: Array<{ file: TFile; rank: number }> = [];
        for (const file of vault.getMarkdownFiles()) {
            const cache = metadataCache.getFileCache(file);
            const rank = chartScanRank(cache ? (cache.sections ?? []).map((s) => s.type) : null);
            if (rank > 0) ranked.push({ file, rank });
        }
        ranked.sort((a, b) => b.rank - a.rank || b.file.stat.mtime - a.file.stat.mtime);
        for (const { file } of ranked) {
            if (this.unloaded) return false;
            let text = '';
            try {
                text = await vault.cachedRead(file);
            } catch {
                continue;
            }
            if (hasEasyTikzBlock(text)) return true;
        }
        return false;
    }

    /** The plugin's data.json exists (loadData returns null for a missing file and for one it cannot read). */
    private async dataFileExists(): Promise<boolean> {
        const dir = this.manifest.dir;
        if (!dir) return false;
        try {
            return await this.app.vault.adapter.exists(normalizePath(`${dir}/data.json`));
        } catch {
            return false;
        }
    }

    /**
     * Open the "What's new" popup. `actions` lets the editor's Help tab keep
     * the popup's buttons in that editor; by default they open a new editor.
     * `seen`: the version of the popup seen last (an update shows only the
     * slides after it); none shows all (the command, the Help link).
     */
    showWhatsNew(actions?: WhatsNewActions, seen?: string) {
        this.whatsNew?.close();
        const modal = new WhatsNewModal(this.app, {
            seen,
            actions: actions ?? {
                tryExample: (chart) => {
                    const editor = new TikzModal(this.app, this);
                    editor.open();
                    editor.loadChart(chart);
                },
                openGuides: (guideId) => {
                    const editor = new TikzModal(this.app, this);
                    editor.open();
                    editor.openHelp(guideId);
                },
                openAi: () => {
                    const editor = new TikzModal(this.app, this);
                    editor.open();
                    editor.openAi();
                },
            },
            // Seen as soon as it opens, so a crash or a quick close never shows it twice.
            onShown: () => void this.markWhatsNewSeen(),
            onClosed: () => {
                if (this.whatsNew === modal) this.whatsNew = null;
            },
        });
        this.whatsNew = modal;
        modal.open();
    }

    private async markWhatsNewSeen() {
        if (whatsNewSeen(this.data, WHATS_NEW_VERSION)) return;
        this.data.whatsNewSeen = WHATS_NEW_VERSION;
        try {
            await this.saveSettings();
        } catch {
            // Not saved: the popup may show once more after the next start, nothing worse.
        }
    }

    /** Documents (main window, popouts) that carry the chart colour class. */
    private colourDocs = new Set<Document>();
    private markDocs = new Set<Document>();

    /** The hover of formulas in notes (5.0), once loaded. */
    formulaHover: FormulaHover | null = null;

    /** 6.2: the setting Formula recognition changed: the formulas of every window are marked anew. */
    refreshFormulaMarks() {
        for (const d of this.markDocs) this.formulaHover?.refresh(d);
    }

    /**
     * The setting Highlight formulas in notes (with Charts for formulas on): a dotted line under formulas with a chart.
     * 6.3.3: or a highlight behind them (Formula highlight style), in the theme's accent or a colour of the user's own,
     * with round or square corners. Classes and one colour on the body of each window; formula.css draws them.
     */
    applyFormulaMarks(doc?: Document) {
        if (doc) this.markDocs.add(doc);
        const on = this.data.formulaHover !== false && this.data.formulaMarks !== false;
        const colour = markColour(this.data.formulaMarkColour);
        for (const d of this.markDocs) {
            d.body.toggleClass('etz-formula-marks', on);
            d.body.toggleClass('etz-formula-fill', on && this.data.formulaMarkStyle === 'highlight');
            d.body.toggleClass('etz-formula-square', this.data.formulaMarkRound === false);
            // An empty value takes the colour off again: the theme's accent.
            d.body.setCssProps({ '--etz-mark-colour': colour });
        }
    }

    applyChartColours(doc?: Document) {
        if (doc) this.colourDocs.add(doc);
        for (const d of this.colourDocs) d.body.toggleClass('etz-export-colours', this.data.chartColours === 'export');
    }

    /** The running AI server, or null. */
    aiServer: AiServer | null = null;
    /** Why the AI server is not running although it is switched on (shown in the settings), or ''. */
    aiStatus = '';

    /** Starts and stops of the AI server run one after another (a fast double click on the switch must not leave one running). */
    private aiChain: Promise<void> = Promise.resolve();

    private aiStep(step: () => Promise<void>): Promise<void> {
        const next = this.aiChain.then(step, step);
        this.aiChain = next.catch(() => undefined);
        return next;
    }

    /** Start (or restart) the local AI server (src/ai/server.ts) with the stored port and token, fixing them first when they are not valid. */
    startAi(): Promise<void> {
        return this.aiStep(async () => {
            await this.closeAi();
            if (!this.data.aiServer || this.unloaded) return;
            let changed = false;
            if (!/^[0-9a-f]{32}$/.test(this.data.aiToken || '')) {
                this.data.aiToken = newToken();
                changed = true;
            }
            if (!Number.isInteger(this.data.aiPort) || this.data.aiPort < 1024 || this.data.aiPort > 65535) {
                this.data.aiPort = DEFAULT_PLUGIN_DATA.aiPort;
                changed = true;
            }
            if (changed) await this.saveSettings();
            const http = await loadHttp();
            if (!http) {
                this.aiStatus = t('plugin.ai.noServerHere');
                return;
            }
            const server = new AiServer(new VaultChartHost(this.app, this.manifest.version, () => this.data.blockFormat, () => new Set(this.data.renderTikzBlocks ? ['easy-tikz', 'tikz'] : ['easy-tikz']), () => this.columnsOn()), { port: this.data.aiPort, token: this.data.aiToken }, http);
            try {
                await server.start();
            } catch (e) {
                this.aiStatus = errorText(e);
                new Notice(t('plugin.ai.couldNotStart', { error: this.aiStatus }));
                return;
            }
            // Switched off or unloaded while it started: it does not stay up.
            if (!this.data.aiServer || this.unloaded) {
                await server.stop();
                return;
            }
            this.aiServer = server;
            this.aiStatus = '';
        });
    }

    stopAi(): Promise<void> {
        return this.aiStep(() => this.closeAi());
    }

    private async closeAi(): Promise<void> {
        const server = this.aiServer;
        this.aiServer = null;
        if (server) await server.stop();
    }

    aiInfo(): { enabled: boolean; running: boolean; port: number; token: string; message: string } {
        return { enabled: this.data.aiServer, running: !!this.aiServer, port: this.data.aiPort, token: this.data.aiToken, message: this.aiStatus };
    }

    async setAiServer(on: boolean): Promise<void> {
        this.data.aiServer = on;
        await this.saveSettings();
        if (on) await this.startAi();
        else await this.stopAi();
    }

    async newAiToken(): Promise<void> {
        this.data.aiToken = newToken();
        await this.saveSettings();
        if (this.data.aiServer) await this.startAi();
    }

    aiGuideText(): string {
        return guideWithLanguage(guideWithWords(AI_GUIDE));
    }

    /** The AI guide (docs/ai.md) on the clipboard, for chats that cannot reach the AI server; with the person's chart words when they set some. */
    /** "New chart from the clipboard": the editor on the clipboard's chart, or a notice saying why there is none. */
    async newChartFromClipboard(): Promise<void> {
        const read = await readClipboardText();
        if (!read.ok) {
            new Notice(read.message);
            return;
        }
        const pasted = readPasted(read.text, true);
        if (pasted.kind !== 'chart') {
            new Notice(pasteMessage(pasted, read.text));
            return;
        }
        // Like a formula's chart: Insert puts it at the cursor of the note.
        const file = this.app.workspace.getActiveFile();
        new TikzModal(this.app, this, { data: pasted.data, sourceFile: file }).open();
    }

    async copyAiGuide(): Promise<void> {
        try {
            await navigator.clipboard.writeText(guideWithLanguage(guideWithWords(AI_GUIDE)));
            new Notice(t('plugin.ai.guideCopied'));
        } catch (e) {
            new Notice(t('plugin.ai.guideCopyFailed', { error: errorText(e) }));
        }
    }

    /** Add (or refresh) the Easy Graphs Charts and TikZ section of AGENTS.md and CLAUDE.md at the vault root, which AI agents read. */
    async writeAgentFiles(): Promise<string[]> {
        const section = agentsSection(this.app.vault.configDir, this.data.aiPort, this.manifest.version);
        const written: string[] = [];
        for (const name of ['AGENTS.md', 'CLAUDE.md']) {
            const file = this.app.vault.getAbstractFileByPath(name);
            if (file instanceof TFile) await this.app.vault.process(file, (old) => mergeAgentsSection(old, section));
            else await this.app.vault.create(name, mergeAgentsSection('', section));
            written.push(name);
        }
        return written;
    }

    async saveUserTemplates(templates: UserTemplate[]) {
        this.data.userTemplates = templates;
        await this.saveData(this.data);
    }

    async saveSettings() {
        await this.saveData(this.data);
    }

    /**
     * Render an `easy-tikz` code block inline. JSON problems (and raw
     * TikZ in a plain `tikz` block) get an error block; everything else
     * becomes an InlineChart: the chart (click to edit), a muted line
     * for render problems and, when the chart has parameters, a strip of
     * live sliders under it.
     */
    private renderEasyTikzBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext, fromTikzTag = false) {
        const trimmed = source.trim();
        // Plain `tikz` blocks that aren't JSON (real LaTeX) shouldn't
        // crash. Show a helpful note instead.
        if (fromTikzTag && !trimmed.startsWith('{')) {
            showBlockError(el, t('plugin.block.rawTikz'));
            return;
        }
        // Untrimmed: problems of a text block name the lines as the note shows them.
        const block = readBlock(fromTikzTag ? trimmed : source);
        if (typeof block === 'string') {
            showBlockError(el, t('plugin.block.renderError', { error: block }));
            return;
        }
        const chart = new InlineChart(this, el, ctx.sourcePath, source, block.data, fromTikzTag ? 'tikz' : 'easy-tikz', block.format, block.problems);
        // Data from the table above the block (5.0): read from the note as Obsidian gives it.
        if (readsTable(block.data)) {
            const info = ctx.getSectionInfo(el);
            if (info) chart.useTable(tableAbove(noteLines(info.text), info.lineStart + 1), info.lineStart + 1);
            else {
                // Not known yet (the block is still being placed): the next frame asks again.
                window.requestAnimationFrame(() => {
                    const later = ctx.getSectionInfo(el);
                    if (later && chart.onPage()) chart.setTable(tableAbove(noteLines(later.text), later.lineStart + 1), later.lineStart + 1);
                });
            }
        }
        chart.mount();
        // When Obsidian removes the block (re-render, Live Preview, closing the note), the chart lets go of its picture.
        const child = new MarkdownRenderChild(el);
        child.register(() => chart.unload());
        ctx.addChild(child);
    }

    /** The window that edits the chart words; when they changed, they are saved and charts that used old words can be rewritten. */
    openChartWords(onChange?: () => void) {
        new ChartWordsModal(this.app, {
            words: () => this.data.chartWords,
            copy: (text, done) => void copyText(text, done),
            changed: (before, after) => {
                void this.changeChartWords(before, after).then(() => onChange?.());
            },
        }).open();
    }

    private async changeChartWords(before: ChartWords, after: ChartWords) {
        this.data.chartWords = after;
        setChartWords(after);
        await this.saveSettings();
        this.redrawNotes();
        await this.rewordVault(before, after);
    }

    /** 6.1: every chart on screen draws again (the setting Chart look changed): reading views, and charts in Live Preview. */
    redrawCharts() {
        this.redrawNotes();
        for (const chart of liveCharts) {
            if (chart.onPage()) chart.redraw();
            else liveCharts.delete(chart);
        }
    }

    /** Charts in open notes in reading view draw again (with new chart words). */
    private redrawNotes() {
        for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
            const view = leaf.view;
            if (view instanceof MarkdownView) view.previewMode?.rerender(true);
        }
    }

    /**
     * After the chart words changed: charts in the vault that read
     * differently now (they used a word that is gone or means another
     * piece) can be written in the new words, after a yes.
     */
    private async rewordVault(before: ChartWords, after: ChartWords) {
        const { vault, metadataCache } = this.app;
        const found: Array<{ file: TFile; changed: number }> = [];
        for (const file of vault.getMarkdownFiles()) {
            const cache = metadataCache.getFileCache(file);
            if (chartScanRank(cache ? (cache.sections ?? []).map((s) => s.type) : null) === 0) continue;
            const text = await vault.cachedRead(file);
            if (!hasEasyTikzBlock(text)) continue;
            const { changed } = rewordNote(text, before, after);
            if (changed) found.push({ file, changed });
        }
        if (!found.length) return;
        const charts = found.reduce((n, f) => n + f.changed, 0);
        const ok = await confirmDialog(this.app, {
            title: t('plugin.reword.title'),
            message: t('plugin.reword.message', { charts, notes: found.length }),
            confirmText: t('plugin.reword.confirm', { count: charts }),
            cancelText: t('common.notNow'),
        });
        if (!ok) return;
        let done = 0;
        for (const { file } of found) {
            await vault.process(file, (text) => {
                const r = rewordNote(text, before, after);
                done += r.changed;
                return r.text;
            });
        }
        new Notice(t('plugin.reword.done', { count: done }));
    }

    /** The chart under a block being edited: on or off as the setting says (every open editor follows). */
    syncLiveCharts(update = true) {
        this.editorExtensions.length = 0;
        if (this.data.liveChart !== false) this.editorExtensions.push(editingCharts(this.liveHost()));
        // 6.3: charts as columns in Live Preview (the setting is read on every layout).
        this.editorExtensions.push(this.columnsExtension);
        if (update) this.app.workspace.updateOptions();
    }

    /** 6.3: Drag charts in notes switched off: every chart dragged in a note is the note's again. */
    syncNoteDrag() {
        if (this.data.noteDrag !== false) return;
        for (const chart of liveCharts) chart.dropNoteDrags();
        noteDragClear();
    }
    /** 6.3: the Live Preview column layout, made once so every editor keeps it while other extensions change. */
    private readonly columnsExtension: Extension = liveColumns({
        enabled: () => this.columnsOn(),
        tags: () => new Set(this.data.renderTikzBlocks ? ['easy-tikz', 'tikz'] : ['easy-tikz']),
    });

    private liveHost(): LiveHost {
        const tags: ReadonlySet<string> = new Set(this.data.renderTikzBlocks ? ['easy-tikz', 'tikz'] : ['easy-tikz']);
        return {
            enabled: () => this.data.liveChart !== false,
            tags: () => tags,
            draw: (el, sourcePath, tag, body, typed, table) => this.drawLive(el, sourcePath, tag, body, typed, table),
            release: (el) => {
                this.liveDrawn.get(el)?.unload();
                this.liveDrawn.delete(el);
            },
        };
    }

    /**
     * Draw the chart under a block being edited, in place of the one drawn
     * there before: the new chart moves from that one's picture. A block that
     * draws nothing yet (empty, or its first line still being typed) shows
     * nothing, and its first chart fades up. While the block cannot be read
     * (JSON half typed), the last chart stays, with the reason under it.
     * Problems wait while you type (quietWhileTyping).
     */
    private drawLive(el: HTMLElement, sourcePath: string, tag: string, body: string, typed: boolean, table?: () => { table: NoteTable | null; line: number }) {
        const fromTikzTag = tag === 'tikz';
        // A plain tikz block that is not JSON is real TikZ: nothing to draw.
        const block = fromTikzTag && !body.trim().startsWith('{') ? null : readBlock(fromTikzTag ? body.trim() : body);
        const before = this.liveDrawn.get(el);
        if (typed) quietWhileTyping(el);
        el.querySelector(':scope > .etz-live-error')?.remove();
        const empty = !body.split(/\r\n?|\n/).some((l) => l.trim() && !/^(%|\/\/|#)/.test(l.trim()) && !/^\\(?:begin|end)\s*\{\s*chart\s*\}\s*$/.test(l.trim()));
        const blank = block === null || empty || (typeof block === 'string' ? !before : !Object.keys(block.data).some((k) => k !== 'v'));
        if (blank) {
            before?.unload();
            this.liveDrawn.delete(el);
            el.empty();
            el.setAttr('data-etz-blank', 'true');
            return;
        }
        if (typeof block === 'string') {
            el.createDiv({ cls: 'tikz-block-error etz-live-error', text: t('plugin.block.error', { error: block }) });
            return;
        }
        const appear = !before && el.hasAttribute('data-etz-blank') && this.data.animateCharts !== false && !reducedMotion();
        el.removeAttribute('data-etz-blank');
        before?.unload();
        el.empty();
        const chart = new InlineChart(this, el, sourcePath, body, block.data, fromTikzTag ? 'tikz' : 'easy-tikz', block.format, block.problems, true);
        // The table above the block (5.0), read from the editor's text.
        if (table && readsTable(block.data)) {
            const found = table();
            chart.useTable(found.table, found.line);
        }
        chart.mount();
        this.liveDrawn.set(el, chart);
        if (appear) appearIn(el);
    }

    /**
     * Open the editor pre-filled with a block's settings. The raw block
     * text lets the modal locate and replace the block by content match
     * (more robust than line numbers when other parts of the file were
     * edited meanwhile).
     */
    openBlockEditor(sourcePath: string, source: string, data: Record<string, unknown>, fenceTag: FenceTag, format: BlockFormat, table?: NoteTable | null) {
        const file = this.app.vault.getAbstractFileByPath(sourcePath);
        new TikzModal(this.app, this, {
            // A copy: the editor must never change the object the note's display patches start from.
            data: cloneData(data),
            sourceFile: file instanceof TFile ? file : null,
            originalBlockText: blockText(fenceTag, source),
            fenceTag,
            blockFormat: format,
            noteTable: table,
        }).open();
    }

    /**
     * Charts that read the table above their block follow it (5.0): after
     * the note changes (typing in it, or the file changed), once typing
     * pauses, each such chart of the note reads its table again and draws
     * when it changed.
     */
    private tableTimers = new Map<string, number>();

    private followTables(path: string, text: () => string | Promise<string>) {
        if (![...liveCharts].some((c) => c.readsTableOf(path))) return;
        const timer = this.tableTimers.get(path);
        if (timer !== undefined) window.clearTimeout(timer);
        this.tableTimers.set(
            path,
            window.setTimeout(() => {
                this.tableTimers.delete(path);
                void Promise.resolve(text()).then((note) => {
                    for (const chart of [...liveCharts]) {
                        if (!chart.onPage()) liveCharts.delete(chart);
                        else if (chart.readsTableOf(path)) chart.followTable(note);
                    }
                });
            }, TABLE_PAUSE_MS)
        );
    }

    /** Write the chart of the formula at the cursor under its paragraph (5.0). */
    plotFormulaAt(editor: Editor): void {
        const cur = editor.getCursor();
        const found = formulaAt(editor.getLine(cur.line), cur.ch);
        if (!found) {
            new Notice(t('plugin.notice.noFormula'));
            return;
        }
        const body = formulaBlock(found.tex, this.data.formulaDefault, this.data.formulaDefault3D);
        if (!body) {
            new Notice(t('plugin.notice.formulaUnreadable', { formula: found.tex }));
            return;
        }
        let at = cur.line;
        while (at < editor.lastLine() && editor.getLine(at + 1).trim() !== '') at++;
        editor.replaceRange(`\n\n\`\`\`easy-tikz\n${body}\n\`\`\``, { line: at, ch: editor.getLine(at).length });
    }

    /** Write the SVG files of a note's charts now and say how it went. */
    async saveSvgFiles(file: TFile): Promise<void> {
        try {
            const count = await this.svgFiles.write(file);
            new Notice(count ? t('plugin.notice.svgFilesSaved', { count }) : t('plugin.notice.svgFilesSame'));
        } catch (e) {
            new Notice(t('plugin.notice.svgFilesFailed', { error: errorText(e) }));
        }
    }

    /**
     * Set up the default chart for formulas in the editor: its button saves the chart as the default.
     * 6.2.1: `solid` sets up the default of 3D formula charts on a surface; it starts from the look
     * such a chart has now (the 3D default, or the default chart for formulas when there is none).
     */
    editFormulaDefault(done: () => void, solid = false): void {
        const formula = solid ? 'f(x, y) = \\frac{x^2 - y^2}{2}' : 'f(x) = \\frac{1}{2}x^2 - 2';
        const sample = parseChartText((formulaChart(formula) ?? []).join('\n')).data as Record<string, unknown>;
        new TikzModal(this.app, this, {
            data: applyFormulaDefault(sample, this.data.formulaDefault, this.data.formulaDefault3D),
            saveAs: {
                label: t(solid ? 'plugin.formula.saveDefault3D' : 'plugin.formula.saveDefault'),
                save: (chart) => {
                    if (solid) this.data.formulaDefault3D = chart;
                    else this.data.formulaDefault = chart;
                    void this.saveSettings();
                    new Notice(t(solid ? 'plugin.formula.defaultSaved3D' : 'plugin.formula.defaultSaved'));
                    done();
                },
            },
        }).open();
    }

    /**
     * Merge a display patch (width / alignment, or the sliders when Connect
     * with others changes in the note; 6.3: the size a resize writes, the rows
     * under the chart) into the block and write the file once. A field patched
     * to undefined is removed. `bounds` (6.3) places the lines of the column's
     * start and end around the block, or removes them, in the same write. The markdown post-processor then re-renders
     * the block from the new source; slider positions survive (see sourceKey).
     * Returns the new block body, or null (after a Notice) when nothing was
     * saved.
     */
    async persistDisplayPatch(sourcePath: string, fenceTag: FenceTag, source: string, patch: Record<string, unknown>, bounds?: ColumnBounds): Promise<string | null> {
        const notFound = () => {
            new Notice(t('plugin.display.notFound'));
            return null;
        };
        const file = this.app.vault.getAbstractFileByPath(sourcePath);
        if (!(file instanceof TFile)) return notFound();
        // Re-parse the source so the patch starts from exactly what the note holds.
        const block = readBlock(source);
        if (typeof block === 'string') return notFound();
        const data: Record<string, unknown> = { ...block.data };
        for (const [key, value] of Object.entries(patch)) {
            if (value === undefined) delete data[key];
            else data[key] = value;
        }
        // A text block keeps its lines: only the display line changes or is added.
        const body = !Object.keys(patch).length ? source.replace(/\s+$/, '') : block.format === 'text' ? writeChartText(source.replace(/\s+$/, ''), data) : JSON.stringify(data, null, 2);
        const original = blockText(fenceTag, source);
        const updated = blockText(fenceTag, body);
        const tags: ReadonlySet<string> = new Set(this.data.renderTikzBlocks ? ['easy-tikz', 'tikz'] : ['easy-tikz']);
        let found = false;
        try {
            await this.app.vault.process(file, (content) => {
                // Index arithmetic, not String.replace: '$$' or "$'" in a label would be read as a replacement pattern.
                const at = content.indexOf(original);
                found = at >= 0;
                if (at < 0) return content;
                const next = content.slice(0, at) + updated + content.slice(at + original.length);
                if (!bounds) return next;
                // 6.3: the lines of the column's bounds, counted from the block's fences.
                const open = content.slice(0, at).split('\n').length - 1;
                return placeBounds(next.split('\n'), open, open + updated.split('\n').length - 1, bounds, tags).join('\n');
            });
        } catch (e) {
            new Notice(t('plugin.display.saveFailed', { error: errorText(e) }));
            return null;
        }
        return found ? body : notFound();
    }

    /** 6.3: the setting Charts as columns (the whole column feature). */
    columnsOn(): boolean {
        return this.data.chartColumns === true;
    }

    /**
     * 6.3: the setting Charts as columns changed: every chart lays its column out again or stands alone, its + buttons
     * and the + that adds a row show or go, and every editor draws its column lines again.
     */
    relayColumns() {
        for (const chart of liveCharts) {
            if (chart.onPage()) chart.relayColumn();
            else liveCharts.delete(chart);
        }
        this.app.workspace.updateOptions();
    }
}

/**
 * One rendered block. Owns its SceneCache, so slider drags only recompute
 * the tools that depend on the dragged parameter. Its MathContext comes
 * from SettingsManager.createMathContext, which MathContext.create
 * memoizes by structure: blocks with the same structure (and an editor
 * open on this block) share one instance, so every evaluation must call
 * math.setParams(this.params) first (render() does). Scene caches stay
 * correct because their dependency keys embed parameter values. Layout:
 *
 *   .etz-inline (outer wrapper, width only, alignment)
 *     .etz-inline-stage
 *       .tikz-rendered-chart.etz-inline-box (aspect-sized; click / Enter / Space opens the editor)
 *       .tikz-rendered-controls (align buttons over the box, on hover), the resize handles and + buttons (6.3)
 *     .etz-inline-issues (muted problem line)
 *     .etz-inline-strip (parameter sliders; keeps its events to itself)
 *     .etz-rows (6.3: the Markdown rows under the chart, with the + below them)
 *
 * 6.3: a chart aligned left or right with room beside it is a column: in
 * Reading view src/columns/reading.ts lays the sections beside it out, in
 * Live Preview src/columns/live.ts moves the wrapper into a layer of the
 * editor and gives the lines beside it room.
 */
class InlineChart {
    private readonly plugin: EasyTikzPlugin;
    private readonly el: HTMLElement;
    private readonly sourcePath: string;
    /** Block body as the note holds it (updated after a display patch is saved). */
    private source: string;
    private readonly data: Record<string, unknown>;
    private readonly fenceTag: FenceTag;
    private readonly format: BlockFormat;
    /** Problems of a text block, with their line and column; shown before the chart's own. */
    private readonly textProblems: SceneIssue[];
    private readonly key: string;

    private manager!: SettingsManager;
    private math!: MathContext;
    private readonly cache = new SceneCache();
    private renderer3d: SVG3DRenderer | null = null;

    /** Parameters as stored in the block, and as currently shown. */
    private saved: Parameter[] = [];
    private params: Parameter[] = [];
    private sliders: LiveSliderHandle[] = [];
    /** Connect with others in the strip (5.0), one per slider row. */
    private links: IconButtonHandle[] = [];
    private resetButton: IconButtonHandle | null = null;
    private expanded = false;

    private wrapper!: HTMLElement;
    /** Positions the overlay controls over the box without nesting them in its role=button. */
    private stage!: HTMLElement;
    private box!: HTMLElement;
    private issuesEl!: HTMLElement;
    /** The drawn chart: an <svg> (2D) or the 3D renderer's root. */
    private chartEl: Element | null = null;
    private width = 0;
    private aspect = 0;
    /** Content box of the chart box in CSS px, measured on full renders (draft frames reuse it). */
    private boxSize = { w: 0, h: 0 };

    private frameRaf: number | null = null;
    private fullTimer: number | null = null;
    /** Redraws in a row that a new `$...$` label asked for (see render2D). */
    private mathRedraws = 0;

    /** Objects new to the picture pop in; null until the first drawing. */
    private popIn: PopIn | null = null;
    private glideRaf: number | null = null;
    /** The chart as it is on screen: during a glide, where the glide is. */
    private shown: Record<string, unknown> | null = null;
    /** The problems of the last full drawing (sources are object names). */
    private chartIssues: SceneIssue[] = [];
    /** This chart's entry in chartMemory. */
    private memory: ChartMemory | null = null;
    /** Drawn under a block being edited (src/live.ts): no editor to open, no width and alignment to save. */
    private readonly live: boolean;
    /** The Markdown table above the block (5.0): undefined while the chart reads none or it is not known. */
    private table: NoteTable | null | undefined = undefined;
    /** Line of the block's opening fence when the table was read (1-based), to find the block again. */
    private blockLine = 0;
    // 6.0 C
    /** Steps and the clock (src/motion6/player.ts); null for a chart that does not move. */
    private player: MotionPlayer | null = null;
    /** The chart at a step before its last: its own settings and context, made from the chart's. */
    private stepView: { step: number; from: MathContext; manager: SettingsManager; math: MathContext } | null = null;
    /** 6.0 entrances: the player is drawing (a step, or a frame of one coming in): nothing pops in. */
    private stepping = false;
    // 6.0 F4
    /** What moves on the clock in a 2D chart, on a canvas inside it (src/motion6/live.ts). */
    private liveLayer: LiveLayer | null = null;
    /** A turning 3D chart: the turn on the clock, and degrees a drag in the note added (not saved). */
    private readonly turn = new Turn();
    private dragTurn = 0;
    /** A drag turned the chart: the click that ends it opens no editor. */
    private turnDragged = false;
    // 6.0 B: Ask the curve under a block in Live Preview, and what the last full 2D drawing drew.
    private ask: AskController | null = null;
    private askDrawn: { layout: RenderLayout; drawn: DrawnScene; pixelScale: number } | null = null;
    /** 6.3: drags of the chart's objects in the note (none under a block being edited). */
    private noteDrag: NoteDrag | null = null;
    // 6.3
    /** The resize handles on the chart's edges and corners. */
    private resize: ResizeHandles | null = null;
    /** The rows under the chart (`text below:`), and what their Markdown renders into. */
    private rowsView: ChartRows | null = null;
    private readonly component = new Component();
    /** The column layout of the Reading view the chart is in (Live Preview lays columns out in src/columns/live.ts). */
    private columns: ReadingColumns | null = null;
    private readonly columnChart: ColumnChart;
    /** The heights of the chart that end with a block of the text beside it (px, 6.3.6): the bottom edge snaps to them. */
    private textEnds: number[] = [];
    /** Watches the block's width: the room in the note decides whether the chart may be a column. */
    private sizeWatch: ResizeObserver | null = null;
    /** During a resize: the box the draft frames draw for (the box is measured on full drawings only), and what to go back to. */
    private resizeBox: { w: number; h: number } | null = null;
    private resizeFrom: { x: unknown; y: unknown; preview: unknown; width: number } | null = null;

    constructor(
        plugin: EasyTikzPlugin,
        el: HTMLElement,
        sourcePath: string,
        source: string,
        data: Record<string, unknown>,
        fenceTag: FenceTag,
        format: BlockFormat,
        problems: TextProblem[],
        live = false
    ) {
        this.live = live;
        this.plugin = plugin;
        this.el = el;
        this.sourcePath = sourcePath;
        this.source = source;
        this.data = data;
        this.fenceTag = fenceTag;
        this.format = format;
        this.textProblems = problems.map((p) => ({ source: t('plugin.chart.textProblemAt', { line: p.line, column: p.column }), message: p.message, severity: 'error' }));
        this.key = sourceKey(sourcePath, data);
        // 6.3: what the column layouts see of this chart.
        this.columnChart = {
            el,
            wrapper: () => this.wrapper,
            side: () => this.columnSide(),
            chartTags: () => new Set(this.plugin.data.renderTikzBlocks ? ['easy-tikz', 'tikz'] : ['easy-tikz']),
            height: () => this.columnHeight(),
            busy: () => !!this.resize?.busy(),
            writeBounds: (bounds) => void this.persist({}, bounds),
            close: () => void this.persist({ displayAlign: undefined }, { start: null, end: null }),
            laid: (column) => {
                this.textEnds = column?.ends ?? [];
                if (column) columnMemory.set(this.key, { side: column.side, top: column.top });
                else columnMemory.delete(this.key);
                if (this.el.hasClass('etz-col-on') === !!column) return;
                this.el.toggleClass('etz-col-on', !!column);
                this.syncPlus();
            },
        };
    }

    /** Before mount: the table above the block (5.0), whose opening fence is on line `line`. */
    useTable(table: NoteTable | null, line: number) {
        this.table = table;
        this.blockLine = line;
    }

    /** The table above the block changed (or became known): draw with it. */
    setTable(table: NoteTable | null, line: number) {
        this.blockLine = line;
        if (this.table !== undefined && tableKey(this.table) === tableKey(table)) return;
        this.table = table;
        if (!this.manager) return;
        this.manager.noteTable = table;
        this.math = this.manager.createMathContext();
        this.cache.clear();
        this.render('full');
    }

    /** This chart reads the table above its block in the note at `path`. */
    readsTableOf(path: string): boolean {
        return !this.live && this.sourcePath === path && this.blockLine > 0 && readsTable(this.data);
    }

    /** The note's text changed: read the table above the block again. */
    followTable(text: string) {
        const tags: ReadonlySet<string> = new Set([this.fenceTag]);
        const found = tableForBlock(text, this.source, this.blockLine, tags);
        if (found) this.setTable(found.table, found.line);
    }

    mount() {
        try {
            // fromJSON migrates 3.x blocks; it gets a copy so `data` stays the block's own JSON.
            this.manager = SettingsManager.fromJSON(cloneData(this.data));
            this.manager.noteTable = this.table;
            // 6.3: what drags in the note changed, while the note stays open (never under a block being edited).
            if (!this.live) restoreLists(this.manager, this.key);
            this.math = this.manager.createMathContext();
        } catch (e) {
            showBlockError(this.el, t('plugin.block.renderError', { error: errorText(e) }));
            return;
        }
        this.saved = normalizeParameters(this.manager.getValue('parameters'));
        const session = sessionGet(this.key);
        this.expanded = !!session && session.expanded;
        this.params = this.saved.map((p) => {
            const v = (p.connected === true ? connectedGet(this.sourcePath, p.name) : undefined) ?? (session ? session.values[p.name] : undefined);
            return typeof v === 'number' && Number.isFinite(v) ? { ...p, value: v } : { ...p };
        });

        const align = this.data.displayAlign;
        this.component.load(); // 6.3: owns what the rows' Markdown renders
        this.wrapper = this.el.createDiv({ cls: this.live ? 'etz-inline etz-inline-live' : 'etz-inline' });
        this.applyAlign(align === 'left' || align === 'right' ? align : 'center');
        // 6.3: a chart that was a column before its block was written stays one from its first frame (the layout confirms it).
        const wasColumn = this.live ? undefined : columnMemory.get(this.key);
        if (wasColumn && wasColumn.side === align && this.plugin.columnsOn()) {
            this.el.addClass('etz-col-host', `etz-col-host-${wasColumn.side}`);
            this.el.setCssProps({ '--etz-col-top': `${wasColumn.top}px` });
            this.wrapper.addClass('etz-col-fit');
        }
        this.stage = this.wrapper.createDiv({ cls: 'etz-inline-stage' });
        this.box = this.stage.createDiv({ cls: 'tikz-rendered-chart etz-inline-box' });
        if (!this.live) {
            this.box.setAttr('role', 'button');
            this.box.setAttr('tabindex', '0');
            // aria-labelledby, not aria-label: Obsidian shows a tooltip for every [aria-label] element.
            const name = visuallyHidden(this.box, t('plugin.chart.label'));
            name.id = uniqueId('inline-chart');
            this.box.setAttr('aria-labelledby', name.id);
        }
        this.issuesEl = this.wrapper.createDiv({ cls: 'etz-inline-issues tikz-hidden' });
        if (!this.live) this.dragInNote(); // 6.3, before the first drawing: it hands over what it draws

        // 6.0 C: a chart with steps or objects that move by themselves gets a player.
        this.player = playerFor(this.manager.serialize(), { draw: (_frame, clock) => this.drawMotion(clock), watched: () => this.box, chart: () => this.manager.serialize() }); // chart: 6.0 entrances
        if (this.player) this.liveLayer = new LiveLayer(); // 6.0 F4
        try {
            this.render('full');
        } catch (e) {
            // Nothing was drawn, so there is no partial chart to keep.
            this.wrapper.remove();
            showBlockError(this.el, t('plugin.block.renderError', { error: errorText(e) }));
            return;
        }

        if (!this.live) this.buildHoverControls();
        this.buildStrip();
        this.buildRows(); // 6.3
        this.player?.watch(); // 6.0 C
        if (!this.live) {
            // 6.3: the column layouts find the chart by its block element.
            columnCharts.set(this.el, this.columnChart);
            this.el.addClass('etz-chart-block');
            // 6.3.5: the block widget of Live Preview by a class (columns.css; a plain tikz block has no cm-lang-easy-tikz).
            const embed = this.el.parentElement;
            if (embed?.hasClass('cm-embed-block')) embed.addClass('etz-chart-embed');
            this.watchColumn();
        }

        liveCharts.add(this);
        this.syncNoteLinks();
        // What is there at first sight never pops in; a block that comes back moves from its last picture.
        this.popIn = new PopIn(drawnNames(this.chartEl));
        if (this.plugin.data.animateCharts !== false) {
            this.remember();
            window.requestAnimationFrame((t) => this.moveFromBefore(t));
        }

        if (this.live) {
            this.askable(); // 6.0 B
            return;
        }
        this.box.addEventListener('click', () => {
            // 6.0 F4: the end of a drag that turned the chart is no click.
            if (this.turnDragged) {
                this.turnDragged = false;
                return;
            }
            this.openEditor();
        });
        this.turnable(); // 6.0 F4
        this.box.addEventListener('keydown', (e: KeyboardEvent) => {
            // Only the focused box itself opens the editor, never keys meant for a control.
            if (e.target !== this.box) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.openEditor();
            }
        });
    }

    private openEditor() {
        this.plugin.openBlockEditor(this.sourcePath, this.source, this.data, this.fenceTag, this.format, this.table);
    }

    /**
     * 6.0 B: the chart under a block in Live Preview answers questions. A
     * click (or tap) that does not move on a curve, a region or a point opens
     * its questions; Enter (or the menu key) opens those of the first
     * function. The answer goes into the block's text.
     */
    private askable() {
        const box = this.box;
        box.addClass('etz-askable');
        box.setAttr('tabindex', '0');
        box.setAttr('role', 'button');
        box.setAttr('aria-haspopup', 'menu');
        const name = visuallyHidden(box, t('notes6.ask.liveLabel'));
        name.id = uniqueId('live-chart');
        box.setAttr('aria-labelledby', name.id);
        this.ask = new AskController({
            data: () => ({ ...this.manager.serialize(), parameters: this.params.map((p) => ({ ...p })) }),
            math: () => {
                this.math.setParams(this.params);
                return this.math;
            },
            drawn: () => {
                const svg = this.chartEl;
                const d = this.askDrawn;
                if (!d || !(svg instanceof SVGElement) || !svg.isConnected) return null;
                const b = svgBoxOf(svg, d.layout);
                return b ? { layout: d.layout, drawn: d.drawn, svg, box: b, pixelScale: d.pixelScale } : null;
            },
            noteTable: () => this.table,
            apply: (next) => {
                if (!writeAnswerIntoBlock(this.el, this.fenceTag, this.source, this.format === 'json' ? 'json' : 'text', this.data, this.saved, next)) new Notice(t('plugin.display.notFound'));
            },
            focusEl: () => this.box,
        });
        let down: { id: number; x: number; y: number; touch: boolean } | null = null;
        // 6.0 F1: a long press of a finger asks too, while it rests.
        const press = new LongPress((x, y) => !!this.ask?.at(x, y, true));
        box.addEventListener('pointerdown', (e) => {
            if (e.button === 0) down = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
            press.down(e);
        });
        box.addEventListener('pointermove', (e) => press.move(e));
        box.addEventListener('contextmenu', (e) => {
            if (press.busy()) e.preventDefault();
        });
        box.addEventListener('pointerup', (e) => {
            const d = down;
            down = null;
            if (press.end(e)) return;
            // A click that did not move: a drag or a scroll is no question.
            if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > (d.touch ? 10 : 5)) return;
            this.ask?.at(e.clientX, e.clientY, d.touch);
        });
        box.addEventListener('pointercancel', (e) => {
            down = null;
            press.end(e);
        });
        box.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.target !== box) return;
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                if (this.ask?.fromKeyboard()) e.preventDefault();
            }
        });
    }

    // ------------------------------------------------------------ rendering

    /**
     * Draw the chart with the current slider values. Draft frames use the
     * coarse grid (2D) or the canvas (3D) and leave the problem line alone.
     * Throws only when the very first render fails (mount shows an error
     * block then); later failures keep the last drawing and report through
     * the problem line.
     */
    private render(quality: 'draft' | 'full') {
        if (quality === 'full') this.cancelFrames();
        let issues: SceneIssue[];
        try {
            // 6.0 C: the chart at the step shown, at the clock's time.
            const view = this.motionView();
            const math = view.math;
            math.setParams(this.params);
            // Ranges may use parameters, so the config is rebuilt every frame.
            const config = view.manager.toRendererConfig(math);
            config.parameters = this.params;
            this.motionConfig(config); // 6.0 C, F4
            this.applySize(config);
            issues = config.is3D ? this.render3D(config, math, quality) : this.render2D(config, math, quality);
            // Hidden tools that nothing reads affect nothing: no problem line for them.
            issues = issues.filter((i) => !i.hiddenSource);
            if (quality === 'full') issues = mergeViewErrors(issues, () => this.manager.resolveView(math).errors, config.is3D).concat(math.parameterIssues());
        } catch (e) {
            if (!this.chartEl) throw e;
            issues = [{ source: 'chart', message: t('plugin.chart.previewFailed', { error: errorText(e) }), severity: 'error' }];
        }
        // 6.0 entrances: a drawing for the steps never pops in (the objects of a step enter by kind).
        this.popIn?.apply(this.chartEl, this.animated() && !this.stepping);
        if (quality === 'full') {
            this.chartIssues = issues;
            this.shown = null;
            this.showIssues(issues);
            if (this.memory) this.remember();
        }
    }

    // --------------------------------------------------------------- motion

    onPage(): boolean {
        return !!this.wrapper && this.wrapper.isConnected;
    }

    /** Draw again as it is (the theme changed). */
    redraw() {
        this.stopGlide();
        this.render('full');
    }

    private animated(): boolean {
        return this.plugin.data.animateCharts !== false && !reducedMotion();
    }

    /** The chart as drawn now: the block's chart with the slider values shown. */
    private state(): Record<string, unknown> {
        return { ...this.manager.serialize(), parameters: this.params.map((p) => ({ ...p })) };
    }

    /** The block as text lines: a text block as written, a JSON block printed (its boilerplate would make any two look alike). */
    private lines(): string {
        if (this.format === 'text') return this.source;
        try {
            return printChartText(this.data);
        } catch {
            return this.source;
        }
    }

    /** Keep this chart's last picture for the block's next drawing. */
    private remember() {
        const entry: ChartMemory = { chart: this, lines: this.memory ? this.memory.lines : this.lines(), state: this.shown ?? this.state(), names: drawnNames(this.chartEl), at: Date.now() };
        if (this.memory) Object.assign(this.memory, entry);
        else {
            this.memory = entry;
            const list = chartMemory.get(this.sourcePath) ?? [];
            list.push(entry);
            chartMemory.set(this.sourcePath, list);
        }
    }

    /** The block left the page: stop drawing, and keep only the picture's data for the block's next drawing. */
    unload() {
        this.ask?.dropPreview(); // 6.0 B
        this.noteDrag?.destroy(); // 6.3
        this.noteDrag = null;
        // 6.3
        this.resize?.destroy();
        this.rowsView?.destroy();
        this.sizeWatch?.disconnect();
        this.sizeWatch = null;
        this.columns?.remove(this.columnChart);
        this.columns = null;
        this.component.unload();
        // In Live Preview a column chart is drawn in the editor's layer, outside its block (src/columns/live.ts).
        if (this.wrapper && this.wrapper.parentElement !== this.el) this.wrapper.remove();
        if (this.memory) {
            // Where the picture is now: mid-glide, the next drawing starts there; pop-ins under way carry on.
            if (this.shown) this.memory.state = this.shown;
            this.memory.names = drawnNames(this.chartEl);
            if (this.popIn) this.memory.pop = this.popIn.snapshot();
            this.memory.chart = null;
            this.memory.at = Date.now();
        }
        this.stopGlide();
        this.cancelFrames();
        this.popIn?.stop();
        this.player?.destroy(); // 6.0 C
        this.player = null;
        this.liveLayer?.destroy(); // 6.0 F4
        this.liveLayer = null;
        liveCharts.delete(this);
        this.syncNoteLinks();
        this.renderer3d = null;
        this.chartEl = null;
    }

    /** The block was drawn before and has come back: glide from that picture; what is new pops in. `t`: this frame's time. */
    private moveFromBefore(t: number) {
        if (!this.onPage() || !this.animated()) return;
        const before = takePredecessor(this.sourcePath, this, this.memory ? this.memory.lines : this.lines());
        if (!before) return;
        this.popIn = new PopIn(before.names, before.pop);
        const sliders = this.params.map((p) => p.name).join('\n');
        const kept = this.keepLastGood(before.state);
        // A slider kept from before (its line is half typed) keeps its row under the chart.
        if (kept && this.params.map((p) => p.name).join('\n') !== sliders) this.rebuildStrip();
        const to = this.state();
        if (glides(before.state, to)) this.glide(before.state, to, t);
        else if (kept) this.render('full');
        else this.popIn.apply(this.chartEl);
    }

    /**
     * While a line is being typed, an object that does not work yet keeps its
     * last working version on screen, and one the text has lost while a line
     * has a problem stays. The problem line still names what is wrong; the
     * block and the editor always get the text as it is. Returns whether the
     * chart on screen changed.
     */
    private keepLastGood(before: Record<string, unknown>): boolean {
        const broken = new Set(this.chartIssues.filter((i) => i.severity === 'error').map((i) => i.source));
        const unread = this.textProblems.length > 0;
        if (!broken.size && !unread) return false;
        const now = this.manager.serialize();
        let changed = false;
        for (const key of ['parameters', 'functions', 'functions3D', 'tools'] as const) {
            const mine = Array.isArray(now[key]) ? (now[key] as Record<string, unknown>[]) : [];
            const theirs = Array.isArray(before[key]) ? (before[key] as Record<string, unknown>[]) : [];
            const named = (o: Record<string, unknown>) => (typeof o.name === 'string' ? o.name : '');
            const last = new Map(theirs.map((o) => [named(o), o]));
            mine.forEach((o, i) => {
                const good = last.get(named(o));
                if (broken.has(named(o)) && good) {
                    mine[i] = cloneData(good);
                    changed = true;
                }
            });
            if (unread) {
                const have = new Set(mine.map(named));
                for (const o of theirs) {
                    if (have.has(named(o))) continue;
                    mine.push(cloneData(o));
                    changed = true;
                }
            }
            now[key] = mine;
        }
        if (!changed) return false;
        this.manager = SettingsManager.fromJSON(now);
        this.manager.noteTable = this.table;
        this.math = this.manager.createMathContext();
        // A slider kept from before draws at the value it had; the others keep theirs.
        const values = new Map(this.params.map((p) => [p.name, p]));
        this.params = normalizeParameters(this.manager.getValue('parameters')).map((p) => values.get(p.name) ?? p);
        const saved = new Map(this.saved.map((p) => [p.name, p]));
        this.saved = this.params.map((p) => saved.get(p.name) ?? { ...p });
        return true;
    }

    /** Glide from `from` to `to`, starting with the frame at `start`; it follows the time of the animation frames. `mix`: the chart on the way (6.3: the reset blends formulas). */
    private glide(from: Record<string, unknown>, to: Record<string, unknown>, start: number, mix = mixCharts) {
        this.stopGlide();
        // Glide frames have their own cache, so the chart's stays as the block draws it.
        const cache = new SceneCache();
        const frame = (t: number) => {
            this.glideRaf = null;
            if (!this.onPage()) return;
            const k = (t - start) / GLIDE_MS;
            if (k >= 1) {
                this.render('full');
                return;
            }
            this.drawState(mix(from, to, ease(k)), cache);
            this.glideRaf = window.requestAnimationFrame(frame);
        };
        // The first frame now, before the browser paints: the old picture, then on towards the new one.
        frame(start);
    }

    private stopGlide() {
        if (this.glideRaf !== null) window.cancelAnimationFrame(this.glideRaf);
        this.glideRaf = null;
    }

    /** One frame of a glide: the chart `state` stands for, in draft quality. */
    private drawState(state: Record<string, unknown>, cache: SceneCache) {
        try {
            const manager = SettingsManager.fromJSON(cloneData(state));
            manager.noteTable = this.table;
            const math = manager.createMathContext({ memo: false });
            const params = normalizeParameters(manager.getValue('parameters'));
            math.setParams(params);
            const config = manager.toRendererConfig(math);
            config.parameters = params;
            this.applySize(config);
            if (config.is3D) this.render3D(config, math, 'draft');
            else this.render2D(config, math, 'draft', cache);
            this.shown = state;
        } catch {
            // A frame that cannot be drawn is skipped; the last one stays.
        }
        this.popIn?.apply(this.chartEl, this.animated());
    }

    private render2D(config: RendererConfig, math: MathContext, quality: 'draft' | 'full', cache: SceneCache = this.cache): SceneIssue[] {
        this.ask?.dropPreview(); // 6.0 B
        // Grid cells in on-screen px: measured on full renders only, never per drag frame.
        // 6.3: during a resize, the box the frame is drawn for.
        if (this.resizeBox) this.boxSize = this.resizeBox;
        else if ((quality === 'full' || !this.boxSize.w) && this.box.isConnected) {
            this.boxSize = { w: this.box.clientWidth, h: this.box.clientHeight };
        }
        const pixelScale = fitPixelScale(this.boxSize.w, this.boxSize.h, config.width, config.height);
        const renderer = new SVGRenderer(config, { math, cache, quality, pixelScale, live: this.liveLayer ?? undefined }); // 6.0 F4: live
        const svg = renderer.render();
        svg.addClass('etz-inline-svg');
        this.placeChart(svg);
        this.noteDrag?.drawn2D(renderer.layout, renderer.drawn, quality === 'full'); // 6.3
        // 6.0 B: what was drawn, for the questions of a click.
        if (this.live && renderer.layout && renderer.drawn) this.askDrawn = { layout: renderer.layout, drawn: renderer.drawn, pixelScale };
        // A new `$...$` label is measured before MathJax has styled it: draw once more when it has.
        // 6.2.1: also while the chart is not on the page yet (Reading view draws its sections before it
        // attaches them): up to 6.2.0 such a chart kept the first, too small boxes of its formulas.
        void renderer.mathSettled?.then((redraw) => {
            if (!redraw) this.mathRedraws = 0;
            else if (this.chartEl === svg && this.mathRedraws < MATH_REDRAW_LIMIT) {
                this.mathRedraws++;
                this.render('full');
            }
        });
        return renderer.issues;
    }

    /**
     * Notes show the renderer's SVG at rest (crisp, selectable). Slider
     * drafts paint the canvas instead: the SVG path rewrites one <path> per
     * surface quad, which costs several times the JS and a style recalc
     * per frame. The class flips only after a render succeeded, so a
     * failing frame never uncovers a stale picture; a full render follows
     * every drag (release, or the pause timer).
     */
    private render3D(config: RendererConfig, math: MathContext, quality: 'draft' | 'full'): SceneIssue[] {
        if (!this.renderer3d) this.renderer3d = new SVG3DRenderer();
        const root = this.renderer3d.getElement();
        this.placeChart(root);
        this.noteDrag?.drawn2D(null, null, quality === 'full'); // 6.3: no object drags in 3D (it turns)
        if (quality === 'draft') {
            this.renderer3d.renderCanvas(config, { math });
            root.addClass('etz-inline-drafting');
        } else {
            this.renderer3d.renderSvg(config, { math });
            root.removeClass('etz-inline-drafting');
        }
        return this.renderer3d.issues;
    }

    /** Put the chart first in the box (the overlay controls follow it). */
    private placeChart(chart: Element) {
        if (this.chartEl === chart) return;
        if (this.chartEl && this.chartEl.parentElement === this.box) this.chartEl.replaceWith(chart);
        else this.box.prepend(chart);
        this.chartEl = chart;
    }

    /**
     * Box aspect from the configured export size; wrapper width from the
     * block's saved displayWidth, else the chart's own width. CSS caps the
     * wrapper at the note width, so narrow panes shrink the chart.
     */
    private applySize(config: RendererConfig) {
        const aspect = config.width > 0 && config.height > 0 ? config.width / config.height : 1.5;
        if (aspect !== this.aspect) {
            this.aspect = aspect;
            this.box.setCssProps({ '--etz-inline-aspect': String(aspect) });
        }
        if (!this.width) {
            const saved = this.data.displayWidth;
            const natural = typeof saved === 'number' && Number.isFinite(saved) ? saved : config.width;
            this.setWidth(natural);
        }
    }

    private setWidth(width: number) {
        this.width = Math.round(Math.max(MIN_NOTE_WIDTH, Math.min(MAX_NOTE_WIDTH, width)));
        this.wrapper.setCssProps({ '--etz-inline-width': `${this.width}px` });
    }

    /**
     * Muted line under the chart: '2 problems: R1 condition 2: ...' (the
     * full list in the tooltip). Info notes (unbounded optimum, empty
     * region) show without a count when there is no error.
     */
    private showIssues(chartIssues: SceneIssue[]) {
        const issues = this.textProblems.concat(chartIssues);
        const errors = issues.filter((i) => i.severity === 'error');
        const ordered = errors.concat(issues.filter((i) => i.severity !== 'error'));
        this.issuesEl.toggleClass('tikz-hidden', ordered.length === 0);
        this.issuesEl.toggleClass('is-error', errors.length > 0);
        if (!ordered.length) {
            this.issuesEl.empty();
            this.issuesEl.removeAttribute('title');
            return;
        }
        const first = issueText(ordered[0]);
        this.issuesEl.setText(errors.length ? t('plugin.chart.problems', { count: errors.length, first }) : first);
        this.issuesEl.setAttr('title', ordered.map((i) => issueText(i)).join('\n'));
    }

    // -------------------------------------------------------------- sliders

    /** Slider drag: draft frame on the next animation frame, full quality after a pause. */
    private requestFrame() {
        if (this.frameRaf === null) {
            this.frameRaf = window.requestAnimationFrame(() => {
                this.frameRaf = null;
                this.render('draft');
            });
        }
        if (this.fullTimer !== null) window.clearTimeout(this.fullTimer);
        this.fullTimer = window.setTimeout(() => {
            this.fullTimer = null;
            this.render('full');
        }, FULL_RENDER_DELAY_MS);
    }

    private cancelFrames() {
        if (this.frameRaf !== null) window.cancelAnimationFrame(this.frameRaf);
        if (this.fullTimer !== null) window.clearTimeout(this.fullTimer);
        this.frameRaf = this.fullTimer = null;
    }

    /**
     * Always-visible slider rows under the chart (when the chart has
     * parameters and 'Show sliders in note' is on): name, live slider,
     * editable value; up to STRIP_ROWS rows, then "Show N more".
     */
    private buildStrip() {
        if (!this.params.length || this.manager.getValue('showSlidersInNote') === false) {
            this.buildMotionStrip(); // 6.0 C
            return;
        }
        const strip = this.wrapper.createDiv({ cls: 'etz-inline-strip etz-tokens' });
        // Keep pointer and key events inside the strip: Live Preview would
        // otherwise move the cursor into the block source mid-drag.
        for (const type of ['pointerdown', 'mousedown', 'click', 'keydown']) {
            strip.addEventListener(type, (e) => e.stopPropagation());
        }
        const name = visuallyHidden(strip, t('plugin.chart.sliders'));
        name.id = uniqueId('inline-sliders');
        strip.setAttr('role', 'group');
        strip.setAttr('aria-labelledby', name.id);

        const rows = strip.createDiv({ cls: 'etz-inline-rows' });
        this.player?.controls(rows); // 6.0 C: Play and steps above the sliders
        const extraRows: HTMLElement[] = [];
        this.sliders = this.params.map((p, i) => {
            const row = rows.createDiv({ cls: 'etz-inline-row' });
            row.createSpan({ cls: 'etz-inline-name', text: p.name, attr: { 'aria-hidden': 'true', title: p.name } });
            if (i >= STRIP_ROWS) extraRows.push(row);
            return liveSlider(row, {
                min: p.min,
                max: p.max,
                step: p.step,
                value: p.value,
                label: p.name,
                readout: 'input',
                onInput: (v) => this.setParam(i, v),
                // Release or a typed value: draw full quality now instead of after the pause.
                onCommit: () => this.render('full'),
            });
        });
        // Connect with others: shown where another chart of the note has a slider of the same name (or it is on).
        this.links = this.live
            ? []
            : this.params.map((p, i) => {
                  const on = p.connected === true;
                  const link = iconButton(rows.children[i] as HTMLElement, {
                      icon: 'link',
                      label: t('plugin.chart.connect', { name: p.name }),
                      size: 'sm',
                      cls: on ? 'etz-inline-link is-on' : 'etz-inline-link',
                      onClick: () => void this.toggleConnected(i),
                  });
                  link.el.setAttr('aria-pressed', String(on));
                  return link;
              });
        this.syncLinks();

        if (extraRows.length) {
            const more = textButton(rows, { text: '', variant: 'link', size: 'sm', cls: 'etz-inline-more' });
            const sync = () => {
                for (const row of extraRows) row.toggleClass('tikz-hidden', !this.expanded);
                more.setText(this.expanded ? t('plugin.chart.showLess') : t('plugin.chart.showMore', { count: extraRows.length }));
                more.el.setAttr('aria-expanded', String(this.expanded));
            };
            more.el.addEventListener('click', () => {
                this.expanded = !this.expanded;
                sync();
                this.storeSession();
            });
            sync();
        }

        this.resetButton = iconButton(strip, {
            icon: 'rotate-ccw',
            label: t('plugin.chart.resetSliders'),
            size: 'sm',
            cls: 'etz-inline-reset',
            onClick: () => this.resetParams(),
        });
        this.updateReset();
    }

    // ------------------------------------------------------ 6.0 C: motion

    /** A strip of only the player's row, for a chart that moves but shows no sliders (print hides it with the strip). */
    private buildMotionStrip() {
        if (!this.player) return;
        const strip = this.wrapper.createDiv({ cls: 'etz-inline-strip etz-tokens etz-motion6-strip' });
        for (const type of ['pointerdown', 'mousedown', 'click', 'keydown']) {
            strip.addEventListener(type, (e) => e.stopPropagation());
        }
        this.player.controls(strip.createDiv({ cls: 'etz-inline-rows' }));
    }

    /** The chart as drawn now: at the step the player shows (objects of later steps hidden), else the chart itself. */
    private motionView(): { manager: SettingsManager; math: MathContext } {
        const step = this.player ? this.player.shownStep() : null;
        if (step === null) {
            this.stepView = null;
            return { manager: this.manager, math: this.math };
        }
        const v = this.stepView;
        if (v && v.step === step && v.from === this.math) return v;
        const manager = SettingsManager.fromJSON(atStep(this.manager.serialize(), step));
        manager.noteTable = this.table;
        this.stepView = { step, from: this.math, manager, math: manager.createMathContext() };
        return this.stepView;
    }

    /** The player moved: another step (the chart drawn whole), or a frame of the clock (drawn quickly). */
    private drawMotion(clock: boolean) {
        if (!this.onPage()) return;
        this.stepping = true;
        try {
            this.drawPlayerFrame(clock);
        } finally {
            this.stepping = false;
        }
    }

    private drawPlayerFrame(clock: boolean) {
        if (!clock) {
            this.stopGlide();
            this.render('full');
            return;
        }
        // 6.0 F4: a frame of the clock alone moves the live canvas of a 2D chart; the SVG stays.
        const frame = this.player?.frame();
        const entering = !!frame && (frame.enter !== undefined || frame.leave !== undefined); // 6.0 entrances
        if (frame && frame.progress >= 1 && !entering && this.liveLayer?.active() && !this.manager.getValue('dimension')) {
            this.liveLayer.paint(frame.time);
            return;
        }
        try {
            const view = this.motionView();
            view.math.setParams(this.params);
            const config = view.manager.toRendererConfig(view.math);
            config.parameters = this.params;
            this.motionConfig(config); // 6.0 C, F4
            this.applySize(config);
            if (config.is3D) this.render3D(config, view.math, 'draft');
            // 6.0 entrances: frames of a step coming in are the settled picture's (its scene is in the memo), partly drawn.
            else this.render2D(config, view.math, entering ? 'full' : 'draft');
        } catch {
            // A frame that cannot be drawn is skipped; the last one stays.
        }
        this.popIn?.apply(this.chartEl, this.animated() && !entering);
    }

    // ---------------------------------------------- 6.0 F4: live canvas, turning

    /** The clock's frame into the config, and the turn of a turning 3D chart. */
    private motionConfig(config: RendererConfig) {
        if (!this.player) return;
        config.motion = this.player.frame();
        if (config.is3D && this.manager.getValue('turning') === true) config.turn = this.dragTurn + this.turn.angle(config.motion.time, turnSpeed(this.manager.getValue('turnSpeed')));
    }

    /** A turning 3D chart turns with a sideways drag in the note too (the chart text keeps its view). */
    private turnable() {
        const box = this.box;
        let drag: { id: number; x: number; y: number; from: number; moved: boolean } | null = null;
        const time = () => (this.player ? this.player.frame().time : 0);
        box.addEventListener('pointerdown', (e: PointerEvent) => {
            if (e.button !== 0 || !this.player || this.manager.getValue('turning') !== true || !this.manager.getValue('dimension')) return;
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: this.dragTurn + this.turn.angle(time(), turnSpeed(this.manager.getValue('turnSpeed'))), moved: false };
        });
        box.addEventListener('pointermove', (e: PointerEvent) => {
            if (!drag || drag.id !== e.pointerId) return;
            const dx = e.clientX - drag.x;
            if (!drag.moved) {
                // A drag that goes more down than sideways is the page scrolling.
                if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
                drag.moved = true;
                this.turn.hold(true, time());
                box.setPointerCapture(e.pointerId);
            }
            this.dragTurn = drag.from + dx * TURN_DRAG_DEG_PER_PX;
            this.drawMotion(true);
        });
        const end = (e: PointerEvent) => {
            if (!drag || drag.id !== e.pointerId) return;
            if (drag.moved) {
                this.turnDragged = true;
                this.turn.hold(false, time());
                window.setTimeout(() => (this.turnDragged = false), 0);
            }
            drag = null;
        };
        box.addEventListener('pointerup', end);
        box.addEventListener('pointercancel', end);
    }

    /** The slider rows again, for the sliders the chart has now. */
    private rebuildStrip() {
        this.wrapper.querySelector(':scope > .etz-inline-strip')?.remove();
        this.sliders = [];
        this.links = [];
        this.resetButton = null;
        this.buildStrip();
        // 6.3: the rows stay under the sliders.
        if (this.rowsView) this.wrapper.appendChild(this.rowsView.el);
    }

    private setParam(index: number, value: number) {
        this.stopGlide();
        this.params[index] = { ...this.params[index], value };
        this.storeSession();
        this.updateReset();
        this.requestFrame();
        if (this.params[index].connected === true) this.share(this.params[index].name, value);
    }

    /** A connected slider moved: the note's other charts with a connected slider of that name follow (5.0). */
    private share(name: string, value: number) {
        connectedSet(this.sourcePath, name, value);
        for (const chart of liveCharts) {
            if (chart !== this && chart.sourcePath === this.sourcePath) chart.follow(name, value);
        }
    }

    /** Another chart of the note moved its connected slider `name`: this one moves too, when its slider is connected. */
    follow(name: string, value: number) {
        const i = this.params.findIndex((p) => p.name === name && p.connected === true);
        if (i < 0 || Object.is(this.params[i].value, value)) return;
        this.stopGlide();
        this.params[i] = { ...this.params[i], value };
        this.sliders[i]?.setValue(value);
        this.storeSession();
        this.updateReset();
        this.requestFrame();
    }

    /** Has this chart a slider called `name`? */
    hasSlider(name: string): boolean {
        return this.params.some((p) => p.name === name);
    }

    /** Is this chart drawn from a block with this text (the same block in another view)? */
    sameBlock(source: string): boolean {
        return this.source.trim() === source.trim();
    }

    /** The link buttons of the note's charts: another chart may have come or gone. */
    private syncNoteLinks() {
        for (const chart of liveCharts) {
            if (chart.sourcePath === this.sourcePath) chart.syncLinks();
        }
    }

    /**
     * Show a row's link button when it is on, or when another chart of the
     * note has a slider of its name. The same block drawn twice (Reading view
     * and Live Preview of one note, or the note in two panes) is not another chart.
     */
    syncLinks() {
        this.links.forEach((link, i) => {
            const p = this.params[i];
            if (!p) return;
            let shared = false;
            for (const chart of liveCharts) {
                if (chart !== this && chart.sourcePath === this.sourcePath && !chart.sameBlock(this.source) && chart.hasSlider(p.name)) shared = true;
            }
            link.el.toggleClass('tikz-hidden', !(p.connected === true || shared));
        });
    }

    /** Connect with others on or off for one slider: the block's line gets or loses `connected` (the file is written). */
    private async toggleConnected(index: number) {
        const parameters = this.saved.map((p, i) => {
            const copy: Parameter = { ...p };
            if (i !== index) return copy;
            if (copy.connected === true) delete copy.connected;
            else copy.connected = true;
            return copy;
        });
        const body = await this.plugin.persistDisplayPatch(this.sourcePath, this.fenceTag, this.source, { parameters });
        if (body !== null) this.source = body;
    }

    private resetParams() {
        const hadFocus = !!this.resetButton && activeDocument.activeElement === this.resetButton.el;
        this.params = this.saved.map((p) => ({ ...p }));
        this.params.forEach((p, i) => this.sliders[i]?.setValue(p.value));
        this.storeSession();
        this.updateReset();
        for (const p of this.params) if (p.connected === true) this.share(p.name, p.value);
        // The button is disabled now; keep keyboard users in the strip.
        if (hadFocus) this.sliders[0]?.input.focus();
        this.render('full');
    }

    private isModified(): boolean {
        return this.params.some((p, i) => !Object.is(p.value, this.saved[i].value));
    }

    private updateReset() {
        this.resetButton?.setDisabled(!this.isModified());
        this.noteDrag?.sync(); // 6.3: the reset icon of drags that moved a slider
    }

    private storeSession() {
        const values: Record<string, number> = {};
        this.params.forEach((p, i) => {
            if (!Object.is(p.value, this.saved[i].value)) values[p.name] = p.value;
        });
        const empty = Object.keys(values).length === 0 && !this.expanded;
        sessionSet(this.key, empty ? null : { values, expanded: this.expanded });
    }

    // ------------------------------------------------- 6.3: drag in the note

    /**
     * 6.3: a drag that starts on an object of the 2D chart edits it as in the
     * editor (src/notes6/noteDrag.ts), and nothing is written into the note.
     * The changed lists stay while the note is open (noteDragCore.ts), the
     * slider values a drag moves go to the slider session like a slider moved
     * by hand, and the reset icon at the top left takes both back.
     */
    private dragInNote() {
        this.noteDrag = new NoteDrag({
            key: this.key,
            path: this.sourcePath,
            box: this.box,
            stage: this.stage,
            enabled: () => this.plugin.data.noteDrag !== false,
            draggable: () => this.manager.getValue('dimension') !== true && (!this.player || this.player.shownStep() === null),
            svg: () => (this.chartEl && this.chartEl.localName === 'svg' ? (this.chartEl as SVGElement) : null),
            manager: () => this.manager,
            params: () => this.params,
            math: () => {
                this.math.setParams(this.params);
                return this.math;
            },
            newMath: (memo) => {
                this.math = this.manager.createMathContext({ memo });
            },
            setParam: (name, value) => this.dragParam(name, value),
            dragStart: () => this.stopGlide(),
            frame: () => this.requestFrame(),
            full: () => this.render('full'),
            gliding: () => this.glideRaf !== null,
            slidersModified: () => this.isModified(),
            savedLists: () => listsOf(SettingsManager.fromJSON(cloneData(this.data))),
            reset: () => this.resetToNote(),
            reload: () => this.reloadDrags(),
        });
    }

    /** 6.3: a drag moved slider `name`: its row, the session and the connected charts follow, as for a slider moved by hand. */
    private dragParam(name: string, value: number) {
        const i = this.params.findIndex((p) => p.name === name);
        if (i < 0 || Object.is(this.params[i].value, value)) return;
        this.params[i] = { ...this.params[i], value };
        this.sliders[i]?.setValue(value);
        this.storeSession();
        this.updateReset();
        if (this.params[i].connected === true) this.share(name, value);
    }

    /** 6.3, the reset icon: the chart the note holds, with its saved slider values, gliding there from the picture on screen. */
    private resetToNote() {
        const from = this.shown ?? this.state();
        this.stopGlide();
        this.cancelFrames();
        this.manager = SettingsManager.fromJSON(cloneData(this.data));
        this.manager.noteTable = this.table;
        this.math = this.manager.createMathContext();
        this.params = this.saved.map((p) => ({ ...p }));
        this.params.forEach((p, i) => this.sliders[i]?.setValue(p.value));
        this.storeSession();
        this.updateReset();
        for (const p of this.params) if (p.connected === true) this.share(p.name, p.value);
        const to = this.state();
        if (this.animated() && resetGlides(from, to)) this.glide(from, to, window.performance.now(), resetMix);
        else this.render('full');
    }

    /** 6.3: another view of this chart changed or reset its drags: draw from what is kept now. */
    private reloadDrags() {
        this.stopGlide();
        this.manager = SettingsManager.fromJSON(cloneData(this.data));
        this.manager.noteTable = this.table;
        restoreLists(this.manager, this.key);
        this.math = this.manager.createMathContext();
        this.render('full');
    }

    /** 6.3: the setting Drag charts in notes was switched off: hover and drags end, and a dragged chart is the note's again. */
    dropNoteDrags() {
        const drag = this.noteDrag;
        if (!drag) return;
        drag.stop();
        if (noteDragPeek(this.key)) drag.reset();
    }

    // ------------------------------------------------------- hover controls

    private applyAlign(align: Align) {
        this.wrapper.removeClass('align-left', 'align-center', 'align-right');
        this.wrapper.addClass('align-' + align);
    }

    /**
     * Floating overlay controls on the chart: align buttons on the left
     * (they fade in on hover / focus via CSS) and, 6.3, the resize handles on
     * the edges and corners (src/columns/resize.ts), which replace the width
     * slider, and a + outside each side edge of a chart that stands alone
     * ("Add column to the left / right"). They are siblings of the box, not
     * children, so the box's role=button has no interactive content. Their
     * events stop here, so Live Preview does not move the cursor either.
     */
    private buildHoverControls() {
        const stop = (e: Event) => e.stopPropagation();
        const alignBar = this.stage.createDiv({ cls: 'tikz-rendered-controls tikz-rendered-align' });
        const makeAlignBtn = (key: Align, icon: string, label: string) => {
            const btn = alignBar.createEl('button', { cls: 'tikz-rendered-btn', attr: { type: 'button', 'aria-label': label } });
            setIcon(btn, icon);
            btn.addEventListener('click', () => {
                const was = this.align();
                if (was === key) return;
                this.applyAlign(key);
                this.relayColumn();
                void this.persist({ displayAlign: key === 'center' ? undefined : key }).then((ok) => {
                    if (ok) return;
                    this.applyAlign(was);
                    this.relayColumn();
                });
            });
        };
        makeAlignBtn('left', 'align-left', t('plugin.chart.alignLeft'));
        makeAlignBtn('center', 'align-center', t('plugin.chart.alignCenter'));
        makeAlignBtn('right', 'align-right', t('plugin.chart.alignRight'));
        for (const type of ['pointerdown', 'mousedown', 'click', 'keydown']) alignBar.addEventListener(type, stop);

        // 6.3: resize like a pane.
        this.resize = new ResizeHandles({
            stage: this.stage,
            align: () => this.align(),
            start: () => this.resizeStart(),
            frame: (now, h) => this.resizeFrame(now, h),
            commit: (start, now, h) => this.resizeCommit(start, now, h),
            cancel: () => this.resizeBack(),
            natural: () => this.naturalWidth(),
            // The text beside it ends here: as heights of the picture, without its rows.
            ends: () => (this.el.hasClass('etz-col-on') ? this.textEnds.map((h) => h - (this.columnHeight() - this.box.offsetHeight)) : []),
            placement: (w, avail) => (!this.plugin.columnsOn() || this.align() === 'center' ? 'alone' : columnFits(this.align(), w, avail) ? 'beside' : 'tooWide'),
        });
        // A handle that had the focus when the block was written has it again in the chart drawn from the new block.
        const back = focusAfterWrite;
        if (back && back.key === this.key && Date.now() - back.at < 5000) {
            focusAfterWrite = null;
            window.requestAnimationFrame(() => this.resize?.focus(back.handle));
        }

        // 6.3: + outside a side edge of a chart that stands alone: the text of the note beside it.
        const plus = (side: 'left' | 'right') => {
            const btn = this.stage.createEl('button', {
                cls: ['etz-col-plus', `etz-col-plus-${side}`],
                text: '+',
                attr: { type: 'button', 'aria-label': t(side === 'left' ? 'plugin.columns.addLeft' : 'plugin.columns.addRight'), 'data-tooltip-position': side },
            });
            for (const type of ['pointerdown', 'mousedown', 'keydown']) btn.addEventListener(type, stop);
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                // Text on the left: the chart goes to the right, half the note wide.
                const align: Align = side === 'left' ? 'right' : 'left';
                const width = Math.max(MIN_NOTE_WIDTH, Math.round(this.available() / 2));
                this.applyAlign(align);
                this.setWidth(width);
                this.relayColumn();
                void this.persist({ displayAlign: align, displayWidth: width });
            });
        };
        plus('left');
        plus('right');
        this.syncPlus();
        // 6.3.1: the + and the handles show when the pointer or the focus comes to the chart: they stay whole there.
        this.stage.addEventListener('pointerenter', (e) => {
            // 6.3.9: the handles and the + are for a mouse or a pen; a finger scrolls the note (columns.css).
            this.stage.toggleClass('etz-pointed', e.pointerType !== 'touch');
            this.fitEdges();
        });
        this.stage.addEventListener('focusin', () => this.fitEdges());
    }

    /**
     * 6.3.1: where the note leaves too little room beside the chart (a narrow
     * pane, a chart as wide as the text), the + of that side moves nearer the
     * chart or inside its edge and the handles move in, so nothing is cut.
     */
    private fitEdges() {
        const box = this.stage.getBoundingClientRect();
        if (!box.width) return;
        const clip = clipEdges(this.stage);
        for (const side of ['left', 'right'] as const) {
            const room = side === 'left' ? box.left - clip.left : clip.right - box.right;
            const place = plusPlace(room);
            this.stage.toggleClass(`etz-plus-in-${side}`, place.side === 'in');
            this.stage.setCssProps({ [`--etz-plus-out-${side}`]: place.side === 'out' ? `${place.offset}px` : '' });
            this.stage.toggleClass(`etz-handles-in-${side}`, handlesIn(room));
        }
    }

    /** The chart's alignment as shown. */
    private align(): Align {
        return this.wrapper.hasClass('align-left') ? 'left' : this.wrapper.hasClass('align-right') ? 'right' : 'center';
    }

    /** The width of the note where the chart is drawn (px). */
    private available(): number {
        return this.el.clientWidth || this.wrapper.parentElement?.clientWidth || 0;
    }

    /**
     * 6.3: the side of the chart's column when it may be one now: the setting
     * is on, the chart is aligned left or right, and the note leaves room for
     * text beside it. Charts under a block being edited and in callouts never are.
     */
    private columnSide(): 'left' | 'right' | null {
        if (this.live || !this.plugin.columnsOn() || !this.onPage()) return null;
        const align = this.align();
        if (align === 'center') return null;
        const avail = this.available();
        return avail > 0 && columnFits(align, this.wrapper.offsetWidth, avail) ? align : null;
    }

    /** 6.3.6: the chart's height without the controls under it: what its column's text is measured against. */
    private columnHeight(): number {
        const strip = this.wrapper.querySelector<HTMLElement>(':scope > .etz-inline-strip');
        const rows = this.wrapper.querySelector<HTMLElement>(':scope > .etz-rows');
        if (rows && !rows.hasClass('is-empty')) return this.wrapper.offsetHeight;
        // Only controls under the picture: the sliders, the + that adds a row.
        return strip ? strip.offsetTop : this.stage.offsetTop + this.stage.offsetHeight;
    }

    /** 6.3: lay the chart's column out again (its alignment, its size or the setting changed). */
    relayColumn() {
        this.resize?.sync();
        this.syncPlus();
        this.rowsView?.sync();
        this.wrapper.toggleClass('etz-col-fit', !!this.columnSide());
        this.columns?.schedule();
        if (!this.plugin.columnsOn() || this.align() === 'center') this.el.removeClass('etz-col-host', 'etz-col-host-left', 'etz-col-host-right');
        // Live Preview: the editor's layout (src/columns/live.ts) looks at the charts again.
        this.el.dispatchEvent(new CustomEvent('etz-columns', { bubbles: true }));
    }

    /** The + buttons: on a chart that stands alone, when the setting is on and half the note leaves room for text. */
    private syncPlus() {
        const show = this.plugin.columnsOn() && this.available() / 2 >= MIN_TEXT_BESIDE && !this.el.hasClass('etz-col-on');
        this.stage.toggleClass('etz-col-addable', show);
    }

    /** 6.3: the block's width decides whether the chart may be a column; Reading view lays its columns out in src/columns/reading.ts. */
    private watchColumn() {
        const win = this.el.ownerDocument.defaultView ?? window;
        this.sizeWatch = new win.ResizeObserver(() => {
            if (!this.onPage()) return;
            if (!this.columns) this.columns = readingColumnsFor(this.plugin.app, this.columnChart);
            this.syncPlus();
            // 6.3.9: also before the pointer comes: a hidden + or handle past the note's edge made the note scroll sideways.
            this.fitEdges();
            this.wrapper.toggleClass('etz-col-fit', !!this.columnSide());
            this.columns?.schedule();
            // Live Preview: the editor's column layout looks again.
            this.el.dispatchEvent(new CustomEvent('etz-columns', { bubbles: true }));
        });
        this.sizeWatch.observe(this.el);
    }

    /** 6.3: the rows under the chart (`text below:` in the block). */
    private buildRows() {
        const rows = rowsOf(this.data) ?? [];
        if (this.live && !rows.length) return;
        this.rowsView = new ChartRows(this.wrapper, {
            app: this.plugin.app,
            sourcePath: this.sourcePath,
            component: this.component,
            rows: () => rowsOf(this.data) ?? [],
            save: (next) => void this.persist({ [ROWS_KEY]: next.length ? next : undefined }),
            editable: !this.live,
            addable: () => this.plugin.columnsOn(),
        });
    }

    /**
     * 6.3: write a patch of the block's fields (undefined removes one) and,
     * with `bounds`, the lines of the column's start and end, in one write. On failure a Notice
     * says why and the result is false.
     */
    private async persist(patch: Record<string, unknown>, bounds?: ColumnBounds): Promise<boolean> {
        const body = await this.plugin.persistDisplayPatch(this.sourcePath, this.fenceTag, this.source, patch, bounds);
        if (body === null) return false;
        this.source = body;
        for (const [key, value] of Object.entries(patch)) {
            if (value === undefined) delete this.data[key];
            else this.data[key] = value;
        }
        return true;
    }

    // ------------------------------------------------------------ 6.3: resize

    /** Where a resize starts: the paper, the canvas, the shown width and the room in the note. */
    private resizeStart(): SizeStart | null {
        if (!this.onPage() || !this.manager) return null;
        this.stopGlide();
        const canvas = this.manager.previewCanvas();
        const paper = this.manager.paperSize();
        const shownW = this.wrapper.getBoundingClientRect().width;
        if (!(shownW > 0)) return null;
        this.resizeFrom = { x: this.manager.getValue('size_x_cm'), y: this.manager.getValue('size_y_cm'), preview: this.manager.getValue('previewSize'), width: this.width };
        return { wCm: paper.w, hCm: paper.h, canvasW: canvas.width, canvasH: canvas.height, shownW, avail: this.available(), align: this.align() };
    }

    /** A frame of a resize: the chart at its new width; after an edge, laid out again on its new paper (draft quality). */
    private resizeFrame(now: SizeNow, h: Handle) {
        this.setWidth(now.shownW);
        if (!isCorner(h)) {
            this.manager.setValue('size_x_cm', now.wCm);
            this.manager.setValue('size_y_cm', now.hCm);
            this.manager.setValue('previewSize', now.preview);
            this.stepView = null;
            const c = canvasOf(now.preview, now.wCm, now.hCm);
            this.resizeBox = { w: now.shownW, h: (now.shownW * c.h) / c.w };
            this.render('draft');
        }
        this.columns?.schedule();
    }

    /** The resize ended: a full drawing, then one write of what changed. */
    private resizeCommit(start: SizeStart, now: SizeNow, h: Handle) {
        this.resizeBox = null;
        const from = this.resizeFrom;
        this.resizeFrom = null;
        this.render('full');
        const patch = sizePatch(start, now, h, typeof this.data.displayWidth === 'number');
        if (!Object.keys(patch).length) return;
        const focused = this.stage.querySelector<HTMLElement>('.etz-resize-handle:focus');
        const handle = focused?.getAttribute('data-etz-handle') as Handle | null;
        if (handle) focusAfterWrite = { key: this.key, handle, at: Date.now() };
        void this.persist(patch).then((ok) => {
            if (ok) return;
            this.resizeFrom = from;
            this.resizeBack();
        });
    }

    /** Escape, or the write failed: the chart as the block has it. */
    private resizeBack() {
        const from = this.resizeFrom;
        this.resizeFrom = null;
        this.resizeBox = null;
        if (from) {
            for (const [key, value] of [['size_x_cm', from.x], ['size_y_cm', from.y], ['previewSize', from.preview]] as const) this.manager.setValue(key, value);
            this.stepView = null;
            if (from.width) this.setWidth(from.width);
        }
        this.render('full');
        this.columns?.schedule();
    }

    /** Double-click on a handle: the chart's natural width (the block's displayWidth goes). */
    private naturalWidth() {
        this.width = 0;
        this.render('full');
        this.columns?.schedule();
        if (typeof this.data.displayWidth === 'number') void this.persist({ displayWidth: undefined });
    }
}

class EasyTikzSettingTab extends PluginSettingTab {
    private plugin: EasyTikzPlugin;

    constructor(app: App, plugin: EasyTikzPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    /**
     * Declarative settings (Obsidian 1.13+). The framework renders these
     * and indexes them for the settings search; values flow through
     * `getControlValue` / `setControlValue` below.
     */
    getSettingDefinitions(): SettingDefinitionItem[] {
        return [
            {
                name: t('plugin.settings.language.name'),
                desc: t('plugin.settings.language.desc'),
                aliases: ['language', 'interface language', 'Japanese', '日本語', '言語', 'translation', 'locale'],
                control: {
                    type: 'dropdown',
                    key: 'interfaceLanguage',
                    options: { auto: t('plugin.settings.language.auto', { language: LANGUAGE_NAMES[resolveLanguage('auto', getLanguage())] }), ...LANGUAGE_NAMES },
                    defaultValue: 'auto',
                },
            },
            {
                name: t('plugin.settings.format.name'),
                desc: t('plugin.settings.format.desc'),
                aliases: ['形式', 'フォーマット', 'テキスト', '書き方'],
                control: { type: 'dropdown', key: 'blockFormat', options: { text: t('plugin.settings.format.text'), json: 'JSON' }, defaultValue: 'text' },
            },
            {
                name: t('plugin.settings.colours.name'),
                desc: t('plugin.settings.colours.desc'),
                aliases: ['色', 'カラー', '配色', 'テーマ', 'ダークモード'],
                control: {
                    type: 'dropdown',
                    key: 'chartColours',
                    options: { theme: t('plugin.settings.colours.theme'), export: t('plugin.settings.colours.export') },
                    defaultValue: 'theme',
                },
            },
            {
                // 6.2.1: the look and, under it, its axes one by one.
                type: 'group',
                heading: t('plugin.settings.look.name'),
                items: [
                    {
                        name: t('plugin.settings.look.row'),
                        desc: t('plugin.settings.look.desc'),
                        aliases: ['chart look', 'look', 'style', 'clean', 'classic', 'axes', 'grid', 'グラフの見た目', '見た目', 'スタイル', 'クラシック', '軸', 'グリッド'],
                        control: {
                            type: 'dropdown',
                            key: 'chartLook',
                            options: { clean: t('plugin.settings.look.clean'), classic: t('plugin.settings.look.classic') },
                            defaultValue: 'clean',
                        },
                    },
                    {
                        name: t('plugin.settings.axisLines.name'),
                        desc: t('plugin.settings.axisLines.desc'),
                        aliases: ['axis', 'axes', 'line', 'thickness', 'thin', 'thick', 'box', '軸', '線', '太さ', '細い', '太い'],
                        control: {
                            type: 'dropdown',
                            key: 'axisLines',
                            options: { look: t('plugin.settings.axes.asTheLook'), thin: t('plugin.settings.axisLines.thin'), thick: t('plugin.settings.axisLines.thick') },
                            defaultValue: 'look',
                        },
                    },
                    {
                        name: t('plugin.settings.axisArrows.name'),
                        desc: t('plugin.settings.axisArrows.desc'),
                        aliases: ['axis', 'axes', 'arrow', 'arrowhead', 'arrows', '軸', '矢印'],
                        control: {
                            type: 'dropdown',
                            key: 'axisArrows',
                            options: { look: t('plugin.settings.axes.asTheLook'), on: t('plugin.settings.axisArrows.on'), off: t('plugin.settings.axisArrows.off') },
                            defaultValue: 'look',
                        },
                    },
                    {
                        name: t('plugin.settings.axisNames.name'),
                        desc: t('plugin.settings.axisNames.desc'),
                        aliases: ['axis', 'axes', 'label', 'labels', 'name', 'names', 'x', 'y', 'letters', '軸', 'ラベル', '名前'],
                        control: {
                            type: 'dropdown',
                            key: 'axisNames',
                            options: { look: t('plugin.settings.axes.asTheLook'), always: t('plugin.settings.axisNames.always'), named: t('plugin.settings.axisNames.named') },
                            defaultValue: 'look',
                        },
                    },
                    {
                        name: t('plugin.settings.axisNumbers.name'),
                        desc: t('plugin.settings.axisNumbers.desc'),
                        aliases: ['axis', 'axes', 'numbers', 'ticks', 'tick labels', 'size', 'font', 'small', 'large', '軸', '数値', '目盛り', '大きさ'],
                        control: {
                            type: 'dropdown',
                            key: 'axisNumbers',
                            options: { look: t('plugin.settings.axes.asTheLook'), small: t('plugin.settings.axisNumbers.small'), large: t('plugin.settings.axisNumbers.large') },
                            defaultValue: 'look',
                        },
                    },
                    {
                        // 6.2.2: numbers a curve or a marked point covers, in the clean look.
                        name: t('plugin.settings.coveredNumbers.name'),
                        desc: t('plugin.settings.coveredNumbers.desc'),
                        aliases: ['axis', 'axes', 'numbers', 'ticks', 'tick labels', 'covered', 'hidden', 'hide', 'show', 'halo', 'curve', '軸', '数値', '目盛り', '重なる', '隠す', '表示'],
                        control: {
                            type: 'dropdown',
                            key: 'coveredNumbers',
                            options: { hide: t('plugin.settings.coveredNumbers.hide'), show: t('plugin.settings.coveredNumbers.show') },
                            defaultValue: 'hide',
                        },
                    },
                ],
            },
            {
                name: t('plugin.settings.imageBackground.name'),
                desc: t('plugin.settings.imageBackground.desc'),
                aliases: ['background', 'white', 'png', 'svg', 'copy', '背景', '白', '画像'],
                control: {
                    type: 'dropdown',
                    key: 'imageBackground',
                    options: { transparent: t('plugin.settings.imageBackground.transparent'), white: t('plugin.settings.imageBackground.white') },
                    defaultValue: 'transparent',
                },
            },
            {
                name: t('plugin.settings.svgFiles.name'),
                desc: t('plugin.settings.svgFiles.desc'),
                aliases: ['svg', 'file', 'publish', 'github', 'attachment', 'ファイル', '添付', '公開'],
                control: { type: 'toggle', key: 'svgFiles', defaultValue: false },
            },
            {
                name: t('plugin.settings.liveChart.name'),
                desc: t('plugin.settings.liveChart.desc'),
                aliases: ['ライブプレビュー', '編集', 'リアルタイム'],
                control: { type: 'toggle', key: 'liveChart', defaultValue: true },
            },
            {
                // 6.3: charts in notes: columns, and drags that are not saved.
                type: 'group',
                heading: t('plugin.settings.inNotes.heading'),
                items: [
                    {
                        name: t('plugin.settings.chartColumns.name'),
                        desc: t('plugin.settings.chartColumns.desc'),
                        aliases: ['columns', 'column', 'charts as columns', 'side by side', 'text beside', 'beside', 'rows', 'row', 'text below', 'add row', 'column end', 'wrap text', 'text wrap', 'float', 'layout', '段組み', '段', '列', 'グラフを段に', '横に並べる', '本文を横に', '回り込み', '行', '下の行', '行を追加', '段の終わり'],
                        control: { type: 'toggle', key: 'chartColumns', defaultValue: false },
                    },
                    {
                        name: t('notes6.settings.noteDrag.name'),
                        desc: t('notes6.settings.noteDrag.desc'),
                        aliases: ['drag', 'move', 'interactive', 'reset', 'note', 'Reading view', 'Live Preview', 'ドラッグ', '動かす', 'ノート', 'リセット'],
                        control: { type: 'toggle', key: 'noteDrag', defaultValue: true },
                    },
                ],
            },
            {
                type: 'group',
                heading: t('plugin.settings.words.heading'),
                items: [
                    {
                        name: t('plugin.settings.words.name'),
                        aliases: ['words', 'language', 'vocabulary', 'translate', 'German', 'Deutsch', 'terms', 'syntax', '言葉', '単語', '用語', '語彙', '翻訳', '記法', 'まとめ言葉'],
                        render: (setting) => {
                            const w = this.plugin.data.chartWords;
                            const pieces = Object.keys(w.words).length;
                            const bundles = w.bundles.length;
                            setting.setDesc(
                                pieces || bundles
                                    ? bundles
                                        ? t('plugin.settings.words.descPiecesBundles', { pieces, bundles })
                                        : t('plugin.settings.words.descPieces', { pieces })
                                    : t('plugin.settings.words.descEmpty')
                            );
                            setting.addButton((b) => b.setButtonText(t('plugin.settings.words.edit')).setCta().onClick(() => this.plugin.openChartWords(() => this.update())));
                        },
                    },
                    {
                        name: t('plugin.settings.wordsWrite.name'),
                        desc: t('plugin.settings.wordsWrite.desc'),
                        aliases: ['言葉', '組み込みの言葉'],
                        control: {
                            type: 'dropdown',
                            key: 'chartWordsWrite',
                            options: { yours: t('plugin.settings.wordsWrite.yours'), builtin: t('plugin.settings.wordsWrite.builtin') },
                            defaultValue: 'yours',
                        },
                    },
                ],
            },
            {
                name: t('plugin.settings.animate.name'),
                desc: t('plugin.settings.animate.desc'),
                aliases: ['アニメーション', '動き', 'モーション'],
                control: { type: 'toggle', key: 'animateCharts', defaultValue: true },
            },
            // 6.0 entrances
            {
                name: t('plugin.settings.entrances.name'),
                desc: t('plugin.settings.entrances.desc'),
                aliases: ['steps', 'then', 'entrance', 'animation', 'motion', 'ステップ', '登場', 'アニメーション', '動き'],
                control: { type: 'toggle', key: 'stepEntrances', defaultValue: true },
            },
            {
                name: t('plugin.settings.formulaHover.name'),
                desc: t('plugin.settings.formulaHover.desc'),
                aliases: ['formula', 'hover', 'math', 'LaTeX', '数式', 'ホバー'],
                control: { type: 'toggle', key: 'formulaHover', defaultValue: true },
            },
            {
                name: t('plugin.settings.formulaRecognition.name'),
                desc: t('plugin.settings.formulaRecognition.desc'),
                aliases: ['recognition', 'smart', 'rules', 'network', 'formula', 'card', '認識', 'スマート', 'ルール', '数式'],
                control: {
                    type: 'dropdown',
                    key: 'formulaRecognition',
                    options: { smart: t('plugin.settings.formulaRecognition.smart'), rules: t('plugin.settings.formulaRecognition.rules') },
                    defaultValue: 'smart',
                },
            },
            {
                name: t('plugin.settings.formulaMarks.name'),
                desc: t('plugin.settings.formulaMarks.desc'),
                aliases: ['highlight', 'underline', 'mark', 'formula', 'ハイライト', '下線', '数式'],
                control: { type: 'toggle', key: 'formulaMarks', defaultValue: true },
            },
            // 6.3.3: how they are highlighted: the dotted line, or a highlight with its colour and corners.
            {
                name: t('plugin.settings.formulaMarkStyle.name'),
                desc: t('plugin.settings.formulaMarkStyle.desc'),
                aliases: ['highlight', 'underline', 'style', 'mark', 'formula', 'ハイライト', '下線', 'スタイル', '強調', '数式'],
                visible: () => this.plugin.data.formulaHover !== false && this.plugin.data.formulaMarks !== false,
                control: {
                    type: 'dropdown',
                    key: 'formulaMarkStyle',
                    options: { underline: t('plugin.settings.formulaMarkStyle.underline'), highlight: t('plugin.settings.formulaMarkStyle.highlight') },
                    defaultValue: 'underline',
                },
            },
            {
                name: t('plugin.settings.formulaMarkColour.name'),
                desc: t('plugin.settings.formulaMarkColour.desc'),
                aliases: ['highlight', 'colour', 'color', 'theme', 'accent', 'formula', 'ハイライト', '色', 'カラー', 'テーマ', '数式'],
                visible: () => this.plugin.data.formulaHover !== false && this.plugin.data.formulaMarks !== false && this.plugin.data.formulaMarkStyle === 'highlight',
                render: (setting) => {
                    const own = markColour(this.plugin.data.formulaMarkColour);
                    setting.addDropdown((d) =>
                        d
                            .addOption('theme', t('plugin.settings.formulaMarkColour.theme'))
                            .addOption('custom', t('plugin.settings.formulaMarkColour.custom'))
                            .setValue(own ? 'custom' : 'theme')
                            .onChange(async (value) => {
                                this.plugin.data.formulaMarkColour = value === 'custom' ? own || DEFAULT_MARK_COLOUR : '';
                                this.plugin.applyFormulaMarks();
                                await this.plugin.saveSettings();
                                this.update();
                            })
                    );
                    if (own) {
                        setting.addColorPicker((c) =>
                            c.setValue(own).onChange(async (value) => {
                                this.plugin.data.formulaMarkColour = markColour(value);
                                this.plugin.applyFormulaMarks();
                                await this.plugin.saveSettings();
                            })
                        );
                    }
                },
            },
            {
                name: t('plugin.settings.formulaMarkRound.name'),
                desc: t('plugin.settings.formulaMarkRound.desc'),
                aliases: ['highlight', 'rounded', 'round', 'corners', 'square', 'formula', 'ハイライト', '角', '丸', '四角', '数式'],
                visible: () => this.plugin.data.formulaHover !== false && this.plugin.data.formulaMarks !== false && this.plugin.data.formulaMarkStyle === 'highlight',
                control: { type: 'toggle', key: 'formulaMarkRound', defaultValue: true },
            },
            {
                name: t('plugin.settings.formulaSliders.name'),
                desc: t('plugin.settings.formulaSliders.desc'),
                aliases: ['slider', 'formula', 'スライダー', '数式'],
                control: { type: 'toggle', key: 'formulaSliders', defaultValue: true },
            },
            {
                name: t('plugin.settings.formulaDefault.name'),
                desc: t('plugin.settings.formulaDefault.descBuiltIn'),
                aliases: ['default', 'template', 'layout', 'formula', '既定', 'テンプレート', '数式'],
                render: (setting) => {
                    const own = !!this.plugin.data.formulaDefault;
                    setting.setDesc(t(own ? 'plugin.settings.formulaDefault.descOwn' : 'plugin.settings.formulaDefault.descBuiltIn'));
                    if (own) {
                        setting.addButton((b) =>
                            b.setButtonText(t('plugin.settings.formulaDefault.reset')).onClick(async () => {
                                this.plugin.data.formulaDefault = null;
                                await this.plugin.saveSettings();
                                this.update();
                            })
                        );
                    }
                    setting.addButton((b) => b.setButtonText(t('plugin.settings.formulaDefault.edit')).setCta().onClick(() => this.plugin.editFormulaDefault(() => this.update())));
                },
            },
            {
                // 6.2.1: the look of 3D formula charts (surfaces), set up in the editor on a surface.
                name: t('plugin.settings.formulaDefault3D.name'),
                desc: t('plugin.settings.formulaDefault3D.descBuiltIn'),
                aliases: ['default', '3D', 'surface', 'box', 'colour map', 'color map', 'formula', '既定', '曲面', '数式'],
                render: (setting) => {
                    const own = !!this.plugin.data.formulaDefault3D;
                    setting.setDesc(t(own ? 'plugin.settings.formulaDefault3D.descOwn' : 'plugin.settings.formulaDefault3D.descBuiltIn'));
                    if (own) {
                        setting.addButton((b) =>
                            b.setButtonText(t('plugin.settings.formulaDefault.reset')).onClick(async () => {
                                this.plugin.data.formulaDefault3D = null;
                                await this.plugin.saveSettings();
                                this.update();
                            })
                        );
                    }
                    setting.addButton((b) =>
                        b
                            .setButtonText(t('plugin.settings.formulaDefault.edit'))
                            .setCta()
                            .onClick(() => this.plugin.editFormulaDefault(() => this.update(), true))
                    );
                },
            },
            {
                name: t('plugin.settings.chartLanguage.name'),
                desc: t('plugin.settings.chartLanguage.desc'),
                aliases: ['LaTeX', 'Full LaTeX', 'pgfplots', 'TikZ', 'words', 'syntax', 'language', '記法', '言葉', '書き方'],
                control: {
                    type: 'dropdown',
                    key: 'chartLanguage',
                    options: { words: t('plugin.settings.chartLanguage.words'), full: t('plugin.settings.chartLanguage.full') },
                    defaultValue: 'words',
                },
            },
            {
                name: t('plugin.settings.invertDrag.name'),
                desc: t('plugin.settings.invertDrag.desc'),
                aliases: ['反転', '回転', 'カメラ', '視点'],
                control: { type: 'toggle', key: 'invertDrag3D', defaultValue: false },
            },
            {
                name: t('plugin.settings.samples3D.name'),
                desc: t('plugin.settings.samples3D.desc'),
                aliases: ['サンプル数', '曲面', '解像度', '細かさ'],
                control: { type: 'slider', key: 'maxSamples3D', min: 40, max: 120, step: 10, defaultValue: 80 },
            },
            {
                name: t('plugin.settings.pan.name'),
                desc: t('plugin.settings.pan.desc'),
                aliases: ['感度', '移動', 'パン', 'ドラッグ', 'スクロール'],
                control: { type: 'slider', key: 'dragSensitivity2D', min: 0.1, max: 2.0, step: 0.05, defaultValue: 1.0 },
            },
            {
                name: t('plugin.settings.tikzBlocks.name'),
                desc: t('plugin.settings.tikzBlocks.desc'),
                aliases: ['コードブロック', 'tikzjax', '描画'],
                control: { type: 'toggle', key: 'renderTikzBlocks', defaultValue: false },
            },
            {
                name: t('plugin.settings.whatsNew.name'),
                desc: t('plugin.settings.whatsNew.desc', { command: t('plugin.command.whatsNew') }),
                aliases: ['新機能', 'アップデート', '更新', 'ポップアップ'],
                control: { type: 'toggle', key: 'showWhatsNew', defaultValue: true },
            },
            {
                type: 'group',
                heading: t('plugin.settings.ai.heading'),
                items: [
                    // Phones and tablets have no AI server (no Node): only the guide and the agents' section.
                    ...(Platform.isDesktop
                        ? ([
                    {
                        name: t('plugin.settings.ai.server.name'),
                        desc: t('plugin.settings.ai.server.desc'),
                        aliases: ['MCP', 'AI', 'Claude', 'ChatGPT', 'Codex', 'Cursor', 'server', 'port', 'AI 連携', 'AI アプリ', 'サーバー', 'ポート', 'トークン'],
                        control: { type: 'toggle', key: 'aiServer', defaultValue: false },
                    },
                    {
                        name: t('plugin.settings.ai.status.name'),
                        visible: () => this.plugin.data.aiServer,
                        render: (setting) => {
                            const running = this.plugin.aiServer;
                            setting.setDesc(
                                running
                                    ? t('plugin.settings.ai.status.running', { mcp: mcpUrl(running.port), guide: `http://127.0.0.1:${running.port}/guide` })
                                    : this.plugin.aiStatus
                                      ? t('plugin.settings.ai.status.notRunning', { reason: this.plugin.aiStatus })
                                      : t('plugin.settings.ai.status.starting')
                            );
                            setting.addButton((b) =>
                                b.setButtonText(t('plugin.settings.ai.restart')).onClick(async () => {
                                    await this.plugin.startAi();
                                    this.update();
                                })
                            );
                        },
                    },
                    {
                        name: t('plugin.settings.ai.port.name'),
                        desc: t('plugin.settings.ai.port.desc'),
                        visible: () => this.plugin.data.aiServer,
                        control: {
                            type: 'number',
                            key: 'aiPort',
                            min: 1024,
                            max: 65535,
                            step: 1,
                            defaultValue: 27150,
                            validate: (v) => (Number.isInteger(v) && v >= 1024 && v <= 65535 ? undefined : t('plugin.settings.ai.port.invalid')),
                        },
                    },
                    {
                        name: t('plugin.settings.ai.token.name'),
                        visible: () => this.plugin.data.aiServer,
                        render: (setting) => {
                            const token = this.plugin.data.aiToken;
                            setting.setDesc(
                                token
                                    ? t('plugin.settings.ai.token.desc', { token: `${token.slice(0, 4)}...${token.slice(-4)}` })
                                    : t('plugin.settings.ai.token.descNone')
                            );
                            setting.addButton((b) => b.setButtonText(t('common.copy')).onClick(() => void copyText(token, t('plugin.settings.ai.token.copied'))));
                            setting.addButton((b) =>
                                b.setButtonText(t('plugin.settings.ai.token.new')).onClick(async () => {
                                    await this.plugin.newAiToken();
                                    this.update();
                                })
                            );
                        },
                    },
                    {
                        name: t('plugin.settings.ai.connect.name'),
                        desc: t('plugin.settings.ai.connect.desc'),
                        visible: () => this.plugin.data.aiServer,
                        render: (setting) => {
                            let app = AI_APPS[0];
                            const where = setting.descEl.createDiv({ cls: 'etz-ai-where' });
                            const snippet = setting.descEl.createEl('pre', { cls: 'etz-ai-snippet' });
                            const text = () => app.snippet(mcpUrl(this.plugin.data.aiPort), this.plugin.data.aiToken);
                            const refresh = () => {
                                where.setText(app.where);
                                // The token is masked on screen; Copy copies the real one.
                                snippet.setText(shownSnippet(app, mcpUrl(this.plugin.data.aiPort), this.plugin.data.aiToken));
                            };
                            setting.addDropdown((d) => {
                                for (const a of AI_APPS) d.addOption(a.id, a.name);
                                d.setValue(app.id).onChange((id) => {
                                    app = AI_APPS.find((a) => a.id === id) ?? AI_APPS[0];
                                    refresh();
                                });
                            });
                            setting.addButton((b) => b.setButtonText(t('common.copy')).setCta().onClick(() => void copyText(text(), t('plugin.settings.ai.connect.copied', { app: app.name }))));
                            refresh();
                        },
                    },
                          ] as SettingGroupItem[])
                        : []),
                    {
                        name: t('plugin.settings.ai.agents.name'),
                        desc: t('plugin.settings.ai.agents.desc'),
                        aliases: ['エージェント', 'AI 連携'],
                        action: () => {
                            void this.plugin.writeAgentFiles().then(
                                (files) => new Notice(t('plugin.settings.ai.agents.done', { files: andList(files) })),
                                (e) => new Notice(t('plugin.settings.ai.agents.failed', { error: errorText(e) }))
                            );
                        },
                    },
                    {
                        name: t('plugin.settings.ai.guide.name'),
                        desc: t('plugin.settings.ai.guide.desc'),
                        aliases: ['ガイド', 'AI チャット', 'AI 連携'],
                        action: () => void this.plugin.copyAiGuide(),
                    },
                ],
            },
        ];
    }

    getControlValue(key: string): unknown {
        if (key === 'chartWordsWrite') return this.plugin.data.chartWords.write;
        return this.plugin.data[key as keyof PluginData];
    }

    async setControlValue(key: string, value: unknown): Promise<void> {
        switch (key) {
            case 'invertDrag3D':
                this.plugin.data.invertDrag3D = Boolean(value);
                break;
            case 'renderTikzBlocks':
                this.plugin.data.renderTikzBlocks = Boolean(value);
                break;
            case 'showWhatsNew':
                this.plugin.data.showWhatsNew = Boolean(value);
                break;
            case 'blockFormat':
                this.plugin.data.blockFormat = value === 'json' ? 'json' : 'text';
                break;
            case 'chartLanguage':
                this.plugin.data.chartLanguage = value === 'full' ? 'full' : 'words';
                setChartLanguage(this.plugin.data.chartLanguage);
                break;
            case 'animateCharts':
                this.plugin.data.animateCharts = Boolean(value);
                break;
            case 'stepEntrances': // 6.0 entrances
                this.plugin.data.stepEntrances = Boolean(value);
                setStepEntrances(this.plugin.data.stepEntrances);
                break;
            case 'formulaHover':
                this.plugin.data.formulaHover = Boolean(value);
                this.plugin.applyFormulaMarks();
                await this.plugin.saveSettings();
                // 6.3.3: the settings of the highlight show only with it.
                this.update();
                return;
            case 'formulaMarks':
                this.plugin.data.formulaMarks = Boolean(value);
                this.plugin.applyFormulaMarks();
                await this.plugin.saveSettings();
                this.update();
                return;
            case 'formulaMarkStyle': // 6.3.3
                this.plugin.data.formulaMarkStyle = value === 'highlight' ? 'highlight' : 'underline';
                this.plugin.applyFormulaMarks();
                await this.plugin.saveSettings();
                this.update();
                return;
            case 'formulaMarkRound': // 6.3.3
                this.plugin.data.formulaMarkRound = Boolean(value);
                this.plugin.applyFormulaMarks();
                break;
            case 'formulaSliders':
                this.plugin.data.formulaSliders = Boolean(value);
                break;
            case 'formulaRecognition': // 6.2
                this.plugin.data.formulaRecognition = recognitionSetting(value);
                this.plugin.refreshFormulaMarks();
                break;
            case 'liveChart':
                this.plugin.data.liveChart = Boolean(value);
                this.plugin.syncLiveCharts();
                break;
            case 'noteDrag': // 6.3
                this.plugin.data.noteDrag = Boolean(value);
                this.plugin.syncNoteDrag();
                break;
            case 'chartColumns': // 6.3
                this.plugin.data.chartColumns = Boolean(value);
                this.plugin.data.columnsChosen = true; // 6.3.1: a choice, kept over the default (columnsSetting)
                this.plugin.relayColumns();
                break;
            case 'chartWordsWrite':
                this.plugin.data.chartWords = { ...this.plugin.data.chartWords, write: value === 'builtin' ? 'builtin' : 'yours' };
                setChartWords(this.plugin.data.chartWords);
                break;
            case 'imageBackground':
                this.plugin.data.imageBackground = value === 'white' ? 'white' : 'transparent';
                break;
            case 'svgFiles': {
                this.plugin.data.svgFiles = Boolean(value);
                // On: the open note's files at once. Off: no more writes.
                const file = this.app.workspace.getActiveFile();
                if (this.plugin.data.svgFiles && file && file.extension === 'md') void this.plugin.saveSvgFiles(file);
                else if (!this.plugin.data.svgFiles) this.plugin.svgFiles.cancel();
                break;
            }
            case 'chartColours':
                this.plugin.data.chartColours = value === 'export' ? 'export' : 'theme';
                this.plugin.applyChartColours();
                break;
            case 'chartLook': // 6.1
                this.plugin.data.chartLook = lookSetting(value);
                setChartLook(this.plugin.data.chartLook);
                this.plugin.redrawCharts();
                break;
            case 'axisLines': // 6.2.1
            case 'axisArrows':
            case 'axisNames':
            case 'axisNumbers':
            case 'coveredNumbers': // 6.2.2
                Object.assign(this.plugin.data, axisData({ ...this.plugin.data, [key]: value }));
                setAxisSettings(axisSettingsOf(this.plugin.data));
                this.plugin.redrawCharts();
                break;
            case 'interfaceLanguage':
                this.plugin.data.interfaceLanguage = languageSetting(value);
                setLanguage(resolveLanguage(this.plugin.data.interfaceLanguage, getLanguage()));
                await this.plugin.saveSettings();
                // The settings at once in the new language; an editor opened from now on is in it too.
                this.update();
                return;
            case 'maxSamples3D':
                this.plugin.data.maxSamples3D = Number(value);
                break;
            case 'dragSensitivity2D':
                this.plugin.data.dragSensitivity2D = Number(value);
                break;
            case 'aiServer':
                await this.plugin.setAiServer(Boolean(value));
                this.update();
                return;
            case 'aiPort': {
                const port = Number(value);
                if (!Number.isInteger(port) || port < 1024 || port > 65535) return;
                this.plugin.data.aiPort = port;
                await this.plugin.saveSettings();
                if (this.plugin.data.aiServer) await this.plugin.startAi();
                this.update();
                return;
            }
            default:
                return;
        }
        await this.plugin.saveSettings();
    }
}

/** Put text on the clipboard and say so. */
async function copyText(text: string, done: string): Promise<void> {
    try {
        await navigator.clipboard.writeText(text);
        new Notice(done);
    } catch (e) {
        new Notice(t('plugin.copy.failed', { error: errorText(e) }));
    }
}

/**
 * 6.2.1: the four settings under Chart look as plugin data, from stored values: As the look unless one holds a choice.
 * 6.2.2: and Covered numbers, Hide unless it holds Show.
 */
function axisData(stored: Partial<PluginData> | null | undefined): Pick<PluginData, 'axisLines' | 'axisArrows' | 'axisNames' | 'axisNumbers' | 'coveredNumbers'> {
    const s = axisSettingsOf(stored);
    return { axisLines: s.line, axisArrows: s.arrows, axisNames: s.names, axisNumbers: s.numbers, coveredNumbers: s.covered };
}

/** File names in a sentence: 'AGENTS.md and CLAUDE.md' (one after another, as join(' and ') would). */
function andList(names: string[]): string {
    return names.length ? names.reduce((list, name) => t('plugin.settings.ai.agents.and', { list, name })) : '';
}
