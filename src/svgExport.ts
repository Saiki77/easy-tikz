/*
 * A rendered chart as a standalone picture: the clone of its <svg> with
 * everything that only works inside Obsidian's page replaced, and the PNG
 * made from it. Used by the editor's Copy SVG / Copy PNG and by the local AI
 * server's render_chart tool, so an AI app sees what the user sees.
 */
import { stripLatex } from './util';
import { t } from './i18n';
import { pixelImage } from './iterate/paint'; // 6.0 E
import { lightColor } from './motion6/liveprims'; // 6.0 F4
import { mixHex, resolveCssColor } from './colors';

/**
 * A copy of `svg` that renders on its own: MathJax labels (foreignObject)
 * become plain text, the theme background goes, and CSS variables are
 * replaced by the values they have in `doc`. With `white`, the picture gets
 * a white background and the light theme's colours, also in a dark theme
 * (the setting "Copied images"), so it reads on paper. 6.3.2: with `math`
 * (for a PNG), the MathJax labels stay, with MathJax's stylesheet in the
 * picture (see mathCss and svgToPng), so they keep the TeX font of the note.
 */
export function exportableSvg(svg: SVGElement, doc: Document, opts: { white?: boolean; math?: boolean } = {}): SVGElement {
    const clone = svg.cloneNode(true) as SVGElement;
    clone.removeAttribute('class');
    clone.removeAttribute('style');
    // 6.3.2 (issue 13): MathJax's own rules and fonts, or '' when this document has none (the labels become text).
    const math = opts.math && svg.querySelector('foreignObject[data-export-text]') ? mathCss(svg, doc) : '';

    // 6.0 E: a picture layer (a canvas the page painted) becomes an <image> with its PNG, painted again on the CPU.
    const layers = Array.from(svg.querySelectorAll('foreignObject.etz-pixels'));
    clone.querySelectorAll('foreignObject.etz-pixels').forEach((fo, i) => {
        const img = layers[i] ? pixelImage(layers[i]) : null;
        if (img) fo.replaceWith(img);
        else fo.remove();
    });

    // 6.0 F4: the live canvas (what moves on the clock) goes; the still frame it hid shows instead.
    clone.querySelectorAll('foreignObject.etz-motion-layer').forEach((fo) => fo.remove());
    clone.querySelectorAll('.etz-still').forEach((el) => {
        el.removeAttribute('display');
        el.removeAttribute('class');
    });

    // MathJax labels live in <foreignObject> nodes whose rendering
    // depends on MathJax's document-level stylesheet: serialized
    // standalone they'd show unstyled markup, and programs that open SVG
    // files do not draw HTML. Swap each for the plain-text
    // stripLatex() approximation carried in its data attributes.
    // 6.3.2: a PNG keeps them, styled by MathJax's rules in the picture.
    if (math) {
        const style = createSvg('style');
        style.setAttribute('data-etz-math', '');
        style.textContent = math;
        clone.insertBefore(style, clone.firstChild);
    } else clone.querySelectorAll('foreignObject[data-export-text]').forEach((fo) => {
        const t = createSvg('text');
        t.setAttribute('x', fo.getAttribute('data-export-x') || '0');
        t.setAttribute('y', fo.getAttribute('data-export-y') || '0');
        t.setAttribute('text-anchor', fo.getAttribute('data-export-anchor') || 'start');
        t.setAttribute('fill', fo.getAttribute('data-export-fill') || 'var(--text-normal)');
        t.setAttribute('font-size', fo.getAttribute('data-export-font-size') || '11');
        t.setAttribute('font-family', 'var(--font-text)');
        const weight = fo.getAttribute('font-weight');
        if (weight) t.setAttribute('font-weight', weight);
        // 6.2.1: a math label on a fill keeps its halo, as a stroke in the colour under it.
        const halo = fo.getAttribute('data-export-halo');
        if (halo) {
            t.setAttribute('stroke', halo);
            t.setAttribute('stroke-width', fo.getAttribute('data-export-halo-width') || '2');
            t.setAttribute('stroke-linejoin', 'round');
            t.setAttribute('paint-order', 'stroke');
        }
        // 6.2.1: a label of words and math carries its plain text as the fallback writes it.
        t.textContent = fo.getAttribute('data-export-plain') ?? stripLatex(fo.getAttribute('data-export-text') || '');
        fo.replaceWith(t);
    });

    // The background rect is the first child, fill="var(--background-primary)".
    const background = clone.querySelector(':scope > rect');
    if (background && (background.getAttribute('fill') ?? '').includes('--background-primary')) background.remove();

    const nodes: Element[] = [clone, ...Array.from(clone.querySelectorAll('*'))];
    const VAR = /var\((--[^,)]+)(?:,\s*([^)]+))?\)/g;
    const names = new Set<string>();
    for (const el of nodes) {
        for (const attrName of ['fill', 'stroke', 'font-family', 'stop-color', 'style']) {
            const v = el.getAttribute(attrName);
            if (v) for (const m of v.matchAll(VAR)) names.add(m[1]);
        }
    }
    // The values of the variables, read once. White in a dark theme: read them with the body in the light
    // theme for this one synchronous moment (the theme derives its colours on the body, so no child element
    // could carry them), then back; nothing is painted in between.
    const values = new Map<string, string>();
    const body = doc.body;
    const swap = !!opts.white && body.classList.contains('theme-dark');
    if (swap) body.classList.replace('theme-dark', 'theme-light');
    try {
        const computed = getComputedStyle(body);
        for (const name of names) values.set(name, computed.getPropertyValue(name).trim());
    } finally {
        if (swap) body.classList.replace('theme-light', 'theme-dark');
    }
    const resolveVars = (value: string): string =>
        value.replace(VAR, (_match: string, name: string, fallback: string | undefined) => values.get(name) || (fallback ? fallback.trim() : ''));
    for (const el of nodes) {
        el.removeAttribute('data-etz-item');
        for (const attrName of ['fill', 'stroke', 'font-family', 'stop-color']) {
            const v = el.getAttribute(attrName);
            if (v && v.includes('var(')) el.setAttribute(attrName, flattenColorMix(resolveVars(v)));
            else if (v && opts.white && v.startsWith('#')) el.setAttribute(attrName, lightColor(v)); // 6.0 F4: time ramps in light colours
        }
        const styleAttr = el.getAttribute('style');
        if (styleAttr && styleAttr.includes('var(')) el.setAttribute('style', flattenColorMix(resolveVars(styleAttr)));
    }

    if (opts.white) {
        const box = (clone.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
        const rect = createSvg('rect');
        if (box.length === 4 && box.every(Number.isFinite)) {
            rect.setAttribute('x', String(box[0]));
            rect.setAttribute('y', String(box[1]));
            rect.setAttribute('width', String(box[2]));
            rect.setAttribute('height', String(box[3]));
        } else {
            rect.setAttribute('width', '100%');
            rect.setAttribute('height', '100%');
        }
        rect.setAttribute('fill', '#ffffff');
        clone.insertBefore(rect, clone.firstChild);
    }

    // Proper xmlns so it renders standalone outside the page.
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    return clone;
}

