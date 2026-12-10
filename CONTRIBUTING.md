# Contributing to Easy Graphs Charts and TikZ

Thank you for your help. This page says how to report a problem, how to set up the code and what a change needs.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

- **Report a bug.** Open an [issue with the bug form](https://github.com/Saiki77/easy-tikz/issues/new?template=bug_report.yml). Paste the chart's code block: with it, the bug can be found in minutes.
- **Ask a question or share a chart.** Use [Discussions](https://github.com/Saiki77/easy-tikz/discussions). Charts from your own notes and courses show what the plugin must do well.
- **Suggest a feature.** Open an [issue with the feature form](https://github.com/Saiki77/easy-tikz/issues/new?template=feature_request.yml). Say what you want to draw, not only which button you want.
- **Translate.** The interface ships in English and Japanese. The texts are in `src/i18n/en/` and `src/i18n/ja/`, one file per part of the plugin, and the Japanese text of the guides is in `src/guides/ja.ts`. Read [src/i18n/README.md](src/i18n/README.md) first: it has the rules and the glossary. For a new language, open an issue first.
- **Fix a bug or build a feature.** For a small fix, open a pull request. For anything larger, open an issue first, so that we agree on the design before you write the code.

## Set up

You need Git and Node 20 or newer (the release workflow builds with Node 20).

```bash
git clone https://github.com/Saiki77/easy-tikz.git
cd easy-tikz
npm install
npm run build
npm test
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Watch mode: rebuilds `main.js` and `styles.css` when a file changes. |
| `npm run build` | Type check, production bundle, `styles.css`. |
| `npm test` | The unit tests in `tests/`, and a pdflatex compile test when `pdflatex` is on your PATH. |
| `node scripts/run-tests.mjs geometry` | Only the test files whose name contains "geometry". |
| `npm run media:smoke` | The smoke test in a real Obsidian (see below). |

To try your build in Obsidian, copy `main.js`, `manifest.json` and `styles.css` into `.obsidian/plugins/easy-tikz/` of a test vault and reload the plugin. Use a vault made for testing, not the one with your notes.

### The smoke test

`npm run media:smoke` checks what no unit test can see: the plugin in a real Obsidian, with real clicks, drags and typing. It needs macOS, Obsidian in `/Applications` (or `OBSIDIAN_BIN`) and Node 22 or newer.

It starts a second, isolated Obsidian with its own profile and a throwaway vault. Your own Obsidian, its profile and your vaults are never opened or written. The test windows are invisible and never take the focus, so you can keep working. It prints one `PASS` or `FAIL` line per check.

Run it when your change touches something people see. If you are not on macOS, say so in the pull request and the maintainer runs it.

## Where the code lives

| Path | What is there |
| --- | --- |
| `main.ts` | The plugin entry: code blocks, charts in notes, settings. |
| `src/text/` | The chart language: lines in words into a chart and back. |
| `src/expr.ts`, `src/latex.ts` | Formulas and LaTeX math in formulas. |
| `src/formula.ts` | A formula of a note as a chart (the hover cards). |
| `src/renderer.ts`, `src/renderer3d.ts` | The 2D and 3D preview. |
| `src/export.ts` | The pgfplots export. |
| `src/ui/` | The editor, its panels, the hover cards, the What's new popup. |
| `src/ai/` | The local AI server (MCP) and its tools. |
| `src/python/` | The interpreter of Python blocks. |
| `src/i18n/` | The interface texts in English and Japanese. |
| `src/guides/` | The guides of the Help tab (`docs/guides` is made from them). |
| `tests/` | The unit tests. |
| `scripts/media/` | The smoke test, screenshots and films. |

[docs/development.md](docs/development.md) has the full map and more about the tests.

## What a change needs

- **One topic per pull request.** A fix and a new feature go in two pull requests.
- **A test.** A fix comes with a test that fails without it. Tests are in `tests/*.test.ts` and run the pure modules (no `obsidian` import), so keep new logic in a pure module where you can.
- **Old charts keep working.** Notes hold charts written with older versions. A change to the chart language must still read them the same way.
- **Every text in two languages.** Every text a person reads goes through `t(key)`, with an English entry in `src/i18n/en/` and a Japanese entry in `src/i18n/ja/`. If you do not write Japanese, put the English text in the Japanese file too and say so in the pull request. The chart language, formulas and code stay English.
- **Generated files.** Edit `src/styles.css` and `src/ui/*.css`, not the `styles.css` at the root. Edit `src/guides/*.ts`, not `docs/guides`.
- **CSS.** No `!important`: Obsidian's review of plugins flags it. Use the theme's variables for colours.
- **Writing.** Plain, short English. No em dashes (the long dash): use a colon, a period or parentheses.
- **Versions and notes.** Do not change the version in `manifest.json`, `package.json` or `versions.json`. The maintainer writes `CHANGELOG.md` and `docs/whats-new.md` for each release, so describe the change people will notice in the pull request.

## Pull requests

1. Fork the repository and make a branch from `main`.
2. Make the change, with its test.
3. Run `npm run build` and `npm test`. Run `npm run media:smoke` when the change touches the interface.
4. Open the pull request and fill in its template. Link the issue it closes.

The maintainer reviews and merges pull requests and makes the releases. A release is a tag: the release workflow builds `main.js`, `manifest.json` and `styles.css` and attaches them to the GitHub release.

## Security

Do not report a security problem in a public issue. See [SECURITY.md](SECURITY.md).
