/*
 * Drag in the note (6.3): a drag that starts on a curve, line, point or label
 * of a 2D chart in a note (Reading view or Live Preview) edits it as in the
 * editor: the same hit test, targets, locks, snapping, cursor and halo
 * (src/drag/*, the overlay of src/ui/dragLayer.ts), draft frames while it
 * runs and a full drawing on release. Nothing is written into the note: the
 * changed chart is kept by noteDragCore.ts while the note stays open, and a
 * reset icon at the chart's top left takes it back to the note's chart.
 *
 * A click that does not move still opens the editor (with the chart as the
 * note holds it); a press that moved never does. Presses on empty space,
 * on locked parts and of a finger are left alone (a finger scrolls the note).
 * The chart (main.ts InlineChart) hands over what it draws through
 * NoteDragHost and keeps the drawing itself.
 */
import { App, MarkdownView, Platform, setIcon } from 'obsidian';
import type { MathContext } from '../mathcontext';
import type { SettingsManager } from '../settings';
import type { DrawnScene, RenderLayout } from '../renderer';
import type { Parameter } from '../types';
import type { ChartData } from '../drag/targets';
import type { DragContext, DragTarget, Gesture, Hit, HitIndex, HitTolerance, Lock, Mods, Pt } from '../drag/types';
import { buildHitIndex, nearestPoint, pxBetween } from '../drag/hits';
import { axisSliders, resolveTarget } from '../drag/targets';
import { EditSession, PreparedDrag, prepareDrag, preparedServes, startSession } from '../drag/session';
import { lockFor } from '../drag/describe';
import { DragHintHandle, DragLayerHandle, createDragHint, createDragLayer } from '../ui/dragLayer';
import { svgBoxOf } from './askHost';
import { t } from '../i18n';
import {
    ChartLists,
    HeldView,
    afterDrag,
    holdView,
    listsOf,
    noteDragGet,
    noteDragPeek,
    noteDragSet,
    pruneNoteDrags,
    releaseView,
    settle,
    showsReset,
    writeCommit,
    writeEdits,
} from './noteDragCore';

/** A press becomes a drag after this much movement (CSS px); less is a click, which opens the editor. */
const THRESHOLD_PX = 4;
/** Hit tolerances of the editor for a mouse or a pen (CSS px). */
const TOLERANCE: HitTolerance = { line: 6, point: 9 };
/** The plan of a hovered part is made after this much rest on it (no work while passing over lines). */
const DWELL_MS = 120;
/** A plan is reused while the pointer stays this close (CSS px) to where it was made, and a press only at its point. */
const HOVER_REPLAN_PX = 24;
const PRESS_REUSE_PX = 1;
/** The on-screen size of the chart changed by more than this share: the hit test is measured again. */
const RESCALE = 0.01;

const CURSORS = ['is-over-object', 'is-over-object-ns', 'is-over-object-ew', 'is-dragging-object'] as const;
type Cursor = (typeof CURSORS)[number];

/** What the chart in the note gives the drags. */
export interface NoteDragHost {
    /** The chart's session key (main.ts sourceKey) and its note. */
    readonly key: string;
    readonly path: string;
    /** The chart box (the drawing, role=button) and the stage around it (for the hint and the reset icon). */
    readonly box: HTMLElement;
    readonly stage: HTMLElement;
    /** The setting "Drag charts in notes" is on. */
    enabled(): boolean;
    /** The chart can be dragged now: 2D, drawn whole (no earlier step of a chart with steps). */
    draggable(): boolean;
    /** The drawn chart, when it is an SVG on the page. */
    svg(): SVGElement | null;
    /** The chart's settings (their lists are the ones a drag edits in place). */
    manager(): SettingsManager;
    /** The slider values shown (live). */
    params(): Parameter[];
    /** The chart's context with the slider values shown. */
    math(): MathContext;
    /** A function text changed: a new context; `memo` false while a drag runs (no churn in the shared memo). */
    newMath(memo: boolean): void;
    /** A drag moved slider `name`: its row in the strip, the session, connected charts. */
    setParam(name: string, value: number): void;
    /** A drag starts: a glide on screen stops. */
    dragStart(): void;
    /** A draft frame soon, a full drawing after a pause. */
    frame(): void;
    /** A full drawing now. */
    full(): void;
    gliding(): boolean;
    /** The slider values differ from the note's. */
    slidersModified(): boolean;
    /** The note's lists (for what differs). */
    savedLists(): ChartLists;
    /** Back to the note's chart: drags and slider positions, gliding there. */
    reset(): void;
    /** Another view of the same chart changed its drags: draw again from what is kept. */
    reload(): void;
}

