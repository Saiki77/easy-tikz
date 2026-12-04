/*
 * Chart tab: view ranges, axes, grid, export size, note display and the 3D
 * camera. Everything here edits chart-level settings; ranges accept
 * expressions (`2*pi`, a slider name) and show the fallback errors that
 * settings.resolveView reports.
 */
import { MathContext, ValidateResult } from '../mathcontext';
import { RANGE_DEFAULTS, RangeKey, SettingsManager } from '../settings';
import { FieldHandle, PanelHost } from './host';
import { MessageKey, t } from '../i18n';
import { GRID_OPACITY, opacityValue } from '../opacity';
import { NumbersMode, TickAxis, numbersKeys, numbersMode } from '../ticks';
import { boxAspectOf, boxRatioOf } from '../box3d';
import { NAME_PLACE_CHOICES, NamePlaceChoice, namePlaceChoice } from '../look'; // 6.3.1
import {
    ChipHandle,
    ExprInputHandle,
    LiveSliderHandle,
    DropdownHandle,
    SegmentedHandle,
    TextInputHandle,
    chip,
    dropdown,
    exprInput,
    field,
    formatDecimals,
    group,
    liveSlider,
    segmented,
    textButton,
    textInput,
} from './kit';

export interface ChartPanelOptions {
    /** Fit the ranges to the functions / surfaces (same as the preview's Fit button). */
    fit(): void;
    /** Back to the default ranges (same as the preview's Reset button). */
    reset(): void;
}

export interface ChartPanelHandle {
    el: HTMLElement;
    /** Rebuild every control from settings (chart loaded, 2D / 3D or polar switch). */
    refresh(): void;
    /** Re-read ranges, grid and camera values without rebuilding (pan, zoom, rotate, fit). */
    syncView(): void;
    /** True while a range field shows an error (tab error dot). */
    hasErrors(): boolean;
}

/** Axis variable names: a letter, then letters, digits and _ (as slider and function names). */
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

function str(v: unknown): string {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return '';
}

function num(v: unknown, fallback: number): number {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
    return Number.isFinite(n) ? n : fallback;
}

const percent = (v: number) => `${Math.round(v * 100)} %`;

/** What a taken name is, as the problem says it ('x1 is already a slider name.'). */
const TAKEN: Readonly<Record<'slider' | 'function' | 'surface' | 'tool', MessageKey>> = {
    slider: 'panels.chart.takenSlider',
    function: 'panels.chart.takenFunction',
    surface: 'panels.chart.takenSurface',
    tool: 'panels.chart.takenTool',
};

/** Names already taken by sliders, functions, surfaces and tools, with what they are. */
function takenNames(settings: SettingsManager): Map<string, keyof typeof TAKEN> {
    const taken = new Map<string, keyof typeof TAKEN>();
    const add = (list: unknown, what: keyof typeof TAKEN) => {
        if (!Array.isArray(list)) return;
        for (const item of list) {
            const name = item && typeof item === 'object' ? (item as { name?: unknown }).name : undefined;
            if (typeof name === 'string' && name && !taken.has(name)) taken.set(name, what);
        }
    };
    add(settings.getValue('parameters'), 'slider');
    add(settings.getValue('functions'), 'function');
    add(settings.getValue('functions3D'), 'surface');
    add(settings.getValue('tools'), 'tool');
    return taken;
}

/** Problem with an axis variables spec ('x1, x2'), or null when it is usable. */
function variablesProblem(spec: string, settings: SettingsManager): string | null {
    const parts = spec.split(/[,;\s]+/).filter((p) => p.length > 0);
    if (parts.length === 0) return null;
    if (parts.length !== 2) return t('panels.chart.variablesTwo');
    if (!parts.every((p) => NAME_RE.test(p))) return t('panels.chart.variablesRule');
    if (parts[0] === parts[1]) return t('panels.chart.variablesDiffer');
    const taken = takenNames(settings);
    for (const p of parts) {
        const what = taken.get(p);
        if (what) return t(TAKEN[what], { name: p });
    }
    return null;
}

