/**
 * Function templates: pre-baked expressions, domains, and color hints that
 * the user can drop into a function card with one click. Plus a small
 * persistence layer for user-defined templates. Whole-chart starter
 * examples live in migrate.ts (EXAMPLES).
 */
import type { ChartWords } from './text/words';
import { LanguageSetting, MessageKey, t } from './i18n';

export interface Template2D {
    name: string;
    expression: string;
    domain: string;
    color?: string;
}

export interface Template3D {
    name: string;
    expression: string;
    xDomain: string;
    yDomain: string;
    color?: string;
}

/** A built-in template: its name is read in the reader's language when it is shown. */
function builtIn<T extends { name: string }>(key: MessageKey, rest: Omit<T, 'name'>): T {
    return Object.defineProperty({ ...rest }, 'name', { get: () => t(key), enumerable: true }) as T;
}

/** The built-in curves fill the view (5.1): no range of their own, so they follow any pan or zoom. */
export const BUILT_IN_2D: Template2D[] = [
    builtIn<Template2D>('problems.template.parabola', { expression: 'x^2', domain: '', color: 'black' }),
    builtIn<Template2D>('problems.template.cubic', { expression: 'x^3 - 3x', domain: '', color: 'blue' }),
    builtIn<Template2D>('problems.template.sine', { expression: 'sin(x)', domain: '', color: 'blue' }),
    builtIn<Template2D>('problems.template.cosine', { expression: 'cos(x)', domain: '', color: 'teal' }),
    builtIn<Template2D>('problems.template.damped', { expression: 'sin(x) * exp(-x/5)', domain: '', color: 'purple' }),
    builtIn<Template2D>('problems.template.gaussian', { expression: 'exp(-x^2)', domain: '', color: 'green' }),
    builtIn<Template2D>('problems.template.logistic', { expression: '1 / (1 + exp(-x))', domain: '', color: 'teal' }),
    builtIn<Template2D>('problems.template.hyperbola', { expression: '1 / x', domain: '', color: 'orange' }),
    builtIn<Template2D>('problems.template.tangent', { expression: 'tan(x)', domain: '', color: 'red' }),
    builtIn<Template2D>('problems.template.halfCircle', { expression: 'sqrt(1 - x^2)', domain: '', color: 'teal' }),
];

export const BUILT_IN_3D: Template3D[] = [
    builtIn<Template3D>('problems.template.ripple', { expression: 'sin(sqrt(x^2 + y^2))', xDomain: '-6:6', yDomain: '-6:6', color: 'blue' }),
    builtIn<Template3D>('problems.template.paraboloid', { expression: 'x^2 + y^2', xDomain: '-3:3', yDomain: '-3:3', color: 'teal' }),
    builtIn<Template3D>('problems.template.saddle', { expression: 'x*y', xDomain: '-3:3', yDomain: '-3:3', color: 'orange' }),
    builtIn<Template3D>('problems.template.bump', { expression: 'exp(-(x^2 + y^2) / 4)', xDomain: '-3:3', yDomain: '-3:3', color: 'green' }),
    builtIn<Template3D>('problems.template.interference', { expression: 'cos(x) + sin(y)', xDomain: '-6:6', yDomain: '-6:6', color: 'purple' }),
    builtIn<Template3D>('problems.template.pringle', { expression: 'x^2 - y^2', xDomain: '-3:3', yDomain: '-3:3', color: 'red' }),
];

export interface UserTemplate {
    name: string;
    is3D: boolean;
    expression: string;
    domain?: string;
    xDomain?: string;
    yDomain?: string;
    color?: string;
}

/**
 * Autosaved, not-yet-inserted chart. Written (debounced) by the editor
 * modal while it is open and cleared on Insert / Save, so closing the
 * editor by accident (Esc, backdrop click) never loses work.
 */
export interface ChartDraft {
    /** Epoch milliseconds. */
    savedAt: number;
    /** Source note when the editor was opened from a rendered block, else null. */
    sourcePath: string | null;
    /** The original block text (click-to-edit), else null. */
    originalBlockText: string | null;
    /** SettingsManager.serialize() output. */
    data: Record<string, unknown>;
}

