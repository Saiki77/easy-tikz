/*
 * 6.3: labels put in place by hand. In the editor a person drags the
 * title, an axis name, the legend or the label of an object; the chart
 * keeps one line per moved label, with the label's centre in the chart's
 * own numbers:
 *
 *   place the title at (2.5, 27)
 *   place the x axis name at (4.6, 1.2)
 *   place the y axis name at (0.3, 26)
 *   place the legend at (3.5, 22)
 *   place the label of P1 at (2.2, 5)
 *   place label 2 of P1 at (4, 1.5)      (the second label of P1)
 *
 * The chart field `places` holds them by the words after `place` (without
 * `the`): { "title": [2.5, 27], "label of P1": [2.2, 5], "label 2 of P1": [4, 1.5] }.
 * The label of an object is the k-th text its scene item draws (the first
 * one: `label of`), so a point list labelled "A; B" has the labels 1 and 2,
 * a function with its extrema one label per extremum. A label without a
 * line stays where the chart puts it.
 *
 * Pure: no DOM, no Obsidian.
 */
import type { Pt, View } from './geometry';
import { labelWidthEm } from './scene';
import { LEGEND_EM, LEGEND_PT } from './legend';

/** The centre of a moved label, in the chart's numbers. */
export type Place = [number, number];

/** The chart field `places`: the moved labels by their key. */
export type Places = Record<string, Place>;

/** The labels of the chart itself. */
export const CHART_PLACES = ['title', 'x axis name', 'y axis name', 'legend'] as const;
export type ChartPlace = (typeof CHART_PLACES)[number];

/** What a key names: one of the chart's own labels, or label `k` (1, 2, ...) of the object called `name`. */
export type PlaceTarget = { kind: ChartPlace } | { kind: 'label'; name: string; k: number };

/** The chart field. */
export const PLACES_KEY = 'places';

const NAME = '[A-Za-z][A-Za-z0-9_]*';
const LABEL_KEY = new RegExp(`^label(?: ([1-9][0-9]*))? of (${NAME})$`);

/** The key of label `k` (1-based) of the object called `name`: `label of P1`, `label 2 of P1`. */
export function labelKey(name: string, k = 1): string {
    return k <= 1 ? `label of ${name}` : `label ${Math.floor(k)} of ${name}`;
}