export function createChartPanel(parent: HTMLElement, host: PanelHost, opts: ChartPanelOptions): ChartPanelHandle {
    const el = parent.createDiv({ cls: 'etz-chart-panel' });
    const settings = host.settings;

    let unregister: Array<() => void> = [];
    const ranges = new Map<RangeKey, ExprInputHandle>();
    let gridMajor: ChipHandle | null = null;
    let gridMinor: ChipHandle | null = null;
    let gridOpacity: LiveSliderHandle | null = null;
    let elevation: LiveSliderHandle | null = null;
    let azimuth: LiveSliderHandle | null = null;
    let axisStyle: SegmentedHandle<string> | null = null;

    const isPolar = () => settings.getValue('coordinateSystem') === 'polar';
    /** The Style control: None for `no axes`, else the chart's style or the look's (6.1); a 3D chart has its box. */
    const styleValue = (): string => (settings.getValue('showAxis') === false ? 'none' : host.is3D() ? 'box' : settings.resolvedLook().axisStyle);
    const xLabelKey = () => (isPolar() ? 'axis_label_x_polar' : 'axis_label_x');
    const yLabelKey = () => (isPolar() ? 'axis_label_y_polar' : 'axis_label_y');

    /** Validation of one bound: the expression itself, then the fallback resolveView reports for it. */
    const validateBound = (key: RangeKey, src: string): ValidateResult => {
        if (!src.trim()) return { ok: true };
        let math: MathContext;
        try {
            math = host.math();
        } catch (e) {
            return { ok: false, message: e instanceof Error ? e.message : String(e) };
        }
        const result = math.validate(src, 'value');
        if (!result.ok) return result;
        try {
            const hit = settings.resolveView(math).errors.find((e) => e.startsWith(key + ':'));
            if (hit) return { ok: false, message: hit.slice(key.length + 1).trim() };
        } catch {
            // resolveView problems surface in the status chip; the field text itself is valid.
        }
        return { ok: true };
    };

    const partnerOf = (key: RangeKey): RangeKey => (key.endsWith('min') ? (key.replace('min', 'max') as RangeKey) : (key.replace('max', 'min') as RangeKey));

    let fitHint: HTMLElement | null = null; // 6.0 B
    const rangeInput = (row: HTMLElement, key: RangeKey, label: string) => {
        const handle = exprInput(row, {
            value: str(settings.getValue(key)),
            label,
            placeholder: RANGE_DEFAULTS[key],
            cls: 'etz-range-input',
            validate: (src) => validateBound(key, src),
            onInput: (value) => {
                settings.setValue(key, value);
                fitHint?.toggleClass('tikz-hidden', settings.getValue('fitY') !== true); // 6.0 B
                host.requestUpdate();
                // min >= max is reported on either bound, so the partner may change state too.
                ranges.get(partnerOf(key))?.validate();
            },
            onAddParameter: (name) => {
                host.addParameter(name);
            },
        });
        ranges.set(key, handle);
        const fieldHandle: FieldHandle = {
            source: 'chart',
            field: key,
            validate: () => handle.validate(),
            focus: (selectText) => {
                host.showTab('chart');
                handle.input.scrollIntoView({ block: 'nearest' });
                handle.focus(selectText);
            },
        };
        unregister.push(host.registerField(fieldHandle));
    };

    const buildRanges = () => {
        const g = group(el, t('panels.chart.ranges'));
        const vars = String(settings.getValue('variables') ?? '')
            .split(/[,;\s]+/)
            .filter((p) => NAME_RE.test(p));
        const names = !host.is3D() && !isPolar() && vars.length === 2 && vars[0] !== vars[1] ? vars : ['x', 'y'];
        const axes: Array<{ axis: string; min: RangeKey; max: RangeKey }> = [
            { axis: names[0], min: 'xmin', max: 'xmax' },
            { axis: names[1], min: 'ymin', max: 'ymax' },
        ];
        if (host.is3D()) axes.push({ axis: 'z', min: 'zmin', max: 'zmax' });
        for (const a of axes) {
            const row = g.body.createDiv({ cls: 'etz-range-row' });
            row.createSpan({ cls: 'etz-range-axis', text: a.axis, attr: { 'aria-hidden': 'true' } });
            rangeInput(row, a.min, t('panels.chart.from', { axis: a.axis }));
            row.createSpan({ cls: 'etz-range-sep', text: t('panels.chart.rangeTo'), attr: { 'aria-hidden': 'true' } });
            rangeInput(row, a.max, t('panels.chart.to', { axis: a.axis }));
        }
        const hint = g.body.createDiv({ cls: 'etz-chart-hint' });
        hint.setText(t('panels.chart.rangesHint'));
        // 6.0 B: a chart whose text gives no y range: y follows what it draws until a y range is typed.
        fitHint = g.body.createDiv({ cls: 'etz-chart-hint', text: t('notes6.chart.fitY') });
        fitHint.toggleClass('tikz-hidden', settings.getValue('fitY') !== true);
        const buttons = g.body.createDiv({ cls: 'etz-chart-buttons' });
        textButton(buttons, { text: t('panels.chart.autoFit'), icon: 'maximize-2', size: 'sm', onClick: () => opts.fit() });
        textButton(buttons, { text: t('common.reset'), icon: 'rotate-ccw', size: 'sm', onClick: () => opts.reset() });
    };

    const labelInput = (parent: HTMLElement, label: string, key: () => string, placeholder?: string): TextInputHandle => {
        const f = field(parent, { label, layout: 'inline' });
        const input = textInput(f.controlEl, {
            value: str(settings.getValue(key())),
            placeholder,
            onInput: (value) => {
                settings.setValue(key(), value);
                host.requestUpdate();
            },
        });
        f.bind(input.el);
        return input;
    };

    /** The numbers of one axis (src/ticks.ts): Auto, Every a step, At chosen values or Off, with the field for the step or the values. */
    const numbersRow = (parent: HTMLElement, axis: TickAxis) => {
        const keys = numbersKeys(axis);
        const label = t('panels.chart.numbers', { axis });
        const f = field(parent, { label, layout: 'inline' });
        let mode: NumbersMode = numbersMode(settings.getValue(keys.mode));
        const seg = segmented<NumbersMode>(f.controlEl, {
            label,
            value: mode,
            options: [
                { value: 'auto', text: t('panels.chart.numbersAuto') },
                { value: 'every', text: t('panels.chart.numbersEvery') },
                { value: 'at', text: t('panels.chart.numbersAt') },
                { value: 'off', text: t('panels.chart.numbersOff') },
            ],
            onChange: (value) => {
                mode = value;
                settings.setValue(keys.mode, value);
                sync();
                host.requestUpdate();
            },
        });
        f.bind(seg.el);
        const input = textInput(f.controlEl, {
            value: '',
            monospace: true,
            onInput: (value) => {
                settings.setValue(mode === 'every' ? keys.step : keys.at, value);
                host.requestUpdate();
            },
            onCommit: () => host.commit(),
        });
        input.el.setAttr('aria-label', label);
        const sync = () => {
            const shown = mode === 'every' || mode === 'at';
            input.el.toggleClass('tikz-hidden', !shown);
            f.setHint(shown ? t(mode === 'every' ? 'panels.chart.numbersEveryHint' : 'panels.chart.numbersAtHint') : '');
            if (!shown) return;
            input.setValue(str(settings.getValue(mode === 'every' ? keys.step : keys.at)));
            input.el.placeholder = mode === 'every' ? '0.5, pi/2' : '1, 3, a "a"';
        };
        sync();
    };

    const buildAxes = () => {
        const g = group(el, t('panels.chart.axes'));
        // The axis style, or None (`no axes`, 6.2.1): a 3D chart draws its axes as a box, so it has Box and None.
        const styleField = field(g.body, { label: t('panels.chart.style'), layout: 'inline' });
        const styles = host.is3D() ? [{ value: 'box', text: t('panels.chart.styleBox') }] : [
            { value: 'box', text: t('panels.chart.styleBox') },
            { value: 'middle', text: t('panels.chart.styleMiddle') },
            { value: 'axes', text: t('panels.chart.styleAxes') },
        ];
        let axisNames: ChipHandle | null = null;
        const own: Array<DropdownHandle<string>> = []; // 6.2.1
        let ownNames: DropdownHandle<string> | null = null;
        let ownCovered: DropdownHandle<string> | null = null; // 6.2.2
        const namePlaces: Array<SegmentedHandle<NamePlaceChoice>> = []; // 6.3.1
        const namePlacesOff = (style: string) => style === 'none' || settings.getValue('show_axis_label') === false;
        // 6.2.2: only the clean look leaves covered numbers out (a box, polar and the Classic look draw them all).
        const coveredOff = (style: string) => style === 'none' || settings.resolvedLook().look !== 'clean';
        axisStyle = segmented(styleField.controlEl, {
            label: t('panels.chart.axisStyle'),
            value: styleValue(),
            options: [...styles, { value: 'none', text: t('panels.chart.styleNone') }],
            onChange: (value) => {
                // Shown again: true is the default, so the block leaves the field out.
                settings.setValue('showAxis', value !== 'none');
                if (value !== 'none' && !host.is3D()) settings.setValue('axis_style', value);
                axisNames?.setDisabled(value === 'none');
                for (const d of own) d.setDisabled(value === 'none'); // 6.2.1
                ownNames?.setDisabled(value === 'none' || settings.getValue('show_axis_label') === false);
                ownCovered?.setDisabled(coveredOff(value)); // 6.2.2
                for (const s of namePlaces) s.setDisabled(namePlacesOff(value)); // 6.3.1
                // The look's grid follows the style (a box or no axes: none unless the chart asks for one).
                gridMajor?.setValue(settings.resolvedLook().gridMajor);
                host.requestUpdate();
            },
        });
        styleField.bind(axisStyle.el);

        // 6.2.1: this chart's own axis lines, arrows, names and number size; As the default: the settings under Chart look.
        const ownRow = (key: string, label: MessageKey, options: Array<[string, MessageKey]>): DropdownHandle<string> => {
            const f = field(g.body, { label: t(label), layout: 'inline' });
            const stored = settings.getValue(key);
            const value = stored === true ? 'on' : stored === false ? 'off' : typeof stored === 'string' && options.some(([v]) => v === stored) ? stored : 'auto';
            const d = dropdown<string>(f.controlEl, {
                label: t(label),
                value,
                options: [{ value: 'auto', text: t('panels.chart.asTheDefault') }, ...options.map(([v, text]) => ({ value: v, text: t(text) }))],
                onChange: (v) => {
                    settings.setValue(key, v);
                    host.requestUpdate();
                },
            });
            f.bind(d.el);
            d.setDisabled(styleValue() === 'none');
            own.push(d);
            return d;
        };
        ownRow('axis_lines', 'plugin.settings.axisLines.name', [['thin', 'plugin.settings.axisLines.thin'], ['thick', 'plugin.settings.axisLines.thick']]);
        // A 3D box has no arrowheads.
        if (!host.is3D()) ownRow('axis_arrows', 'plugin.settings.axisArrows.name', [['on', 'plugin.settings.axisArrows.on'], ['off', 'plugin.settings.axisArrows.off']]);
        ownNames = ownRow('axis_names', 'plugin.settings.axisNames.name', [['always', 'plugin.settings.axisNames.always'], ['named', 'plugin.settings.axisNames.named']]);
        ownNames.setDisabled(styleValue() === 'none' || settings.getValue('show_axis_label') === false);
        ownRow('axis_numbers', 'plugin.settings.axisNumbers.name', [['small', 'plugin.settings.axisNumbers.small'], ['large', 'plugin.settings.axisNumbers.large']]);
        // 6.2.2: numbers a curve covers: hidden, or all of them with a halo (2D: the clean look draws no 3D charts).
        if (!host.is3D()) {
            ownCovered = ownRow('covered_numbers', 'plugin.settings.coveredNumbers.name', [['hide', 'plugin.settings.coveredNumbers.hide'], ['show', 'plugin.settings.coveredNumbers.show']]);
            ownCovered.setDisabled(coveredOff(styleValue()));
        }
        g.body.createDiv({ cls: 'etz-chart-hint', text: t('panels.chart.asTheDefaultHint') });

        const chips = g.body.createDiv({ cls: 'etz-chip-row' });
        axisNames = chip(chips, {
            label: t('panels.chart.axisLabels'),
            value: settings.getValue('show_axis_label') !== false,
            onChange: (on) => {
                settings.setValue('show_axis_label', on);
                ownNames?.setDisabled(!on || styleValue() === 'none'); // 6.2.1
                for (const s of namePlaces) s.setDisabled(namePlacesOff(styleValue())); // 6.3.1
                host.requestUpdate();
            },
        });
        axisNames.setDisabled(styleValue() === 'none');
        if (!host.is3D()) {
            const equal = chip(chips, {
                label: isPolar() ? t('panels.chart.equalScalePolar') : t('panels.chart.equalScale'),
                value: isPolar() || settings.getValue('equalScale') === true,
                onChange: (on) => {
                    settings.setValue('equalScale', on);
                    host.requestUpdate();
                },
            });
            equal.setDisabled(isPolar());
        }

        // 6.3.1: under each name, where it stands: Auto (as the axes put it; the block leaves it out), At the end, Below (x) or Beside (y).
        // 2D charts with x and y axes only: a 3D box and a polar chart place their names themselves.
        const namePlaceRow = (axis: 'x' | 'y') => {
            if (host.is3D() || isPolar()) return;
            const key = `axis_label_place_${axis}`;
            const label = t('panels.chart.namePlace', { axis });
            const f = field(g.body, { label, layout: 'inline' });
            const seg = segmented<NamePlaceChoice>(f.controlEl, {
                label,
                value: namePlaceChoice(settings.getValue(key)),
                options: NAME_PLACE_CHOICES[axis].map(([value, text]) => ({ value, text: t(text) })),
                onChange: (value) => {
                    settings.setValue(key, value);
                    host.requestUpdate();
                },
                cls: `etz-name-place-${axis}`,
            });
            f.bind(seg.el);
            seg.setDisabled(namePlacesOff(styleValue()));
            namePlaces.push(seg);
        };
        labelInput(g.body, t('panels.chart.axisLabel', { axis: 'x' }), xLabelKey, isPolar() ? t('panels.chart.noLabel') : 'x');
        namePlaceRow('x');
        labelInput(g.body, t('panels.chart.axisLabel', { axis: 'y' }), yLabelKey, isPolar() ? t('panels.chart.noLabel') : 'y');
        namePlaceRow('y');
        if (host.is3D()) labelInput(g.body, t('panels.chart.axisLabel', { axis: 'z' }), () => 'axis_label_z', 'z');
        const title = labelInput(g.body, t('panels.chart.title'), () => 'title', t('panels.chart.noTitle'));
        title.el.addClass('etz-title-input');
        for (const axis of host.is3D() ? (['x', 'y', 'z'] as const) : (['x', 'y'] as const)) numbersRow(g.body, axis);

        const defaultHint = t('panels.chart.variablesHint');
        const varsField = field(g.body, { label: t('panels.chart.variables'), layout: 'inline', hint: defaultHint });
        const vars = textInput(varsField.controlEl, {
            value: str(settings.getValue('variables')) || 'x, y',
            placeholder: 'x, y',
            monospace: true,
            onInput: (value) => {
                const problem = variablesProblem(value, settings);
                varsField.setHint(problem ?? defaultHint);
                varsField.el.toggleClass('is-error', !!problem);
                vars.el.toggleClass('is-error', !!problem);
                if (problem) return;
                settings.setValue('variables', value.trim() || 'x, y');
                host.requestUpdate();
            },
            // New variable names change what every field may use: re-validate all of them.
            onCommit: () => host.commit(),
        });
        varsField.bind(vars.el);
    };

    const sliderField = (
        parent: HTMLElement,
        label: string,
        key: string,
        range: { min: number; max: number; step: number; fallback: number; fixed?: boolean; value?: number },
        format?: (v: number) => string,
        hint?: string
    ): LiveSliderHandle => {
        const f = field(parent, { label, layout: 'inline', hint });
        const slider = liveSlider(f.controlEl, {
            min: range.min,
            max: range.max,
            step: range.step,
            value: range.value ?? num(settings.getValue(key), range.fallback),
            label,
            format,
            fixedRange: range.fixed,
            onInput: (value) => {
                settings.setValue(key, value);
                host.requestFrame();
            },
        });
        f.bind(slider.input);
        return slider;
    };

    const buildGrid = () => {
        const g = group(el, t('panels.chart.grid'));
        const chips = g.body.createDiv({ cls: 'etz-chip-row' });
        gridMajor = chip(chips, {
            label: t('panels.chart.majorGrid'),
            value: settings.resolvedLook().gridMajor, // 6.1: the chart's, or the look's when it leaves it open
            onChange: (on) => {
                settings.setValue('showLargeGrid', on);
                host.requestUpdate();
            },
        });
        gridMinor = chip(chips, {
            label: t('panels.chart.minorGrid'),
            value: settings.getValue('showSmallGrid') === true,
            onChange: (on) => {
                settings.setValue('showSmallGrid', on);
                host.requestUpdate();
            },
        });
        sliderField(g.body, t('panels.chart.majorDivisions'), 'majorTickNum', { min: 2, max: 20, step: 1, fallback: 8 });
        sliderField(g.body, t('panels.chart.minorLines'), 'gridSize', { min: 1, max: 10, step: 1, fallback: 5 });
        // Major lines at this opacity, minor lines at half; 2D and 3D, the preview and the PDF.
        const opacity = opacityValue(settings.getValue('gridOpacity'), GRID_OPACITY);
        gridOpacity = sliderField(
            g.body,
            t('panels.chart.gridOpacity'),
            'gridOpacity',
            { min: 0, max: 1, step: 0.05, fallback: GRID_OPACITY, fixed: true, value: opacity },
            percent,
            t('panels.chart.gridOpacityHint')
        );
    };

    const buildExportSize = () => {
        const g = group(el, t('panels.chart.exportSize'));
        const cm = (v: number) => `${formatDecimals(v, 1)} cm`;
        sliderField(g.body, t('panels.chart.width'), 'size_x_cm', { min: 2, max: 30, step: 0.5, fallback: 10 }, cm);
        sliderField(g.body, t('panels.chart.height'), 'size_y_cm', { min: 2, max: 30, step: 0.5, fallback: 8 }, cm);
    };

    const buildNote = () => {
        const g = group(el, t('panels.chart.inNote'));
        sliderField(
            g.body,
            t('panels.chart.previewSize'),
            'previewSize',
            { min: 320, max: 1400, step: 20, fallback: 760 },
            (v) => `${formatDecimals(v, 0)} px`,
            t('panels.chart.previewSizeHint')
        );
        const chips = g.body.createDiv({ cls: 'etz-chip-row' });
        chip(chips, {
            label: t('panels.chart.showSliders'),
            value: settings.getValue('showSlidersInNote') !== false,
            onChange: (on) => {
                settings.setValue('showSlidersInNote', on);
                host.requestUpdate();
            },
        });
    };

    const buildCamera = () => {
        const g = group(el, t('panels.chart.view3D'));
        const deg = (v: number) => `${formatDecimals(v, 0)}°`;
        elevation = sliderField(g.body, t('panels.chart.elevation'), 'rotationX', { min: 0, max: 90, step: 1, fallback: 30 }, deg);
        azimuth = sliderField(g.body, t('panels.chart.azimuth'), 'rotationZ', { min: 0, max: 360, step: 1, fallback: 45 }, deg);
        const aspectField = field(g.body, {
            label: t('panels.chart.box'),
            layout: 'inline',
            hint: t('panels.chart.boxHint'),
        });
        // Custom starts from the box as it is (from Proportional, the proportions of the ranges), so nothing jumps.
        const startLengths = (): number[] => {
            if (boxAspectOf(settings.getValue('boxAspect')) !== 'true') return [1, 1, 1];
            const span = (lo: string, hi: string) => Number(settings.getValue(hi)) - Number(settings.getValue(lo));
            const spans = [span('xmin', 'xmax'), span('ymin', 'ymax'), span('zmin', 'zmax')];
            if (!spans.every((v) => Number.isFinite(v) && v > 0)) return [1, 1, 1];
            const smallest = Math.min(...spans);
            return spans.map((v) => Number((v / smallest).toPrecision(2)));
        };
        const aspect = segmented(aspectField.controlEl, {
            label: t('panels.chart.boxAspect'),
            value: boxAspectOf(settings.getValue('boxAspect')),
            options: [
                { value: 'equal', text: t('panels.chart.cube') },
                { value: 'true', text: t('panels.chart.proportional') },
                { value: 'custom', text: t('panels.chart.custom') },
            ],
            onChange: (value) => {
                if (value === 'custom' && !boxRatioOf(settings.getValue('boxRatio'))) settings.setValue('boxRatio', startLengths());
                settings.setValue('boxAspect', value);
                syncLengths();
                host.requestUpdate();
            },
        });
        aspectField.bind(aspect.el);
        // The lengths x : y : z of a Custom box.
        const lengthsRow = aspectField.controlEl.createDiv({ cls: 'etz-box-lengths', attr: { role: 'group', 'aria-label': t('panels.chart.boxLengths') } });
        const lengthInputs = (['x', 'y', 'z'] as const).map((axis, k) => {
            if (k > 0) lengthsRow.createSpan({ cls: 'etz-range-sep', text: ':', attr: { 'aria-hidden': 'true' } });
            const input = textInput(lengthsRow, {
                value: '',
                monospace: true,
                onInput: () => {
                    const ratio = boxRatioOf(lengthInputs.map((i) => i.el.value));
                    if (!ratio) return;
                    settings.setValue('boxRatio', ratio);
                    host.requestUpdate();
                },
                onCommit: () => host.commit(),
            });
            input.el.setAttr('aria-label', t('panels.chart.boxLength', { axis }));
            input.el.addClass('etz-box-length');
            return input;
        });
        const syncLengths = () => {
            const custom = boxAspectOf(settings.getValue('boxAspect')) === 'custom';
            lengthsRow.toggleClass('tikz-hidden', !custom);
            if (!custom) return;
            const ratio = boxRatioOf(settings.getValue('boxRatio')) ?? [1, 1, 1];
            lengthInputs.forEach((input, k) => input.setValue(String(ratio[k])));
        };
        syncLengths();
        // 6.0 F4: the view turns by itself in notes and the editor (chart line `turning`).
        const turning = g.body.createDiv({ cls: 'etz-chip-row' });
        const turnField = field(g.body, { label: t('motion6.card.speed'), layout: 'inline' });
        chip(turning, {
            label: t('motion6.chart.turning'),
            value: settings.getValue('turning') === true,
            onChange: (on) => {
                settings.setValue('turning', on ? true : undefined);
                if (!on) settings.setValue('turnSpeed', undefined);
                turnField.el.toggleClass('tikz-hidden', !on);
                host.requestUpdate();
            },
        });
        turning.setAttr('title', t('motion6.chart.turningHint'));
        // How fast it turns, times the usual (`turning, speed 2`).
        liveSlider(turnField.controlEl, {
            min: 0.1,
            max: 5,
            step: 0.1,
            value: typeof settings.getValue('turnSpeed') === 'number' ? Number(settings.getValue('turnSpeed')) : 1,
            label: t('motion6.card.speed'),
            fixedRange: true,
            format: (v) => v.toFixed(1),
            onInput: (v) => {
                const speed = Number(v.toFixed(1));
                settings.setValue('turnSpeed', Math.abs(speed - 1) < 1e-9 ? undefined : speed);
                host.requestUpdate();
            },
        });
        turnField.el.toggleClass('tikz-hidden', settings.getValue('turning') !== true);
    };

    const build = () => {
        for (const off of unregister) off();
        unregister = [];
        ranges.forEach((h) => h.destroy());
        ranges.clear();
        gridMajor = gridMinor = elevation = azimuth = gridOpacity = null;
        axisStyle = null;
        el.empty();
        buildRanges();
        if (host.is3D()) buildCamera();
        buildAxes();
        buildGrid();
        buildExportSize();
        buildNote();
    };

    build();

    return {
        el,
        refresh: build,
        syncView: () => {
            const active = el.ownerDocument.activeElement;
            ranges.forEach((handle, key) => {
                const value = str(settings.getValue(key));
                if (handle.input !== active && handle.getValue() !== value) handle.setValue(value);
            });
            fitHint?.toggleClass('tikz-hidden', settings.getValue('fitY') !== true); // 6.0 B
            gridMajor?.setValue(settings.resolvedLook().gridMajor); // 6.1
            gridMinor?.setValue(settings.getValue('showSmallGrid') === true);
            gridOpacity?.setValue(opacityValue(settings.getValue('gridOpacity'), GRID_OPACITY));
            elevation?.setValue(num(settings.getValue('rotationX'), 30));
            azimuth?.setValue(num(settings.getValue('rotationZ'), 45));
            axisStyle?.setValue(styleValue()); // 6.1; None: 6.2.1
        },
        hasErrors: () => Array.from(ranges.values()).some((h) => h.hasError()),
    };
}
