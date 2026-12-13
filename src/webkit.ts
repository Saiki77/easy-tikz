/*
 * 6.3.7: WebKit (Obsidian on iPhone and iPad) draws HTML inside an SVG
 * <foreignObject> at the wrong place and in the wrong size when that HTML
 * has a paint layer of its own: the layer does not take the scale of the
 * chart's viewBox. Layers come from clip-path, position, transform and
 * opacity, and from a canvas on the GPU. So what the plugin puts inside a
 * chart's SVG has none: the labels (src/mathlabel.ts), the pictures of a
 * coloured plane (src/iterate/paint.ts) and what moves (src/motion6/live.ts,
 * motion6.css).
 */

let webkit: boolean | undefined;

/** Is this WebKit? Only WebKit still reads this prefix (Obsidian's own style sheet tells it apart the same way). */
function isWebKit(): boolean {
    return (webkit ??= CSS.supports('-webkit-backdrop-filter', 'none'));
}

/**
 * The 2D context of a canvas that stands inside a chart's SVG. On WebKit it
 * is drawn by the CPU (what willReadFrequently asks for there), which gives
 * the canvas no layer; elsewhere the browser decides. The first call on a
 * canvas settles it, so it must come from here.
 */
export function svgCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
    return canvas.getContext('2d', isWebKit() ? { willReadFrequently: true } : undefined);
}

/**
 * Take the paint layers off a formula MathJax made for a chart label.
 * MathJax 4 clips every glyph to its box, which a chart does not need. Its
 * stretched lines and brackets (the bar over AB, a tall parenthesis) are
 * longer than their box and cut to it: overflow: clip does the same cut
 * without a layer.
 */
export function withoutLayers(formula: HTMLElement): void {
    for (const el of Array.from(formula.querySelectorAll<HTMLElement>('*'))) {
        const name = el.localName;
        el.setCssStyles({ clipPath: 'none' });
        if (name === 'mjx-ext') el.setCssStyles(el.parentElement?.localName === 'mjx-stretchy-v' ? { overflowY: 'clip' } : { overflowX: 'clip' });
        else if (name === 'mjx-mtable') el.setCssStyles({ position: 'static' });
    }
}