/** What a key names, or null for a key no label has. */
export function readKey(key: string): PlaceTarget | null {
    if ((CHART_PLACES as readonly string[]).includes(key)) return { kind: key as ChartPlace };
    const m = LABEL_KEY.exec(key);
    if (!m) return null;
    const k = m[1] ? Number(m[1]) : 1;
    // `label 1 of P1` is written `label of P1`.
    if (m[1] && k === 1) return null;
    return { kind: 'label', name: m[2], k };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The places a chart field holds, read defensively: known keys with two finite numbers only. */
export function placesOf(v: unknown): Places {
    const out: Places = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    for (const [key, at] of Object.entries(v as Record<string, unknown>)) {
        if (!readKey(key) || !Array.isArray(at) || at.length !== 2 || !finite(at[0]) || !finite(at[1])) continue;
        out[key] = [at[0], at[1]];
    }
    return out;
}

/** Whether a chart field holds any place. */
export function hasPlaces(v: unknown): boolean {
    return Object.keys(placesOf(v)).length > 0;
}

/** One place as a point, or null. */
export function placeAt(places: Places | undefined, key: string): Pt | null {
    const at = places ? places[key] : undefined;
    return at && finite(at[0]) && finite(at[1]) ? { x: at[0], y: at[1] } : null;
}

/** The places of the objects' labels, by `name#k` (the scene asks with an item's source and the number of its text). */
export function labelPlaces(places: Places | undefined): Map<string, Pt> {
    const out = new Map<string, Pt>();
    for (const [key, at] of Object.entries(places ?? {})) {
        const target = readKey(key);
        if (target && target.kind === 'label' && finite(at[0]) && finite(at[1])) out.set(`${target.name}#${target.k}`, { x: at[0], y: at[1] });
    }
    return out;
}

/**
 * How far a moved label may lie outside the view in the export, as a share
 * of each span: more than the room the preview has around the plot (a label
 * let go anywhere on the preview's canvas keeps its point), and a point
 * further out (the view was moved or zoomed later) is taken to the edge of
 * that band, so the label stays near the picture instead of far away. The
 * preview keeps every label on its canvas.
 */
export const PLACE_REACH = 0.5;

/** A place brought into the view widened by PLACE_REACH of each span. */
export function nearView(p: Pt, view: View, reach = PLACE_REACH): Pt {
    const dx = (view.xmax - view.xmin) * reach;
    const dy = (view.ymax - view.ymin) * reach;
    return { x: Math.min(view.xmax + dx, Math.max(view.xmin - dx, p.x)), y: Math.min(view.ymax + dy, Math.max(view.ymin - dy, p.y)) };
}

/** A number as a place line writes it: the shortest form that reads back as the same number. */
export function placeNumber(v: number): string {
    if (!Number.isFinite(v)) return '0';
    return Object.is(v, -0) ? '0' : String(v);
}

/** The places in the order their lines are written: the chart's own labels, then the labels of objects as they came. */
export function placeEntries(places: Places): Array<[string, Place]> {
    const all = Object.entries(places);
    const own = (k: string) => (CHART_PLACES as readonly string[]).indexOf(k);
    return [...all.filter(([k]) => own(k) >= 0).sort((a, b) => own(a[0]) - own(b[0])), ...all.filter(([k]) => own(k) < 0)];
}

/** A point rounded to `decimals` places (the editor: about one screen pixel of the view). */
export function roundPlace(p: Pt, decimals: number): Place {
    const d = Math.max(0, Math.min(10, Math.round(decimals)));
    const k = 10 ** d;
    const r = (v: number) => {
        const out = Math.round(v * k) / k;
        return Object.is(out, -0) ? 0 : out;
    };
    return [r(p.x), r(p.y)];
}

// ------------------------------------------------------------------ text

/** The words of a key in a place line: `the title`, `the label of P1`, `label 2 of P1`. */
export function placePhrase(key: string): string {
    const target = readKey(key);
    if (target && target.kind === 'label' && target.k > 1) return key;
    return `the ${key}`;
}

/** The line of one place: `place the title at (2.5, 27)`. */
export function placeLine(key: string, at: Place): string {
    return `place ${placePhrase(key)} at (${placeNumber(at[0])}, ${placeNumber(at[1])})`;
}

const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?';
const PLACE_REST = new RegExp(
    `^(?:the\\s+)?(title|legend|x[\\s-]*axis\\s+name|y[\\s-]*axis\\s+name|label(?:\\s+(\\d+))?\\s+of\\s+(${NAME}))\\s+at\\s*\\(\\s*(${NUMBER})\\s*,\\s*(${NUMBER})\\s*\\)\\s*$`,
    'i'
);

/** What a place line reads as (the words after `place`), or why it does not read: its key and point, or null. */
export function readPlace(rest: string): { key: string; at: Place; name?: string; nameAt?: number } | null {
    const m = PLACE_REST.exec(rest.trim());
    if (!m) return null;
    const x = Number(m[4]);
    const y = Number(m[5]);
    if (!finite(x) || !finite(y)) return null;
    const what = m[1].toLowerCase().replace(/[\s-]+/g, ' ');
    if (m[3]) {
        const k = m[2] ? Number(m[2]) : 1;
        if (!(k >= 1) || !Number.isInteger(k)) return null;
        const lead = rest.length - rest.trimStart().length;
        // The first `of` of the line comes right before the name (the words before it are `the`, `label` and a number).
        const of = /\bof(\s+)/i.exec(m[0]);
        return { key: labelKey(m[3], k), at: [x, y], name: m[3], nameAt: lead + (of ? of.index + 2 + of[1].length : 0) };
    }
    const key = what.startsWith('x') ? 'x axis name' : what.startsWith('y') ? 'y axis name' : what;
    return { key, at: [x, y] };
}

// ---------------------------------------------------------------- editing

/** The places with the objects called `from` called `to` (a rename in the editor). */
export function renamePlaces(places: Places, from: string, to: string): Places {
    const out: Places = {};
    for (const [key, at] of Object.entries(places)) {
        const target = readKey(key);
        out[target && target.kind === 'label' && target.name === from ? labelKey(to, target.k) : key] = at;
    }
    return out;
}

/** The places without those of objects that are gone (`names`: the names of the chart's functions and tools). */
export function prunePlaces(places: Places, names: ReadonlySet<string>): Places {
    const out: Places = {};
    for (const [key, at] of Object.entries(places)) {
        const target = readKey(key);
        if (target && (target.kind !== 'label' || names.has(target.name))) out[key] = at;
    }
    return out;
}

// --------------------------------------------------------- the label placer

/** Room a moved label of the chart itself takes, for the label placer: its centre (math) and its size in pt. */
export interface KeepOut {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Text sizes in pt of the chart's own labels, as the renderer draws them (and the export at 10 pt). */
export const PLACED_PT = { title: 11, name: 10 } as const;

/**
 * What the moved labels of the chart itself take, so the label placer keeps
 * the labels of objects off them (the preview and the export ask the same).
 * `turned`: the y axis name is drawn turned (along a box or an edge).
 */
export function keepOuts(places: Places | undefined, texts: { title?: string; xName?: string; yName?: string; turned?: boolean; legend?: readonly string[] }): KeepOut[] {
    const out: KeepOut[] = [];
    const add = (key: ChartPlace, w: number, h: number) => {
        const p = placeAt(places, key);
        if (p && w > 0 && h > 0) out.push({ x: p.x, y: p.y, w, h });
    };
    const text = (s: string | undefined, pt: number) => (s && s.trim() ? labelWidthEm(s) * pt : 0);
    // The title is bold: a little wider than the placer's estimate of plain text.
    add('title', 1.1 * text(texts.title, PLACED_PT.title), 1.2 * PLACED_PT.title);
    add('x axis name', text(texts.xName, PLACED_PT.name), 1.2 * PLACED_PT.name);
    const yw = text(texts.yName, PLACED_PT.name);
    if (texts.turned) add('y axis name', 1.2 * PLACED_PT.name, yw);
    else add('y axis name', yw, 1.2 * PLACED_PT.name);
    const labels = texts.legend ?? [];
    if (labels.length) {
        const em = LEGEND_PT;
        const widest = labels.reduce((w, l) => Math.max(w, labelWidthEm(l)), 0);
        add('legend', (2 * LEGEND_EM.pad + LEGEND_EM.sample + LEGEND_EM.gap + widest) * em, (labels.length * LEGEND_EM.row + 2 * LEGEND_EM.insetY) * em);
    }
    return out;
}