/** The drag controllers of the charts on the page (other views of a chart follow; the closed notes' drags go). */
const instances = new Set<NoteDrag>();

/**
 * The drags of charts whose note is no longer open go: a chart dragged in a
 * note is the note's again after the note closes (or the leaf shows another
 * note). Charts still on the page (an embed, a hover preview) keep theirs.
 */
export function pruneClosedNotes(app: App): void {
    const open = new Set<string>();
    app.workspace.iterateAllLeaves((leaf) => {
        const view = leaf.view;
        if (view instanceof MarkdownView && view.file) open.add(view.file.path);
        else {
            // A tab not loaded yet (deferred) names its note in its state.
            const file = (leaf.getViewState().state as { file?: unknown } | undefined)?.file;
            if (typeof file === 'string') open.add(file);
        }
    });
    const shown = new Set<string>();
    for (const drag of instances) if (drag.onPage()) shown.add(drag.host.key);
    pruneNoteDrags((key, state) => open.has(state.path) || shown.has(key));
}

/** What the pointer is over, resolved. */
interface Found {
    target: DragTarget;
    grab: Pt;
    /** Hit shape key (and the passed marker), or 'label:<i>'. */
    hitKey: string;
}

interface Hover extends Found {
    timer: number | null;
}

interface Press {
    pointerId: number;
    startX: number;
    startY: number;
    target: DragTarget;
    grab: Pt;
    prepared: PreparedDrag | null;
}

interface Running {
    pointerId: number;
    session: EditSession;
    /** The grab point minus the press point (math): the object moves by the pointer's motion, never jumps onto it. */
    offset: Pt;
    mods: Mods;
    cursor: Pt;
    lastX: number;
    lastY: number;
    /** A drag moved a slider. */
    sliders: boolean;
    keys: (e: KeyboardEvent) => void;
}

export class NoteDrag {
    readonly host: NoteDragHost;
    private layout: RenderLayout | null = null;
    private drawn: DrawnScene | null = null;
    private hits: HitIndex | null = null;
    private ctx: DragContext | null = null;
    /** The chart's on-screen scale the context was made at. */
    private ctxScale = 0;
    /** Counts drawings: plans and line locks belong to one. */
    private version = 0;
    private readonly plans = new Map<string, PreparedDrag | { lock: Lock }>();
    private readonly lineLocks = new Map<string, boolean>();
    private hover: Hover | null = null;
    private press: Press | null = null;
    private running: Running | null = null;
    private held: HeldView | null = null;
    private layer: DragLayerHandle | null = null;
    private hint: DragHintHandle | null = null;
    private resetButton: HTMLButtonElement | null = null;
    private announcer: HTMLElement | null = null;
    /** The click that ends a press that moved opens no editor. */
    private blockClick = false;
    private lastPointer: { x: number; y: number } | null = null;
    private saved: ChartLists | null = null;
    private readonly removers: Array<() => void> = [];

    constructor(host: NoteDragHost) {
        this.host = host;
        instances.add(this);
        const box = host.box;
        this.listen(box, 'pointerdown', (e) => this.onDown(e as PointerEvent));
        this.listen(box, 'pointermove', (e) => this.onMove(e as PointerEvent));
        this.listen(box, 'pointerup', (e) => this.onUp(e as PointerEvent, false));
        this.listen(box, 'pointercancel', (e) => this.onUp(e as PointerEvent, true));
        // The capture can go without a pointerup (released in another app): the drag ends as on release.
        this.listen(box, 'lostpointercapture', (e) => {
            const run = this.running;
            if (run && run.pointerId === (e as PointerEvent).pointerId) this.finish();
            else if (this.press && this.press.pointerId === (e as PointerEvent).pointerId) this.press = null;
        });
        this.listen(box, 'pointerleave', () => {
            this.lastPointer = null;
            if (!this.running && !this.press) this.clearHover();
        });
        // Before the chart's own click (which opens the editor): a press that moved is no click.
        this.listen(
            box,
            'click',
            (e) => {
                if (!this.blockClick) return;
                this.blockClick = false;
                e.preventDefault();
                e.stopImmediatePropagation();
            },
            true
        );
        // Text selection and the Live Preview cursor stay where they are while the chart has the pointer.
        for (const type of ['mousedown', 'selectstart']) {
            this.listen(box, type, (e) => {
                if (!this.press && !this.running) return;
                e.preventDefault();
                e.stopPropagation();
            });
        }
        this.sync();
    }

