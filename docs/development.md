# Developing Easy Graphs Charts and TikZ

[Overview](../README.md) · [Reference](reference.md) · [Changelog](../CHANGELOG.md)

```bash
npm install
npm run dev    # watch mode; also rebuilds styles.css when a stylesheet changes
npm run build  # type check, production bundle, styles.css
npm test       # unit tests and the media pipelines' tests, plus a pdflatex compile test when pdflatex is on PATH
node scripts/run-tests.mjs geometry   # only the test files whose name contains "geometry"

npm run media:smoke    # smoke test in a real, isolated Obsidian, about 40 s (macOS)
npm run media:guides   # docs/guides: the guide pages and their screenshots, 2 to 3 minutes
npm run media:brand    # the brand kit: its tests, the brand sheet and proofs of the hero and the drag page, to a temporary folder or --out
npm run media:film -- overview --out /tmp/film   # a film of scripts/media/cinema/scenes: MP4, GIF loop, poster, contact sheets
```

`styles.css` in the repository root is generated: `scripts/build-css.mjs` concatenates `src/styles.css` and every `src/ui/*.css`, so edit those. Tests live in `tests/*.test.ts` and cover the pure modules (no `obsidian` import); `scripts/run-tests.mjs` bundles each file with esbuild and runs it in node. There are 54 test files with 1149 tests (the pdflatex compiles among them); after them `npm test` runs the three test files of the media pipelines (`scripts/media/brand/kit.test.mjs` and `math.test.mjs`, `scripts/media/cinema/timeline.test.mjs`) with plain node, since they need no Obsidian, browser or TeX fonts. `dom-classes` scans the sources for class names that only real Obsidian rejects (a space in a class given to `createSvg` or `addClass` throws there), since no node test can run Obsidian's DOM helpers. The eight `drag-*` files (264 tests) cover drag to edit: `drag-golden` is a table of real drags with the exact text each one must produce, and `drag-fuzz` rewrites 2300 random expressions and checks that the new text computes the same values. `note-drag` (6.3) runs drags as the note does (texts into the chart's lists, never into the block) and checks what is kept per chart and for how long, when the reset icon shows, the reset's glide (formulas that changed their form blend) and the still y range of a chart whose y follows what it draws. `guides` loads every chart of every guide (the finished chart and each step) and fails on any problem, and checks ids, links between guides, step titles and that each "type" row is accepted by the field it names. `whatsnew` covers who sees the What's new popup (an update, with or without stored data, never a new install), which slides an update shows (each slide has a `since`; `slidesFor` keeps those newer than the popup seen last, newest first) and the title that goes with them, its text, its pictures (16:9 WebPs inside `main.js`), its first live chart (a Julia set painted by the GPU) along its slider, the questions of its Ask slide and the card of its hover slide; it also checks that the number of guides the popup names matches the guide list, the pages in `docs/guides` and the README. `fit` covers the auto-fit: the rules for one axis (round ends, 0 and symmetry taken in when near, asymptotes cut) and what each kind of chart gets, with fitting twice changing nothing. `box3d` ties the preview's depth to the export's camera (far is painted first) and checks which box edges show, where the tick numbers go and that the grid lies on the back faces. `colormaps` checks the colour stops against the ones pgfplots prints, what the export writes for each map, and that a surface without a map exports as before. `labels` takes the charts where labels used to be struck, stacked or clipped and fails when a label box meets a stroke, a function curve or another label, or leaves the plot frame. The LaTeX test compiles every example, the finished chart of every guide, the chart of the What's new popup, a 3.x block of every legacy tool type and stress cases with pdflatex (30 s per file; set `ETZ_LATEX_KEEP=<dir>` to keep the `.tex`, `.pdf` and `.log` files).

**Guides.** `src/guides` is the single source of the guides: the Help tab draws them with live charts, and `npm run media:guides` writes `docs/guides/<id>.md` with a screenshot for every step that has something to show in the app. The files in `docs/guides` are generated, so edit `src/guides/*.ts` and run the script again.

