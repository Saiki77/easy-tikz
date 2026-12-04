/*
 * Rows under a chart in a note (6.3): Markdown the block keeps after its
 * `text below:` lines (src/text/rows.ts), drawn under the chart at its
 * width, in its column. The + under the last row adds an empty row and opens
 * it for writing; a click opens a row as its Markdown; Escape or leaving the
 * field saves it with one write. Dragging across rows (or on a row's grip)
 * selects them and Delete removes them with one write; a click elsewhere
 * clears the selection. Events stay here, so Live Preview never moves its
 * cursor.
 */
import { App, Component, MarkdownRenderer } from 'obsidian';
import { t } from '../i18n';
import { safeRow } from '../text/rows';

export interface RowsHost {
    app: App;
    sourcePath: string;
    /** Owns what the rows' Markdown renders (links, embeds); unloaded with the chart. */
    component: Component;
    /** The rows as the block holds them. */
    rows(): string[];
    /** Write the rows into the block (one write). */
    save(rows: string[]): void;
    /** Rows can be added, written and deleted (not in the chart under a block being edited). */
    editable: boolean;
    /** The + that adds a row shows: it is part of the column feature (the setting Charts as columns). */
    addable(): boolean;
}

/** Events that would reach Live Preview and move its cursor or type into the note. */
const KEEP = ['pointerdown', 'mousedown', 'click', 'dblclick', 'keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'paste', 'cut', 'copy', 'compositionstart', 'compositionend', 'dragstart', 'drop', 'touchstart'];

export class ChartRows {
    readonly el: HTMLElement;
    private readonly list: HTMLElement;
    private readonly add: HTMLButtonElement | null = null;
    private rows: string[];
    private editing = -1;
    private selected = new Set<number>();
    private sel: { from: number; moved: boolean; x: number; y: number; id: number } | null = null;

    constructor(
        parent: HTMLElement,
        private readonly host: RowsHost
    ) {
        this.rows = host.rows().slice();
        this.el = parent.createDiv({ cls: 'etz-rows' });
        this.list = this.el.createDiv({ cls: 'etz-rows-list', attr: { tabindex: '-1' } });
        for (const type of KEEP) this.el.addEventListener(type, (e) => e.stopPropagation());
        if (host.editable) {
            const add = this.el.createEl('button', { cls: 'etz-rows-add', text: '+', attr: { type: 'button', 'aria-label': t('plugin.rows.add'), 'data-tooltip-position': 'bottom' } });
            add.addEventListener('click', () => this.addRow());
            this.add = add;
            this.list.addEventListener('pointerdown', (e) => this.down(e));
            this.list.addEventListener('pointermove', (e) => this.move(e));
            this.list.addEventListener('pointerup', (e) => this.up(e));
            this.list.addEventListener('pointercancel', () => {
                this.sel = null;
                this.list.removeClass('is-selecting');
            });
            this.list.addEventListener('keydown', (e) => this.key(e));
            parent.ownerDocument.addEventListener('pointerdown', this.outside, true);
        }
        this.sync();
        this.draw();
    }

    /** The setting Charts as columns changed: the + shows or goes (rows already written stay, they are the note's text). */
    sync() {
        this.add?.toggleClass('tikz-hidden', !this.host.addable());
    }

    /** The chart left the page. */
    destroy() {
        this.el.ownerDocument.removeEventListener('pointerdown', this.outside, true);
    }

    private draw() {
        this.list.empty();
        this.el.toggleClass('is-empty', this.rows.length === 0);
        this.rows.forEach((row, i) => {
            const cell = this.list.createDiv({ cls: 'etz-row', attr: { 'data-etz-row': String(i) } });
            cell.toggleClass('is-selected', this.selected.has(i));
            if (this.host.editable) cell.createSpan({ cls: 'etz-row-grip', text: '⋮⋮', attr: { 'aria-hidden': 'true' } });
            if (i === this.editing) {
                const field = cell.createEl('textarea', { cls: 'etz-row-field', attr: { rows: '3', spellcheck: 'true' } });
                field.setAttr('aria-label', t('plugin.rows.field'));
                field.value = row;
                field.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        field.blur();
                    }
                });
                field.addEventListener('blur', () => this.finish(i, field.value));
                return;
            }
            const body = cell.createDiv({ cls: 'etz-row-body markdown-rendered' });
            if (!row.trim()) {
                body.addClass('is-placeholder');
                body.setText(this.host.editable ? t('plugin.rows.placeholder') : '');
                return;
            }
            void MarkdownRenderer.render(this.host.app, row, body, this.host.sourcePath, this.host.component);
        });
    }

    /** Open row `i` for writing, the caret at its end. */
    private edit(i: number) {
        this.editing = i;
        this.selected.clear();
        this.draw();
        const field = this.list.querySelector('textarea');
        if (field instanceof HTMLTextAreaElement) {
            field.focus({ preventScroll: true });
            field.setSelectionRange(field.value.length, field.value.length);
        }
    }

    /** Escape or leaving the field: the row is saved (one write) when it changed. */
    private finish(i: number, text: string) {
        if (this.editing !== i) return;
        this.editing = -1;
        const value = safeRow(text.replace(/\s+$/, ''));
        const changed = value !== this.rows[i];
        this.rows[i] = value;
        this.draw();
        if (changed) this.host.save(this.rows.slice());
    }

    private addRow() {
        this.rows.push('');
        this.edit(this.rows.length - 1);
    }

    private rowAt(target: EventTarget | null): number {
        const cell = target instanceof Element ? target.closest('.etz-row') : null;
        return cell && this.list.contains(cell) ? Number(cell.getAttribute('data-etz-row')) : -1;
    }

    private down(e: PointerEvent) {
        if (e.button !== 0 || (e.target instanceof Element && e.target.closest('textarea, a'))) return;
        const i = this.rowAt(e.target);
        if (i < 0) return;
        const grip = e.target instanceof Element && !!e.target.closest('.etz-row-grip');
        this.sel = { from: i, moved: grip, x: e.clientX, y: e.clientY, id: e.pointerId };
        if (grip) {
            e.preventDefault();
            this.select(i, i);
        }
    }

    private move(e: PointerEvent) {
        const s = this.sel;
        if (!s || s.id !== e.pointerId) return;
        if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) <= 6) return;
        if (!s.moved) {
            s.moved = true;
            this.list.setPointerCapture(e.pointerId);
        }
        // A drag across rows selects rows, not their text.
        if (!this.list.hasClass('is-selecting')) {
            this.list.addClass('is-selecting');
            this.list.ownerDocument.getSelection()?.removeAllRanges();
        }
        e.preventDefault();
        const over = this.list.ownerDocument.elementFromPoint(e.clientX, e.clientY);
        const to = this.rowAt(over);
        this.select(s.from, to < 0 ? s.from : to);
    }

    private up(e: PointerEvent) {
        const s = this.sel;
        if (!s || s.id !== e.pointerId) return;
        this.sel = null;
        this.list.removeClass('is-selecting');
        if (this.list.hasPointerCapture(e.pointerId)) this.list.releasePointerCapture(e.pointerId);
        if (s.moved) {
            this.list.focus({ preventScroll: true });
            return;
        }
        if (this.editing >= 0) return;
        this.edit(s.from);
    }

    private select(a: number, b: number) {
        const [from, to] = a <= b ? [a, b] : [b, a];
        this.selected = new Set(Array.from({ length: to - from + 1 }, (_, k) => from + k));
        for (const cell of Array.from(this.list.children)) cell.toggleClass('is-selected', this.selected.has(Number(cell.getAttribute('data-etz-row'))));
    }

    private key(e: KeyboardEvent) {
        if (!this.selected.size || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
        if (e.target instanceof HTMLTextAreaElement) return;
        e.preventDefault();
        this.rows = this.rows.filter((_, i) => !this.selected.has(i));
        this.selected.clear();
        this.draw();
        this.host.save(this.rows.slice());
    }

    /** A press outside the rows clears their selection. */
    private readonly outside = (e: PointerEvent) => {
        if (!this.selected.size || (e.target instanceof Node && this.el.contains(e.target))) return;
        this.selected.clear();
        for (const cell of Array.from(this.list.children)) cell.removeClass('is-selected');
    };
}
