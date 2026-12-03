/*
 * Drag in the note (6.3), the part without a DOM. A drag on a 2D chart in a
 * note edits it as in the editor (src/drag/*), but nothing is written into
 * the note: the changed lists of the chart (functions, tools, labels) live
 * here, per chart, for as long as its note stays open (src/notes6/noteDrag.ts
 * drops them when the note closes; a reload of the plugin drops them all).
 * Slider positions a drag moves go to the slider session of main.ts, like a
 * slider moved by hand. The reset icon shows while a drag's change is on
 * screen, and a reset glides back to the chart the note holds.
 * Pure: no DOM, no Obsidian.
 */
import { mixCharts } from '../motion';
import { setFieldText } from '../drag/targets';
import type { ChartData } from '../drag/targets';
import type { DragCommit, FieldEdit, ParamEdit } from '../drag/types';
import { FIT_Y } from './yfit';

type Data = Record<string, unknown>;

/** What a SettingsManager offers here (the real one, or a test's). */
export interface ChartValues {
    getValue(id: string): unknown;
    setValue(id: string, value: unknown): void;
}

/** The lists a drag in the note can change, as plain JSON. */
export interface ChartLists {
    functions: unknown[];
    tools: unknown[];
    annotations: unknown[];
}

export const LIST_KEYS = ['functions', 'tools', 'annotations'] as const;

/** One chart's drags in the note. */
export interface NoteDragState {
    /** The note the chart is in. */
    path: string;
    /** The lists as the drags left them; null when they equal the note's. */
    lists: ChartLists | null;
    /** A drag moved a slider: the reset icon also stands for the slider positions while they differ. */
    sliders: boolean;
}

/** Charts whose drags are kept (oldest dropped first), as for the slider positions. */
export const STATE_LIMIT = 200;

/** Per chart key (main.ts sourceKey: the note's path and the block's chart). */
const states = new Map<string, NoteDragState>();

/** The state of a chart, kept as most recently used. */
export function noteDragGet(key: string): NoteDragState | null {
    const state = states.get(key);
    if (!state) return null;
    states.delete(key);
    states.set(key, state);
    return state;
}

/** The state of a chart, as it is (no use recorded). */
export function noteDragPeek(key: string): NoteDragState | null {
    return states.get(key) ?? null;
}

export function noteDragSet(key: string, state: NoteDragState | null): void {
    states.delete(key);
    if (!state) return;
    states.set(key, state);
    while (states.size > STATE_LIMIT) {
        const oldest = states.keys().next();
        if (oldest.done) break;
        states.delete(oldest.value);
    }
}

/** Every chart's drags gone (the setting was switched off, the plugin unloads). */
export function noteDragClear(): void {
    states.clear();
}

export function noteDragCount(): number {
    return states.size;
}

/** Drop the states `keep` says no to (their note closed); returns how many went. */
export function pruneNoteDrags(keep: (key: string, state: NoteDragState) => boolean): number {
    let gone = 0;
    for (const [key, state] of Array.from(states.entries())) {
        if (keep(key, state)) continue;
        states.delete(key);
        gone++;
    }
    return gone;
}

// ------------------------------------------------------------------ lists

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

function listOf(values: ChartValues, key: string): unknown[] {
    const v = values.getValue(key);
    return Array.isArray(v) ? v : [];
}

/** The lists of a chart, copied. */
export function listsOf(values: ChartValues): ChartLists {
    return { functions: copy(listOf(values, 'functions')), tools: copy(listOf(values, 'tools')), annotations: copy(listOf(values, 'annotations')) };
}