/**
 * 6.2.1: every `color-mix(in srgb, A p%, B)` in `value` (also nested, as
 * the halo of a text on fills writes it) as one `#rrggbb`, for programs
 * that do not know color-mix. The inner mix is always the last one that
 * opens. Leaves a mix it cannot read as it is.
 */
export function flattenColorMix(value: string): string {
    let out = value;
    for (let guard = 0; guard < 32; guard++) {
        const start = out.lastIndexOf('color-mix(');
        if (start < 0) break;
        const open = start + 'color-mix('.length;
        let depth = 1;
        let end = open;
        const cuts: number[] = [];
        for (; end < out.length && depth > 0; end++) {
            const ch = out[end];
            if (ch === '(') depth++;
            else if (ch === ')') depth--;
            else if (ch === ',' && depth === 1) cuts.push(end);
        }
        if (depth !== 0 || cuts.length !== 2) break;
        const first = out.slice(cuts[0] + 1, cuts[1]).trim();
        const second = out.slice(cuts[1] + 1, end - 1).trim();
        const pct = /^(.*\S)\s+([\d.]+)%$/.exec(first);
        if (!pct) break;
        const a = resolveCssColor(pct[1]);
        const b = resolveCssColor(second.replace(/\s+[\d.]+%$/, ''));
        const hex = mixHex(b, a, Number(pct[2]) / 100);
        if (!hex.startsWith('#')) break;
        out = out.slice(0, start) + hex + out.slice(end);
    }
    return out;
}