    /** The chart is on the page. */
    onPage(): boolean {
        return this.host.box.isConnected;
    }

    /** A drag or a press is under way. */
    busy(): boolean {
        return !!this.running || !!this.press;
    }

    /** The chart drew a picture: 2D (its layout and what it drew) or 3D (null); `full`: not a draft frame (of a slider, a drag or a glide). */
    drawn2D(layout: RenderLayout | null, drawn: DrawnScene | null, full: boolean): void {
        this.layout = layout;
        this.drawn = drawn;
        this.hits = null;
        this.ctx = null;
        this.version++;
        this.plans.clear();
        this.lineLocks.clear();
        if (!layout || !drawn) {
            if (!this.running) this.clearHover();
            this.layer?.clear();
            return;
        }
        if (this.running || this.hover) this.syncLayer();
        if (this.running || this.press) return;
        // A moving picture (a glide, a slider): no halo on it. The settled picture: the halo where the pointer rests.
        const p = this.lastPointer;
        if (!full) this.clearHover();
        else if (p) this.updateHover(p.x, p.y, null, true);
    }

    /** The reset icon shows while a drag's change is on screen, and a state that stands for nothing goes. */
    sync(): void {
        const modified = this.host.slidersModified();
        const state = noteDragPeek(this.host.key);
        if (state && !settle(state, modified)) noteDragSet(this.host.key, null);
        const show = this.host.enabled() && showsReset(state, modified);
        if (show && !this.resetButton) this.buildReset();
        this.resetButton?.toggleClass('tikz-hidden', !show);
        // The align buttons make room for it (src/styles.css).
        this.host.stage.toggleClass('etz-has-reset', show);
    }

    /** The setting was switched off: hover and drags end (the chart itself is reset by its owner). */
    stop(): void {
        if (this.running) this.cancel();
        this.press = null;
        this.clearHover();
        this.sync();
    }

    destroy(): void {
        instances.delete(this);
        const run = this.running;
        if (run) {
            // The chart leaves the page mid-drag: the texts go back to the drag's start (nothing is drawn any more).
            try {
                const start = run.session.cancel();
                writeEdits(this.data(), start.edits);
            } catch {
                // The chart is gone; its lists with it.
            }
            releaseView(this.host.manager(), this.held);
            this.held = null;
            this.endRun(run);
        }
        this.press = null;
        if (this.hover && this.hover.timer !== null) window.clearTimeout(this.hover.timer);
        this.hover = null;
        for (const remove of this.removers.splice(0)) remove();
        this.layer?.destroy();
        this.hint?.destroy();
        this.resetButton?.remove();
        this.host.stage.removeClass('etz-has-reset');
        this.announcer?.remove();
        this.layer = null;
        this.hint = null;
        this.resetButton = null;
        this.announcer = null;
    }

    // ------------------------------------------------------------- pointer

