// Pictures bundled into main.js as data: URLs (esbuild loaders '.jpg' and '.webp': 'dataurl'): the film's poster and the pictures of What's new.
declare module '*.jpg' {
    const url: string;
    export default url;
}

declare module '*.webp' {
    const url: string;
    export default url;
}