/**
 * The same chart gives the same text: the ids the renderer numbers per
 * drawing (clip paths: etz-21-clip) are renumbered from 1 in the order they
 * appear, with every reference to them (url(#...), href="#..."). The SVG
 * files of 5.0 compare texts to write only charts that changed.
 */
export function stableSvgIds(svg: string): string {
    const ids: string[] = [];
    for (const m of svg.matchAll(/\bid="([^"]+)"/g)) if (!ids.includes(m[1])) ids.push(m[1]);
    if (!ids.length) return svg;
    const map = new Map(ids.map((id, i) => [id, `etz-${i + 1}`]));
    return svg.replace(/\bid="([^"]+)"|#([A-Za-z][\w.:-]*)/g, (all: string, id: string | undefined, ref: string | undefined) => {
        if (id !== undefined) return map.has(id) ? `id="${map.get(id)}"` : all;
        return ref !== undefined && map.has(ref) ? `#${map.get(ref)}` : all;
    });
}

/** A family name as CSS writes it, without its quotes. */
function unquote(name: string): string {
    return name.trim().replace(/^(["'])(.*)\1$/, '$2');
}

/**
 * 6.3.2 (issue 13): the rules of MathJax's stylesheets (their elements have
 * ids that start with MJX-), in order, for a picture that keeps MathJax's
 * labels. Of the @font-face rules only those of `used` families stay (all
 * of them when `used` names none, as for a chart drawn off the page).
 */
export function pickMathRules(sheets: { id: string; rules: string[] }[], used: Set<string>): string {
    const all = sheets.filter((s) => s.id.startsWith('MJX-')).flatMap((s) => s.rules);
    const family = (rule: string): string | null => {
        if (!rule.startsWith('@font-face')) return null;
        const m = /font-family:\s*([^;}]+)/.exec(rule);
        return m ? unquote(m[1]) : '';
    };
    const known = all.some((rule) => {
        const f = family(rule);
        return f !== null && used.has(f);
    });
    return all
        .filter((rule) => {
            const f = family(rule);
            return f === null || !known || used.has(f);
        })
        .join('\n');
}

/** MathJax's rules in `doc` for the labels of `svg` (pickMathRules), or '' when the document has none. */
function mathCss(svg: SVGElement, doc: Document): string {
    const used = new Set<string>();
    const win = doc.defaultView;
    if (win) {
        for (const el of Array.from(svg.querySelectorAll('foreignObject[data-export-text] *'))) {
            for (const name of win.getComputedStyle(el).fontFamily.split(',')) used.add(unquote(name));
        }
    }
    const sheets: { id: string; rules: string[] }[] = [];
    for (const sheet of Array.from(doc.styleSheets)) {
        const owner = sheet.ownerNode;
        const id = owner && 'id' in owner && typeof owner.id === 'string' ? owner.id : '';
        if (!id.startsWith('MJX-')) continue;
        try {
            sheets.push({ id, rules: Array.from(sheet.cssRules, (rule) => rule.cssText) });
        } catch {
            // A sheet whose rules cannot be read is left out.
        }
    }
    return pickMathRules(sheets, used);
}

/**
 * The font files a stylesheet names (`url(...)`) that come from the app
 * itself: same scheme and host as `base`. Data URLs and other hosts are
 * left out, so a copy never loads anything from the internet.
 */
export function appFontUrls(css: string, base: string): string[] {
    const own = new URL(base);
    const urls = new Set<string>();
    for (const m of css.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)) {
        const raw = m[2];
        if (raw.startsWith('data:')) continue;
        try {
            const u = new URL(raw, base);
            if (u.protocol === own.protocol && u.host === own.host) urls.add(raw);
        } catch {
            // Not a URL: left as it is.
        }
    }
    return Array.from(urls);
}

/** Font files as data URLs, by URL: read once per session. */
const fontData = new Map<string, Promise<string>>();

/** The file at `url` (one of the app's own font files) as a data URL. */
function readAsDataUrl(url: string): Promise<string> {
    let data = fontData.get(url);
    if (!data) {
        // Not a network request: a font file of the app itself (app://obsidian.md/lib/mathjax/..., see
        // appFontUrls), which only the page can read; requestUrl takes http and https only.
        data = new Promise<Blob>((resolve, reject) => {
            const request = new XMLHttpRequest();
            request.open('GET', url);
            request.responseType = 'blob';
            request.onload = () => {
                const body: unknown = request.response;
                if ((request.status === 200 || request.status === 0) && body instanceof Blob && body.size > 0) resolve(body);
                else reject(new Error(`${request.status} ${url}`));
            };
            request.onerror = () => reject(new Error(url));
            request.send();
        }).then(
            (blob) =>
                new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error(url)));
                    reader.onerror = () => reject(new Error(url));
                    reader.readAsDataURL(blob);
                })
        );
        data.catch(() => fontData.delete(url));
        fontData.set(url, data);
    }
    return data;
}

