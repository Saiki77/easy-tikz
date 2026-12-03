/*
 * Numbers to sliders (6.3): the items at the top of a card's "..." menu that
 * turn the numbers of its object into sliders. A "Numbers to sliders"
 * heading, "All numbers (0.5, 0.3)" when there are two or more, then one
 * item per number ("0.5 → slider a"), exponents last and never in "All
 * numbers"; a plane gets "Height to a slider" instead. src/numberSliders.ts
 * finds the numbers; the editor (host.slidersFromNumbers) writes them.
 */
import type { Menu } from 'obsidian';
import type { PanelHost } from './host';
import type { Function3DParameters, FunctionParameters, Parameter, PlaneTool, Tool } from '../types';
import { NumberField, SliderPick, numberOffer, toolNumberFields } from '../numberSliders';
import { RESERVED_NAMES } from '../migrate';
import { tokenize } from '../expr';
import { t } from '../i18n';

const ICON = 'sliders-horizontal';
/** Number items a menu shows at most ("All numbers" still takes every number). */
const MAX_ITEMS = 12;

function list<T>(host: PanelHost, key: string): T[] {
    const v = host.settings.getValue<unknown>(key);
    return Array.isArray(v) ? (v as T[]) : [];
}

/** Names a new slider must not take: every name of the chart, the axis variables, and the names written in the fields. */
function takenNames(host: PanelHost, fields: readonly NumberField[]): Set<string> {
    const taken = new Set<string>();
    for (const p of list<Parameter>(host, 'parameters')) if (p && p.name) taken.add(p.name);
    for (const f of list<FunctionParameters>(host, 'functions')) if (f && f.name) taken.add(f.name);
    for (const f of list<Function3DParameters>(host, 'functions3D')) if (f && f.name) taken.add(f.name);
    for (const tool of list<Tool>(host, 'tools')) if (tool && tool.name) taken.add(tool.name);
    try {
        const [first, second] = host.math().axisAliases;
        for (const name of [...first, ...second]) taken.add(name);
    } catch {
        // A chart whose math does not build still has the names above.
    }
    for (const f of fields) {
        try {
            for (const tok of tokenize(f.text)) if (tok.kind === 'id') taken.add(tok.text);
        } catch {
            // A field that does not read: its numbers are not offered either.
        }
    }
    return taken;
}

function make(host: PanelHost, picks: SliderPick[]): void {
    host.slidersFromNumbers?.(picks);
}

/**
 * The "Numbers to sliders" items for `fields`, then a separator. Nothing
 * when no field holds a number that can become a slider (or the host cannot
 * make sliders).
 */
export function numberSliderItems(menu: Menu, host: PanelHost, fields: readonly NumberField[]): void {
    if (!host.slidersFromNumbers) return;
    let offer: ReturnType<typeof numberOffer> = null;
    try {
        offer = numberOffer(fields, takenNames(host, fields));
    } catch (e) {
        // The rest of the menu (Duplicate, Delete) must still open.
        console.error('Easy Graphs Charts and TikZ:', e);
        return;
    }
    if (!offer) return;
    menu.addItem((i) => i.setTitle(t('build.sliders.heading')).setIsLabel(true));
    if (offer.all.length > 1) {
        const all = offer.all;
        menu.addItem((i) => i.setTitle(offer.allLabel).setIcon(ICON).onClick(() => make(host, all)));
    }
    for (const item of offer.items.slice(0, MAX_ITEMS)) {
        menu.addItem((i) => i.setTitle(item.label).setIcon(ICON).onClick(() => make(host, [item.pick])));
    }
    menu.addSeparator();
}

/**
 * A plane's items: "Height to a slider" (a z plane; "Position to a slider"
 * for x and y) when its value is one number, a disabled "The height is a
 * slider" when it is a slider's name, else the numbers of its formula.
 */
export function planeSliderItems(menu: Menu, host: PanelHost, tool: PlaneTool): void {
    if (!host.slidersFromNumbers) return;
    const height = tool.axis !== 'x' && tool.axis !== 'y';
    const value = typeof tool.value === 'string' ? tool.value.trim() : '';
    if (value && list<Parameter>(host, 'parameters').some((p) => p && p.name === value)) {
        menu.addItem((i) =>
            i
                .setTitle(t(height ? 'build.sliders.heightIsSlider' : 'build.sliders.positionIsSlider'))
                .setIcon(ICON)
                .setDisabled(true)
        );
        menu.addSeparator();
        return;
    }
    const fields = toolNumberFields(tool);
    const taken = takenNames(host, fields);
    let offer: ReturnType<typeof numberOffer> = null;
    try {
        offer = numberOffer(fields, taken);
    } catch (e) {
        console.error('Easy Graphs Charts and TikZ:', e);
        return;
    }
    const only = offer && offer.items.length === 1 ? offer.items[0].pick : null;
    if (only && only.range.kind === 'axis') {
        // h for a height, as people write it, when it is free.
        const pick: SliderPick = height && !taken.has('h') && !RESERVED_NAMES.has('h') ? { ...only, name: 'h' } : only;
        menu.addItem((i) =>
            i
                .setTitle(t(height ? 'build.sliders.height' : 'build.sliders.position'))
                .setIcon(ICON)
                .onClick(() => make(host, [pick]))
        );
        menu.addSeparator();
        return;
    }
    numberSliderItems(menu, host, fields);
}