export interface PluginData {
    userTemplates: UserTemplate[];
    /** Autosaved unsaved chart, see ChartDraft. */
    draft?: ChartDraft | null;
    /**
     * When true, vertical drag in the 3D preview is inverted: dragging
     * down tilts the camera DOWN (lowers elevation), dragging up tilts
     * the camera UP (raises elevation). When false (default), it's the
     * trackball convention: drag down tilts the scene up (raises
     * elevation).
     */
    invertDrag3D: boolean;
    /**
     * Upper bound of the Samples slider on each 3D surface card.
     * Default 80. Higher values let you draw smoother surfaces but
     * each step doubles the grid cells, so the preview will slow.
     */
    maxSamples3D: number;
    /**
     * When true, the plugin also renders blocks tagged plain `tikz`
     * (not just `easy-tikz`). Off by default to avoid conflicting
     * with `obsidian-tikzjax` and other plugins that claim the same
     * code-block language.
     */
    renderTikzBlocks: boolean;
    /**
     * Multiplier on the 2D drag-pan rate. 1.0 (default) is direct
     * manipulation - moving the mouse by N pixels pans the chart by
     * exactly N chart pixels. Lower values dampen the drag for finer
     * control (e.g. 0.5 = half-step panning); higher values overshoot.
     * The pan amount also scales with the current axis range so the
     * multiplier feels consistent regardless of zoom level.
     */
    dragSensitivity2D: number;
    /** Setting "Show what's new after updates" (default on). See src/whatsnew.ts. */
    showWhatsNew: boolean;
    /**
     * Version of the "What's new" popup that was shown (WHATS_NEW_VERSION),
     * or that a fresh install skipped. Absent until then.
     */
    whatsNewSeen?: string;
    /** Setting "Let AI apps make charts": the local AI server (src/ai/server.ts) runs. Off by default. */
    aiServer: boolean;
    /** Port of the local AI server (127.0.0.1 only). */
    aiPort: number;
    /** Secret every request to the AI server must carry; made when the server is first switched on. */
    aiToken: string;
    /** How the editor writes charts it inserts: text (one line per object) or JSON. Edited blocks keep their own. */
    blockFormat: 'text' | 'json';
    /** Charts in notes glide to new values and new objects pop in when the block changes. */
    animateCharts: boolean;
    /** 6.0 entrances: when a step of a chart comes in, its objects enter by kind (src/motion6/entrances.ts). */
    stepEntrances: boolean;
    /** Rest the pointer on a formula in a note to see its chart (5.0). */
    formulaHover: boolean;
    /** A dotted line under the formulas of a note that have a chart (5.0). */
    formulaMarks: boolean;
    /** 6.3.3: how those formulas are marked: the dotted line under them (default), or a highlight behind them. */
    formulaMarkStyle: 'underline' | 'highlight';
    /** 6.3.3: the colour of the highlight: '' for the theme's accent, or a colour of the user's own (#rrggbb). */
    formulaMarkColour: string;
    /** 6.3.3: the highlight has round corners (default) or square ones. */
    formulaMarkRound: boolean;
    /** A slider for each letter of the formula in its chart (5.0). */
    formulaSliders: boolean;
    /** Which formulas get a chart (6.2): smart, the formula recognition network (default); rules, the checks of 6.1. */
    formulaRecognition: 'smart' | 'rules';
    /** The default chart for formulas, set up in the editor: its look is every formula chart's (5.0). */
    formulaDefault: Record<string, unknown> | null;
    /** 6.2.1: the default chart for 3D formula charts (surfaces), set up in the editor; null: 3D charts take formulaDefault, as before. */
    formulaDefault3D: Record<string, unknown> | null;
    /** Setting "Chart language": new charts in words with LaTeX math in $...$ (default) or in Full LaTeX (src/text/full.ts, 5.0). */
    chartLanguage: 'words' | 'full';
    /** In Live Preview, a block being edited shows its chart under its lines (src/live.ts). */
    liveChart: boolean;
    /** 6.3: drag the objects of a 2D chart in a note as in the editor, without saving (src/notes6/noteDrag.ts). */
    noteDrag: boolean;
    /** Their own words for the pieces of the chart language (src/text/words.ts). */
    chartWords: ChartWords;
    /** Chart colours: the theme's own (default) or the fixed colours of the LaTeX export. */
    chartColours: 'theme' | 'export';
    /** 6.1: Chart look: Clean (default, the 6.0 film's look) or Classic (6.0's). src/look.ts. */
    chartLook: 'clean' | 'classic';
    /** 6.2.1: the settings under Chart look, each 'look' (As the look) by default (src/look.ts AxisSettings). */
    axisLines: 'look' | 'thin' | 'thick';
    axisArrows: 'look' | 'on' | 'off';
    axisNames: 'look' | 'always' | 'named';
    axisNumbers: 'look' | 'small' | 'large';
    /** 6.2.2: Covered numbers: Hide (default) or Show the clean look's numbers that a curve or a marked point covers. */
    coveredNumbers: 'hide' | 'show';
    /** Copy PNG and Copy SVG: no background and the theme's colours, or white with the light theme's colours. */
    imageBackground: 'transparent' | 'white';
    /** Every chart also as an SVG file in the attachment folder, white background (5.0). */
    svgFiles: boolean;
    /** Setting "Interface language": Obsidian's (auto, default) or one the plugin has (src/i18n). */
    interfaceLanguage: LanguageSetting;
    /**
     * 6.3: Charts as columns, the switch for the whole column feature (src/columns): a chart aligned left or right
     * with room beside it gets text of its section as a column, with its boundary, its + buttons, the + under it
     * that adds a row and the lines `%% column start %%` and `%% column end %%`. Off: every chart stands alone, rows under a chart still show.
     * 6.3.1: off by default; on only once the person switches it on (columnsChosen, see columnsSetting).
     */
    chartColumns: boolean;
    /** 6.3.1: the person set Charts as columns with its toggle (6.3.0 saved its old default, on, without a choice). */
    columnsChosen?: boolean;
}

export const DEFAULT_PLUGIN_DATA: PluginData = {
    userTemplates: [],
    invertDrag3D: false,
    maxSamples3D: 80,
    renderTikzBlocks: false,
    dragSensitivity2D: 1.0,
    showWhatsNew: true,
    aiServer: false,
    aiPort: 27150,
    aiToken: '',
    blockFormat: 'text',
    animateCharts: true,
    stepEntrances: true,
    formulaHover: true,
    formulaMarks: true,
    formulaMarkStyle: 'underline',
    formulaMarkColour: '',
    formulaMarkRound: true,
    formulaSliders: true,
    formulaRecognition: 'smart',
    formulaDefault: null,
    formulaDefault3D: null,
    chartLanguage: 'words',
    liveChart: true,
    noteDrag: true,
    chartWords: { words: {}, bundles: [], write: 'yours' },
    chartColours: 'theme',
    chartLook: 'clean',
    axisLines: 'look',
    axisArrows: 'look',
    axisNames: 'look',
    axisNumbers: 'look',
    coveredNumbers: 'hide',
    imageBackground: 'transparent',
    svgFiles: false,
    interfaceLanguage: 'auto',
    chartColumns: false,
};