export function sameLists(a: ChartLists, b: ChartLists): boolean {
    return LIST_KEYS.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

/** Put copies of the lists into a chart. */
export function putLists(values: ChartValues, lists: ChartLists): void {
    for (const k of LIST_KEYS) values.setValue(k, copy(lists[k]));
}

/** A chart drawn again: the drags kept for it, if any, go into its lists. Returns whether there were some. */
export function restoreLists(values: ChartValues, key: string): boolean {
    const state = noteDragGet(key);
    if (!state || !state.lists) return false;
    putLists(values, state.lists);
    return true;
}

// ------------------------------------------------------------ the state

/** A state that no longer stands for anything on screen is none. */
export function settle(state: NoteDragState | null, slidersModified: boolean): NoteDragState | null {
    if (!state) return null;
    if (state.lists) return state;
    return state.sliders && slidersModified ? state : null;
}

/** The reset icon shows while a drag's change is on screen. */
export function showsReset(state: NoteDragState | null, slidersModified: boolean): boolean {
    return settle(state, slidersModified) !== null;
}

/**
 * The state after a drag ended: the chart's lists when they differ from the
 * note's (`saved`), and whether a drag moved a slider (this one or one before).
 */
export function afterDrag(prev: NoteDragState | null, path: string, saved: ChartLists, now: ChartLists, movedSliders: boolean, slidersModified: boolean): NoteDragState | null {
    const lists = sameLists(saved, now) ? null : copy(now);
    return settle({ path, lists, sliders: (!!prev && prev.sliders) || movedSliders }, slidersModified);
}

// ------------------------------------------------------------ the frames

/** The field texts of a frame (or of a drag's start, after Escape) into the chart's live lists; returns how many were written. */
export function writeEdits(data: ChartData, edits: readonly FieldEdit[]): number {
    let n = 0;
    for (const edit of edits) if (setFieldText(edit.ref, data, edit.text)) n++;
    return n;
}

/**
 * A drag's release: the committed texts (tidied, `1x + 1` is `x + 1`) into
 * the lists. Returns the slider values it sets, for the slider strip.
 */
export function writeCommit(data: ChartData, commit: DragCommit): ParamEdit[] {
    for (const patch of commit.fields) setFieldText(patch.ref, data, patch.after);
    return commit.params.map((p) => ({ name: p.name, value: p.after }));
}

// -------------------------------------------------- a still view during a drag

/** The y range a chart had before a drag held it. */
export interface HeldView {
    ymin: unknown;
    ymax: unknown;
}

/**
 * A chart whose y follows what it draws (6.0 B, `fitY`) keeps the y range it
 * shows while a drag runs: the dragged object follows the pointer, not a
 * view that fits again on every frame. Returns what to give back, or null.
 */
export function holdView(values: ChartValues, view: { ymin: number; ymax: number }): HeldView | null {
    if (values.getValue(FIT_Y) !== true || !Number.isFinite(view.ymin) || !Number.isFinite(view.ymax)) return null;
    const held = { ymin: values.getValue('ymin'), ymax: values.getValue('ymax') };
    // setValue ends fitY for a y range written: given back in releaseView.
    values.setValue('ymin', String(view.ymin));
    values.setValue('ymax', String(view.ymax));
    return held;
}

/** The drag ended: y follows what is drawn again. */
export function releaseView(values: ChartValues, held: HeldView | null): void {
    if (!held) return;
    values.setValue('ymin', held.ymin);
    values.setValue('ymax', held.ymax);
    values.setValue(FIT_Y, true);
}

// --------------------------------------------------------------- the reset

/** Formulas the glide can blend: no LaTeX, strings or other text in them. */
const MATHY = /^[^{}"$\\:;#]*$/;

function round(k: number): string {
    return String(Math.round(k * 1e4) / 1e4);
}

/**
 * The chart `k` of the way from `from` (the dragged chart on screen) to `to`
 * (the note's chart): as the glide of a changed block (src/motion.ts), and a
 * function whose formula changed its form (`sin(x)` dragged to
 * `sin(x - 0.5) + 0.5`, which the numbers alone cannot glide) blends its two
 * formulas, so the curve moves back instead of jumping. At 1 it is `to`.
 */
export function resetMix(from: Data, to: Data, k: number): Data {
    if (k >= 1) return to;
    const mixed = mixCharts(from, to, k);
    const before = Array.isArray(from.functions) ? (from.functions as Data[]) : [];
    const after = Array.isArray(mixed.functions) ? (mixed.functions as Data[]) : null;
    if (!after) return mixed;
    after.forEach((f, i) => {
        const was = before.find((g) => g && g.name === f.name);
        const a = was && typeof was.expression === 'string' ? was.expression.trim() : '';
        const b = typeof f.expression === 'string' ? f.expression.trim() : '';
        if (!a || !b || a === b || !MATHY.test(a) || !MATHY.test(b)) return;
        // The numbers glide when the form is the same: mixCharts did it.
        const half = mixCharts({ e: a }, { e: b }, 0.5).e;
        if (half !== b) return;
        after[i] = { ...f, expression: k <= 0 ? a : `${round(1 - k)}*(${a}) + ${round(k)}*(${b})` };
    });
    return mixed;
}

/** Whether the reset has anything to glide. */
export function resetGlides(from: Data, to: Data): boolean {
    return JSON.stringify(from) !== JSON.stringify(to);
}