    private onDown(e: PointerEvent): void {
        // Every click starts with a press on the chart: a block left from a release elsewhere ends here.
        if (!this.running && !this.press) this.blockClick = false;
        if (e.button !== 0 || e.pointerType === 'touch' || this.running || this.press) return;
        if (this.host.enabled() && this.host.gliding()) {
            // A press while the chart glides (a block changed, a reset): the glide ends at once, so the press finds the parts.
            this.host.dragStart();
            this.host.full();
        }
        if (!this.active()) return;
        const found = this.find(e.clientX, e.clientY, e.target);
        if (!found || found.target.lock) return;
        const known = this.plans.get(this.planKey(found.target, 'move'));
        if (known && 'lock' in known) return;
        // The press is the chart's now: no text selection, no cursor in Live Preview, no editor until it ends.
        e.preventDefault();
        e.stopPropagation();
        this.press = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            target: found.target,
            grab: found.grab,
            prepared: this.cachedPlan(found.target, found.grab, gestureFor(e.shiftKey)),
        };
        this.capture(e.pointerId);
    }

    private onMove(e: PointerEvent): void {
        if (e.pointerType !== 'touch') this.lastPointer = { x: e.clientX, y: e.clientY };
        const run = this.running;
        if (run && run.pointerId === e.pointerId) {
            e.stopPropagation();
            // A move without a button: the release never reached the chart.
            if (e.buttons === 0) this.finish();
            else this.move(run, e);
            return;
        }
        const press = this.press;
        if (press && press.pointerId === e.pointerId) {
            e.stopPropagation();
            if (e.buttons === 0) {
                this.press = null;
                this.release(e.pointerId);
                return;
            }
            if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) >= THRESHOLD_PX) this.start(press, e);
            return;
        }
        if (e.buttons === 0 && e.pointerType !== 'touch') this.updateHover(e.clientX, e.clientY, e.target, false);
        else this.clearHover();
    }

    private onUp(e: PointerEvent, cancelled: boolean): void {
        // The click of this release comes next (in this task): it is blocked, later ones are not.
        if (this.blockClick) window.setTimeout(() => (this.blockClick = false), 0);
        const run = this.running;
        if (run && run.pointerId === e.pointerId) {
            e.stopPropagation();
            if (cancelled) this.cancel();
            else this.finish();
            return;
        }
        const press = this.press;
        if (press && press.pointerId === e.pointerId) {
            // Released under the threshold: the click that follows opens the editor, as before.
            this.press = null;
            this.release(e.pointerId);
        }
    }

    // ---------------------------------------------------------------- drag

    /** The press passed the threshold: plan with this event's gesture, then run the session. */
    private start(press: Press, e: PointerEvent): void {
        this.press = null;
        // A press that moved is never a click, whatever happens next.
        this.blockClick = true;
        const ctx = this.context();
        if (!ctx) {
            this.release(press.pointerId);
            return;
        }
        const mods = readMods(e);
        const gesture = gestureFor(mods.shift);
        const plan = press.prepared && press.prepared.gesture === gesture ? press.prepared : this.prepare(press.target, press.grab, gesture, ctx, PRESS_REUSE_PX);
        if ('lock' in plan) {
            this.release(press.pointerId);
            return;
        }
        let session: EditSession;
        try {
            session = startSession(plan, mods, ctx);
        } catch (err) {
            console.error('Easy Graphs Charts and TikZ: a drag in the note could not start', err);
            this.release(press.pointerId);
            return;
        }
        this.clearHover();
        this.host.dragStart();
        const layout = this.layout;
        if (layout) this.held = holdView(this.host.manager(), layout.view);
        const at = this.toMath(press.startX, press.startY);
        const offset = at ? { x: press.grab.x - at.x, y: press.grab.y - at.y } : { x: 0, y: 0 };
        const p = this.toMath(e.clientX, e.clientY);
        const cursor = p ? { x: p.x + offset.x, y: p.y + offset.y } : press.grab;
        const doc = this.host.box.ownerDocument;
        const run: Running = {
            pointerId: press.pointerId,
            session,
            offset,
            mods,
            cursor,
            lastX: e.clientX,
            lastY: e.clientY,
            sliders: false,
            // Escape puts the chart back as it was before this drag; Shift and Alt change the gesture without a move.
            keys: (k: KeyboardEvent) => {
                if (k.key === 'Escape') {
                    k.preventDefault();
                    k.stopPropagation();
                    this.cancel();
                } else if (k.key === 'Shift' || k.key === 'Alt') {
                    const now = this.running;
                    if (now) this.update(now, now.cursor, readMods(k), now.lastX, now.lastY);
                }
            },
        };
        this.running = run;
        doc.addEventListener('keydown', run.keys, true);
        doc.addEventListener('keyup', run.keys, true);
        this.host.box.addClass('is-dragging-in-note');
        this.syncLayer();
        const points = !session.target.lines.length && session.target.points.length ? session.target.points : null;
        this.layer?.ghost(session.ghost, points);
        this.setCursor('is-dragging-object');
        this.update(run, cursor, mods, e.clientX, e.clientY);
    }

    private move(run: Running, e: PointerEvent): void {
        const p = this.toMath(e.clientX, e.clientY);
        if (!p) return;
        this.update(run, { x: p.x + run.offset.x, y: p.y + run.offset.y }, readMods(e), e.clientX, e.clientY);
    }

    /** One frame of the session: the texts into the chart's lists, sliders, the hint, the overlay, a draft frame. */
    private update(run: Running, cursor: Pt, mods: Mods, clientX: number, clientY: number): void {
        let frame;
        try {
            frame = run.session.update(cursor, mods);
        } catch (err) {
            // update() never throws by contract; keep the last frame if it does.
            console.error('Easy Graphs Charts and TikZ: a drag frame failed', err);
            return;
        }
        run.mods = mods;
        run.cursor = cursor;
        run.lastX = clientX;
        run.lastY = clientY;
        writeEdits(this.data(), frame.edits);
        for (const p of frame.params) {
            run.sliders = true;
            this.host.setParam(p.name, p.value);
        }
        if (frame.structural) this.host.newMath(false);
        this.ensureHint().follow(frame.chip, clientX, clientY);
        this.layer?.pivot(frame.pivot, frame.pivot ? cursor : null);
        this.layer?.snap(frame.snapped);
        this.setCursor(frame.restricted === 'vertical' ? 'is-over-object-ns' : frame.restricted === 'horizontal' ? 'is-over-object-ew' : 'is-dragging-object');
        this.host.frame();
    }

    /** Release: the committed texts, the state kept for the chart, a full drawing, the reset icon. */
    private finish(): void {
        const run = this.running;
        if (!run) return;
        let commit = null;
        try {
            commit = run.session.commit();
        } catch (err) {
            console.error('Easy Graphs Charts and TikZ: a drag in the note could not end', err);
        }
        this.endRun(run);
        const manager = this.host.manager();
        if (commit) {
            for (const p of writeCommit(this.data(), commit)) {
                run.sliders = true;
                this.host.setParam(p.name, p.value);
            }
        }
        releaseView(manager, this.held);
        this.held = null;
        this.host.newMath(true);
        const key = this.host.key;
        noteDragSet(key, afterDrag(noteDragGet(key), this.host.path, this.savedLists(), listsOf(manager), run.sliders, this.host.slidersModified()));
        this.host.full();
        this.sync();
        if (commit) this.announce(commit.announce);
        this.others();
        // The pointer still rests on the object: its halo comes back on the new picture.
        const p = this.lastPointer;
        if (p) this.updateHover(p.x, p.y, null, true);
    }

    /** Escape or a cancelled pointer: every text and slider as at the drag's start. */
    private cancel(): void {
        const run = this.running;
        if (!run) return;
        let start: ReturnType<EditSession['cancel']> | null = null;
        try {
            start = run.session.cancel();
        } catch (err) {
            console.error('Easy Graphs Charts and TikZ: a drag in the note could not be cancelled', err);
        }
        this.endRun(run);
        if (start) {
            writeEdits(this.data(), start.edits);
            for (const p of start.params) this.host.setParam(p.name, p.value);
        }
        releaseView(this.host.manager(), this.held);
        this.held = null;
        this.host.newMath(true);
        this.host.full();
        this.sync();
    }

    /** Leave the running state: keys, capture, overlay, hint, cursor. */
    private endRun(run: Running): void {
        if (this.running === run) this.running = null;
        const doc = this.host.box.ownerDocument;
        doc.removeEventListener('keydown', run.keys, true);
        doc.removeEventListener('keyup', run.keys, true);
        this.release(run.pointerId);
        this.host.box.removeClass('is-dragging-in-note');
        this.layer?.ghost(null, null);
        this.layer?.pivot(null, null);
        this.layer?.snap(null);
        this.hint?.hide();
        this.setCursor(null);
    }

    /** The other views of this chart (Reading view and Live Preview, a second pane) draw from what is kept now. */
    private others(): void {
        for (const other of instances) {
            if (other !== this && other.host.key === this.host.key && other.onPage() && !other.busy()) {
                other.host.reload();
                other.sync();
            }
        }
    }

    // ---------------------------------------------------------------- reset

    private buildReset(): void {
        const label = t('notes6.drag.reset');
        const button = this.host.stage.createEl('button', { cls: ['clickable-icon', 'etz-note-reset', 'tikz-hidden'], attr: { type: 'button', 'aria-label': label } });
        setIcon(button, 'rotate-ccw');
        // Its events stay here: Live Preview would move the cursor into the block, and the chart would open the editor.
        for (const type of ['pointerdown', 'mousedown', 'click', 'keydown']) button.addEventListener(type, (e) => e.stopPropagation());
        button.addEventListener('click', () => this.reset());
        this.resetButton = button;
    }

    /** The reset icon: back to the note's chart (drags and slider positions), gliding there. */
    reset(): void {
        if (this.running) this.cancel();
        const focused = !!this.resetButton && this.host.box.ownerDocument.activeElement === this.resetButton;
        noteDragSet(this.host.key, null);
        this.clearHover();
        this.host.reset();
        this.sync();
        // The icon is gone: keyboard users stay on the chart.
        if (focused) this.host.box.focus({ preventScroll: true });
        this.announce(t('notes6.drag.resetDone'));
        this.others();
    }

    // ---------------------------------------------------------------- hover

    /** Halo and cursor on the part under a resting pointer, as in the editor (no hint: the note stays calm). */
    private updateHover(clientX: number, clientY: number, el: EventTarget | null, force: boolean): void {
        if (!this.active()) {
            this.clearHover();
            return;
        }
        const element = el ?? this.host.box.ownerDocument.elementFromPoint(clientX, clientY);
        const probe = this.probe(clientX, clientY, element);
        if (!probe) {
            this.clearHover();
            return;
        }
        const cur = this.hover;
        if (cur && cur.hitKey === probe.hitKey && !force) {
            cur.grab = probe.grab;
            this.drawHover();
            return;
        }
        const target = this.resolve(probe);
        if (!target) {
            this.clearHover();
            return;
        }
        if (cur && cur.timer !== null) window.clearTimeout(cur.timer);
        const hover: Hover = { target, grab: probe.grab, hitKey: probe.hitKey, timer: null };
        this.hover = hover;
        this.syncLayer();
        this.drawHover();
        // After a rest: the plan says whether the part is locked after all, and which way it may move.
        hover.timer = window.setTimeout(() => {
            hover.timer = null;
            if (this.hover !== hover || this.running) return;
            const ctx = this.context();
            if (ctx) this.prepare(hover.target, hover.grab, 'move', ctx, HOVER_REPLAN_PX);
            this.drawHover();
        }, DWELL_MS);
    }

    private drawHover(): void {
        const h = this.hover;
        if (!h) return;
        const t0 = h.target;
        const plan = this.plans.get(this.planKey(t0, 'move'));
        if (t0.lock || (plan && 'lock' in plan)) {
            // Locked: no halo, the chart's own cursor (a click opens the editor).
            this.layer?.hover(null, null, null);
            this.setCursor(null);
            return;
        }
        const layer = this.ensureLayer();
        const pointLike = !t0.lines.length;
        layer.hover(pointLike ? null : t0.lines, pointLike ? (t0.points[0] ?? null) : null, h.grab);
        const restricted = plan && !('lock' in plan) ? plan.info.restricted : 'none';
        this.setCursor(restricted === 'vertical' ? 'is-over-object-ns' : restricted === 'horizontal' ? 'is-over-object-ew' : 'is-over-object');
    }

    private clearHover(): void {
        const h = this.hover;
        if (h && h.timer !== null) window.clearTimeout(h.timer);
        this.hover = null;
        this.layer?.hover(null, null, null);
        if (!this.running) this.setCursor(null);
    }

    // ------------------------------------------------------------- hit test

    private active(): boolean {
        return this.host.enabled() && this.host.draggable() && !this.host.gliding() && !!this.layout && !!this.drawn;
    }

    /** The engine's view of the chart (made on first use after each drawing, and again when the chart was resized). */
    private context(): DragContext | null {
        const layout = this.layout;
        const drawn = this.drawn;
        const svg = this.host.svg();
        if (!layout || !drawn || !svg || !svg.isConnected) return null;
        const box = svgBoxOf(svg, layout);
        if (!box) return null;
        if (this.ctx && Math.abs(box.s - this.ctxScale) <= RESCALE * this.ctxScale) return this.ctx;
        if (this.ctx) {
            // Resized without a new drawing: the distances on screen changed.
            this.ctx = null;
            this.plans.clear();
            this.lineLocks.clear();
            this.version++;
        }
        const view = layout.view;
        const sx = view.xmax - view.xmin;
        const sy = view.ymax - view.ymin;
        if (!(sx > 0) || !(sy > 0) || layout.plot.w <= 0 || layout.plot.h <= 0) return null;
        try {
            if (!this.hits) this.hits = buildHitIndex(drawn);
            const manager = this.host.manager();
            const math = this.host.math();
            const parameters = this.host.params();
            const ranges = (['xmin', 'xmax', 'ymin', 'ymax'] as const).map((k) => {
                const v = manager.getValue(k);
                return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
            });
            const data = this.data();
            const mac = Platform.isMacOS;
            this.ctx = {
                functions: data.functions,
                tools: data.tools,
                annotations: data.annotations,
                parameters,
                math,
                mathInput: { ...manager.mathContextInput(), parameters },
                hits: this.hits,
                map: { view: { ...view }, kx: (layout.plot.w * box.s) / sx, ky: (layout.plot.h * box.s) / sy },
                ticks: layout.ticks ?? { x: [], y: [] },
                polar: manager.getValue('coordinateSystem') === 'polar',
                axisSliders: axisSliders(ranges, math),
                keyNames: { mod: mac ? 'Cmd' : 'Ctrl', alt: mac ? 'Option' : 'Alt' },
            };
            this.ctxScale = box.s;
        } catch (err) {
            console.error('Easy Graphs Charts and TikZ: the chart cannot be dragged', err);
            this.ctx = null;
        }
        return this.ctx;
    }

    /** The chart's live lists (the drag writes texts into them) and the slider values shown. */
    private data(): ChartData {
        const manager = this.host.manager();
        const list = <T>(key: string): T[] => {
            const v = manager.getValue(key);
            return Array.isArray(v) ? (v as T[]) : [];
        };
        return { functions: list('functions'), tools: list('tools'), annotations: list('annotations'), parameters: this.host.params() };
    }

    private savedLists(): ChartLists {
        if (!this.saved) this.saved = this.host.savedLists();
        return this.saved;
    }

    /** Pointer position in math coordinates, through the chart's own layout. */
    private toMath(clientX: number, clientY: number): Pt | null {
        const svg = this.host.svg();
        const layout = this.layout;
        if (!svg || !layout || layout.plot.w <= 0 || layout.plot.h <= 0) return null;
        const box = svgBoxOf(svg, layout);
        if (!box) return null;
        const fx = ((clientX - box.ox) / box.s - layout.plot.x) / layout.plot.w;
        const fy = ((clientY - box.oy) / box.s - layout.plot.y) / layout.plot.h;
        const v = layout.view;
        return { x: v.xmin + fx * (v.xmax - v.xmin), y: v.ymax - fy * (v.ymax - v.ymin) };
    }

    /** What is under the pointer: a text label (by its element), else the hit index. */
    private probe(clientX: number, clientY: number, el: EventTarget | null): { hitKey: string; grab: Pt; hit: Hit | null; label: number | null } | null {
        const ctx = this.context();
        const at = this.toMath(clientX, clientY);
        if (!ctx || !at) return null;
        // Only this chart's labels (the pointer may rest over another chart's after a release elsewhere).
        const label = el && this.host.box.contains(el as Element) ? labelAt(el) : null;
        if (label !== null) return { hitKey: `label:${label}`, grab: at, hit: null, label };
        let hit: Hit | null = null;
        try {
            hit = ctx.hits.pick(at, TOLERANCE, ctx.map);
            if (hit) hit = this.preferUnlockedLine(hit, at, ctx);
        } catch (err) {
            console.error('Easy Graphs Charts and TikZ: the hit test failed', err);
        }
        if (!hit) return null;
        return { hitKey: hit.passed ? `${hit.shape.key}+${hit.passed.key}` : hit.shape.key, grab: hit.at, hit, label: null };
    }

    /** A locked line gives way to an unlocked one drawn within 1 px of it (as in the editor). */
    private preferUnlockedLine(hit: Hit, at: Pt, ctx: DragContext): Hit {
        if (hit.shape.point || !hit.shape.lines.length || !this.lineLocked(hit, ctx)) return hit;
        let best: Hit | null = null;
        for (const shape of ctx.hits.all()) {
            if (shape.key === hit.shape.key || shape.point || shape.locked || !shape.lines.length) continue;
            const near = nearestPoint(shape, at, ctx.map);
            const d = pxBetween(near.at, at, ctx.map);
            if (d > TOLERANCE.line || d > hit.distPx + 1 || (best && d >= best.distPx)) continue;
            const alt: Hit = { shape, at: near.at, run: near.run, distPx: d, passed: hit.passed };
            if (!this.lineLocked(alt, ctx)) best = alt;
        }
        return best ?? hit;
    }

    private lineLocked(hit: Hit, ctx: DragContext): boolean {
        const key = `${this.version}|${hit.shape.key}`;
        const known = this.lineLocks.get(key);
        if (known !== undefined) return known;
        let locked = true;
        try {
            const target = resolveTarget(hit, ctx);
            locked = !!target.lock || 'lock' in this.prepare(target, hit.at, 'move', ctx, HOVER_REPLAN_PX);
        } catch {
            locked = true;
        }
        this.lineLocks.set(key, locked);
        return locked;
    }

    private resolve(probe: { grab: Pt; hit: Hit | null; label: number | null }): DragTarget | null {
        const ctx = this.context();
        if (!ctx) return null;
        try {
            if (probe.label !== null) return resolveTarget({ label: probe.label, at: probe.grab }, ctx);
            return probe.hit ? resolveTarget(probe.hit, ctx) : null;
        } catch {
            return null;
        }
    }

    private find(clientX: number, clientY: number, el: EventTarget | null): Found | null {
        const probe = this.probe(clientX, clientY, el);
        if (!probe) return null;
        const target = this.resolve(probe);
        return target ? { target, grab: probe.grab, hitKey: probe.hitKey } : null;
    }

    private planKey(target: DragTarget, gesture: Gesture): string {
        return `${target.key}|${gesture}|${this.version}`;
    }

    /** A plan for a target (kept per target, gesture and drawing; reused near its grab point). */
    private prepare(target: DragTarget, grab: Pt, gesture: Gesture, ctx: DragContext, reusePx: number): PreparedDrag | { lock: Lock } {
        if (target.lock) return { lock: target.lock };
        const key = this.planKey(target, gesture);
        const cached = this.plans.get(key);
        if (cached && ('lock' in cached || preparedServes(cached, grab, ctx.map, reusePx))) return cached;
        let plan: PreparedDrag | { lock: Lock };
        try {
            plan = prepareDrag(target, grab, gesture, ctx);
        } catch {
            plan = { lock: lockFor({ kind: 'cannotDragHere', subject: target.subject }) };
        }
        this.plans.set(key, plan);
        return plan;
    }

    private cachedPlan(target: DragTarget, grab: Pt, gesture: Gesture): PreparedDrag | null {
        const ctx = this.context();
        const cached = this.plans.get(this.planKey(target, gesture));
        if (!ctx || !cached || 'lock' in cached) return null;
        return preparedServes(cached, grab, ctx.map, PRESS_REUSE_PX) ? cached : null;
    }

    // --------------------------------------------------------------- the DOM

    /** The overlay over the chart (halo, ghost, pivot, snap ring), made on first use. */
    private ensureLayer(): DragLayerHandle {
        if (!this.layer) {
            this.layer = createDragLayer(this.host.box);
            this.syncLayer();
        }
        return this.layer;
    }

    private ensureHint(): DragHintHandle {
        if (!this.hint) this.hint = createDragHint(this.host.stage);
        return this.hint;
    }

    /** Lay the overlay over the drawing again (after a drawing, a resize, a scroll). */
    private syncLayer(): void {
        const svg = this.host.svg();
        const layout = this.layout;
        const layer = this.layer ?? (this.running || this.hover ? this.ensureLayer() : null);
        if (!layer || !svg || !layout) return;
        layer.sync(layout, this.host.box, svg);
    }

    private setCursor(cursor: Cursor | null): void {
        for (const c of CURSORS) this.host.box.toggleClass(c, c === cursor);
    }

    private capture(pointerId: number): void {
        try {
            this.host.box.setPointerCapture(pointerId);
        } catch {
            // Without capture the drag still works while the pointer stays over the chart.
        }
    }

    private release(pointerId: number): void {
        const box = this.host.box;
        if (box.hasPointerCapture(pointerId)) box.releasePointerCapture(pointerId);
    }

    /** Said to screen readers: what a drag changed, or that the chart is the note's again. */
    private announce(text: string): void {
        if (!text) return;
        if (!this.announcer) this.announcer = this.host.stage.createSpan({ cls: 'etz-sr-only', attr: { 'aria-live': 'polite' } });
        this.announcer.setText(text);
    }

    private listen(el: HTMLElement, type: string, fn: (e: Event) => void, capture = false): void {
        el.addEventListener(type, fn, capture);
        this.removers.push(() => el.removeEventListener(type, fn, capture));
    }
}

/** Shift and Alt, read from every event. */
function readMods(e: { shiftKey: boolean; altKey: boolean }): Mods {
    return { shift: e.shiftKey, alt: e.altKey };
}

/** Shift held: the pivot gesture (turn, stretch, resize), as in the editor. */
function gestureFor(shift: boolean): Gesture {
    return shift ? 'pivot' : 'move';
}

/** Index of the text label under `el` (its data-annotation-idx), or null. */
function labelAt(el: EventTarget | null): number | null {
    const element = el as Element | null;
    if (!element || typeof element.closest !== 'function') return null;
    const hit = element.closest('[data-annotation-idx]');
    if (!hit) return null;
    const index = parseInt(hit.getAttribute('data-annotation-idx') ?? '', 10);
    return Number.isFinite(index) && index >= 0 ? index : null;
}
