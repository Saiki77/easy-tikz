/*
 * 6.3.7 (issues 14 and 15): WebKit draws HTML inside a chart's SVG at the
 * wrong place when it has a paint layer of its own. The formulas of labels
 * lose the styles that make one, and a canvas is drawn by the CPU there.
 */
import { test, assert } from './_lib';
import { svgCanvasContext, withoutLayers } from '../src/webkit';

/** A stand-in for an element of a formula: its name, its styles and its children in document order. */
class El {
    readonly style: Record<string, string> = {};
    parentElement: El | null = null;
    private readonly children: El[];
    constructor(
        readonly localName: string,
        ...children: El[]
    ) {
        this.children = children;
        for (const c of children) c.parentElement = this;
    }
    setCssStyles(styles: Record<string, string>): void {
        Object.assign(this.style, styles);
    }
    querySelectorAll(): El[] {
        return this.children.flatMap((c) => [c, ...c.querySelectorAll()]);
    }
}

test('withoutLayers: no glyph of a formula is clipped, the formula itself stays as it is', () => {
    const glyph = new El('mjx-c');
    const formula = new El('mjx-container', new El('mjx-math', new El('mjx-mi', glyph)));
    withoutLayers(formula as unknown as HTMLElement);
    assert.deepEqual(glyph.style, { clipPath: 'none' });
    assert.deepEqual(formula.style, {});
});

test('withoutLayers: the bar of a stretched line and of a tall bracket is cut to its length by overflow, a matrix is not positioned', () => {
    const bar = new El('mjx-ext');
    const bracket = new El('mjx-ext');
    const matrix = new El('mjx-mtable');
    withoutLayers(new El('mjx-container', new El('mjx-stretchy-h', bar), new El('mjx-stretchy-v', bracket), matrix) as unknown as HTMLElement);
    assert.deepEqual(bar.style, { clipPath: 'none', overflowX: 'clip' });
    assert.deepEqual(bracket.style, { clipPath: 'none', overflowY: 'clip' });
    assert.deepEqual(matrix.style, { clipPath: 'none', position: 'static' });
});

test('svgCanvasContext: the CPU draws a canvas inside a chart in WebKit', () => {
    const asked: unknown[] = [];
    const canvas = { getContext: (...args: unknown[]) => (asked.push(args), null) } as unknown as HTMLCanvasElement;
    const g = globalThis as { CSS?: unknown };
    const before = g.CSS;
    g.CSS = { supports: (name: string) => name === '-webkit-backdrop-filter' };
    try {
        svgCanvasContext(canvas);
    } finally {
        g.CSS = before;
    }
    assert.deepEqual(asked, [['2d', { willReadFrequently: true }]]);
});