**Media toolkit.** The four `media:*` scripts ([`scripts/media`](../scripts/media/README.md), development only, no npm dependencies beyond esbuild) drive the real plugin in a second Obsidian that runs next to your own: its own profile, a throwaway vault and its own debugging port. Your own Obsidian, its profile and your vaults are never opened or written. The scripts click, drag and type through real input events, so every screenshot and video in `docs` shows the plugin as it runs. The test Obsidian's windows are invisible and never take the focus, so a run does not pull you out of your work (`ETZ_SHOW=1` shows them; see the media README). They need macOS, Obsidian in `/Applications` (or `OBSIDIAN_BIN`) and Node 22 or newer; the guides also need ImageMagick; the brand kit and the films need ImageMagick, a headless Chromium (the one Playwright keeps in its cache, or `CHROMIUM_BIN`) and a TeX Live with New Computer Modern and Latin Modern (found with `kpsewhich`), and the films `ffmpeg`.

**Brand kit and films.** The hero picture, the drag page, the drag clip and the overview film are made in the "Math notebook" design by two pipelines: [`scripts/media/brand`](../scripts/media/brand/README.md) (`npm run media:brand`: paper, TeX type, callouts, page templates) and [`scripts/media/cinema`](../scripts/media/cinema/README.md) (`npm run media:film`: a scene is captured in the isolated Obsidian, then edited and composited with the brand kit). Both write to a temporary folder or `--out`, never into `docs/media`: look at the contact sheets and stills, then copy the files there. Their tests (`scripts/media/brand/*.test.mjs`, `scripts/media/cinema/*.test.mjs`) are pure functions and run with `npm test`. The first-round scripts `scripts/media/build-promo.mjs` and `build-video.mjs` still make the other feature cards, the social images and six clips for the release posts. Their npm scripts `media:promo` and `media:video` are retired, and they refuse to write `hero.png`, `card-drag.png`, `clip-drag.*` and `overview.*` into `docs/media`, which would put the old design back (with `--out <another dir>` they still make them there).

**Smoke test.** `npm run media:smoke` checks what no node test can see, because it needs Obsidian's DOM and real input: the plugin loads in a new profile, the editor opens, a guide figure in Help draws its math labels with their real boxes, every example and every chart of every guide loads with no problem, the four tabs show, a drag on the objective line of the Linear program example moves its slider and Shift-drag turns the line, Escape cancels a drag (also with Shift held), typing a formula adds a function, Insert into note renders the chart with its slider strip, a slider in the note does not write the file, a click on the chart reopens it and Save changes writes it back, a drag on the objective line in the note (Reading view and Live Preview) moves its slider without writing the file or moving the cursor and the reset icon takes it back (6.3), a chart aligned right is a column in Reading view and Live Preview, a real drag on its edge resizes it, and the grip at the bottom of a column that ends by itself writes the end line, which a double-click on its handle removes, a `$$` formula, a table and a callout in a column keep its width with the pointer on them, also under a stand-in for a theme's rules (Minimal resets the border of hovered blocks), and a real click in the settings window switches Charts as columns off and on at once, found by its aliases in the settings search (6.3), the dark theme draws, the What's new popup opens once for a user who updated (with stored data, or with none but a chart in a note) and never for a new install, an update from 6.2.5 shows only the five slides of 6.3 under "What's new in 6.3" (each picture loads, the surface turns) and one from 5.x all of them, its live chart follows its slider and play, its Ask slide opens the questions of a curve and adds an answer, the setting, the command and the link in the Help tab work, nothing is logged as an error, and the test Obsidian never takes the focus. It prints one `PASS` / `FAIL` line per check and exits with code 1 when a check fails. Run it before tagging a release: `npm run build && npm run media:smoke -- --root` tests the `main.js` and `styles.css` that the release ships.