/**
 * 6.3.2: a picture is drawn as an image, which loads nothing: the fonts of
 * MathJax's stylesheet in it (exportableSvg with `math`) go in as data URLs.
 * Throws when a font cannot be read.
 */
async function embedMathFonts(svg: SVGElement): Promise<void> {
    const style = svg.querySelector('style[data-etz-math]');
    if (!style) return;
    let css = style.textContent ?? '';
    const base = svg.ownerDocument.baseURI;
    for (const url of appFontUrls(css, base)) {
        const data = await readAsDataUrl(new URL(url, base).href);
        css = css.split(url).join(data);
    }
    style.textContent = css;
}

/** The error messages of a PNG, in the language of the moment it is asked for. */
function pngMessages(): { raster: string; canvas: string; png: string } {
    return { raster: t('problems.render.rasterFailed'), canvas: t('problems.render.noCanvas'), png: t('problems.render.pngFailed') };
}

/**
 * The PNG of an exportable SVG (see exportableSvg) at `scale` times its
 * size. `background` paints the canvas first (a theme colour); without it
 * the PNG is transparent, as Copy PNG has always been. Its error messages
 * are in the language of the call (the AI server calls it inside
 * inEnglish). 6.3.2 (issue 13): made by exportableSvg with `math`, the
 * picture's `$...$` labels have MathJax's TeX font as in the note; when
 * those cannot be drawn (a font that cannot be read, a picture the browser
 * does not draw), the PNG is that of `plain()`, the labels as plain text,
 * as before.
 */
export async function chartPng(picture: SVGElement, plain: () => SVGElement | null, scale = 2, background?: string): Promise<Blob> {
    // Written before the first await, while the caller's language holds.
    const failed = pngMessages();
    if (!picture.querySelector('style[data-etz-math]')) return rasterize(picture, scale, background, failed);
    try {
        return await rasterize(picture, scale, background, failed);
    } catch (e) {
        const fallback = plain();
        if (!fallback) throw e;
        return rasterize(fallback, scale, background, failed);
    }
}

async function rasterize(svg: SVGElement, scale: number, background: string | undefined, failed: { raster: string; canvas: string; png: string }): Promise<Blob> {
    await embedMathFonts(svg);
    const svgString = new XMLSerializer().serializeToString(svg);
    // 6.3.2: a picture with HTML in it (MathJax's labels) taints the canvas when it comes from a blob URL, and
    // a tainted canvas gives no PNG; from a data URL it does not. Pictures without it keep the blob URL.
    const html = !!svg.querySelector('foreignObject');
    const blobUrl = html ? null : URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }));
    const url = blobUrl ?? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
    const width = parseFloat(svg.getAttribute('width') || '760');
    const height = parseFloat(svg.getAttribute('height') || '532');
    try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error(failed.raster));
            img.src = url;
        });
        const canvas = createEl('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error(failed.canvas);
        if (background) {
            ctx.fillStyle = background;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!png) throw new Error(failed.png);
        return png;
    } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
}