```
main.ts              # plugin entry: code-block processor, inline charts and slider strip, the chart under a block being edited, settings tab, when What's new opens
src/
  live.ts            # the chart under a block while you edit it in Live Preview (a CodeMirror state field and block widget)
  columns/           # charts in notes (6.3): resize like a pane, charts as columns, rows under a chart
    plan.ts text.ts  # the rule of a column (6.3.6): the blocks of the chart's section, which of them stand beside it, the %% column start %% and %% column end %% lines, what a drag writes (pure)
    size.ts          # the resize numbers, the snap to the end of the text (pure)
    reading.ts       # columns in Reading view: the sections beside a chart (one float in the paragraph that goes on under it), re-laid after re-renders and scrolling
    live.ts          # columns in Live Preview: line decorations, a spacer widget, one float in the line that goes on under the chart, the chart in a layer of the scroller
    resize.ts boundary.ts rowsView.ts   # the resize handles, the column's boundary (the grips of its start and its end, the Column ends handle of a written end), the rows
  motion.ts          # charts that move: glides between two pictures, pop-ins of new objects
  blockjson.ts       # reading a block: text or (lenient) JSON
  chartdata.ts       # chart data: canonical form, minimize
  text/              # charts as text (pure: no DOM, no Obsidian)
    parse.ts         # the lines in words (and the 4.4 short forms) into a chart, problems with line and column
    print.ts         # a chart as lines in words; writeChartText keeps the lines of objects that did not change
    fences.ts        # the chart blocks of a note, from its lines (for the chart under the block)
    words.ts         # chart words: a person's own words for the pieces of the language, read and written
    rows.ts          # rows under a chart (6.3): `text below:` lines, cut off before the chart's lines are read
    full.ts          # Full LaTeX: the language as \begin{chart}, \plot[blue]{x^2}, ...: to words line by line (problems keep their line and column) and back, the Chart language setting
    reword.ts        # after words changed: the charts of a note that used them, written in the new words
  ai/                # AI access: the local server, MCP tools, the vault host, connection lines
  modal.ts           # editor modal: layout, preview, render loop, drag to edit and undo wiring, autosave draft, click-to-edit save
  ui/
    host.ts          # PanelHost: the contract between the modal and its panels
    kit.ts           # UI kit: segmented controls, chips, live sliders, expression inputs, cards, popovers
    buildPanel.ts    # Build tab: card list, + Add menu, empty state, example thumbnails
    functionCards.ts # function and surface cards
    layerCards.ts    # region, curve, points, segment, plane and text label cards
    chartPanel.ts    # Chart tab
    codePanel.ts     # Code tab
    helpPanel.ts     # Help tab: guides browser and reader, search, the reference with Open example buttons
    whatsNewModal.ts # the What's new popup with its live chart
    formulaHover.ts  # every formula is a chart: the card next to a formula in a note, Insert chart, Open in the editor
    wordsModal.ts    # Chart words: the pieces of the language with your words, bundles, sharing
    slidersDock.ts   # Sliders dock under the preview
    sliderMenu.ts    # 6.3: Numbers to sliders, the items at the top of a card's ... menu
    dragLayer.ts     # drag overlay over the chart (halo, ghost, pivot mark, snap ring, 6.3: the ring and box of a label) and the hint chip (the editor's and the note's)
    placeDrag.ts     # 6.3: labels dragged into place in the preview (title, axis names, legend, labels of objects)
    *.css            # per-panel styles
  beyond/            # beyond functions (5.0): data, probability, Riemann sums, slope fields (all pure but cards.ts)
    table.ts         # the nearest Markdown table above a block, its numbers and columns (a side input on the MathContext)
    note.ts          # a block in its note: whether its chart reads the table, and the table for it after the note changed
    maths.ts         # least squares, normal and binomial distributions, Riemann sums, integrals, RK4, how labels print numbers
    event.ts         # the event of a shaded probability, P(-1 <= X <= 1): sides, variable, bounds, label
    scene.ts         # the new tools as scene primitives (fills cut to the view), 2D only
    fit.ts           # what the auto-fit holds of them
    tools.ts         # their fields for the editor's rename
    cards.ts         # their Build tab cards (registered with layerCards.ts)
  values/            # values (6.0): complex numbers, vectors, matrices, lists, sums in every formula; let lines, arrows, point lists (pure but cards.ts)
    index.ts         # the API for the other parts: compileValue, compileRecurrence, toGlsl, gradient, eigen, formatValue
    compile.ts       # the typed compiler (a formula that needs no value compiles as before); hooks.ts plugs it into src/expr.ts
    parse.ts latex.ts tex.ts special.ts   # vectors, pmatrix, lists and sets, sums, products, factorials and binomials
    ops.ts linalg.ts recurrence.ts fast.ts glsl.ts pgf.ts   # arithmetic of values, 2 x 2 and 3 x 3 algebra, recurrences, the fast complex path, GLSL for the GPU, pgfmath for the export
  notes6/            # notes and interaction (6.0): sets on an axis, chords, Ask the curve, hover cards for sets and maps
    sets.ts          # the set where a condition in one variable holds: pieces, ends, set notation
    ask.ts           # Ask the curve: the questions (providers per kind of object), answers as chart lines (pure)
    askHost.ts askMenu.ts liveAsk.ts   # the menu, the answer shown faintly, the answer into the editor or the block's text
    hover.ts         # the hover cards of sets, maps, conditions, intervals, Jensen and epigraphs, with names from the note (pure)
    yfit.ts          # y follows what is drawn (a chart with an x range only)
    noteDrag.ts      # 6.3: drag a 2D chart's objects in the note as in the editor (hit test, halo, hint, reset icon), nothing written
    noteDragCore.ts  # 6.3: what the drags changed, per chart while its note is open; the reset's glide; a still y range during a drag (pure)
  motion6/           # motion (6.0): steps (`then`), the player, the animation clock, vector fields, rest points, solutions of systems
    steps.ts clock.ts   # the step and clock model (pure)
    maths.ts         # tuples, RK4 in 2D and 3D, rest points and their kinds, streamlines, particles (pure)
    player.ts host.ts steprow.ts   # Previous, Play, Next and Pause in notes, the editor and live charts
    frames.ts        # the `frames` export: every step side by side
  linear/            # linear algebra and complex maps (6.0): grid, basis vectors, transforms (in steps too), eigenvectors, unit square, span
    maps.ts          # matrices and maps of the plane and of space, the move from I to A, lines cut where a map bends them (pure)
    drag.ts pick.ts ask.ts hover.ts   # dragging î, ĵ and vector tips, what a click hits, their questions, the hover cards of matrices
  iterate/           # iterate and colour the plane (6.0): orbits, cobwebs, bifurcation diagrams, Newton's method, Fourier circles, coloured planes
    pixels.ts colour.ts   # the pixel layer of the scene: a 64-bit tile painter and a GLSL shader that paint the same colours (pure)
    gl.ts paint.ts   # the preview: one WebGL context, the CPU in tiles over animation frames, kept pictures
    png.ts export.ts files.ts   # a pure-JS PNG encoder, the `\addplot graphics` export, saving the PNGs Copy LaTeX names
    fourier.ts       # the turning circles on the clock (pure)
  geogebra/          # GeoGebra commands (6.0): its commands in every formula, its input lines as chart lines (pure but cards.ts)
    syntax.ts        # GeoGebra's lists {1, 2, 3} and ί read as the plain syntax (same length, so positions stay)
    commands.ts      # Sequence, IterationList, KeepIf, Element, Zip, Sum, ... compiled into the value engine (src/values/)
    defs.ts objects.ts   # what a line is (object, function, value), the named values as definitions; circles, lines, polygons, transforms as numbers
  (each new folder also has text.ts: the lines in words both ways, scene.ts: scene primitives, tools.ts: defaults and rename, cards.ts: Build tab cards, recipes.ts: + Add)
  drag/              # drag to edit engine (pure: no DOM, no Obsidian)
    types.ts         # shared types of the engine, the overlay and the modal
    hits.ts          # hit index: which drawn part the pointer is over
    targets.ts       # hit to target: the fields a part owns, delegation, locks, twin objectives
    numbers.ts       # the numbers of a formula by tier, slotted closures, text rewrite with a numeric safety net
    shapes.ts        # residual models: how far a shape is from its dragged samples
    pivot.ts         # pivot candidates and choice for Shift-drags
    solver.ts        # number priority, planning, per-event solve, rounding
    session.ts       # prepare, update, commit and cancel a drag; snapping; keyboard nudges
    describe.ts      # every user-facing string of drag to edit
    history.ts       # chart-level undo and redo
  i18n/              # the interface in other languages: t(key, values), the language setting, en/ and ja/ by part, README.md for translators
  guides/            # the guides (pure data: no DOM, no Obsidian), read by the Help tab and by scripts/media/build-guides.mjs
    types.ts         # the Guide, GuideStep and GuideShot contract
    index.ts         # GUIDES in display order, categories, GitHub links, search
    basics.ts        # Getting started; Functions and sliders
    optimisation.ts  # Regions and optimisation
    more.ts          # Points, lines and labels; 3D; Notes and export; Reference
    dynamic.ts       # live calculations and sliders: play, secant to tangent, a growing area, computed points
    ja.ts            # the Japanese text of every guide, laid over the English one in the Help tab
  expr.ts            # expression parser, closure compiler, pgfmath and LaTeX printers
  latex.ts           # LaTeX math in formulas (5.0): LaTeX to the plain syntax, the $...$ of chart lines
  formula.ts         # a formula of a note as a chart (5.0): where formulas are, what kind, the chart lines, the default look (pure)
  mathcontext.ts     # MathContext: names, sliders, computed values, validation, quick fixes, templates
  numberSliders.ts   # 6.3: the numbers written in an object's fields, the edit that makes each a slider, its name and range (pure)
  geometry.ts        # regions from inequalities, contours, crossings, optimisation, integer points
  scene.ts           # tools and function decorations as drawing primitives, shared by preview and export
  fit.ts             # auto-fit: round ranges that hold everything a chart draws (pure)
  places.ts          # labels put in place by hand (6.3): the keys, `place ... at` lines, the field `places`, what the placer keeps off (pure)
  renderer.ts        # 2D SVG renderer
  renderer3d.ts      # 3D canvas / SVG renderer
  box3d.ts           # the 3D box as the camera sees it: depth order, edges, tick sides, grid on the back faces, the preview's camera (pure)
  extrema3d.ts       # 6.3: minima, maxima and saddle points of surfaces (Newton on the gradient, the Hessian), where their labels go (pure)
  export.ts          # pgfplots export (2D and 3D)
  settings.ts        # chart state, serialisation, view resolution
  migrate.ts         # 3.x to v4 migration, defaults, + Add recipes, examples
  issues.ts          # problem text for the status chip and the line under inline charts
  whatsnew.ts        # the What's new popup: who sees it, what it says, its live chart
  svgFiles.ts        # charts as SVG files (5.0): one file per chart in the attachment folder, written when the picture changed
  mathlabel.ts       # MathJax labels in the preview, always measured in the main window (6.3.8)
  webkit.ts          # what HTML inside a chart's SVG needs on iPhone and iPad (no paint layers)
  math.ts            # MathHelper: compatibility wrapper over the expression engine
  colors.ts          # palette and its \definecolor names
  colormaps.ts       # colour maps by height for surfaces: the stops the preview and the export share
  opacity.ts         # grid and mesh line opacities and their defaults (the look before the sliders)
  ticks.ts           # the numbers on an axis: Auto, Every, At, Off, multiples of pi, the pgfplots options (pure)
  templates.ts       # built-in function templates, plugin data shape
  util.ts            # ticks, curve sampling, LaTeX stripping
  styles.css         # base styles (first part of styles.css)
  types.ts           # shared interfaces and the Tool union
scripts/
  build-css.mjs      # builds styles.css
  run-tests.mjs      # test runner
  media/             # media toolkit (development only), see scripts/media/README.md
    lib/             # DevTools protocol client, isolated Obsidian launcher and input helpers, frame recorder, headless Chromium renderer
    smoke.mjs        # real-Obsidian smoke test (npm run media:smoke)
    release-shots.mjs  # the pictures of a release (README, What's new popup), to --out: look, then copy
    build-guides.mjs # docs/guides from src/guides (npm run media:guides)
    brand/           # the "Math notebook" brand kit: paper, TeX type, callouts, pointer, page templates (npm run media:brand)
    cinema/          # the films: capture in Obsidian, then edit and composite on a stage page (npm run media:film)
    build-promo.mjs  # first-round images in docs/media, composed by the templates in promo/ (never hero.png or card-drag.png)
    build-video.mjs  # first-round clips in docs/media, one scenario per file in video/ (never overview.* or clip-drag.*)
tests/               # unit tests (drag-*.test.ts: drag to edit, guides.test.ts: every guide chart, whatsnew.test.ts: the popup), helpers (_lib.ts, _drag.ts), the pdflatex compile test
docs/
  guides/            # generated: one page per guide, README.md as the index, img/ with the screenshots
  whats-new.md       # what is new in each release
  reference.md       # everything the plugin does, by topic
  ai.md              # the guide for AI assistants (also served by the AI server)
  media/             # generated: hero, feature cards, social images, videos (MP4, GIF, poster)
```
