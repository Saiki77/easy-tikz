# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [6.3.9] - 2026-12-22

### Fixed

- **Notes with a chart no longer scroll sideways** on iPhone and iPad, and in narrow panes on a computer. The hidden label of the resize guide stood beside the chart and made the page wider: by 49 px on an iPhone, up to 13 px on an iPad, 73 px in a callout or an embedded note.
- **A swipe that starts on the edge of a chart scrolls the note.** On touch screens it took the resize handle, which a finger cannot see, and wrote a new size into the note. The handles and the **+** beside a chart are for a mouse, a pen and the keyboard now; on phones and tablets they show when a mouse or a pen comes to the chart. The grips and the **×** of a chart's column take a tap only while they show.

### Changed

- **Sliders under a chart and in a formula's card are easier to hit with a finger** on phones and tablets: the knob takes a finger within 36 px (16 px before), the reset button too.

## [6.3.8] - 2026-12-13

### Fixed

- **Formulas in the theme's font after an update** (issue #14). After an update of the plugin in the settings window, every formula that was new in a chart (another **Preview size**, a title, an axis name) was plain text until Obsidian started again; only the formulas drawn before kept the math font. The plugin measured them in the settings window, which had closed. It measures them in the main window now.
- **No chart cards on formulas after an update.** After an update in the settings window, resting on a formula of a note opened no card until Obsidian started again. The plugin listens in the main window and in every window of notes now, whichever is active when it loads.
- **Formulas a little off in their place** in charts drawn while the settings window was open, and in a note in a window of its own.

## [6.3.7] - 2026-12-13

### Fixed

- **Formulas in charts on iPhone and iPad** (issue #14). The formulas of a legend, of points and of other labels were drawn at the top left of the chart, not at their place. WebKit misplaces parts of a formula that MathJax 4 clips; a chart's labels are no longer clipped.
- **Coloured planes, bifurcation diagrams and moving particles on iPhone and iPad** (issue #15). The picture was not scaled with the chart, so a chart with a large **Preview size** showed only a corner of it.
- **Formulas a little low in their place**, on every system (issue #14). With a small **Preview size** a formula in a legend stood up to 10 px below its line, at the normal size about 1 px.

## [6.3.6] - 2026-12-12

Smarter chart columns (setting **Charts as columns**).

### Added

- **The start of a column.** A grip at the top of the dividing line drags where the column starts, up to the paragraphs above the chart or down; letting go writes the line `%% column start %%` (an Obsidian comment), a double-click on the grip removes it. The arrow keys move it too.
- **A chart as tall as its text.** The bottom edge of a chart in a column snaps to the end of a paragraph beside it while you resize it; the readout says so.
- The AI tools name the start line in `list_charts` and in the `Layout:` line; `"columnEnd": "auto"` removes both lines.

### Changed

- **Which text is beside a chart.** A column took every block after the chart that started beside it, also the next heading and its text, and never the text above. Now it stays in the chart's section (a heading, a `---` rule or another chart bounds it), takes the text after the chart first and the paragraphs above when there is too little after it, and keeps blocks whole: a block joins when it fits beside the chart or has at least three lines beside it, a long paragraph or list goes on under the chart at the note's full width, and a paragraph that ends with a colon stays with the block after it. A chart with nothing above it and a heading right under it opens that section. Notes written before use the new rule; a column with a `%% column end %%` line keeps its end.
- **The chart keeps its place while you type** beside it in Live Preview, and an empty line you open under the text stays beside the chart.

## [6.3.5] - 2026-12-11

### Fixed

- **Warnings of the automated review** on the plugin's page in the community directory (42 for 6.3.4). The styles no longer name MathJax's elements (`mjx-container`, `mjx-math`, `mjx-mtr`, `mjx-mlabeledtr`, `mjx-mtd`): the plugin gives a formula's box a class of its own, and finds the rows of a block by its own mark. The block of a chart in Live Preview is found by its language and a class of the plugin, not by `:has`. The **Chart words** window puts its groups into two columns itself, as CSS columns did. One unneeded type assertion is gone, and the small headings of the Help reference no longer use the name `sub`, which the scan took for the old `String.prototype.sub`. Nothing changes in how charts, formulas and windows look.

## [6.3.4] - 2026-12-10

Complex numbers in your notes.

### Added

- **Formulas with i.** A formula of a note with the imaginary unit i had no card: the reader dropped every formula with a lone i, and the recognition network calls them none. Now it opens the complex plane (axes Re and Im, the same unit on both), with both settings of **Formula recognition**. A complex number is an arrow from 0, labelled as the formula names it: `$z = 3 + 4i$`, `$z = a + bi$` and `$z = x + iy$` (sliders a and b), `$z = re^{i\varphi}$` and `$z = r(\cos\varphi + i\sin\varphi)$` (r from 0 to 3, φ once around, and a dashed ring of radius |z|), `$\omega = e^{2\pi i k/n}$` (whole-number sliders k and n), Euler's formula with θ as the slider φ. A complex curve in t, `$z(t) = e^{it}$` or `$z(t) = e^{(-0.1 + i)t}$`, draws its points for t from 0 to 2π. A formula whose values are real keeps its own chart: `$r = |1 + e^{i\theta}|$` is a polar curve, `$f(x) = \Re(e^{ix})$` a function. i as an index (`x_i`, `\sum_{i=1}^n`, `i = 1, \dots, n`, `a_i = a_{i-1} + i`) and identities of numbers (`e^{i\pi} + 1 = 0`, `i^2 = -1`) open nothing new.
- **Greek slider names.** A slider named phi, lambda or omega shows as φ, λ or ω in the cards of formulas, in the slider strip under a chart in a note and in the editor's slider pills. The name in formulas and chart lines stays.

### Fixed

- **A function with complex values** (`r(\theta) = 2 + i`, `e^{i\theta}` as a radius, `e^{ix}` as a function) drew nothing and said nothing, as real stays real. Its field now says "This formula gives complex numbers, not real ones" and names what draws: `|...|`, `\Re(...)`, `\Im(...)` or the parametric curve `(\Re(...), \Im(...))`.
- **i as a slider.** In `$r(\varphi) = |1 + i\varphi|$` the card made i a slider. i is the imaginary unit in every card now.
- **Cards of formulas without real values.** A formula whose chart has no real value in its view (a function or a surface that is complex everywhere) opened an empty card; it opens none now.
- `a\varphi` read as one name, aphi, in the cards of formulas (`\phi` and `\theta` were already words of their own).

## [6.3.3] - 2026-12-10

Formulas highlighted your way, and polish for the formulas of a note, polar curves and 3D points.

### Added

- **Formula highlight style.** Formulas of a note that have a chart are marked with a dotted line. A new setting, **Formula highlight style**, makes it a highlight: a tint behind the formula, as a marker makes, as high as a line of text and as far as a taller formula (a vector, a fraction) reaches. **Highlight colour** takes the accent colour of your theme or a colour of your own, and **Rounded highlight corners** gives round or square corners. The three settings apply at once, in Reading view and Live Preview, and show under **Highlight formulas in notes**. The highlight takes no room in the text.

### Fixed

- **The card of the next formula.** With the card of one formula open, the pointer on the next formula of the same line opened no card (the third one opened again, and so on): the close of the first card took the open of the second with it. Each formula now opens its own card, in Reading view and Live Preview.
- **The dotted line under formulas** (the setting **Highlight formulas in notes**) sat on the bottom edge of MathJax's box: 9 to 10 px under an inline formula, on the ink of a block formula, and through the lower part of an inline `\dfrac`. Each formula is now measured: the line is just under its baseline, as a text underline, so plain formulas of one text line have their lines at one height, and a formula that reaches lower (a vector, a matrix, a fraction, a sum) has its line under its own lowest part. The line takes no room, and it keeps its place when the text is zoomed.
- **Polar curves in φ.** A polar formula written with φ, as German and physics texts write the angle, drew a wrong chart or none: `$r = 1 + \cos(\varphi)$` gave a circle with a slider phi, `$r(\varphi) = 2\varphi$` had no card, and in `$r = 2a\cos(\varphi)$` the letter a was taken for the variable. They are polar curves now, with a as a slider. In chart lines `plot r(phi) = 1 + cos(phi)`, `plot $r(\varphi) = ...$` and `plot r = 1 + cos(phi)` draw a polar curve (before: an error, or nothing), and the polar fields of the editor take `phi` as the angle. A chart that has a slider phi keeps it as a slider.
- **A formula in x and y in an empty editor.** `x^2 + y^2`, `f(x, y) = x^2 + y^2` or `z = x^2 + y^2` typed into the start field of a new 2D chart stayed in 2D, with "y is not available here". Enter now switches the chart to 3D and draws the surface.
- **3D points behind a surface.** Every point of a 3D chart was painted over all surfaces, also a point inside a hill. The dots now take their place in the depth order (as the marked extrema of 6.3 do), so a surface in front of a point covers it, and a see-through surface shows it faintly. The labels stay on top. The LaTeX export draws the hidden points before the surfaces, for the same picture.

## [6.3.2] - 2026-12-05

### Fixed

- **Copy PNG** drew `$...$` in titles, axis names, labels and the legend in the theme's font, as plain text (`α_ij = 1/2`), while the preview and the PDF typeset them ([#13](https://github.com/Saiki77/easy-tikz/issues/13)). The PNG now keeps MathJax's labels with the TeX font, as the preview shows them, also with **Copied images** on White in a dark theme. The picture carries MathJax's stylesheet and the fonts its labels use (read from the app's own files, nothing from the internet); if they cannot be drawn, the PNG has the plain text as before. The AI tool `render_chart` draws them the same way. Copy SVG and the SVG files keep plain text, which other programs can show.

## [6.3.1] - 2026-12-04

Axis names where you want them, columns as a choice, and the controls of a chart no longer cut off.

### Added

- **Axis name places.** Each axis name stands at the end of its axis or beside its numbers. `x axis name below` puts the x name centred under the numbers, `x axis name at the end` right of the axis; `y axis name beside` turns the y name at the left of the numbers, `y axis name at the end` stands it upright above the axis. Without a line the axes decide, as before: an axis through 0 has its name at its end (so a bar chart whose y range starts at 0 had its x name beside the arrow end), an axis at an edge beside its numbers. Beside the numbers of an axis through the middle is outside the plot, and a name there keeps clear of an end number of the other axis. The editor's **Chart** tab has **x name place** and **y name place** (Auto, At the end, Below or Beside) under the axis names. In the clean look and Classic; the PDF puts each name where the preview does, and a name dragged into place keeps its point and takes the turn of its place. Full LaTeX `\axis[x axis name below, y axis name at the end]`, JSON `axis_label_place_x` and `axis_label_place_y` (`"end"`, `"beside"`). The AI guide knows the lines and the fields.

### Changed

- **Charts as columns is off by default.** 6.3.0 stored the setting's default (on) with every other setting when any setting was saved, so it could not tell a default from a choice. 6.3.1 counts a stored on only when the toggle set it, which turns columns off once for everyone who updates; switch them on again under **Charts in notes**. The setting text, the What's new slide, the README, the reference and the AI guide say so, and the columns slide shows again for updates from 6.3.0.

### Fixed

- In Live Preview the **+** beside a chart and its resize handles were cut off at the edge of the text when the chart was about as wide as the note: Obsidian gives every block widget `contain: paint` (with the important flag) and hides its overflow on hover. The block of a chart now draws 40 px beyond its box (`overflow-clip-margin`, without the important flag), and where a narrow pane leaves less room the **+** moves nearer the chart or just inside its edge and the handles move in.

### Development

- The quiet test Obsidian of the smoke test and the media scripts can no longer become the front app. macOS activated it when someone switched to Obsidian by name (both have the app id md.obsidian), so for 2 to 3 seconds the switch went to an invisible window; the quiet loader now sets the activation policy to prohibited, and an activation all the same hides the app and shows its windows again without activating it.

## [6.3.0] - 2026-12-04

Charts you shape right in the note: resize them like a pane, put text beside them, write under them, drag their curves, move their labels, and mark the critical points of surfaces.

### Added

- **Resize like a pane.** Hover a chart in a note for handles on its edges and corners. A corner scales the picture; the left and right edges change only its width and the bottom edge only its height. An edge changes the chart's paper (`size 9.2 x 7`), so ticks, legend and labels lay themselves out again and nothing stretches, while the letters keep their size. The width snaps to half the note; a double click on a handle goes back to the chart's own width. One write when you let go. The handles replace the width slider.
- **Charts as columns.** A chart aligned left or right that leaves room beside it gets the text after it as a column, as tall as the chart and its rows; a `---` or the next chart ends it too. Hover the column to see where it starts; the **+** outside a side edge of a chart that stands alone makes it a column, the **×** on the dividing line ends it. To choose more or less text, drag the grip at the bottom of the dividing line: the note gets one hidden line `%% column end %%` and the column shows its **Column ends** handle; back on the automatic end, the line goes again. A centred chart always starts below a column above it. Setting **Charts as columns** (on): one switch for the whole feature (off: aligned charts only align, no column lines or **+** buttons, end lines do nothing, rows still show), in Reading view and Live Preview, also in themes that set the margins and widths of the note's blocks, such as Minimal.
- **Rows under a chart.** Markdown under a chart, in its column and at its width: the **+** under the chart adds a row, a click writes in it, and dragging across rows and Delete removes them. In the block: `text below:` (JSON `textBelow`).
- **Drag charts in your notes.** A drag that starts on a curve, line, point or label of a 2D chart changes it as in the editor, with the same parts, locks and snapping. Nothing is written to the note: the change stays while the note is open, and the reset icon at the chart's top left takes it back. A click still opens the editor. Setting **Drag charts in notes** (on).
- **Move labels in the editor.** Drag the title, an axis name, the legend or the label of an object where it reads best: the block gets `place the x axis name at (4.6, 1.2)` in the chart's own numbers, the PDF puts it at the same place, and a double click gives it back to the chart. Full LaTeX `\place[at={(4.6, 1.2)}]{x axis name}`, JSON `places`.
- **Extrema of surfaces.** `plot f(x, y) = x^3 - 3x - y^3 + 3y with its extrema` marks the minima, maxima and saddle points of a 3D surface (Newton's method on the gradient, sorted by the Hessian); `with its extrema and their values` writes their coordinates. They follow sliders. Chips **Extrema** and **Show values** on the surface card; the export marks the same points.
- **Numbers to sliders.** The ⋯ menu of a card lists the numbers of its object: **All numbers** makes each a slider (exponents stay numbers), every number has its own item, and a plane has **Height to a slider** with the chart's range on its axis. One undo step.
- **AI tools know the layout.** `add_chart` and `update_chart` take a `layout` (`align`, `width`, `rows`, `columnEndAfter`, `columnEnd: "auto"`), `list_charts` shows how each chart sits, and `get_guide "Layout"` explains columns, rows, sizes, placed labels and 3D extrema with a complete example note. Rows from AI apps may not hold code or inline queries.

### Fixed

- A 3D surface without an x and y range of its own was drawn on -5 to 5 whatever the chart showed, far outside a smaller box (also in the PDF and on every 3D formula card). It now uses the chart's x and y range, and the preview clips surfaces to the box as the PDF does.
- Axis names and the title stay inside the chart: a long y-axis name over an axis at the left edge was cut off ("nce s in m").

## [6.2.5] - 2026-11-26

Formula recognition round 4 and new readers that turn formulas into charts.

### Changed

- **Formula recognition, round 4:** the hand-designed network now reads the words and formulas around a formula as facts about the note: the nearest word before it (vector, point, value), the program of an optimisation note (a bound on x_1 or x_2 is a region, a bound on a parameter a condition with sliders), switches (letters in {0, 1}, Big-M) and names with an upper index (the bikes x^1 to x^7 of a table get no card). A bare expression in one small letter is a function (`n + 1`, `2^n` over n from 0 to 20).
- **Formula cards read more spellings:** Smart reads each formula with three hand-designed readers that vote, and with the readers of 6.2.3 after them, so no formula loses its card. Bounds such as `1 \le x_1 \le 4` are regions in the x_1 x_2 plane, sets of pairs in θ_1 and θ_2 shade their region, and conditions such as `x \ge 0, x \ne 4` join their parts.

### Fixed

- `f(x)=e^{(x+1)}` and other powers of e in brackets get their card and their dotted mark (the bracket was read as an index, as in W^{(1)}).
- Products and eigen equations that write their vector draw: `A (1, 1)^\top = (3, 3)^\top`, `S(1, 0)^T = (1, 0)^T`, `R(90°)\,(2, 1)^\top`, `P \begin{pmatrix} 1 \\ -5 \end{pmatrix} = 0.4 \begin{pmatrix} 1 \\ -5 \end{pmatrix}`, and a written matrix times a written vector.
- A function or surface of a Greek letter inside bars (`f(\theta) = \lvert\theta\rvert`) draws its card; the renamed letter ran into the bar command.

## [6.2.4] - 2026-11-26

### Fixed

- **Dragging the chart of a formula card** follows the pointer in all four directions and keeps the plot's size and place, like the editor since 6.2.3. Cards whose y follows the curve (sequences, sums, many cards from notes) could not be moved up or down and jumped while moved sideways, and every card lagged behind the pointer. Now the first drag or zoom keeps the y range as it is drawn, so up and down work everywhere; the wheel zooms about the point under the pointer; a double click goes back to the start view; Insert chart after a pan writes the view you see.
- **Primes typed as quotes** (`f‘(x)`, `f^{‘}(x)`, `f’(x)`, `` f`(x) ``, `f´(x)`, `f′(x)`, `f″(x)`), as keyboards and autocorrect write them, read as `f'(x)` and `f''(x)`: such derivatives get their mark and their card.

## [6.2.3] - 2026-11-26

### Added

- **Covered numbers:** Hide (the default) or Show. With Show, axis numbers that a curve or a point covers stay, with an outline in the colour behind them, so a density like the Student t keeps 0.25 and 0.3. For all charts under Settings › Chart look, for one chart in the editor's Chart tab, or in its text (`keep all numbers`, `hide covered numbers`; Full LaTeX `\axis[keep all numbers]`). The LaTeX export matches.
- **Long formulas in the editor:** a formula field grows to up to six lines instead of scrolling sideways, a long or nested formula gets a small typeset preview under it (the Student t density as a fraction with Γ, a root and a power), and the bracket that matches the one at the cursor is marked. Short formulas look as before; Enter and the other keys behave as before.

### Fixed

- **Dragging a chart in the editor** no longer makes the plot shrink, grow or jump when a number or an axis comes into view or leaves it: the plot keeps its size and place during a drag, a wheel zoom or arrow keys, the content follows the pointer exactly, and after the gesture it settles without a jump (charts nobody moves look as before; the LaTeX export does not change).
- **A sum with its value** (`\sum^n_{k=0} q^k = \frac{1-q^{n+1}}{1-q}`) draws its partial sums from the left side, with the value as a dashed curve over n, so the dots lie on it. In 6.2.2 the value stayed in the terms and the card was empty ("Use == to compare"). Its sliders start at 0.5, where the value exists.

## [6.2.2] - 2026-11-26

### Fixed

- Sums written with the upper bound first, as many notes do (`\displaystyle \sum^n_{k=1} k = \frac{n(n+1)}{2}`, `\sum^{n}_{k=0} q^k`), or with `\limits`, get their card and their dotted mark again, also row by row in an `align` block. Recognition chose the sum card, but the card could not read the bounds, so nothing was shown (in Smart and in Rules).

## [6.2.1] - 2026-11-26

Vectors get their own card, the axes are yours to set, and charts can be pasted in.

### Added

- **Vector cards:** a concrete vector in a note, written as a column, a tuple or with an arrow (`\vec v = \begin{pmatrix} 2 \\ 1 \end{pmatrix}`, `\mathbf u = (3, -1, 2)^\top`), opens a card that draws it as an arrow; three entries draw in 3D. A sum is drawn tip to tail, a dot or cross product with both arrows, and vectors the note names elsewhere are used. Insert chart writes the arrows.
- **Formula recognition, round 3:** the hand-designed network now knows vectors and reads matrices, matrix times vector, eigen equations, sets and maps in many more spellings (sets with `;`, `:`, `\middle|` or words; maps with `\colon`, an interval or a named set as the domain; `\ln \colon (0, \infty) \to \mathbb{R}` draws ln). On 2,021 formulas from new study notes it never saw, it finds 199 of 257 cards (6.2.0: 122) and makes 29 % fewer mistakes, while it stays as good as 6.2.0 on the older test notes.
- **Axis controls** (issue #11): Axis lines (thin, thick), Axis arrows (with, without), Axis names (always, only when the chart names them) and Axis numbers (small, large), for all charts under Settings › Chart look, or for one chart in the editor's Chart tab and in its text (`thick axes`, `axes with arrows`, `with axis names`, `no axis letters`, `small numbers`, `large numbers`; Full LaTeX `\axis[...]`). Each starts on "As the look", so nothing changes until you choose. The LaTeX export matches.
- **No axes in 3D:** `no axes` in a 3D chart draws no box edges, ticks, numbers or names; a grid only when the chart asks for one. The editor's axes style has **None** (2D and 3D).
- **Default 3D chart for formulas:** a second setting next to Default chart for formulas sets how 3D formula cards look (box, colours by height, mesh, view, axes, grid); Edit opens the editor on a surface.
- **Paste a chart** (issue #10): Cmd/Ctrl+V in the editor opens a copied chart (words, Full LaTeX or JSON, with or without the code fences), with Undo; also **Paste a chart** in the Examples and templates menu and the command **New chart from the clipboard**.
- **Distributions:** `plot the t distribution with df = 5`, the chi-square, exponential, uniform, Poisson, gamma and beta distributions, with sliders and `shade P(...)` (exact probabilities). `gamma(x)` (also `\Gamma(x)`) works in formulas. Five new examples: Student t against the normal curve, a chi-square tail, an exponential waiting time, Poisson bars and the t density written with gamma().
- **Python charts** paint in matplotlib's order: a line or arrow drawn after the scatter dots (or with a higher `zorder=`) lies on top of them, and scatter's `alpha` is kept.

### Changed

- **Labels on filled shapes** get an outline in the colour of the fill under them instead of a dark (or white) box, on screen, in copies and in the LaTeX export.
- **Words and math in one label** (titles, axis names, `write` texts, legends: `title LP 3: $\max 2x_1 + x_2$`) show the math as math and the words in the chart font.
- **The legend** moves to the corner where it covers no label, point or number.
- **3D formula cards** are seen from a lower, turned view, so a ridge like `max(x_1, x_2)` shows its height; cards in x_1 and x_2 name their axes x_1 and x_2.

### Fixed

- Math labels of a chart in a note without other math showed as plain text (`x^* = 1/4`) until the editor was opened; the chart now loads MathJax and draws again. The plain-text fallback writes `x*`, `f′` and `cᵀ`.
- Condition cards in x_1, x_2 or Greek letters (`x_1 \ge \tfrac18`) were empty with a red MathJax error; they draw their ray now.
- `(x-1)^2 + 2 \to \min` opens its function card; `M(1 - y)` reads as a product; a point like `(1,1)` no longer opens an empty interval; a card always has the kind recognition chose (`a = x \cdot y` is a surface); intervals with fraction ends are centred and name their own letter.
- Axis numbers no longer vanish under points near the axis; `write` texts near the border stay inside the chart.
- LaTeX export: legends with `\to` and texts with →, ≤, ≥, Greek letters, v̂ or ṽ compile; a 2D chart with `no axes` and a grid keeps its grid; the y name of a middle y-axis stands upright.

## [6.2.0] - 2026-11-26

The hover knows which formulas are charts.

### Added

- **Smart formula recognition:** a small network decides whether a formula in a note gets a hover card (and the dotted mark) and which kind. It reads the formula and a few words around it and the note's own definitions, entirely offline (0.03 ms per formula). Its 650 weights were designed and explained by hand, not trained. On 2,959 formulas from study notes it never saw, it makes 5 times fewer mistakes than the rules of 6.1 (83 against 430) and 8 times fewer wrong cards (33 against 282): no more cards on terms like $\frac{1}{m-1}$, $\lVert w\rVert$ or $y = +1$, and new cards for $x(t) = x_0 e^{at}$, a covariance matrix $\Sigma = \begin{pmatrix} 3 & 1 \\ 1 & 3 \end{pmatrix}$ or a transfer function $G(s)$. Formulas with words, conditions and several parts (`$f(x) = x^2,\quad x \in [0, 3]$`, `\text{für } t \ge 0`), unusual names (`K_{\text{fix}}(q)`, `\hat{y}_\theta(x)`), odd spacing and Unicode (`x²`, `≤`) are read too.
- Setting **Formula recognition**: Smart (the default) or Rules (the behaviour of 6.1).

### Fixed

- Money in the text: dollar signs now pair the way Obsidian pairs them, so a price like `5$` or `$2.50` before a formula no longer gives that formula another formula's card in Reading view.
- `no axes` draws no axis lines, numbers or names, and the LaTeX export writes `hide axis`. Before, the axes were drawn anyway (in the clean look as grey lines at the edges). A chart with `no axes` also gets no automatic grid; `with a grid` still draws one.

## [6.1.0] - 2026-11-26

Charts and hover cards look like the 6.0 film by default.

### Added

- **Chart look** setting: **Clean** (the new default) or **Classic** (exactly the look of 6.0). One chart can choose its own look in JSON (`"look": "classic"`).
- `no grid` turns the grid off in a chart.

### Changed

- **The clean look** for every 2D chart that does not set its own look, also charts already in notes: axes through the middle without arrowheads (at the edge when 0 is outside the view), a light grid, small grey numbers that skip 0 and keep clear of marked points, no axis letters x and y unless the chart names its axes, curves as bold as `thick`, extrema as dots without the words min and max, and values the plugin writes (sets, chords, Riemann sums, regression lines, det A, Ask answers) in soft white pills. The PDF and TikZ export draw the same look. A chart that sets its own look (`axes in a box`, `with a grid`, `grid opacity`, axis names, a thickness) keeps it; polar and 3D charts are unchanged.
- **Hover cards** show only the chart: no header row and no type chip. A function's card is framed on its real roots, extrema and y-intercept instead of fitting y to the whole x range, with the roots and extrema marked as dots. "Open in the editor" and "Insert chart" are always visible, small at the bottom; the close button shows on pointer or keyboard focus (always on phones). Set cards keep their n = 1 / n = 2 switch, small at the bottom, with one grey line that says where g comes from.
- **The slider strip** under a chart has no box: the slider's name in math italic, a thin track, the value at the end.
- Editor saves from before 6.1 stored every default (a box, no grid, thin lines): such JSON blocks are read as "left open", so they get the clean look too; values written by hand or by an AI tool stay as written.

## [6.0.0] - 2026-11-25

Every idea deserves a picture. Formulas take complex numbers, vectors, matrices and sums; a matrix moves the plane; vector fields flow; orbits, cobwebs and fractals colour the plane; charts play in steps; a click on a curve asks it questions; and charts can be written in Python or GeoGebra. The 6.0 film: https://www.youtube.com/watch?v=X--vCnK-u7Q

### Added

- **Values in every formula** (`src/values/`). Complex numbers (`-0.8 + 0.156i`, `e^{i\theta}`, `|z|`, `\arg z`, `\bar z`, `\Re z`, `\Im z`), vectors (`(2, 1)`, `\begin{pmatrix} 2 \\ 1 \end{pmatrix}`, `v + w`, `v \cdot w`, `v \times w`), matrices (`[[1, 2], [3, 4]]`, `\begin{pmatrix} ... \end{pmatrix}`, `A v`, `A^{-1}`, `A^T`, `\det A`, `\operatorname{tr} A`), lists (`\{(k, k^2) : k = 1, \dots, 10\}`), sums and products (`\sum_{k=1}^{n}`, `\prod_{k=1}^{n}`, bounds on sliders), `n!`, `\binom{n}{k}` and `\nabla f`. Formulas that use none of them compile exactly as before. The export writes a sum out term by term.
- **`let` lines:** `let v = (2, 1)`, `let A = [[1.5, 1], [0.5, 2]]`, `let $c = -0.8 + 0.156i$`, `let $f(x, y) = x^2 + 4y^2$`: names every formula of the chart can use, in any order, renamed everywhere from their card.
- **Vectors as arrows and lists as points:** `draw v and w as arrows, labelled`, `draw v as an arrow from (1, 1)`, `draw v + w tip to tail`, `mark the points $\{e^{2\pi i k / n} : k = 0, \dots, n - 1\}$, joined, labelled`. 2D and 3D.
- **Sets on an axis** (`src/notes6/`): `mark where $g(x) \le 0$ on the x-axis, labelled` draws the set as a bar with filled and open ends and labels it in set notation, {x ∣ g(x) ≤ 0} = [−2, 2]; `on the y-axis` for a condition in y.
- **Chords:** `draw the chord of g from -1 to 3 at $\lambda$, labelled` draws the chord, the point at λ on the chord and on the graph, and the gap between them (Jensen's inequality).
- **Ask the curve.** A click on a function, a region, a curve, a point, an arrow or a transformed grid, in the editor's preview or in the chart under a block in Live Preview, opens a menu of questions built from what the chart holds: where f ≤ 0, where f and g cross, the extrema, the inflection points, the tangent and the value here, a chord, the area to the x-axis or between two functions, a Riemann sum, Newton's method and the cobweb from here, the corners of a region, the eigenvectors of a transform, and more. Pointing at a question shows its answer faintly; choosing it adds it as a line of the chart (with Undo). Keyboard: `?`, the menu key or Shift+F10 in the editor, Enter on a chart under a block.
- **Hover cards for sets and maps:** sets (`\{x \in \mathbb{R}^n \mid g(x) \le 0\}`), maps (`g: \mathbb{R}^n \to \mathbb{R}`), conditions, intervals, Jensen's inequality, epigraphs, matrices, `A v`, `\det A`, `A v = \lambda v`, recurrences, the logistic map, sums and functions of z. A name a formula uses without defining it comes from the other formulas of the note; without one, the card uses an example and says so.
- **Steps** (`src/motion6/`). `then` before a line starts the next step. Charts with steps get Previous, Play, Next and "Step k of n" under them in notes and over the preview in the editor; the card menu's **Show in step n** puts an object in a new step. The line `frames` (`\axis[frames]`) exports every step side by side; without it the export draws the last step.
- **Step entrances:** when a step comes in, each of its objects enters in its own way: a curve draws itself along its length, an area sweeps in from left to right, points pop in one after another, tangents and eigenvector lines grow out of their point, arrows grow from tail to tip, labels rise in just after their object, vector fields, grids and coloured planes ripple in from the centre, and a 3D surface rises from the floor (0.35 to 0.7 s). Previous fades the step that leaves; Play waits until a step is in. `set entrances = off` turns it off for one chart, the setting **Step entrances** for every chart; under reduced motion objects appear at once. The export, print, SVG files and the AI tools draw the still picture.
- **The animation clock:** objects that move by themselves run only while the chart is on screen, with a Pause button, and start paused under reduced motion. The export, print and SVG files draw a still frame (`set stillTime = 1.5`).
- **Vector fields and rest points:** `draw the vector field $F(x, y) = (y, -\sin x - 0.25y)$, coloured by length, with moving particles and streamlines` and `mark the rest points of F, labelled` (filled when stable, open when not, with their kind).
- **Solutions of systems:** `draw the solution of $\dot{p} = (y, -x)$ through P for t from 0 to 10` in 2D, and in 3D the Lorenz attractor, `coloured by time`. The option `traced` draws a solution or an orbit over time.
- **Linear algebra and complex maps** (`src/linear/`): `draw the grid`, `draw the basis vectors`, `transform the plane by A` (a matrix, `$z \mapsto z^2$`, `$(x, y) \mapsto (x + y, y)$`; in 3D `transform space by B`), `draw the eigenvectors of A, labelled`, `shade the unit square, labelled` (with det A) and `draw the span of v and w`. In a step, a transform moves the plane: (1 − t)I + tA. The tips of î and ĵ and of arrows of let vectors can be dragged, and the numbers in the text follow.
- **Iterate and colour the plane** (`src/iterate/`): `draw the orbit of $z_{n+1} = z_n^2 + c$, $z_0 = 0$, $c = P$, 40 steps` (gradient descent too), `draw the cobweb of $x_{n+1} = f(x_n)$ from 0.2`, `draw the bifurcation diagram of $x_{n+1} = r x_n (1 - x_n)$ for r from 2.5 to 4`, `draw Newton's method for f from 2.5, 5 steps` and `draw the circles of $\sum_{k=1}^{n} ...$, with its wave` (Fourier circles on the clock).
- **Colour the plane:** escape time (the Mandelbrot set, Julia sets, Newton basins), domain colouring of f(z) and heat maps of f(x, y), in seven colour maps. The GPU (WebGL) paints it live; the CPU paints it with 64-bit numbers in tiles without WebGL and deep in a zoom. The export writes the picture as a PNG beside the `.tex` file (`\addplot graphics`), and Copy LaTeX saves the PNG in the note's attachment folder.
- Every new line has its Full LaTeX command (`\let`, `\draw[vector]`, `\mark[list]`, `\mark[x-axis]`, `\draw[chord]`, `\then`, `\vectorfield`, `\restpoints`, `\solution`, `\draw[grid]`, `\draw[basis vectors]`, `\transform`, `\draw[eigenvectors]`, `\shade[unit square]`, `\draw[span]`, `\orbit`, `\cobweb`, `\bifurcation`, `\newton`, `\colourplane`, `\circles`), a Build tab card, recipes in **+ Add** (sections Values, Linear algebra, Motion, Iterate, Colour the plane), the auto-fit, rename, Japanese texts and a pgfplots export that compiles.
- **Limits** so that no chart freezes a phone: 2000 steps of an orbit, 1000 of a cobweb, 100 of Newton's method, 1000 per pixel of a coloured plane, 60 Fourier terms, 20000 steps of a solution, 100000 terms of a sum. A larger count is drawn at the limit with a note.
- **Python scripts** (`src/python/`): a `python:` line and the lines indented under it are a script that runs inside the plugin, with no Python install and on phones too. A subset of Python with NumPy (arrays, `linalg`, `fft`, `random`) and matplotlib-style drawing (`plot`, `scatter`, `fill_between`, `bar`, `hist`, `quiver`, `contour`, `contourf`, `imshow`, `text`, `legend` and more), drawn in the chart's own look. The names a script sets are names of the chart, sliders are its variables, and `def frame(t):` plays a drawing over time.
- **GeoGebra** (`src/geogebra/`): GeoGebra input lines are chart lines. Paste a construction as it is (`A = (1, 2)`, `c = Circle(A, 3)`, `Polygon(A, B, C)`, `f(x) = x^2`, lists, `Sequence`, `Zip` and more), drawn in GeoGebra's look, and GeoGebra commands work in formulas.
- **Machine learning:** activation functions in formulas as ML notes write them (`\sigma(x)`, `\mathrm{ReLU}(x)`, softplus, GELU, SiLU, softmax, logsumexp), NumPy for models (`svd`, `pinv`, `lstsq`, `cov`, `multivariate_normal` and more), and `frame(t)` pictures, titles and legends, so a network can learn while you watch.
- **Help:** a new home with Start here, New in 6 and topic sections, and new guides for every part of 6.0: linear algebra, dynamics, fractals, Python, GeoGebra and a Machine learning section (activation functions, optimizers on a loss surface, logistic regression, a network that learns, k-means, principal components, overfitting and ridge, a loss landscape in 3D). New Showcase pages: the Lorenz system, the optimizer race, a network that learns, complex functions two ways, Julia and Newton, the logistic map, Fourier circles.
- **3D that turns:** `turning` turns a 3D chart slowly by itself, and `traced` lets a 3D solution such as the Lorenz attractor draw itself.
- **What's new** shows 6.0 in seven live slides: a vector field that flows, the Lorenz attractor in 3D, a network that learns, a matrix that moves the plane in steps, a Julia set on two sliders, a chart you can ask, and the 6.0 film. The film plays from YouTube (`youtube-nocookie.com`) only after a click on Play; nothing loads before that.

### Changed

- **y follows what is drawn:** a chart whose text gives x and no y fits y to what it draws, live. Charts with a y range, charts with no range and JSON blocks are as before.
- **Charts from formulas** keep the note's name of a function (`g(x) = ...` stays g) and write the x range only.
- The AI guide (`docs/ai.md`) and the AI server's instructions list every new line, its Full LaTeX command, its JSON fields and limits, and new rules (names `let` may not take, real and complex square roots, braces in labels, `then`), with checked recipes for Python, GeoGebra and machine learning. `check_chart` reports what every 6.0 object computes.
- The README shows the 6.0 features one at a time, each with a picture, and opens with the 6.0 film.
- **Privacy:** the only thing that can reach the internet is the 6.0 film in What's new, and only after a click on Play.

### Fixed

- `check_chart` and the other AI tools accept sets on an axis and chords (`axisSet`, `chord`).
- Set labels without MathJax read `\mid` as ∣ and `\mathbb{R}` as ℝ.
- Rest points on the border of the view keep their marker but no label.
- Particles of a field with a pole (the flow around a cylinder, 1/r²) no longer draw long straight streaks across the chart.
- 6.0 objects in 3D charts get their cards in the Build tab.
- A line the AI tools rewrite keeps its comments.

## [5.2.6] - 2026-11-23

### Fixed

- **PDF exports and printouts show charts without their sliders:** the slider strip under a chart in a note is a control that works only in the note, but a PDF export (Obsidian's Export to PDF or an export plugin) and a printout showed it under the chart. A chart now prints as it stands, at the values the sliders have; in the note the strip stays.

## [5.2.5] - 2026-11-18

### Added

- **A 3D box with lengths of your own:** in the editor, Chart, 3D view, **Box** has a third choice, **Custom**, with the three lengths of the box, x : y : z. A box such as 1 : 2 : 0.6 shows a surface over a long range and still shows its heights. Custom starts from the box as it is (from Proportional, the proportions of the ranges), so nothing jumps. In the chart words it is the line `box 1 x 2 x 0.6`, in Full LaTeX `plot box ratio={1 2 0.6}`. The LaTeX export draws the same box.

### Changed

- **The 3D box fills the chart:** the preview sizes the box by its outline as the view shows it, as the PDF does. A long or flat box now fills a wide chart; before, it had the size of a cube and left space empty. While a long box turns, it grows or shrinks so that it always fits. A cube in the default view keeps its size.

## [5.2.4] - 2026-11-17

### Fixed

- **The plugin loads after an update or after it is turned off and on:** Obsidian stops cleaning up a plugin at the first step that fails. The step that removes the handler for `easy-tikz` blocks could be skipped, and the next load failed with "Code block postprocessor for language easy-tikz is already registered". Every cleanup step now runs, a load replaces a handler that an earlier load left, and a load that is turned off while it reads its settings stops. If a plugin that renders `tikz` blocks is installed, it keeps them, and the rest of this plugin loads.

## [5.2.3] - 2026-11-17

### Added

- **A video tour at the top of the README:** 70 seconds in Obsidian, with sound. A plane typed in a note becomes a chart under the pointer, a chart block shades the area under a curve, the editor adds a Riemann sum, moves the tangent and drags a label, + Add builds a 3D surface from a template that turns and zooms, and a Help guide is clicked through. The plugin is the same as in 5.2.2.

## [5.2.2] - 2026-11-17

### Fixed

- **3D charts turn smoothly at any speed:** a drag in the editor's 3D preview, or in the card of a formula in a note, turns the chart by fractions of a degree while the drag runs and ends on whole degrees. Before, each step was rounded to a whole degree, so a slow turn moved in jerks, and in the card a very slow drag did not turn the chart at all.

## [5.2.1] - 2026-11-16

### Fixed

- **LaTeX in quoted labels keeps its backslash:** a label, title or legend typed in the chart text as `"$\theta$"`, `"$\frac{1}{2}$"` or `"\textbf{A}"` now reads as written. Quoted text used JSON escapes, so `\t`, `\f`, `\n`, `\b` and `\r` turned into control characters. A backslash before two or more letters now starts a LaTeX command, and the chart text writes such labels with one backslash. Labels written earlier with two backslashes (`"$\\theta$"`) read the same (`src/text/quote.ts`).
- **The underline under formulas follows an update at once:** after an update, or after the plugin is turned off and on, notes open in Live Preview check their formulas again. Before, the old underline stayed until the note was opened again or Obsidian restarted. Windows that were open before the plugin loaded also get the underline.
- **Help and Build cards wrap their text with any theme:** the reference topics of the Help (Quick start, Sliders, Regions and others) and the example tiles of an empty chart stay inside their cards with a theme that keeps button text on one line.
- A `\theta` inside a quoted label stays `\theta` (the rule that reads `r(\theta)` as `r(theta)` now applies only outside quotes).

## [5.2.0] - 2026-11-16

Charts whose parts follow each other: a slider moves a point, a tangent, a region or a label, and everything that depends on it moves along.

### Added

- **Showcase: 8 interactive charts** (`src/guides/showcase.ts`), as guides in the Help (a new category, in English and Japanese) and as examples in the editor (the empty Build tab and the editor's menu):
  - **Shade under a tangent:** the tangent to 1/x cuts a triangle from the axes; drag the point and the area stays 2.
  - **The largest rectangle under a parabola:** the rectangle follows its corner; the title finds the largest area.
  - **The mean value theorem:** the secant from A to B and the parallel tangent at C, which follows B.
  - **Taylor polynomials of sin(x):** a slider raises the degree.
  - **A gradient on level curves:** a point, the level curve through it and its gradient arrow.
  - **Two lines and their crossing:** turn a line; the crossing and the angle follow.
  - **A ladder sliding down a wall:** its middle point stays on a quarter circle.
  - **A throw at an angle:** the path, its top and where it lands follow the angle.

## [5.1.3] - 2026-11-16

### Added

- **Fill the view** (`src/ui/functionCards.ts`). The Domain of a function y = f(x) is a switch: **Fill the view** (the curve runs over the whole visible range, also after you pan or zoom) or **Own range** (the field, filled with the range shown now). Before, an empty field meant the visible range, and nothing on the card said so.

### Changed

- **+ Add fits the view.** A function, template or shape added to a chart whose ranges you have not set yet fits the view to what it draws, as the first formula you type already did.
- **The built-in curves fill the view**: the templates (parabola, sine, damped wave, ...) no longer set a range of their own.

## [5.1.2] - 2026-11-16

### Fixed

- **The cards of the Help home wrap their text** (`src/ui/help.css`, `src/ui/addpicker.css`). With a theme or CSS snippet that keeps button text on one line, the summaries of Start here, the gallery tiles and the group names of + Add ran out of their cards; they now wrap whatever the theme says.
- **Every gallery tile keeps its chart box at 3 : 2**, so the titles of a row start at the same height; a wide chart made its tile shorter.

## [5.1.1] - 2026-11-16

### Changed

- **The name is Easy Graphs Charts and TikZ.** The Obsidian community directory allows no comma and no `&` in a plugin name, so 5.1.0's name hid the plugin there. The id `easy-tikz`, your notes and your settings stay the same.

## [5.1.0] - 2026-11-16

The plugin is now called **Easy Graphs, Charts & TikZ**. The Help is new: a gallery of real charts, and guides that go one step at a time, each with a live chart and the chart in words. **+ Add** has a search field and groups.

### Added

- **A new Help** (`src/ui/helpPanel.ts`, `src/ui/liveChart.ts`). The home shows Start here, the chart language beside its picture, and a gallery with every guide as a tile of its finished chart, with chips for the categories. A guide goes one step per screen: a live chart with its sliders and play, one or two sentences, and the chart in words with the lines this step added lit. Back, Next and the arrow keys move; **Open in the editor** loads the step on the Build tab. The Help tab uses the whole editor.
- **31 short guides, 7 of them new** (`src/guides/`). Every guide is written again in the chart language with LaTeX formulas, in English and Japanese, at a third of its old length (5,175 words instead of 15,687), and every step has a chart of its own. New: Write a chart in words (a tour of the chart language), Every formula is a chart, Riemann sums, Slope fields, Data and a regression line, Probability, and Charts as SVG files. New categories: Chart language, Calculus, Data and probability.
- **+ Add with search and groups** (`src/ui/addPicker.ts`). A search field (it also knows words such as vector, gaussian or integral), the groups on the left, each item with a line about what it does, and the templates as a group. The arrow keys choose, Enter adds, Tab moves to the next group, Esc closes.
- The guide pages on GitHub show under each step the lines it adds to the chart.

### Changed

- **New name: Easy Graphs, Charts & TikZ.** The plugin id `easy-tikz`, the `easy-tikz` blocks in your notes, your settings and the repository stay the same.
- **Inside `$...$` letters side by side multiply**, as in LaTeX: `plot $f(x) = ax^2 + bx$` is a x² + b x (`src/text/parse.ts`). Names the chart gives itself (a slider called `speed`) stay whole. Without dollars, `ax` is one name as before.
- The Cheat sheet of the Help (the reference section Charts as text) writes its formulas in LaTeX.

### Fixed

- **`numbered` numbered the sign conditions** of a region written in LaTeX (`$x \ge 0$`); like `x >= 0`, they now stay without a number.
- **A Full LaTeX block with data lost its comments** when the editor changed a line: `mark the data` became `\mark{data}`, which reads differently, so the whole block was written anew. It keeps its words now.
- **The AI chart check** reported the slider word `connected` as an unknown field.
- **What's new:** the guide link of the slide on formulas opens the new guide Every formula is a chart.

## [5.0.5] - 2026-11-16

### Fixed

- **Formulas in n, t or k have a chart** (`src/formula.ts`). A formula without x and y charts against its own letter, with the axis named after it: `\frac{2n^2 + n + 1}{3n^2 + 2}` and `a_n = \frac{1}{n}` show n from 0 to 20, as sequences do; `s(t) = \frac{1}{2} g t^2` shows t with a slider g. A value or a condition in that letter (`n = 5`, `n > 0`) stays without a chart.
- **Letters side by side multiply in a LaTeX formula of a chart** (`src/expr.ts`): `$a\sin(bx)$` is a sin(b x) when b and x are known, and the formula follows slider b. Before, it gave "Unknown name 'bx'". A formula without LaTeX commands keeps the plain rule (`ax` is one name, with a quick fix).
- **The drag in a formula card turns a surface as the editor's preview does**: the same direction and speed, and the setting Invert vertical drag in 3D counts.

## [5.0.4] - 2026-11-16

### Fixed

- **The dotted line runs under the rows that open a chart.** In a block of rows (`aligned` and the like), each row with a chart has its own line, and a row without one has none. Before, the line ran under the whole block (or only its last row). Over the block outside a row, no card opens.
- **The line goes under the whole formula**, also under the lower part of a fraction (`1/x`), not through it.
- **No chart for identities and conditions** (`src/formula.ts`). An equation that holds everywhere (`ln(x·y) = ln(x) + ln(y)`, `cos(x+y) = cos(x)cos(y) − sin(x)sin(y)`, `e^x·e^{−x} = 1`) drew noise; it now has no mark. The same holds for an equation true nowhere (`x² + y² = 0`), a condition on one variable (`x > 0`, `|x| < 1`) and a formula with the imaginary unit (`e^{ix}`).
- **`\arcsin`, `\arccos`, `\arctan` and `\cos^2(x)`** read as functions (`src/latex.ts`); before, they had no chart.
- **A saved default chart for formulas** (Settings, Default chart for formulas) no longer turns surfaces into thin columns: its 3D view counts only when the default is a 3D chart, so formula surfaces keep the cube box. Its line colour goes to the first function only; further functions keep their own colours.

## [5.0.3] - 2026-11-16

### Added

- **The row under the pointer** (`src/ui/formulaHover.ts`). In an aligned block (`aligned`, `align`, `gather`, `split`, or rows split by `\\`), the card charts the row you point at.
- **Move the chart in the card.** The wheel zooms (a 2D chart about the pointer), a drag pans a 2D chart or turns a 3D surface, and a double click goes back. **Insert chart** writes the view you see. A card you used stays open until you click outside it, press Esc or open another formula.

### Fixed

- **The card shows the right formula** in Live Preview. A `$$` block over several lines could open the card of a later formula, and a formula in a callout had no mark and no card.
- **Which formulas have a chart** (`src/formula.ts`). Signs typed as Unicode (·, ×, −, ≤, ², Greek letters) read as LaTeX; a sum (Σ) or a word in the formula (für) means no chart. `f(x) = y` and `f^{-1}(y) = x` name a value and have no chart (before: a surface). Two definitions in one line (`f(x) = ..., g(x) = ...`) draw both. A formula is marked only when its chart draws without an error, so every marked formula opens.
- **The dotted line** also shows under display formulas (`$$...$$`) that have a chart.

## [5.0.2] - 2026-11-16

### Fixed

- **Which formulas in a note have a chart** (`src/formula.ts`). A function of x_1 and x_2 is a surface now, with x_1 and x_2 on the x and y axes (`2x_1^2 + x_2^2 - 2x_2 + 1`, `-x_1x_2`); a third variable (x_3) has no chart. An optimisation problem charts its objective (`\min_{x \in \mathbb{R}^2} ...`, `\underbrace{min}_{x \in R^2} ...`), and an equivalence (`\iff`, ⟺) draws both sides, each in its own colour. `f'(x) = 2x` is a function. Matrices, transposes (`x^\top A x`), gradients, sums, factorials, sets and `f^{(n)}` are no longer marked or charted, and a lone letter (`$a$`) is no chart.
- **Formulas in tables in Live Preview** open their own chart; before, a table's formulas all read as the first one, so most showed no chart.
- Charts of surfaces from formulas are coloured by height (Viridis).

## [5.0.1] - 2026-11-16

### Fixed

- **A letter before a function in a LaTeX formula multiplies it** (`src/latex.ts`). `a\sin(bx)` drew the arcsine (`asin`), and `a\cos\theta`, `x\ln x` or `k\sqrt{x}` gave an unknown name; the chart of such a formula in a note also left out the slider of that letter. They now read as a·sin(bx), a·cos θ, x·ln x and k·√x, as in LaTeX. The same holds for `\frac` and text commands after a letter.
- **The link button of a slider in a note** showed when one chart was drawn twice (Reading view and Live Preview of the same note). It now shows only when another chart of the note has a slider of that name.

## [5.0.0] - 2026-11-16

Every formula in your notes is a chart, and LaTeX is the language you write charts in. Sliders connect across the charts of a note, charts can live as SVG files, and four new kinds of pictures join functions and regions: data with a regression line, probability, Riemann sums and slope fields.

### Added

- **Every formula is a chart** (`src/formula.ts`, `src/ui/formulaHover.ts`). Rest the pointer on a `$...$` or `$$...$$` formula in Reading view or Live Preview (also in lists, callouts and tables; on a phone, tap it): a card opens with the formula, what it is (function, surface, polar curve, curve, region), its chart and a slider for each letter. **Insert chart** writes the block under the paragraph, **Open in the editor** opens it first. The command **Plot the formula at the cursor** and the right-click item **Plot this formula** do the same in the editor. Only formulas that have a chart open it: those that use x, y, z, r or θ and read as a chart.
- **Settings for formula charts:** **Charts for formulas**, **Highlight formulas in notes** (a dotted line under each formula that has a chart, a tint under the pointer), **Sliders in formula charts**, and **Default chart for formulas**: **Edit** opens the editor on a sample chart whose button **Save as default** stores its look (axes, grid, numbers, size, line, 3D view) for every formula card and inserted chart; **Reset** goes back.
- **LaTeX math in charts** (`src/latex.ts`). Formulas can be written in dollars, as in a note: `plot $f(x) = \frac{1}{2}x^2 - 2$ in blue`, `shade where $x + y \le 4$ and $x \ge 0$`, `plot $r(\theta) = 1 + \cos\theta$`. The plugin writes LaTeX formulas back in dollars and plain formulas as they are; charts from 4.x read and print as before. Drag to edit changes the numbers of plain formulas.
- **Full LaTeX** (`src/text/full.ts`, setting **Chart language**). New charts can be written as pgfplots-style commands inside `\begin{chart} ... \end{chart}`: `\axis[xmin=0, xmax=5]`, `\slider[min=0, max=15, start=6]{c}`, `\plot[blue, thick]{f(x) = x^2}`, `\shade[numbered]{x + y \le 4, x \ge 0}`, `\node[at={(3, 1.2)}]{optimum}`. Both forms are always read; a block keeps the form it has. Problems point at the line and column of the block.
- **Connected sliders.** `slider a from 0 to 2, connected` in two charts of a note: moving `a` in one moves it in the other. The link button at the end of a slider row in the note switches it (shown when another chart of the note has a slider of that name); in the editor it is **Connect with others** in the slider's options. The note never changes when a slider moves.
- **Charts as SVG files** (`src/svgFiles.ts`, setting **Charts as SVG files**, off by default). Every chart of a note also lives as an SVG file in the attachment folder (`Week 3 · chart 1.svg`), white with the light theme's colours, rewritten only when its picture changed. Obsidian Publish and GitHub show it where the plugin does not run: embed it with `![[Week 3 · chart 1.svg]]`. The command **Save the charts of this note as SVG files** writes them at once.
- **Data and a regression line** (`src/beyond`). `use the table above` reads the Markdown table above the block (the first two numeric columns, or `columns hours and score`), and the chart follows when the table changes; `data (1, 52), (2, 55)` writes the points in the chart. `mark the data`, `draw the data as bars`, `draw the data as a line`, `draw its regression line, labelled` (y = mx + b and R²).
- **Probability.** `plot the normal distribution with mean 0 and sd 1`, `plot the binomial distribution with n = 10 and p = 0.4`, and `shade $P(-1 \le X \le 1)$, labelled` (also `P(X \le b)`, `P(X \ge a)`, `X = k`), with the probability in the label.
- **Riemann sums.** `draw the left Riemann sum of f from 0 to 2 with n parts, labelled` (left, right, middle) and `draw the trapezoid rule of f ...`, with the sum and the integral in the label; the parts can be a slider.
- **Slope fields.** `draw the slope field of $y' = x - y$` and `draw the solution through P`, which follows when P moves.
- Each new picture has its card and recipes in **+ Add**, chart words, auto-fit and a pgfplots export that compiles.
- **What's new** is a slideshow: one feature per slide, each with a live chart, Back and Next, and a last slide with version 4.

### Fixed

- A slider used in a LaTeX formula is a dependency of that formula (its extrema, fills and labels follow the slider), and renaming the slider renames it in the formula.

### Changed

- The README shows the 5.0 features one at a time, each with a picture.

## [4.10.0] - 2026-11-10

Axis numbers your way, and copied images on white, as asked for in issue #5.

### Added

- **Axis numbers** (`src/ticks.ts`; Chart, Axes, one row per axis, z in 3D): **Auto** as before, **Every** a step (a formula such as `pi/2`; a step in pi prints its numbers in π: π/2, π, 3π/2), **At** chosen values, each with an optional label in quotes (`a "a", b "b"`; sliders and computed values work), or **Off** (no numbers and no tick marks; the grid stays). The preview and the PDF show the same numbers (`xtick distance`, `xtick` with `xticklabels`, or `xticklabels={}` with the marks hidden). In text: `x numbers every pi/2`, `x numbers at a "a", b "b"`, `x numbers off`. The grid follows the numbers.
- **Setting: Copied images.** Transparent with the theme's colours (as before) or **White**: Copy PNG and Copy SVG get a white background and the light theme's colours, so a picture copied in a dark theme reads on paper.
- **What's new** opens once more with these two.

## [4.9.0] - 2026-11-03

Solid surfaces in 3D: the preview paints in the right depth order and draws its box like the PDF, the grid shows in 3D, and two sliders fade the grid and the mesh lines.

### Fixed

- **Depth order in the 3D preview** (`src/renderer3d.ts`, `src/box3d.ts`). The preview painted the nearest parts first, as if the camera were below the chart, so far parts covered near ones: a floor over a plateau, back edges over a solid surface. It now paints far to near with the camera the export uses, for surfaces and planes alike, and a surface at 100 % opacity hides everything behind it. The facets of a solid surface also close the hairline seams between them, so no background shows through.
- **The 3D box as pgfplots draws it.** The outline and the edges at the back; the three edges at the front corner are left out, so no line crosses a surface. The back and front edges had been swapped.
- **Tick numbers outside the box:** z on the left outline, x and y on the front edges of the floor, as in the PDF. The z numbers had sat on an edge through the middle, on top of the surface.
- **Guide pictures on GitHub:** in four guides (Your first chart, Parametric and polar curves, Shade the areas between two curves, Surfaces in 3D) the pictures had caught the curves while they drew themselves. The guide builder now turns chart motion off.
- The smoke test checks that a solid surface hides what lies behind it.

### Added

- **The grid in 3D.** Major grid and Minor grid draw on the floor and the back walls, under the surfaces, in the preview and in the PDF (`grid=major` or `grid=both`); both had left it out in 3D.
- **Grid opacity** (Chart, Grid): 0 to 100 %, for 2D and 3D, in the preview and the PDF (`grid style={draw=black!50, draw opacity=...}`, minor lines at half). 50 % is the old look and writes nothing new. In text: `grid opacity 0.3`.
- **Mesh lines** on the surface card: the opacity of the lines on a filled surface, from none (a smooth surface) to full, hidden while Wireframe is on. 40 % is the old look of the preview. In text: `mesh 0.2`. Values outside 0 to 1 are a problem.

### Changed

- **What's new** opens once more, and calmer: the three 4.9 items, the live chart beside the lines it is written in, and the rest of version 4 (18 items, with sliders, calculations and AI) closed under **Earlier in version 4**. It fits without scrolling.
- **Mesh lines of a colour map** are a darker shade of each facet (pgfplots' own `mapped color!80!black`) instead of light grey, which read as holes on dark colours.
- **The PDF of a filled surface** draws its facet lines at the Mesh lines opacity (`fill opacity` for the surface, `draw opacity` for the lines; they had taken the surface's opacity), and at 0 % a smooth surface (`shader=interp`). 2D exports and charts without a surface are unchanged.

## [4.8.0] - 2026-11-03

Colours by height, a fit that picks round ranges for everything drawn, and cubes for new 3D charts.

### Added

- **Colours by height** (`src/colormaps.ts`): six colour maps for 3D surfaces, Viridis, Heat, Cool, Diverging (blue below z = 0, white at 0, red above), Rainbow and Greyscale. The surface card has a row **Colours by height** with a swatch for each; the default stays your colour, light to dark. The preview and the LaTeX export use the same colour stops (pgfplots' `viridis`, `hot2`, `cool`, `jet` and `blackwhite`, Diverging as a `colormap` of its own). Choosing a colour in the card's header goes back to that colour. In text a map is written like a colour (`plot z = x^2 - y^2 in viridis`), in JSON it is the surface field `colormap`, and a map on anything but a surface is a problem. AI apps find the maps in the guide and the checker.
- **The line `cube`** in a chart's text: a 3D box that is a cube whatever the ranges (`boxAspect: "equal"`).

### Changed

- **Auto-fit** (`src/fit.ts`), for the first formula, the preview's fit button and Chart, Auto-fit: round ends on a nice step of about a twentieth of the span (`-25` to `25`, not `-27.011` to `27.011`), holding everything the chart draws: functions and surfaces, points (computed ones too), labels, segments, arrows, and the regions and level curves that are bounded. 0 is taken in when it is near, and a range that is nearly symmetric becomes symmetric. A curve is cut at its 1st and 99th percentile only when it runs off to an asymptote. A function without a domain goes on forever, so x stays and y is fitted over it; when everything drawn goes on forever, a message says there is nothing to fit. Fitting twice changes nothing.
- **The fit button** in the preview's action pill is now called **Fit ranges to the chart**.
- **New 3D charts start in a cube box.** Switching a chart to 3D before it holds anything 3D makes its box a cube; switching back right away restores the box it had. Charts that are already 3D keep their box, and Proportional is one click away in Chart, 3D view.
- **Guides:** Your first chart, Parametric and polar curves, Shade the areas between two curves, and Surfaces, planes and points in 3D show the ranges the new fit writes. In the 3D guide, the second step compares Cube with Proportional.
- **What's new** opens once more: "New in 4.7 and 4.8" names colours by height first.

## [4.7.0] - 2026-10-30

The interface in your language. Menus, settings, messages and the 24 guides in the Help tab follow the language Obsidian is set to, with Japanese as the first one besides English, as asked for in issue #4.

### Added

- **Japanese** (`src/i18n/ja`, `src/guides/ja.ts`): the 1,397 texts of the interface (the editor and its preview, the Build cards and the + Add menus, the Chart, Code, Help and AI tabs, the Sliders dock, settings, notices, dialogs, drag tips, problem messages, chart words and What's new) and the 786 texts of the 24 guides. Every translation keeps the values of its English text, and every guide keeps its code spans (tests).
- **Setting: Interface language.** Follow Obsidian (default), English or 日本語. A language Easy TikZ does not have yet shows in English; command names change after Obsidian restarts.
- **A guide for translators** (`src/i18n/README.md`): how texts are keyed (`t(key, values)` with named places and plural forms), what stays English, the Japanese style and a glossary.
- **What's new** opens once more: "New in 4.6 and 4.7" names the interface in your language first.

### Changed

- **What stays English:** formulas, the chart language (your own words for it are in Settings, Chart words), the exported TikZ, everything the AI server answers to AI apps, and the guide pages on GitHub.
- **Problem messages** quote names as 「k」 in Japanese; the editor still jumps to the offending name.
- **Undo notices** take their subject from the change itself, not from the words of its label.
- **Example titles** come from one place (`src/migrate.ts`) for the editor, the Build tab and the Help tab.
- `main.js` keeps Japanese text as UTF-8 (`charset: 'utf8'` in esbuild).
- The smoke test checks the editor, a note's problem line and the settings in Japanese.

## [4.6.0] - 2026-10-19

Your own chart words. Every piece of the chart language can get your own words, in your language or your own terms, and one word of your own can stand for several options. The built-in words keep working beside yours; the editor and the AI tools write yours. Charts that used a word you change later are offered for rewriting.

### Added

- **Chart words** (`src/text/words.ts`, Settings, Chart words, **Edit words**). About 80 pieces in four groups: lines (`show`, `plot`, `shade`, `draw`, `mark`, `write`, `slider`, `title`, `size`, `axes`, ...), phrases (`from`, `to`, `and`, `where`, `between`, `starting at`, `the maximum of`, `the region`, `an arrow`, `the level curves of`, ...), options (`in` before a colour, `dashed`, `thick`, `numbered`, `with its tangent at`, `labelled`, `with coordinates`, ...) and colours. Each takes several words (the first is the one written). The two pieces that are both the built-in `in` (before a colour, before a region) are told apart by what follows, so `en rouge` and `dans R1` work. Words are read where their pieces go: a formula, a name the chart defines, a function call, a title, a label in quotes and comment lines stay as typed. A word belongs to one piece only and never to a name formulas use; the window says when a word clashes. Problems still point at the column as typed.
- **Bundles:** a word of your own for several options (`objective` = `in red, dashed`), written like any option.
- **Write charts with:** your words (default) or the built-in ones, for Insert into note, Save changes and the AI tools. Lines you did not change keep their words.
- **Rewrite charts after a change** (`src/text/reword.ts`). When words change, the notes with `easy-tikz` blocks are checked for charts that used a changed word; after a yes (**Rewrite N charts**) only those words are replaced, each chart only when it stays exactly the same chart, comments and callouts kept.
- **Sharing:** **Copy your words** gives them as text (`plot = graph`, `objective := in red, dashed`); pasted into the box, such text is taken over.
- **AI apps** get the person's words with the guide (`get_guide`, `GET /guide`, Copy the guide), so they can read their charts; the built-in words always work for them.
- **What's new** opens once more: "New in 4.5 and 4.6" names your own chart words first.

### Changed

- **The README** names 4.6 first; the reference has a section **Chart words**; the privacy notes say when the plugin reads and rewrites notes after a change of words, and that **Copy your words** writes to the clipboard.
- **Sharper films.** The loops in the README and on the What's new page are 1920 px WebP (they were 960 px GIFs), drawn at twice the pixels, so captions and notes stay sharp on high-density screens. The overview and the drag clip are filmed again with this version. The MP4s stay 1920 x 1080, and the GIFs stay for where WebP does not play. `npm run media:film -- <scene> --scale 2` makes them, with a 3840 x 2160 film beside them; Obsidian's tooltips are off while a film is captured (on a busy machine one could appear in it).

## [4.5.1] - 2026-10-19

The chart under a block you are writing appears when there is something to draw, fading up, and its problems wait until you pause typing. The film §3 Charts as text starts from a note with no chart.

### Changed

- **The chart under a new block appears when there is something to draw.** An empty block, or one whose first line is still being typed, shows nothing under it (no "the block is empty" box), and its first chart fades up as the line becomes whole. A block you come back to shows its chart at once, as before.
- **Problems wait while you type.** The problem line under the chart of a block being edited shows once you pause (0.7 s): a line is wrong at almost every key until it is whole. Its room stays, so nothing under it moves.
- **The film §3 Charts as text** (`docs/media/text.mp4`, `text.gif`) starts from a note with no chart: the block is opened, and the chart appears under it and is built line by line.

## [4.5.0] - 2026-10-19

Charts in plain words, drawn under the block as you type. A line says what it does (`show`, `plot`, `shade`, `draw`, `mark`, `write`), its options read like words, and while you edit a block in Live Preview its chart sits right under it and moves with every key. The editor, the AI tools and the guides write the new lines; every 4.4 line keeps working. The README is now an overview; the reference and the notes for developers have their own pages.

### Added

- **Lines in plain words** (`src/text/parse.ts`). `show x from 0 to 5 and y from 0 to 4.5`, `axes on the edges` (`in the middle`, `in a box`, `no axes`), `with a grid` (`a minor grid`, `a fine grid`), `slider c from 0 to 15, starting at 6, in steps of 0.5`, `plot f(x) = ...` (also `plot y = ...` and `plot sin(x)`), `shade where A and B`, `shade between f and g from x = a to b`, `shade under f from x = 0 to b`, `draw 2x + 3y = c`, `draw the level curves of F at 1, 4 and 9`, `draw an arrow from A to B`, `draw a double arrow from A to B`, `draw a line from A to B to C`, `draw a polygon through A, B and C`, `draw a brace from A to B`, `draw the plane z = h`, `mark (1, 2) and (3, a)`, `mark where f and g cross`, `mark the corners of R1`, `mark the maximum of 2x + 3y in R1`, `mark the integer points in R1`, `mark the integer maximum of 3x + 4y in R1`, `write "text" at (x, y)`. Options follow after commas, and a colour, a range or a `with` phrase also right after the statement: `in red`, `thick and dashed`, `with its tangent at a and its extrema`, `with a legend`, `with the legend "..."`, `from x = 0 to 4`, `for t from 0 to 2pi`, `filled`, `not filled`, `outlined`, `with a dashed outline`, `with constraint lines`, `with coordinates`, `with lines to the axes`, `labelled "..."`, `backwards`, `with 40 samples`. `the region` is the chart's only shaded region (none or several: a problem says what to write instead), and `#` starts a comment. Every form of 4.4 keeps working and means the same, and a `|` still says where the options start.
- **The chart under the block** (`src/live.ts`, `src/text/fences.ts`). While the cursor is in an `easy-tikz` block in Live Preview (Obsidian shows its lines then), the chart sits right under the lines and is drawn again on every change: numbers glide, new objects pop in, and a half-typed line keeps its object's last working version, with the problem line saying what is missing. Half-typed JSON keeps the last chart with the reason under it. Blocks in callouts count. Leaving the block hands the picture to the chart Obsidian draws in the same frame, also with the mouse (the chart stays until the button is up, as Obsidian's lines do). Setting **Chart under the block while you edit** (on by default).
- **Pages:** What's new (`docs/whats-new.md`, every 4.x release), the Reference (`docs/reference.md`, everything the plugin does, by topic) and Developing Easy TikZ (`docs/development.md`). The film §3 Charts as text (`docs/media/text.mp4`, `text.gif`) shows a note in Live Preview with the lines typed in words.

### Changed

- **The editor writes lines in words** (`src/text/print.ts`): Insert into note, Save changes (for the lines whose object changed; the others stay as written), and the AI tools `add_chart`, `update_chart` and `get_example`. A line whose words could be read another way gets its options after a `|`. A line that leans on the lines around it (a name it gets from its place, `the region`) and now reads differently is written out.
- **The README** is an overview, What's new in 4.5 and the guides; install steps are gone (the plugin is in Obsidian's community list), the reference and the development notes moved to their pages.
- **The guides on GitHub** end with their finished chart as lines in words instead of the whole JSON object (2,600 lines shorter), checked to read back as the guide's chart. The AI guide, the Help tab's **Charts as text**, the settings and the guide **Charts in your notes** teach the new lines.
- **What's new** opens once more after the update: "New in 4.4 and 4.5" names the lines in words and the chart under the block first.
- **Charts that move follow the frames.** Glides and pop-ins run on the time of the animation frames, and a glide's first frame is drawn at once, before the browser paints. A chart drawn again in the middle of a glide or a pop-in carries on from where it was.
- `@codemirror/state` and `@codemirror/view` are listed as development dependencies (Obsidian provides them at run time).

### Fixed

- While a line is typed, an object that does not work yet keeps its last working version on screen, and one the text has lost while a line has a problem stays: nothing blinks out between two keys. A slider whose line is half typed keeps its row under the chart.

## [4.4.0] - 2026-10-19

Charts as text. A chart can now live in the note as a few lines of text, one line per object, written the way the math reads, and the editor writes it back line by line. Charts glide to new values and new objects pop in when a block changes, Easy TikZ runs on phones and tablets, and charts take the colours of your theme. JSON blocks keep working as before.

### Added

- **Charts as text** (`src/text/parse.ts`). An `easy-tikz` block that does not start with `{` is text: `view x 0..5, y 0..4.5`, `slider c = 6 in 0..15`, `f(x) = x^3 - 3x | blue, tangent at a`, `shade x + y <= 4, x >= 0 | numbered`, `2x + 3y = c | red, dashed`, `max 2x + 3y over R1`, `crossings of f and g`, `arrow (0, 0) -> (3, 2)`, `text "optimum" at (3, 1.2)`, `plane z = h`, and more. Options follow `|`; any line can start with a name (`R1:`); `%` and `//` start comments. Every field can be written: `set field = value` for the chart, `key=value` options for objects, and `raw tool {...}` lines for what the words cannot say. Problems show under the chart in the note with their line and column ("Line 4, column 9: unknown option").
- **The editor writes text back** (`src/text/print.ts`). Save changes on a text block rewrites only the lines whose object changed; comments, blank lines and their places stay, also when objects are renamed, moved or deleted. New charts are written as text; the setting **Write new charts as** switches to JSON, and a chart you edit keeps the form its block has. Width and alignment from the note's controls become `set displayWidth` and `set displayAlign` lines. Every printed chart reads back as the same chart (what the words cannot say becomes a `set` or `raw` line), and text with a line break is always quoted, so no chart can end its code block in the note.
- **Charts that move** (`src/motion.ts`). When a block changes (in reading view, or when the cursor leaves it in Live Preview), the chart glides from its old picture to the new one: curves bend over, the view zooms, points slide and computed labels count along. Objects new to the picture pop in: curves draw themselves, points pop, regions and labels fade up. The editor's preview pops in new objects too. Setting **Animate chart changes** (on by default); nothing moves when the system asks for reduced motion.
- **Phones and tablets.** The plugin is no longer desktop-only: charts draw in notes on iOS and Android, and the editor fills the screen there. The AI server stays on computers (it needs Node); the AI tab and the settings say so and keep the guide for AI chats.
- **Theme colours.** Chart colours are CSS variables (`--etz-red`, `--etz-blue`, ...) that use the theme's own colours by default, so charts look native and follow light and dark mode without a redraw (3D charts redraw on a theme change). The setting **Chart colours: As in the LaTeX export** pins the fixed colours of the exported figure. CSS snippets can set the variables.
- **Help:** a reference section **Charts as text**. **What's new** opens once more after the update, with the four news first and the live chart's own text beside it.

### Changed

- **AI access speaks text.** The AI guide (`docs/ai.md`) teaches the text form first, with a full reference of lines and options; the JSON field tables stay for `set` lines, options and JSON blocks. Every tool takes a chart as text or JSON; problems in text name their line and column, and text with a code fence inside is refused (line breaks are taken as one kind, so a lone carriage return cannot end the block either). `add_chart` writes the form chosen in the settings (text by default, an AI's own text as written); `update_chart` keeps the form of the block in the note and, given JSON for a text block, rewrites only the lines that changed; `get_example` returns text (`"format": "json"` for JSON); `list_charts` says which form each block has. **Paste the chart** in the AI tab takes text blocks too.
- **Faster to load.** The release build is minified (900 KB instead of 1.5 MB, about 20 % quicker to load at phone speed), and the AI server's code loads only when it starts.

### Fixed

- A function named like a keyword (`line(x) = ...`, `size(x) = ...`) is read as a function.
- 3D shading works with every theme's colours, whatever form the theme writes them in.

## [4.3.1] - 2026-10-19

Clears the warnings of Obsidian's automated review of releases. Nothing changes in how the plugin looks or works.

### Fixed

- **Review warnings.** The local AI server describes the parts of Node's `http` module it uses with its own types, so the review reads it as typed code (52 warnings). Four type casts that changed nothing are gone, the box that measures labels is made with `createDiv`, and waiting for fonts no longer tests a Promise in a condition.
- **No `!important` in the styles.** The hide class wins over component rules by its weight alone, the 3D view takes its measured size through CSS variables (so a 3D chart in a note still fills its box), and the screen-reader-only class uses `clip` instead of `clip-path`.
- **"Dynamic code execution" in the review.** The plugin never runs generated code: the review read the drag solver's method `eval` as JavaScript's `eval`. The method is now called `evaluate`.
- **No base64 call.** The AI server's `render_chart` takes the PNG's data from the browser's file reader instead of `btoa`.

## [4.3.0] - 2026-10-15

Make charts with AI. A new **AI** tab in the editor (next to Help) offers three ways: AI apps on this computer connect to a local AI server and build, check and add charts by themselves; AI chats such as ChatGPT get a guide to paste, and the chart they write comes back with **Paste the chart**; agents working in the vault learn the format from `AGENTS.md` and `CLAUDE.md`. Blocks written by hand or by an AI now render even with comments, trailing commas or a missing `"v": 4`. The block format is unchanged.

### Added

- **AI tab.** Always there, next to Help. Three cards: **AI apps on this computer** (the switch **Let AI apps make charts**, the server's status, **Your app** with the line that app needs and **Copy**, **New token**, and an example request to give the app), **AI chats: ChatGPT, Claude, Gemini** (**Copy the guide**, then **Paste the chart**, which loads the block from the clipboard into the editor, checked, after the usual Replace question), and **AI agents in this vault** (**Add the section**). A link leads to the guide on GitHub.
- **Local AI server** (`src/ai/server.ts`, off by default). With the switch on, the plugin answers on `http://127.0.0.1:27150` (port in the settings) for programs on this computer only:
  - **MCP** at `POST /mcp` (Streamable HTTP, JSON answers, protocol versions 2025-06-18, 2025-03-26 and 2024-11-05). On connect the app gets instructions that point it to the guide.
  - **Plain HTTP** for agents with a terminal: `GET /guide`, `GET /tools`, `POST /tools/<name>` with the arguments as JSON, answering `{"ok": ..., "text": ...}`.
  - **Ten tools:** `get_guide` (the whole guide or one section), `list_examples` and `get_example` (the 6 examples and the finished chart of every guide, default fields left out), `check_chart` (problems, fields the plugin would ignore with a "did you mean", and what the chart computes: where regions are shaded or that they are empty, where curves are drawn, computed points and values, the final text and place of every label, tangent slopes and extrema, the share of each function inside the view; `sliders` checks other slider values), `render_chart` (a PNG drawn by the plugin as the note will show it), `add_chart` (checks, then writes the block into the open note or a named one: below a line with `after`, in place of a placeholder with `replace`, or at the end; a missing note only with `create: true`), `list_charts`, `update_chart`, `export_latex` and `active_note`. Charts with problems are refused and nothing is written.
  - **Safety** (with an independent security review before release): listens on `127.0.0.1` only; the `Host` header must name it; requests with an `Origin` header (web pages) are refused and no CORS header is sent; every request needs the token (`Authorization: Bearer` or `?token=`, compared in constant time) and a POST must carry `Content-Type: application/json` (415 otherwise); one tool call runs at a time, JSON-RPC batches are refused, bodies are capped at 256 KB, at most 16 connections with short header and request timeouts, and an error after start never reaches Obsidian as an uncaught exception. Charts over the limits (50 functions, 50 shapes, 100 labels, 10 surfaces, 50 sliders, 50 conditions per region, 200 levels, 1000 listed points, 2000 characters per field, and functions that call each other so often that one point costs over 1000 evaluations) are refused before anything is computed, so a small request cannot freeze Obsidian. Text fields may not hold TeX that pdflatex would run (`\input`, `\write`, `\def`, `\end{axis}`, ...). Notes are resolved inside the vault: never hidden folders, `..`, `:`, control or direction marks, never instruction files for AI agents (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, ...), only Markdown, written through `app.vault.process`. `after` and `replace` match whole lines outside code blocks and frontmatter only, `replace` only a placeholder line, and answers name line numbers, never the note's text. Every write shows a notice with **Open**, and **Undo** for changed notes. Tokens are masked on screen (Copy copies the real one); a stored token or port that is not valid is replaced when the server starts; switching on and off runs in order, so a quick double click never leaves a server running. The Claude Desktop line pins `mcp-remote` to fixed versions (`^0.1.16`).
- **Settings > AI access:** **Let AI apps make charts**, **Status** with **Restart**, **Port**, **Token** (**Copy**, **New token**), **Connect an AI app** (Claude Code, Codex, Gemini CLI, Cursor, VS Code, Claude Desktop through `mcp-remote`, LM Studio, or any agent with a terminal), **Tell AI agents in this vault** and **Copy the guide for AI chats**.
- **The guide for AI assistants**, [docs/ai.md](docs/ai.md): the workflow, the rules that prevent most mistakes, every field with its default, formulas, labels, computed values, recipes with example ids, three example blocks and the server's API. The plugin bundles it: the server serves it and the AI tab copies it.
- **`AGENTS.md` and `CLAUDE.md` section** (on request): where the server answers, where agents find the token (the plugin's `data.json`; the section itself never holds it), and the guide of the installed version on GitHub when the server is off. Adding it again replaces the marked section and leaves the rest of the files alone.
- **Command** "Copy the guide for AI chats (ChatGPT, Claude, Gemini)".
- **What's new popup:** a highlighted line "New: let AI make your charts" with **Open the AI tab**. The popup's version stays 4.2.0, so it does not open again for people who have seen it; the AI tab is always there for them.

### Changed

- **Blocks written by hand or by an AI.** `//` and `/* */` comments and trailing commas are read (strings stay untouched), and a block without `"v"` that has nothing only a 3.x save had (`documentClose`, 3.x tool types) is read as version 4, so its functions are drawn instead of hidden as in a 3.x block. The AI server's check still asks for `"v": 4`.
- **The editor has five tabs:** Build, Chart, Code, Help and AI. The What's new popup says so.
- **Copy SVG and Copy PNG** share their picture code with the AI server's `render_chart` (`src/svgExport.ts`); what they copy is unchanged.

### Development

- `src/ai/charttool.ts` (checks, examples, minimizing; pure), `src/ai/mcp.ts` (tools and MCP; pure, with a `ChartHost` for the vault), `src/ai/server.ts` (HTTP and the request gate), `src/ai/vaultHost.ts` (Obsidian side), `src/ai/connect.ts` (token, connection lines, agent section), `src/blockjson.ts`, `src/ui/aiPanel.ts`, `src/ui/ai.css`. `docs/ai.md` is bundled as text (esbuild loader `.md`, also in the test runner and the media toolkit).
- **`tests/ai.test.ts`** (23 tests): the guide's blocks render cleanly; every example survives minimizing unchanged; the checker reports what an assistant gets wrong (unknown fields, a missing `"v"`, `ax`, colours outside the palette, wrong tool types, missing references) and what a chart computes; MCP initialize, notifications, unknown methods and `tools/list`; every tool against an in-memory vault, including placeholders, headings, callouts, refused charts, notes outside the vault and new notes only with `create`; the security review's cases (whole-line matching that never quotes the note, instruction files, the size and cost limits, TeX that pdflatex would run, batches and malformed JSON-RPC, strings written exactly); the request gate (token on every route, `Origin`, `Host`); connection lines and the agent section; comments, trailing commas and the version 4 rule for blocks without `"v"`. `tests/whatsnew.test.ts` covers the new popup line.
- **Smoke test** (`npm run media:smoke`): 7 new checks of AI access in the real app: off by default, the token, JSON-only and web-page refusals, MCP initialize and the tool list, `check_chart`, `render_chart` returning a PNG, `add_chart` into a note that then renders (and no note made without `create`), and switching it off. The popup now has 10 items.
- **Media toolkit:** `obsidian.log` records how an isolated Obsidian exited (code and signal).

## [4.2.0] - 2026-10-14

A "What's new" popup for everyone who updates to version 4, and four guides on live calculations and sliders, which bring the Help tab to 24 guides. The README now opens with a new hero picture and a new overview film, and shows drag to edit as a page and a short film, all made by two new media pipelines. The block format is unchanged.

### Added

- **A "What's new" popup.** It opens once after an update and shows what version 4 brings, then stays away.
  - **What it shows.** The title "Easy TikZ 4" and one line, then a live chart: the Tangent explorer example (`x^3 - 3x` with its tangent at slider `a` and the slope as the title) plus the area between the curve and its tangent, shaded and labelled with its size `27a^4/4`. Drag `a` or press play and the tangent slides while the slope and the area are recalculated; the area vanishes at `a = 0` and changes sides with the sign of `a`. Beside the chart: live sliders, live calculations and sliders in notes, each with a link to its guide, and the six lines the chart is made of. Below: the rest of version 4, one line each. The buttons are **Try an example** (opens the editor on the chart, with the slider where you left it), **Open the guides** and **Close**.
  - **Who sees it.** People who updated: the plugin had stored data before (everyone who changed a setting or saved a template in 3.x, and everyone who opened the editor in 4.0 or 4.1), or it has none but the vault holds an `easy-tikz` block. 3.x wrote its data file only after a settings change, so most 3.x users have charts in their notes and no data: with no stored data the plugin looks through the notes once the layout is ready, notes with code blocks first, and stops at the first block it finds (also in a list, a callout or a blockquote, and with `~~~` fences). A new install has neither, never sees the popup and records it as seen.
  - **Seen once.** The popup is recorded as seen as soon as it opens, so a quick close or a crash never shows it twice. The record is the version of the popup's content (4.2.0), not of the plugin: a later release shows it again only if it has something new to say. Nothing is written while the plugin loads (a new install stores its record after the look through the notes), and a data file that exists but cannot be read is left on disk as it is.
  - **Open it again** with the command **Show what's new in version 4** or the link **What's new in version 4** on the Help home; from the Help tab its buttons act on that editor, and **Try an example** asks before it replaces a chart you are working on. The new setting **Show what's new after updates** (on by default) switches the popup off.
  - **Drawn by the plugin, offline.** The chart uses the renderer of charts in notes and loads nothing from the network; the slider stays inside -1.1 to 1.1, where the shading fits the view, also for a typed value. Light and dark theme.
- **Four guides on live calculations and sliders** (29 steps), in the Help tab and [on GitHub](https://github.com/Saiki77/easy-tikz/blob/main/docs/guides/README.md):
  - **Animate a chart with play** (Functions and sliders): a point runs around the unit circle while the sine curve draws itself behind it, from one slider in a points list, a domain, a path and the title.
  - **From secant to tangent** (Functions and sliders): the secant through two points of a curve, their distance `h` on a slider, and its slope approaching the slope of the tangent while `h` plays towards zero.
  - **An area that grows with a slider** (Functions and sliders): the area under a curve from 0 to a slider `b` with its size printed in the region, and the function that adds it up, so the height of one curve shows the area under the other.
  - **Calculate with computed points** (Points, lines and labels): crossing points publish `P1_x`, `P1_x2` and `P1_n`; the guide uses them in the title, in a new point (the midpoint) and in an area formula, and shows what they do while a slider plays, including a line that misses the parabola.
  - The Help tab now holds 24 guides with 171 steps. Sliders that move the picture, Tangents and extrema, Shade between a curve and its tangent, Shade the areas between two curves and Points, intersections and live labels name the new guides under "Next guides". The pages on GitHub come with 29 step screenshots from Obsidian and four thumbnails.
- **`tests/whatsnew.test.ts`** (18 tests): who sees the popup (stored data from 3.x, 4.0 and 4.1, no data with and without charts in the vault, the setting, damaged records, version order), which notes the vault check reads, its text (short lines, no em dash, the highlights of version 4), and its chart along the whole slider: no problem anywhere, the shading inside the view and its label equal to the exact area. The number of guides the popup names comes from the guide list, and the test checks it against the pages in `docs/guides` and the README.
- **More checks of the guides.** `tests/guides.test.ts` (18 tests, was 13) exports every guide chart and checks the numbers each new guide promises (the angle, the slopes, the area, the midpoint). `tests/labels.test.ts` adds six charts of the new guides to the label placement checks. The LaTeX test compiles the finished chart of every guide and the chart of the popup with pdflatex (60 compiles, was 35). In all: 654 tests in 21 files.

### Changed

- **README.** At the top the new hero picture and, right under it, the overview film (its section 2 as a GIF loop, linked to the whole film); then the introduction. "What is new in version 4" shows drag to edit as a page and a 19 second film, then the rest of version 4 as a short list and what 4.2 brings. The Guides section counts 24 guides and shows the four new ones. The first-round feature cards and clips are no longer in the README; their files stay in `docs/media`, where the release posts link to them.
- **Release media.** `docs/media/hero.png` (2400 x 1350), `card-drag.png` (1600 x 1000, now the page "§1 Drag to edit") and the `clip-drag` film (MP4 at 1920 x 1080, GIF at 960 x 540 and a poster, 19 seconds: drag the objective line of the Linear program example, then Shift-turn it about the optimum) are made anew in a math notebook style: graph paper, TeX fonts and notes around real captures of the plugin in Obsidian.
- **Overview film.** `docs/media/overview.mp4` is a new film in the same style (40.5 seconds, 1920 x 1080, 60 fps) in place of the 54 second screen recording: a title card, then "§1 Drag to edit" on the Linear program example (drag the objective line, slider `c` follows from 5 to 9, Shift turns it about the optimum (3, 1) and its equation becomes `2.5x + 3y = c`), then "§2 Dynamics" on the Tangent explorer example with the area between the curve and its tangent added (drag the tangent point from `a = 1` to `a = -1`, press play, the three definitions behind the chart), and an end card. `overview.gif` (960 x 540, 4.6 MB) is a 17.6 second loop of §2, and `overview-poster.png` a frame of it.
- **Media pipelines** in `scripts/media` (development only): `brand/`, the brand kit (graph paper, the TeX fonts of TeX Live, callouts, pointer and page templates, with the proofs of the hero and the drag page), run with `npm run media:brand`; and `cinema/`, films in two passes (a scene is captured in the isolated Obsidian, then edited and composited on a stage page in headless Chromium), run with `npm run media:film -- <scene>`. Both write to a folder of their own, not into `docs/media`. Their tests (`brand/kit.test.mjs`, `brand/math.test.mjs`, `cinema/timeline.test.mjs`) need no app, browser or fonts and run with `npm test`. The npm scripts `media:promo` and `media:video` are retired: `build-promo.mjs` and `build-video.mjs` still make the other cards, the social images and six clips, but never write `hero.png`, `card-drag.png`, `clip-drag.*` or `overview.*` into `docs/media`.
- **Media toolkit and smoke test.** Every capture vault starts with the popup recorded as seen, so no picture shows it, and `pluginData: null` starts a vault without a data file, like a new install. `npm run media:smoke` has 12 new checks (58 in all, about 40 seconds): no popup at the start; data like a 3.x user's shows it once after a reload of the plugin, with its title, its icons and a live chart that follows its slider and play; a typed value stops at the end of the slider; after Close a reload shows nothing; no data file but a chart in a note shows it once, no data file and no chart shows nothing; an unreadable data file stays as it is; the setting switches it off and loading writes nothing; the command opens it and Try an example opens the editor on its chart; the Help tab link opens it and Cancel in the Replace dialog keeps the Help tab.

## [4.1.0] - 2026-10-13

Guides for version 4, in the editor and on GitHub, and the tooling that makes them and the release media from the real plugin. The block format is unchanged. Labels of points, lines and curves are placed anew, in the preview and in the exported code alike: clear of every line and curve, off each other and inside the plot. In the preview, formulas in labels and legends are now drawn at the size they have in the PDF (they were almost twice as large), and a few rough edges that making the guides brought up are fixed.

### Added

- **Guides in the Help tab.** Help now opens on a guides browser instead of the reference: a search field, then 20 step-by-step guides (142 steps) as cards, grouped into Getting started, Functions and sliders, Regions and optimisation, Points, lines and labels, 3D, Notes and export, and Reference. A card shows a live thumbnail of the finished chart, the title, a one-sentence summary, the level (Start here, Core, Advanced) and the minutes it takes.
  - **A guide is one scrolling page.** At the top: what you can do afterwards, links to guides worth reading first, and the finished chart with **Open the finished chart**. Then every step with its text, the things to type as rows with a **Copy** button (each row says where it goes: "R1, condition 2"), a tip, the chart as it looks after that step, and **Open this step in the editor**, which loads that chart and asks before it replaces a chart you are working on. At the end: next guides, and a link to the same guide with screenshots on GitHub.
  - **The guides.** Your first chart; Write formulas that work; Drag shapes to edit them; Sliders that move the picture; Tangents and extrema; Parametric and polar curves; Shade a region with inequalities; Shade the areas between two curves; Shade between a curve and its tangent; Solve a linear program in a picture; Compare an integer program with its relaxation; Find a nonlinear optimum with level curves; Draw a market with surplus areas; Points, intersections and live labels; Segments, arrows and braces; Surfaces, planes and points in 3D; Charts in your notes; Export to LaTeX; Coming from 3.x; Keyboard, mouse and troubleshooting.
  - **Search** covers the guides and the reference. Every word must match, title matches come first, "optimization" finds "optimisation", and a match inside a step opens the guide at that step, with the keyboard focus on that step's heading. A word counts in full where it starts a word and less inside one, and a query of one or two letters must start a word: "ax" finds the guide about the trap `ax`, not "relaxation". Enter opens the first result, and Escape clears the search without closing the editor.
  - **Drawn by the plugin, not bundled as images.** Thumbnails and step charts are rendered by the same renderers as the preview, when they scroll into view, in boxes of fixed shape so the page does not jump, and in the colours of your theme. Reopening the editor during a session returns to the guide and the position you left.
  - **The reference stays.** The 14 reference sections of 4.0.0 (Quick start, Drag to edit, Writing expressions, ..., Keyboard shortcuts) are listed under "Reference" on the Help home and open as one page at the section you pick, with their **Open example** buttons.
- **The same guides on GitHub**, in [`docs/guides`](https://github.com/Saiki77/easy-tikz/blob/main/docs/guides/README.md): one page per guide and an index by topic. The steps come with screenshots of the plugin running in Obsidian (137 step screenshots, one for nearly every step, and 20 thumbnails), their "Where / Type" tables and their tips, and each guide ends with the finished chart as an `easy-tikz` block to paste into a note. The pages are generated from the data the Help tab uses (`src/guides`), so the two cannot drift apart.
- **`tests/guides.test.ts`** (13 tests): every chart of every guide, the finished one and each step, must load with no problem of any kind; ids are unique, links between guides resolve, step titles have at most eight words, and each "type" row must be accepted by the validator of the field it names.
- **`tests/labels.test.ts`** (29 tests, 600 in total): for the guide steps, examples and states of the Linear program example where labels were struck, stacked or clipped, no label box may meet a stroke, a function curve, a marker or another label, and every label must lie inside the plot frame. Further tests cover two labels of one point, labels that slide along their curve, the same placement with and without a cache and after a gesture, labels that hold still during a gesture, the time of the label pass, the shift in the exported code, and centred 3D labels on an edge of the box.
- **A media toolkit for development** (`scripts/media`, not part of the plugin, no new npm dependencies). It starts a second Obsidian next to your own, with its own profile, a throwaway vault and its own debugging port, builds the plugin from the current sources into that vault, and drives it through the DevTools protocol with real mouse and keyboard events: open the editor, load a chart, hover, drag and Shift-drag in math coordinates, type, move sliders, insert into a note, take screenshots at 2x, and record videos frame by frame with a drawn pointer and a caption bar. Your own Obsidian, its profile and your vaults are never opened or written. macOS only for now.
  - `npm run media:guides` writes `docs/guides`.
  - `npm run media:promo` writes the images in `docs/media`: the hero, seven feature cards and three social images. They are composed as HTML around crops of real captures; the PDF on the export card is compiled by pdflatex from the code in the Code tab.
  - `npm run media:video` writes the videos in `docs/media`: a 54 second overview and seven clips of 10 to 14 seconds, each as MP4, GIF and poster frame. Each scenario checks what its caption claims (the formula after a drag, a slider value, that the note file did not change) and fails instead of publishing when the app did something else.
  - A picture is written only when it shows something else than the file already in `docs` (at most 24 pixels may differ), so a run after which nothing looks different leaves the guide pictures, the promo images and the video posters untouched. Videos are replaced whenever they are filmed; the scripts film single scenarios by name.
- **A smoke test in real Obsidian.** `npm run media:smoke` runs about 40 checks that no node test can make, in about 30 seconds: the plugin loads in a brand new profile; the editor opens; every example and every chart of every guide loads with no problem and no status chip; the four tabs show their panels; the figure of a guide step in Help draws its `$...$` labels with their real boxes; a real drag on the objective line of the Linear program example moves slider `c` from 9 to 10.2 and Cmd/Ctrl+Z puts it back; Shift-drag turns the line around the optimum; Escape cancels a drag, also with Shift held; typing a formula and pressing Enter adds a function; Insert into note writes the block and the chart renders with its slider strip; moving a slider in the note does not write the file; a click on the chart reopens the editor and Save changes writes it back; the dark theme draws; nothing is logged as an error. It prints `PASS` / `FAIL` lines and exits with code 1 on a failure, and `npm run media:smoke -- --root` tests the build in the repository root, as a release ships it.
- **Release media** in `docs/media`, all captured from the plugin in Obsidian's light theme: `hero.png`, the cards `card-drag`, `card-sliders`, `card-regions`, `card-notes`, `card-export`, `card-3d` and `card-tools`, the social images `social-1280x640`, `social-1200x675` and `square-1080`, and the videos `overview`, `clip-sliders`, `clip-drag`, `clip-shift`, `clip-areas`, `clip-quickfix`, `clip-3d` and `clip-note`.

### Changed

- **Labels keep clear of lines, curves, each other and the plot frame.** The labels the plugin places itself (point labels, the labels of constraint lines, level curves and segments, `min` and `max`) used to dodge other labels and the strokes of tools only, and a label half outside the plot counted for less than a line through it. So a corner label could sit under the objective line, a level label on the frame, two labels of one point on top of each other, and a point on a function curve had its label on the curve. Now every spot is checked against every line the picture draws: tool strokes, guides, constraint lines, level curves, tangents and the curves of the functions themselves, as well as markers, labels placed before, centred axes with their tick labels, and the plot frame, which a label must stay inside by a small margin.
  - **More spots to choose from.** A point label tries the eight sides of its point, then four more in between (a quarter of its width back over the point), then the same spots one line further out, then two lines. A label of a line or curve first changes sides, then slides along its line to the nearest clear place, and leaves the line last. A spot with nothing through it always wins; when there is none, the one with the least overlap does. Among clear spots, one where a line only brushes the text, or runs between the text and its point, loses to one where nothing comes near.
  - **Two labels of one point** (a corner that is also the optimum) go on different sides, or stand as two lines when only one side is free. `min` and `max` still sit below and above their point, and step aside when the tangent or another curve runs there.
  - **Calm while you drag.** Labels of shapes that stand still are placed first, so a moving line pushes a label aside only when it reaches it. During a slider or drag gesture every label keeps its spot for as long as that spot stays clear; when the gesture ends the picture settles on the placement a fresh chart gets, which is the one the note and the PDF show.
  - **The export follows.** The code uses the same sides. A label that is moved off its point gets `xshift` / `yshift` in pt on its node, which keeps its coordinates. Labels in existing charts can therefore sit on another side than before, in the preview and in newly exported code; nothing in a block changes.
  - Text is measured closer to what is drawn (brackets, commas and digits by their width, one line high), and the placement of the eight labels of the Linear program example takes less than 0.1 ms per frame.
- **3D: a centred label on an edge of the box stands beside the edge.** A text label with Place set to the centre whose position lies on an edge or a corner of the box (the corner of a plane, say: x and y at their limits, z on a slider) had the edge run through its text. It now steps to the side away from the middle of the box, in the preview and in the exported code (`anchor=west` and so on). Labels with a side you chose, and centred labels anywhere else, stay where they were.
- **Tangent explorer shows the slope as its title.** The example had a text label "slope at x = ..." inside the plot, where the tangent ran through it for most slider values, at the start value too. The same live text is now the chart title, and the picture is clean for every value of the slider.
- **Formulas in labels and legends have the size of the PDF.** A label written as `$A_1$` and a legend entry typeset from a formula were drawn 1.8 times as large as a plain label of the same size, so about twice as large as pdflatex sets them: they covered curves and tick labels in the preview that are free in the PDF. They are now drawn at the size of plain text (factor 1.05, which gives `$A$` the cap height of a plain "A"), and the pale backdrop behind a formula on a fill is tighter and as light as the white box the export puts there. Charts with such labels look different in the editor and in notes; the exported code is the same.
- **Find optimum selects its sample objective.** The new points card arrives with the sample `2x + 3y` in the field Objective. It is now selected, so typing your objective replaces it; before, the cursor sat behind it and typing produced `2x + 3yx + 2y`.
- **3D: tick labels no longer print on top of each other, and cuts are finer.** A tick label that would overlap one already placed is left out and its tick mark stays (the two `-2` of the x and y axis at the front corner, the labels of a short axis of a tall, narrow box). A plane is depth sorted against the surface in 48 x 48 cells instead of 24 x 24, which halves the steps of the staircase where a surface pokes through it.
- **Step charts in Help are larger.** A chart in a guide is up to 380 px tall and 460 px wide (was 300 and 440): the labels of a square chart were 8 px text. The level and minutes line of a guide card uses the muted text colour instead of the faint one (contrast above 6:1 instead of about 2.5:1).
- **README** rewritten around the new media: hero, overview video, feature cards, a Guides section, a clip in each matching section, and a Development section that covers the guides, the media toolkit and the smoke test.
- **Release posts** (`docs/release-posts`) rewritten for version 4, with a post for the Obsidian forum added. Each names the media file to attach.
- The Quick start section of the Help reference mentions the guides.

### Removed

- The 3.x media in `docs/screenshots` (five marketing cards with their SVG sources, two demo GIFs and their MP4s). They showed the eight-tab editor of 3.x.

### Fixed

- **A new chart starts with the cursor in "Start a chart".** The field is meant to take the focus when the editor opens on an empty chart, but Obsidian focuses the first button of a modal it opens (the 2D / 3D switch), and the editor took that for the user being busy there: typing a formula right after opening did nothing. The field now takes the focus while the editor opens; switching 2D / 3D or Cartesian / Polar later still leaves the focus on the switch.
- **A press on the preview shows no keyboard focus ring.** The preview takes the focus on a press, for the arrow keys that may follow. After any key press before it (Shift held for a Shift-drag, Enter in a field) the browser drew the focus ring around the whole preview, which came and went during mouse work. The ring now shows when the preview is focused with the keyboard, or as soon as a key other than Shift, Alt, Ctrl or Cmd is used after a press.
- **A new `$...$` label gets its real size without an edit.** MathJax styles the glyphs of a formula only after the chart that first uses it is drawn, so the first drawing measured such a label too small, and nothing drew it again: in the editor a legend or region label sat a few pixels off until the next change, and a chart that was drawn only once kept a 1 px box with the text hanging off to one side. The renderer now reports when a label was measured too early, and the editor preview, charts in notes and the step charts of the guides draw once more as soon as MathJax and its fonts are ready (at most four times in a row).
- **Export: with centred axes the title no longer prints over the y label.** With the axis style "Centred" the label of the y axis stands above the tip of its axis, which is where pgfplots puts the title: when the y axis runs through the middle of the plot (the Tangent explorer example with its new title), the two were set on top of each other in the PDF, while the preview drew the title above the label. The exported code now lifts the title over the label (`title style={yshift=15pt}`).
- **Esc cancels a drag while Shift or Alt is still held.** During a Shift-drag (turn, stretch) or an Alt-drag (no snapping) the key press arrived as Shift+Esc or Alt+Esc, which nothing listened for: the drag went on and was committed on release. Esc now puts every text and slider back with any modifier held, as it already did for a plain drag.
- The Help tab is told when the editor closes, so it drops the charts it had queued for drawing and the Escape handler of its search field.

## [4.0.0] - 2026-10-12

Version 4 is a redesign around four goals: a clearer editor, sliders that move the picture while you drag them, shapes you edit by dragging them in the preview, and more power for complex pictures (several areas between curves, optimisation models) from fewer, more general tools instead of more special-purpose ones. Under the hood, expressions are compiled once into closures, and one scene layer computes every shape for both the preview and the export, so the two can no longer disagree. 3.x blocks are migrated when they render or open; the breaking changes are listed at the end of this section.

### Added

- **A redesigned editor with four tabs: Build, Chart, Code and Help.** The eight 3.x tabs (Graph, Axis, Functions, Tools, Annotations, Grid, Code, Reference) spread related settings over several places and needed a new tab for every kind of tool. **Build** now holds everything you draw as one list of cards (functions, or surfaces in 3D, then "Shapes and marks"); **Chart** holds ranges, axes, grid, export size, note width and the 3D view; **Code** shows the LaTeX; **Help** is the rewritten reference. Every card follows one pattern: colour swatch, a renameable name badge (a rename updates every formula and label placeholder that uses it), a plain-language summary ("Shaded where f2 <= y <= f1, 0 <= x <= 4", "Max of 2x + 3y over R1"), an eye toggle, and a menu with Duplicate, Move up / down and Delete (Alt+Up / Alt+Down move the focused card). The header switches 2D / 3D and Cartesian / Polar; the preview gets a status chip, a coordinate readout and an action pill (Fit, Reset, Grid, Lock pan and zoom, Edit shapes by dragging, 3D zoom); Cmd/Ctrl+Enter inserts or saves. When the editor is narrower than 700 px, or narrower than 900 px and taller than 0.8 times its width, the preview stacks above the cards.
- **Sliders (parameters) that update the preview while you drag.** A slider is a named number usable in every field: formulas, domains, region conditions, point lists, labels and axis ranges. The **Sliders** dock sits under the preview in every tab, with play (sweeps between minimum and maximum, about 4 s each way), editable minimum / maximum and step, rename, and compact pills from five sliders on. A drag redraws on the next animation frame at draft resolution and once more at full quality 150 ms after the last move. Expressions read slider values when they run, so dragging never recompiles anything, and each tool is recomputed only when a slider it uses changes (dragging the objective slider of a linear program redraws the objective line, not the feasible region).
- **Drag to edit: grab a shape in the preview and its numbers follow.** Until now a shape changed only when you typed (text labels were the one thing you could drag): to put a constraint line through a corner, you worked out its right-hand side yourself. In the 2D preview of the editor you can now drag a line, a curve, a point or a text label, and Easy TikZ rewrites the numbers in its formula so that the part you grabbed stays under the pointer. Only numbers are rewritten, with their signs (`-x + 4` dragged down by 6 reads `-x - 2`): your spacing, `*` or no `*` and `≤` stay as you typed them, the card and the Sliders dock follow while you drag, and dragging back to where you started restores the text exactly.
  - **Two gestures.** A plain drag moves. **Shift-drag** reshapes around the pivot ⊕ drawn in the preview: straight lines turn, curves stretch, circles and discs resize around their centre, and a segment turns around its other end. Points, segment ends and labels have no shape to change, so Shift moves them straight (horizontal, vertical or diagonal). Easy TikZ places ⊕ for you and shows it as soon as you hold Shift over a shape: a marked point or a region corner on the line, otherwise the point where a single number does the turn (the intercept (0, 1) for `2x + 1`); for a curve, the point that lets the fewest numbers change (the vertex of a parabola, the origin for `sin(x)`). Pressing or releasing Shift in the middle of a drag switches the gesture without a jump, and the drag stays one undo step.
  - **Which numbers change, in this order.** Sliders first (varying is what they are for; they stay on their step and inside their range), then the numbers you typed (a fraction such as `1/2` counts as one number), and only when those cannot produce the motion, an inserted number: a shift `(x - h)`, an offset `+ k`, a factor or a scale. No more numbers change than the motion needs. A constant exponent never changes (the `2` in `x^2`; a rate inside an exponent, such as the `0.5` in `e^(0.5x)`, is an ordinary number), and neither does a number multiplied by `pi`, `e` or a slider (`2pi` becomes `2pi + 0.3`, not `2.1pi`). A slider that also sets an axis range is left alone, and labels never move sliders, because the chart would move under them. Written values are as round as the screen allows: the roundest number within about 2 px of the pointer. A coefficient that lands on 1 is dropped when you release (`x + 1`, not `1x + 1`).
  - **Look before you drag.** Rest the pointer on a shape and a tip in the corner of the preview shows its formula with the numbers that will change highlighted and anything that would be inserted spelled out (`sin(x - h) + k`, "Adds a shift and an offset"). It also says when a slider is used by other objects. During the drag the tip follows the pointer with the live text and slider values.
  - **What you can grab.** Functions y = f(x) (an extremum marker drags its function, and a tangent slides along the curve when "Tangent at" is a number or a slider); the edges and constraint lines of a region (each belongs to one condition; an edge written with a function, as in `f2 <= y <= f1`, drags that function); the lines, circles and level curves of the curve tool (dragging one level changes its value in the Levels list, Shift-drag reshapes the equation behind all levels); listed points; the ends of a segment, or the whole segment by one of its sides; text labels (a position written as a formula gets an offset: `P1_x` becomes `P1_x + 0.4`). When one side of a curve's equation is the same text as the objective of a points tool (`2x + 3y = c` and the objective `2x + 3y` in the Linear program example), both change together, so the objective line and the computed optimum stay in step.
  - **Computed points stay computed.** An optimum, the corners of a region, intersections and integer points are results, so they cannot be dragged. The tip says what computes them and what to drag instead ("P1 is computed: the max of 2x + 3y over R1", "Drag R1's lines or C1 instead"), and a press on such a point goes through to the line under it, so a constraint line can be grabbed right at a marked corner. The same holds for whatever follows a computed value: an edge at `P1_y`, a tangent at `min`, a segment built from a points tool, and the plain drag of a level `P1_val` (Shift-drag still reshapes its curve).
  - **Snapping, and Alt for fine control.** A moved shape snaps its grabbed point to nearby markers and to the origin, and a moved line snaps so that it passes through a nearby marker (the objective line of a linear program stops exactly on the optimum). Points, segment ends and labels snap to the major grid, and so does the vertex of a moved graph. Turns click into simple slopes (1, -1/2, 5/6, horizontal, vertical), stretches into the factors 1/2, 1, 2 and -1 (mirrored). The tip names each snap ("through P1", "slope -1/2", "on the grid"). Hold **Alt** (Option on macOS) to switch off snapping and the rounding to rounder numbers.
  - **Keyboard.** Click a shape to select it (its card flashes in the Build tab). The arrow keys then move it by about a tenth of a grid step (Shift: ten times as far, Alt: a tenth), presses within one second count as one undo step, Enter (or a double-click on the shape) opens its field with the first number a move would change selected, and Esc clears the selection. Selections and finished drags are announced to screen readers. Hold Space, or use the middle mouse button, to pan from on top of a shape.
  - **Undo for the whole chart.** A finished drag is one step. A bar at the bottom names it ("Turned R1 (2)") and offers **Undo** for 6 seconds, and **Cmd/Ctrl+Z** and **Cmd/Ctrl+Shift+Z** undo and redo up to 50 steps while the chart stays open in the editor. The same history holds arrow-key moves, slider changes made in the dock, Make slider, and deleted cards and sliders, so Cmd/Ctrl+Z also brings back a deleted card (redo covers drags, arrow-key moves and slider changes). In a text field the shortcuts keep undoing your typing. An undo never overwrites a later edit: it restores what still holds the dragged value and says what it left alone ("Undone, except R1 (2), which was edited since"). **Esc** during a drag cancels it and puts every text and slider back.
  - **Make slider.** When a drag changed exactly one typed number, the Undo bar also offers **Make slider**: the number becomes a new slider that starts at that value, with a range from 0 to a round number at least twice it. Drag a line to where it belongs, then turn the number you found into something you can play.
  - **Switching it off.** The pointer button **Edit shapes by dragging** in the preview's action pill turns the feature off and on, and the choice is remembered. Switched off, the preview pans wherever you drag, as in 3.x, and text labels still move. The first time the pointer rests on a draggable shape, a tip explains the gestures once.
  - **Not draggable yet:** parametric and polar curves, the inside of a region (grab an edge or a constraint line), the automatic labels of regions, curves and points, 3D charts (dragging rotates the view) and charts in notes (drag to edit works in the editor preview only).
  - **Examples**, each a row of the golden table in `tests/drag-golden.test.ts`:
    - Slider first: `2x + 3y = c` with the slider `c` at 9, dragged from (3, 1) to (3.3, 1.2). The text stays, and `c` becomes 10.2.
    - A typed number: Shift-drag the constraint `x + 3y <= 6` from (0, 2) up to (0, 2.5). It turns around the corner (3, 1) and reads `x + 2y <= 5`.
    - Inserted numbers: `sin(x)` dragged 0.5 to the right and 0.5 up becomes `sin(x - 0.5) + 0.5`. Shift-dragging its peak from 1 up to 1.5 stretches it from the origin: `1.5sin(x)`.
    - Exponents stay: Shift-drag the edge of the disc `(x - 3)^2 + (y - 2)^2 <= 2^2` from (5, 2) to (5.5, 2). It resizes around its centre to `(x - 3)^2 + (y - 2)^2 <= 2.5^2`.
  - **Tested** by 264 tests in the eight `tests/drag-*.test.ts` files: 44 golden rows (each also checks that releasing causes no jump and that dragging back restores the text byte for byte), 2300 random expressions whose rewritten text must compute the same values as the dragged shape, and solver, hit-testing, session and regression cases.
- **Recipes and examples.** **+ Add** lists 23 recipes in 2D and 7 in 3D in plain words (Area between two functions, Feasible region, Vertical line x = c, Level curves of F(x, y), Intersections of two functions, Optimum over a region, Integer points in a region, Brace with label, Slider, Text label, ...). Apart from functions (surfaces in 3D), text labels and sliders, each recipe is a pre-filled card of one of the five general tools, so a recipe also shows what the tool behind it can do. Six examples (Linear program, Areas between two curves, Tangent explorer, Level curves and a constraint, Market equilibrium, Surface and plane) open from the empty state, the header menu and the Help tab as working charts to change. A new chart opens on "Start a chart": type a formula and press Enter.
- **Inline errors with quick fixes.** A problem appears under its field after a short pause, often with a one-click fix: **Add slider k** for an unknown name, **Use a\*x** for `ax` (which is one name), **Use sin** for `sni(x)`, "Did you mean sin(x)?" for `sinx`. The status chip on the preview lists every problem (errors first) and jumps to the field; a tab containing an error shows a dot. A chart with an error still draws everything else.
- **Undo and autosaved drafts.** Deleting a card or a slider shows an Undo bar for 6 seconds, and Cmd/Ctrl+Z undoes it as well (the chart-wide history is described under Drag to edit). While the editor is open, the chart is saved as a draft one second after each change, so closing the editor by accident (Escape, a click outside) loses nothing: the next time the editor opens it offers "Unsaved chart from 14:32 [Restore] [Discard]". Drafts older than 7 days are ignored, a draft of a chart opened from a note is only offered for that same unchanged block, and Insert / Save clears it.
- **Computed values (derived names).** Every points tool publishes its results under its name: `P1_x`, `P1_y` (`P1_z` in 3D), `P1_val` (objective value), `P1_n` (number of points), and `P1_x2`, `P1_y2`, ... for later points. Any field can use them and they update live, which turns computed results from dead ends into building blocks: an objective line `2x + 3y = P1_val` through the optimum, the level curve that touches a constraint (levels `P1_val`), surplus regions bounded by the equilibrium price `P1_y`, a tangent at `P1_x`. Tools are computed in dependency order, and a circular reference is reported on each tool involved ("circular reference: R1 -> P1 -> R1").
- **Label templates.** Every text (chart title, text labels, region, condition, curve, point and segment labels) can show live values: `{c}` prints with up to 3 decimals, `{P1_val:1}` with 1. Points add `{x}`, `{y}`, `{z}`, `{val}` and `{i}` (`;` separates per-point labels: `A; B; C`), curves add `{level}`, `{{` and `}}` give a brace that is not a placeholder (a LaTeX group), and a placeholder that cannot be computed shows `?`.
- **A richer expression language.** Implicit multiplication (`2x`, `3(x + 1)`, `a x + b`), `pi`, `e`, `π`, `θ`, `ln`, `sec`, `csc`, `cot`, `≤ ≥ ≠`, `and` / `or`, chained comparisons (`0 <= x <= 4` means both hold), functions called by name (`f1(x - 1)`; a bare `f1` means `f1(x)`), and **Axis variables** (Chart > Axes) for models written in `x1, x2` or `q, p`. Apart from chained comparisons (3.19.6 read `3 > 2 > 1` the JavaScript way, as false), everything 3.19.6 accepted still compiles with the same meaning, checked against a corpus of 212 expressions with the values 3.19.6 computed for them (`tests/expr.test.ts`).
- **Formulas in axis ranges, and Equal scale.** Ranges accept formulas and sliders (`xmax = 2a`); pan and zoom leave such axes alone. **Equal scale** (Chart > Axes; always on in polar charts) gives both axes the same units so circles stay round, in the preview and as `axis equal image` in the export.
- **Sliders in your notes.** A chart with sliders shows them under it in the note (up to three rows, then "Show N more", plus a reset button). Moving them redraws the chart live for the current session and never writes to the note; Chart > In your note > Show sliders in note turns the strip off. Problems appear as a muted line under the chart instead of replacing it.

### Changed: tools and migration

- **Eleven tool types condensed into five: Region, Curve, Points, Segment and Plane.** Each 3.x tool did one thing (an area between exactly two functions, a vertical line, a circle, ...) and could not be combined, so a feasible region, three areas between curves or an optimum point had no tool at all. The v4 tools are general:
  - **Region** shades where every condition holds (one condition per row; chains, `and`, `or`): areas between any number of curves, areas under a curve, feasible regions with full-length constraint lines labelled `(1)`, `(2)`, ..., rectangles, disks, unions. Linear conditions give exact polygons; other conditions are traced on a grid with their corners solved exactly.
  - **Curve** draws any equation in x and y (`2x + 3y = 12`, `x = 2`, `x^2 + y^2 = 4`) or the level curves of a formula (levels `2, 4, c`).
  - **Points** marks a list of points, the intersections of two functions or curves, the corners of a region or the integer points inside it, and an optional objective keeps only the best: the continuous optimum over a region (nonlinear objectives and curved boundaries included), the best integer point, the best listed point. An objective that is unbounded within the view, or an empty region, is reported in the status chip.
  - **Segment** is a path through any number of points (formulas, or a points tool's name): line, arrows or closed polygon in 2D and 3D, or a brace with a label in 2D.
  - **Plane** is the 3D plane x, y or z = value, now depth-sorted with the surfaces it cuts instead of painted on top.
- **3.x blocks are migrated when they render or open.** Migration happens in memory: the note is only rewritten when you press Save changes in the editor (the width and alignment controls still patch only their own keys). What it does:
  - Every function gets a stored name. Blank names become `f1`, `f2`, ... by position as before; duplicate, reserved or malformed names are renamed and the references follow. From then on references use names only, so reordering functions no longer breaks them.
  - Legacy tools become v4 tools: `areaBetween` a region `min(f, g) <= y <= max(f, g)` (plus `a <= x <= b` for its domain), `rectangle` a region, `verticalLine` / `horizontalLine` the curves `x = c` / `y = c`, `circle` a curve (a region when filled), `intersection` and `point3D` points, `segment`, `brace` and `segment3D` segments; `plane3D` stays a plane.
  - Tools that 3.x drew nothing for (an area or intersection naming a missing function or one without a domain, a circle with a non-positive radius) are migrated as hidden, so the picture does not change.
  - **3.x functions with an empty domain stay hidden.** 3.x skipped them, while v4 reads an empty domain as "the visible x range". Migration marks them hidden to keep the old picture; they remain callable by name, and the eye button on the card shows them.
  - Label text (title, axis labels, legend entries, text labels, tool labels) was raw TeX in 3.x. It is converted to v4 label text that typesets the same (`50\%` becomes `50%`, `\textbf{EUR}` stays LaTeX), and braces in template fields are escaped so they do not become placeholders.
  - Numeric ranges become strings, and ranges 3.x left blank fall back to the defaults, as 3.x did. The document setup choice carries over as the Standalone document switch.

### Changed: export

- **Standalone document by default.** The export is a complete file (`\documentclass[border=5pt]{standalone}`, the packages and TikZ libraries the picture uses, `\begin{document}` ... `\end{document}`). 3.x had no document class, and turning the document setup off produced code that did not compile. With **Standalone document** off (Code tab) the export is just the `tikzpicture`, preceded by `% Needs: ...` comment lines listing what your preamble must load.
- **Trigonometry in radians** (`trig format plots=rad`). pgfplots evaluates trig functions in degrees by default, so 3.x exports of `sin(x)` (and of any trig inside a polar r(θ)) did not match the preview. Polar and parametric curves are exported with `x` as the variable; 3.x's parametric plots used a `parametric` key and a variable `t` that pgfplots does not know, and did not compile.
- **Colours match the preview.** The palette colours a picture uses are defined inside it (`\definecolor{etBlue}{HTML}{3498DB}`), instead of relying on xcolor's names, whose `green`, `purple`, `teal` and `orange` look quite different. "Auto" (the theme's text colour) exports as black.
- **Steep functions compile.** `restrict x to domain` / `restrict y to domain` (ten view spans around the view) and `unbounded coords=jump` keep `x^3`, `exp(x)` or `tan(x)` on a wide view from stopping pdflatex with "Dimension too large", and curves are split where the preview breaks them (poles, jumps) instead of getting vertical connectors.
- **Legend entries stay with their functions.** Every `\addplot` without a legend entry gets `forget plot`; in 3.x a tangent or extremum plot took the next function's legend slot.
- **Text and formulas are escaped for LaTeX.** Outside math, characters such as `%`, `&`, `#` and `_` print as typed, and `$...$` passes through (details under 2D export below). Formulas reach pgfmath fully parenthesised, because pgfmath reads `^` and `?:` left to right and gives `&&` and `||` the same precedence; `log` is written as `ln`, `%`, `round` and the other JavaScript-only functions are spelled out, slider values are substituted, and functions used by name are inlined (guarded by their domain). Legend entries for formulas are typeset (`\frac`, `\sqrt`, `\le`, ...).
- **Layers like the preview.** Fills sit on pgfplots' axis background layer (`set layers`), below axes, curves, markers and labels, so a marker on an axis (a linear program's corner at (0, 0)) is no longer hidden by the axis line. `clip mode=individual` keeps labels at the border of the plot visible.
- **Shapes are exported from the preview's scene.** Regions, curves, points, segments, braces, tangents and extrema are exported as coordinates computed by the plugin: even-odd fills with holes, and patterns as a hatch over the tint (with `\usetikzlibrary{patterns}`, which 3.x left out). They match the preview exactly but do not recompute if you edit the LaTeX, and `fillbetween` is no longer needed. Paths are simplified to stay within TeX's memory (at most 3000 points per path and 15000 per picture). A function's Fill now exports the area between the curve and the x-axis, as the preview shows it; 3.x closed the curve back to its first point and shaded a different area.

### Changed: 3D export

- The exported picture shows the side the preview shows. 3.x PDFs were mirrored by twice the azimuth.
- The box is sized to the paper with explicit x, y and z unit vectors, so it fills the configured width and height (no `view=`, `width=` or `unit vector ratio`). Ranges a TeX dimension cannot hold fall back to `view` plus `width` / `height`.
- Labels at the edges of the box are no longer clipped (`clip mode=individual`).
- Planes are drawn between the pieces of the surfaces they cut, in the order the camera sees them.
- Dense surfaces share one sample budget, so three or more detailed surfaces still compile. Each surface uses at most 60 samples per axis.

### Changed: 2D export

- CSS colour names export with their CSS values (`lime` is now `00FF00`, not xcolor's yellow-green).
- With middle axes, the axis labels sit beyond the arrow tips.
- The legend uses `\footnotesize`.
- Labels keep their LaTeX: `\textbf{A}`, `\%` and `\alpha` work outside `$...$`, while `%`, `_`, `<`, `|` and a lone `$` print as typed. Region labels are bold.

### Changed: preview

- **A drag on a shape edits it; a drag on empty space pans.** In 3.x a drag in the 2D preview panned unless it started on a text label. Now a drag that starts on a line, curve or point changes its numbers too (see Drag to edit under Added). Drag empty space to pan as before, hold Space or use the middle mouse button to pan from on top of a shape, or switch **Edit shapes by dragging** off in the preview's action pill.
- The preview canvas follows the true paper aspect, with the preview size on its long side.
- Text in the preview is set at the size the PDF uses, so the preview shows the exported proportions.
- Region labels land in the same spot whatever the preview's size.

### Changed: settings and defaults

- **Max 3D samples per axis** now goes up to 120 (was 400). The export uses at most 60 samples per axis anyway, because pdflatex runs out of memory above that, and the preview stays above 30 fps at 120.
- **The minor grid follows pgfplots' `minor tick num`**: the setting is the number of lines between two major ticks, as the export draws them (the 3.x preview divided the major step by it instead).
- **New charts start with an empty title** (3.x started with `My graph: \(\sum\)`).
- **Help replaces Reference**: rewritten for v4, with drag to edit, operators, the implicit-multiplication traps, sliders, every tool, computed values, label templates, optimisation recipes, export notes and keyboard shortcuts.

### Fixed

- **An axis bound of 0 was impossible.** The preview read ranges as `parseFloat(value) || default`, so `xmin = 0` was drawn as -0.5 (and pan and zoom started from the default), while the export used 0. Linear programs, which almost always start at 0, could not be previewed as exported. Each bound now resolves on its own, 0 included, and an invalid bound shows an error on its field instead of silently falling back.
- **Two charts in one note no longer interfere.** Clip paths, fill patterns and arrowheads used fixed SVG ids (`plot-clip`, `arrowhead`), so the second chart in a note could pick up the first one's clip area or patterns. Every render now gets its own id prefix, with one arrowhead per colour.
- **Sliders updated only when released.** Obsidian's slider component reports a change on release, and 3.x then waited another 150 ms. Every slider (dock, Chart tab, card opacity and samples, the strip in notes) now redraws on the next animation frame while you drag.
- **`a(x - h)^2` now means `a*((x - h)^2)`.** A slider in front of a bracket is written like a function call, and the parser applied the power to the whole product: the vertex form of a parabola was read as `(a*(x - h))^2`, so `a` was squared and a negative `a` no longer opened the curve downward. The power now belongs to the bracket only, exactly as in `2(x - h)^2`; write `(a(x - h))^2` to square the product. The same holds for a variable, a constant or a computed value in front of the bracket (`x(x + 1)^2`), while real function calls are unchanged (`sin(x)^2` and `f1(x)^2` square the value). The preview, the detection of linear conditions and equations, the pgfmath export and the typeset legend share the one rule.
- **`-x^2` and the Gaussian template export unambiguously.** The preview reads `-x^2` as `-(x^2)`, as 3.19.6 did, but 3.x pasted formulas into pgfmath as typed, where `^` groups left to right (`2^x^2` is `(2^x)^2`) and very old pgf versions read `-x^2` as `(-x)^2`. The export now writes `exp(-(x^2))`, so the Gaussian template and every other formula draw the same in the PDF as in the preview.
- **The Code tab no longer goes stale or loses edits.** 3.x regenerated the Code textarea on every preview frame (overwriting hand edits as soon as it lost focus), and Copy TikZ copied whatever the textarea held. The Code tab now regenerates only while it is shown. Hand edits are kept, with a banner ("Edited by hand. Chart changes are not applied here." [Regenerate] [Keep edits]), and Copy TikZ copies the edited text only when you edited it, fresh code otherwise.
- **No more error toasts while typing.** A render error raised a Notice on every keystroke; problems now appear under their field and in the status chip. Notices are left for clipboard and file errors.
- **Labels containing `$&`, `$$` or `$'` no longer corrupt the note.** Save changes and the width / alignment controls replaced the block with `String.replace`, which reads those sequences as replacement patterns. Both now splice the note by position through `vault.process`.
- **Enter or Space on a control inside an inline chart opened the editor** (the alignment buttons, for example). The editor now opens only when the chart itself has focus, so the hover controls and the slider strip work from the keyboard.
- **3D:** canvas text was always drawn at 10 px (a CSS variable in `ctx.font` is ignored), and 3D arrows drawn as SVG (charts in notes, Copy SVG) had no heads because they referenced a marker that did not exist. Both fixed.

### Breaking changes and notes

- **Blocks saved with 4.0 are not readable by 3.x.** They carry `"v": 4` and the new tool shapes, which 3.19.x does not draw. Blocks you only view are not rewritten; only Save changes writes the new format.
- **Exported code has a different shape.** Regions, curves and points are coordinates (no `fillbetween`, no `name path`), trigonometry is in radians, colours are `et...` names defined in the picture, normal-size labels are `\small` (3.x: `\normalsize`) and the legend is `\footnotesize`. If you post-process exported code, check it again.
- **Label text is a template.** `{` and `}` in labels now delimit placeholders; write `{{` and `}}` for a LaTeX group and `\{` `\}` to print a brace. Migrated 3.x labels are escaped automatically.
- **`ax` is one name.** With implicit multiplication, `2x` and `a x` multiply, but `ax` is a single name, and `1/2x` means `(1/2)*x`. The error under the field offers the fix.
- **An empty domain means the visible x range** (0 to 2π for parametric and polar curves). 3.x skipped such functions, which is why migrated ones are hidden (see Changed: tools and migration).
- **A drag that starts on a shape no longer pans.** In the 2D preview it edits the shape (Drag to edit). Drag empty space, hold Space, or use the middle mouse button to pan, or switch **Edit shapes by dragging** off to get the 3.x behaviour back.

## [3.19.6] - 2026-07-20

Community-directory review pass: resolves every error and warning from the
Obsidian plugin review bot. No new features; one real bug fix fell out of it.

### Changed

- **Math expressions are now compiled by a built-in parser instead of `new Function`.** The old compiler passed user expressions to `new Function` (JavaScript's cousin of `eval`), which flagged the plugin for "dynamic code execution" and made static review impossible. The new recursive-descent parser compiles the same language - numbers, `x`/`y`, `+ - * / % ^ **`, comparisons/ternaries for piecewise functions, all the bare Math names (`sin`, `atan2`, `min`, …), constants (`PI`, `E`, …), and `Math.foo(...)` member access - into plain closures, so no dynamically generated code runs at all. Two side effects are strict improvements: `-x^2` now parses as `-(x^2)` (the old compiler rejected it outright), and syntax errors carry positions ("Expected ')' … at position 5"). Verified against a 62-case regression suite covering every built-in template, operator precedence, piecewise logic, and error timing.
- **Requires Obsidian 1.13.0 or newer** (was 1.4.0). The settings tab now uses the declarative settings API - entries appear in Obsidian's settings search - and sliders rely on 1.13's always-visible inline value instead of the deprecated `setDynamicTooltip()`. Users on older Obsidian versions keep 3.19.5 via `versions.json`.
- **The editor modal no longer injects a `<style>` element.** It used to carry a bundled copy of the stylesheet and add it to `document.head` on open; the `styles.css` that ships with the plugin (and that Obsidian loads automatically) is now the single source. Also drops the `esbuild-plugin-inline-import` build dependency and shrinks `main.js` by ~10 KB.

### Fixed

- **"Save as" template naming now works.** Both Save-as buttons called `window.prompt()`, which Electron does not implement - the call returned nothing and no template was ever saved on desktop. Replaced with a small in-app naming modal (pre-filled with the expression, Enter to confirm).

### Housekeeping

Review-bot compliance details, no behavior changes intended:

- DOM nodes are created with Obsidian's `createEl` / `createDiv` / `createSvg` helpers instead of `document.createElement(NS)`.
- Static inline-style writes replaced with CSS classes (new `.tikz-hidden` utility) or the sanctioned `setCssStyles()` helper; the 3D surface pool toggles visibility via the SVG `display` attribute. Labels that end up inside the exported SVG intentionally keep inline styles so exports survive serialization.
- `setTimeout` / `requestAnimationFrame` calls go through `window.` for popout-window safety.
- NaN checks spelled as `Number.isNaN(x)` / `Number.isFinite(x)` instead of `x !== x` self-comparisons.
- `SettingsManager.getValue` is typed `<T = unknown>` (was `any`), the last `eslint-disable` is gone, `TikzSetting.defaultValue`/`insertText` take `unknown`, and a dozen now-redundant type assertions were dropped.
- Toolchain: `tsconfig` lib bumped to ES2020 (fixes `Object.entries`/`fromEntries` resolving as error-typed), TypeScript 4.4 → 5.9, `obsidian` typings 0.15 → 1.13.

## [3.19.5] - 2026-07-20

### Fixed

- **Annotation text now renders LaTeX markup instead of showing it literally.** Labels entered on the Annotations tab (2D and 3D, SVG and canvas) were inserted as raw text, so expressions like `$f(x,y,\mu)$` showed up with the dollar signs and backslashes still in them. They now run through `stripLatex()`, the same helper already used for chart titles.
- **Expanded `stripLatex()` LaTeX coverage.** Beyond the original handful of Greek-letter macros, it now expands `\frac{}{}` and `\sqrt[n]{}`, converts `^`/`_` to Unicode super/subscripts where a mapping exists, resolves a large set of operator/relation/arrow/set-theory symbol macros (`\times`, `\leq`, `\to`, `\in`, …), special-cases `^\circ` as a degree sign, and strips `\left`/`\right` sizing and `$` math-mode delimiters.
- **Axis range fields (xmin/xmax/ymin/ymax/…) rejected every attempt to type a leading `-`.** The field validated and reverted its value on every keystroke, so the instant you typed `-` to start a negative bound, `Number("-")` failed the check and the input was wiped before the next digit landed - negative bounds could only be pasted in, never typed. Validation now only reverts invalid input on blur, matching the pattern already used for the tangent-point field.
- **All plot text now uses a single consistent font.** Axis tick numbers, 3D axis labels, and coordinate/tool labels (2D and 3D, SVG and canvas) previously rendered in the monospace font while the title, annotations, and legend used the regular text font. Everything in the plot itself now uses `var(--font-text)`. The Code tab's generated-TikZ textarea and the Reference tab's code snippets are unaffected - those display literal source code and stay monospace on purpose.
- **Annotation cards disappeared from the editor on reopen, even though the labels kept rendering on the graph.** `buildAnnotationsTab()` had no hydration step - unlike the Functions tab, which seeds a card per saved function, the Annotations tab's `addCard()` never accepted a seed and was only ever called blank from the "+ Add label" button. So every fresh modal open (e.g. reopening after Save changes, or clicking a rendered chart to edit it) started with zero cards regardless of saved data; the graph still showed the labels because the renderer reads `settings.annotations` directly, independent of the UI. Existing annotations are now hydrated into cards on open, and the Text field (which never called `.setValue()`) now shows its saved value too.

### Added

- **Custom legend labels for functions.** Each function card's Legend toggle now reveals a "Legend label" field; when set, it's used verbatim for the `\addlegendentry{...}` in both the exported TikZ and the live SVG preview (which also runs it through `stripLatex()`). Leaving it blank keeps the previous auto-generated label derived from the expression.
- **Real LaTeX rendering (via Obsidian's built-in MathJax) for title, annotation, and legend-label text in the 2D live preview.** When one of these fields is a single `$...$` or `\(...\)` wrapped expression, it's now typeset with `renderMath()`/`finishRenderMath()` (the same engine Obsidian uses for `$...$` in notes) and embedded via `<foreignObject>`, instead of the `stripLatex()` Unicode approximation - so `\frac{}{}`, `\sqrt[n]{}`, matrices, accents (`\vec`, `\hat`), `\binom{}{}`, and anything else valid LaTeX now render correctly instead of degrading to flattened or garbled text. Plain prose, mixed text, and unwrapped macros still use the lightweight `stripLatex()` path (new file: `src/mathlabel.ts`). 3D preview and the default (non-custom) legend label derived from a function's expression are unaffected, since raw expression syntax isn't valid LaTeX.
- **Lock pan/zoom toggle for the 2D preview.** New padlock icon in the floating action strip (right edge of the preview). Dragging or scrolling on the canvas silently rewrites xmin/xmax/ymin/ymax, which could undo carefully-tuned axis ranges from an incidental click near the plot (e.g. while dragging an annotation). Locking disables the pan/zoom axis writes without affecting annotation dragging or 3D rotation. Per-session only; resets to unlocked next time the editor opens.

### Notes

- MathJax-rendered labels apply to the live preview only. "Copy as SVG" / "Copy as PNG" exports replace them with the `stripLatex()` Unicode approximation, since a standalone SVG can't carry MathJax's document-level stylesheet (and `<foreignObject>` content would break PNG rasterization).
- Obsidian loads MathJax lazily; the editor now triggers that load on open and re-renders once it's ready, so `$...$` labels typeset correctly even when nothing else in the vault has rendered math yet.

## [3.19.4] - 2026-05-23

### Changed

- Re-released to refresh the public release artifacts. No functional change since 3.19.3.

## [3.19.3] - 2026-05-22

### Fixed

- **Command palette entry registered.** Previously the plugin only added a ribbon icon, so users who hide the ribbon (or just prefer Cmd/Ctrl+P) had no way to launch the editor. Adds an `Easy TikZ: Open editor` command via `addCommand({ id: 'open-editor', ... })`. Reported in #2 by @playerofgames.

## [3.19.2] - 2026-05-22

### Changed

- Minor wording cleanup across the README, CHANGELOG, release-post templates, marketing card text, and source-file comments. No runtime change.

## [3.19.1] - 2026-05-22

### Changed

- **Dropped the `builtin-modules` dev dependency.** Replaced with the Node standard-library import `import { builtinModules as builtins } from "node:module"` inside `esbuild.config.mjs`. The package was a thin wrapper around a list Node already exposes; one fewer dependency to audit. Resolves the Obsidian community-plugin validator's "*'builtin-modules' should be replaced with an alternative package*" warning.

### Fixed

- **Removed `::-webkit-scrollbar` from the tab bar styling.** The standard `scrollbar-width: thin` rule already does the job in every modern browser Obsidian ships on; the WebKit-prefixed selectors only customised the colour and added an Obsidian-validator warning about partial support.
- **Replaced `!important` with chained-class specificity** in the three modal-overriding rules. `.tikz-modal.tikz-modal { … }` and `.tikz-modal.tikz-modal .modal-content { … }` (0,2,0 / 0,3,0) reliably beat Obsidian's default `.modal` / `.modal-content` (0,1,0) selectors without `!important`, which is the recommended pattern.

## [3.19.0] - 2026-05-22

### Changed

- **`minAppVersion` bumped from `0.15.0` to `1.4.0`.** The plugin's styling relies on CSS `color-mix()` (Chromium 111+), the 3D renderer on `aspect-ratio` and `ResizeObserver`, and the modal on Obsidian's `setIcon` Lucide icons - all available in Obsidian 1.4 and later. The old floor was vestigial and would have caused the community-plugin submission validator to reject the manifest as incompatible with declared APIs.

### Added

- **`docs/submission/` directory** with everything needed to open the
  Community Plugin submission PR against `obsidianmd/obsidian-releases` -
  step-by-step guide, the exact `community-plugins.json` entry to paste,
  and a pre-filled PR description with all the checklist boxes pre-ticked.
  Closes the "Could not find or validate a manifest" loop with explicit
  troubleshooting for the most common rejections.

## [3.18.8] - 2026-05-22

### Changed

- **README + docs refresh.** Replaced the stale 2.x screenshots with five SVG-rendered marketing cards (hero, 2D plots, 3D surfaces, inline rendering, composable tools) matching the look of the Easy Git README. Restructured the README around quick-start → plot → tools → inline rendering → export → plugin settings, dropped the redundant Features grid, and added a clear "click any rendered chart to edit" loop description.

## [3.18.7] - 2026-05-22

### Fixed

- **Domains like `0:2*PI`, `-PI:PI`, `0:sqrt(3)` now actually work.** `MathHelper.parseDomain` was using `Number()` to parse each bound, and `Number('2*PI')` is `NaN` - so every built-in template that uses `2*PI` (Sine wave, Cosine, Damped oscillation, …) silently failed with "Could not evaluate any function" and produced an empty chart. That's why `sin(x)` looked broken even though `sin` itself was fine - the renderer never sampled it because the domain throw happened first. New `parseBound` helper tries `Number()` first (cheap fast path for `-10`, `3.14`, `1e3`), then falls back to the same `compile1D` pipeline that plotted expressions use, so anything that evaluates to a finite scalar (`PI`, `2*PI`, `sqrt(3)`, `log(10)`, etc.) works. Same upgrade for `parseTangentPoint`, so tangent point values can be `PI/2`, `pi/4`, etc.

## [3.18.6] - 2026-05-22

### Fixed

- **Click-to-edit no longer loses your functions.** When the modal opened from an inline `easy-tikz` chart, the Functions tab created a fresh blank card every time instead of populating cards from the saved state. The chart kept rendering correctly (the persisted `functions` were still in `SettingsManager`), but the Expression / y(t) / Tangent-point inputs were empty - so if you touched any field, the now-blank Expression got committed and wiped the function. Fixed both 2D and 3D:
  - `addFunctionCard(seed?)` accepts a saved function and merges it on top of the defaults.
  - The Expression, y(t), and Tangent-point inputs now call `setValue(state.…)` (they only had `setPlaceholder` before).
  - `populateFunctionsTab` loops `settings.functions` / `settings.functions3D` and creates one card per saved entry, falling through to a single blank card on a fresh modal.
  - Fill / Tangent / Parametric reveal their sub-rows when the seed has those toggles on (previously the toggle showed on but the dependent inputs stayed hidden until you flipped it off and back on).

## [3.18.5] - 2026-05-22

### Fixed

- **Expressions like `-1*x`, `2*pi`, `sin(pi/4)`, `-x` now work in tool coordinate fields.** `parseCoord` (used by every Tools-tab numeric field - vertical/horizontal line, rectangle, circle, segment, brace, 3D point/plane) was running `parseFloat` first and accepting any prefix that parsed as a number - so `-1*x` returned `-1`, `2*pi` returned `2`, etc. The expression evaluator was never reached. Now we evaluate as a math expression first and only fall back to `parseFloat` if evaluation fails.
- **"Area between" no longer connects across asymptotes with a diagonal line.** When either function went non-finite (or beyond the y-clamp) inside the requested domain, `drawAreaBetween` skipped the bad samples but the resulting polygon still drew a line between the last good point and the next one - visible as a stray diagonal cutting through the plot. The renderer now splits the fill into separate closed polygons, one per contiguous finite segment.

## [3.18.4] - 2026-05-21

### Fixed

- **3D +/− zoom overlay reappears when opening the modal in 3D mode.** The overlay's initial `display: none` was set in its builder, but `update3DVisibility` had already run during left-panel construction (before the right-panel overlays existed) so its visibility flip never reached this element. Now the builder reads `is3D()` directly when creating the overlay, and `onOpen` calls `update3DVisibility` one more time after every panel and overlay is built. Click-to-edit on a saved 3D chart now shows the zoom buttons from the first frame.

## [3.18.3] - 2026-05-21

### Fixed

- **2D drag panes inside the box again, like 3D rotation does.** The 3.18.1 CSS-transform approach translated the entire SVG element, which made the whole chart slide around (axes, labels, box edges and all) - the box appeared to "drag off" and the chart only snapped to the new range on release. Now that 3.18.2 fixed the icon-SVG mix-up, the original per-frame `applyAxisRange` path gives correct 1:1 panning: the chart pans inside its fixed axes each move, tick labels update live, the bounding box stays put. Same behaviour the 3D drag has always had.

## [3.18.2] - 2026-05-21

### Fixed

- **The real reason 2D drag felt 40× too sensitive.** `previewContainer.querySelector('svg')` was finding the **first** SVG in the preview area - which is one of the Lucide icons that `setIcon` injected into the floating-action buttons (Fit / Reset / Toggle grid), not the chart. Its bounding rect was ~18 px wide, so `plot.scale = config.width / rect.width` came out around 40× the real value - every drag, wheel zoom, and Copy SVG / PNG export was reading off that icon. New `getChartSvg()` helper iterates direct children (2D) or looks inside `.tikz-3d-root` (3D) so we always get the chart, never an overlay icon. Drag now visibly tracks the pointer in real time (no jump-at-the-end), the Fit icon stays put, and Copy SVG / PNG export the actual chart.

## [3.18.1] - 2026-05-21

### Fixed

- **2D drag really is 1:1 now.** The per-frame `applyAxisRange` math chained viewBox / plotW / range conversions every move event; even small float drift compounded into the felt "too fast" pan that lingered at every sensitivity setting. Replaced with a `transform: translate(dx * sensitivity, dy * sensitivity)` on the SVG element - provably 1:1 with the pointer because it IS the pointer delta. The axis range commits once on mouseup, then the SVG re-renders with the new range and the transform clears. Side benefit: drag is smoother (no ~60 SVG rebuilds per second) and the GPU-composited `will-change: transform` hint keeps it that way on heavy plots.

## [3.18.0] - 2026-05-21

### Added

- **Composable graph tools** - a new **Tools** tab in the modal (visible in both 2D and 3D). Each tool is independent so you can stack them freely.
  - **2D, function-referencing:** Area between two curves, Intersection points. Both look up functions by their new **Name** field (defaults to `f1`, `f2`, …).
  - **2D, reference lines:** Vertical line `x = c`, Horizontal line `y = c`. Both support color, thickness, dashed style, and an optional label.
  - **2D, free shapes:** Rectangle (with optional fill + pattern), Circle (drawn in axis coordinates so the radius scales with the data), Line segment (with optional forward / backward / both arrows), Brace with label (curly brace spanning two points).
  - **3D:** Plane at constant x / y / z, 3D point marker, 3D line segment with arrows.
- **Function Name field** on every 2D and 3D function card. Auto-defaulted to `f1`, `f2`, …; the user-facing label in the card header tracks the Name. Tools use the same Name as their reference.
- **Bisection root-finder** in `MathHelper.findIntersections(expr1, expr2, domain)` - 200-sample sign-change scan + 40-iter bisection per crossing, with de-duplication for tangent intersections.
- **Reference tab** gains a Tools section documenting every tool type with one-line recipes.

### Changed

- Exported pgfplots conditionally adds `\usepgfplotslibrary{fillbetween}` (when at least one area-between tool exists) and `\usetikzlibrary{decorations.pathreplacing}` (for braces). Plots without these tools are unchanged.

### Backward compatibility

- The new `tools` and per-function `name` fields are optional in the `easy-tikz` JSON block. Old blocks without them render unchanged; first-time round-trip through the modal auto-populates the Name fields.

## [3.17.2] - 2026-05-21

### Changed

- **2D pan sensitivity default is now 1.0 (direct manipulation).** Moving the mouse by N pixels pans the chart by exactly N chart pixels. The slider range stays 0.1–2.0 so you can dampen below 1.0 for finer control or push above for faster pans. Previously the default was 0.5, which felt off when users expected mouse-and-chart to track 1:1.

## [3.17.1] - 2026-05-21

### Changed

- **2D pan sensitivity is now configurable.** Default lowered from 1.0 (direct manipulation) to **0.5** - each mouse pixel moves the chart by half a chart pixel, giving smoother, finer pan control on dense plots. The plugin's settings tab gets a `2D pan sensitivity` slider (0.1–2.0, step 0.05) so you can tune it. The rate continues to scale with the current axis range, so the multiplier stays consistent as you zoom in or out.
- **Pan precision bumped from 3 to 5 decimal places.** The stored `xmin / xmax / ymin / ymax` now have sub-pixel granularity even at extreme zoom levels, so the pan is continuous rather than snapping to 0.001-unit steps. Trailing zeros are trimmed so integer-ish range inputs (`-5`, `10`) still display compactly.

## [3.17.0] - 2026-05-21

### Added

- **In-note hover controls on rendered charts.** Hover (or focus) a rendered `easy-tikz` chart and overlay controls fade in:
  - **Size slider** along the bottom - drags the chart width, height follows the chart's aspect ratio. Live during drag, persisted to the source block on release (so dragging stays smooth - only one re-render per gesture).
  - **Align buttons** on the left (left / center / right) - sets the chart's block alignment in the note. One click, one save, one re-render.
- Both options live next to the rest of the plot settings inside the `easy-tikz` JSON (`displayWidth`, `displayAlign`), so they survive editing the chart from the modal and travel with the note.

## [3.16.1] - 2026-05-21

### Fixed

- **Inline-rendered 3D charts were blank.** Two compounding issues:
  1. The 3D `.tikz-3d-svg` is now `display: none` globally (canvas-only modal); the markdown processor calls `renderSvg`, which populates the (hidden) SVG, but `renderCanvas` is never called for inline blocks - so the visible canvas was empty.
  2. The wrapper `.tikz-rendered-chart` had no explicit height when `applyRootFitContain` measured it, so the 3D root fell back to logical config dims with no parent measurement to refine them.

  Fix: CSS in `.tikz-rendered-chart` now shows the SVG (already populated by `renderSvg`) and hides the empty canvas. The markdown processor also sizes the wrapper explicitly from the markdown container's width and the chart's aspect ratio, so the renderer's fit-contain math has a real parent to measure.

## [3.16.0] - 2026-05-21

### Added

- **Inline rendering of plots in notes - no external TikZ plugin required.** The modal's "Insert into note" button now emits an `easy-tikz` JSON code block which the plugin renders inline using the same `SVGRenderer` / `SVG3DRenderer` that drives the live preview. The chart you see in the modal is exactly the chart that ends up in the note.
- **Click-to-edit.** Clicking a rendered chart reopens the modal pre-filled with the chart's settings (functions, ranges, title, labels, 3D rotation, polar, box aspect - everything). Hitting "Save changes" replaces the block in the source file in place; opening Easy TikZ from the ribbon icon still inserts a brand-new block at the cursor.
- **Optional `tikz` block rendering.** New plugin setting "Also render plain `tikz` blocks". Off by default to coexist with `obsidian-tikzjax` and friends. When on, `tikz` blocks that contain Easy TikZ JSON render the same way as `easy-tikz`; blocks that look like real LaTeX get a small "install obsidian-tikzjax" note instead of silent failure.
- **SettingsManager serialisation.** New `serialize()` / `static fromJSON(data)` round-trip every setting to a plain JSON object. This is the on-disk format inside `easy-tikz` code blocks and what makes click-to-edit possible.

### Changed

- **The Copy TikZ code button still produces pgfplots** for users who want to export to a real TeX install - the in-Obsidian rendering does NOT touch that path. Inline rendering and TikZ export are two independent outputs from the same model.

## [3.15.0] - 2026-05-21

### Added

- **3D box aspect setting** on the Graph tab (visible only in 3D mode). Two options:
  - **Equal (cube)** - each axis spans the same screen length regardless of data range. The bounding box is a perfect cube. The exported pgfplots adds `axis equal image`.
  - **True (proportional)** - edge lengths scale with the data ranges (`xmax-xmin`, `ymax-ymin`, `zmax-zmin`). An axis with a much larger range dominates the box, which is faithful to the data. Default.

  Surfaces and box outline share the new per-axis normalization, so the two stay aligned no matter which mode is active.

### Fixed

- **First-render 3D fit-contain.** The renderer measures its parent element to compute fit-contain dimensions, but on the very first paint the 3D root hadn't been attached to the preview container yet - `applyRootFitContain` fell back to the configured logical size and only got the right dimensions after the first user interaction. The modal now attaches the root to the preview container before calling `renderCanvas`, so the first paint already fits.
- **3D canvas now uses the full available preview area.** Previously `applyRootFitContain` capped at the configured logical size (`config.width` / `config.height`), so larger preview spaces left empty padding around the chart. The cap is gone; the canvas scales up to fill whatever space the preview area gives it while preserving aspect.

## [3.14.1] - 2026-05-21

### Fixed

- **3D preview now uses a single render path.** Previously the renderer painted to a `<canvas>` during drag and to an `<svg>` at rest (~180 ms after the last interaction). When the preview area was narrower than the chart's natural size, the canvas filled the (mis-shaped) root while the SVG letter-boxed via its default `preserveAspectRatio`, so dragging visibly stretched the chart and releasing snapped it smaller. The on-screen output is now always the canvas; the SVG is kept in the DOM (hidden via `display: none`) and re-rendered on demand by Copy SVG / Copy PNG. No flash on drag start or release.
- **3D root fits the preview area properly.** The CSS `max-width: 100% / max-height: 100% / aspect-ratio` combo failed under both-axis clamping (the aspect rule was overridden). The renderer now measures the preview area each render and writes explicit pixel width/height to the root for fit-contain. Memoized so dragging doesn't write inline styles every frame.
- **Preview re-fits on modal/window resize.** A `ResizeObserver` on the preview area triggers a re-render when the available space changes, so the chart stays sized correctly without needing to interact with it.

## [3.14.0] - 2026-05-21

### Added

- **Configurable 3D sample cap.** The Samples slider on each 3D surface card was hardcoded to a maximum of 80. A new plugin setting (Settings → Easy TikZ → "Max 3D samples per axis") raises that cap up to 400, in steps of 10. The Samples slider reads the cap each time the Easy TikZ modal opens; existing surfaces are clamped to the new cap if it was lowered.

## [3.13.5] - 2026-05-21

### Fixed

- **3D preview no longer distorts mid-drag.** The 3D root had both `style.width` and `style.height` set in pixels with `max-width: 100%` / `max-height: 100%` clamps. When the preview area was narrower than the configured size, max-width shrank the width while the explicit pixel height stayed put - the root became a rectangle. The canvas (CSS `width: 100%; height: 100%`) then stretched non-proportionally during drag, while the SVG (`preserveAspectRatio` default) letter-boxed on release, so toggling between the two paths visibly changed the chart's aspect, title size, and edge positions. Replaced with `style.width` + `style.aspectRatio` + `style.height: auto`, so the root scales proportionally and both render paths occupy an identical box.

## [3.13.4] - 2026-05-21

### Fixed

- **3D preview no longer "zooms in" while dragging.** Root cause: the canvas had inline `style.width` / `style.height` in CSS pixels, which overrode the CSS `width: 100%` rule. When the preview area was narrower than the configured canvas width, the canvas stayed at its full pixel width and visibly overflowed the `max-width`-clamped 3D root, while the SVG (sized via CSS) shrank to fit. Releasing the drag swapped to SVG and the chart visibly snapped smaller. The renderer no longer sets the canvas's inline width/height - only the internal pixel buffer - so the canvas tracks the same box as the SVG.

### Added

- **Plugin setting: "Invert vertical drag in 3D"** (Settings → Easy TikZ). Off (default) keeps the existing trackball convention - drag down raises the camera elevation, drag up lowers it. On flips it to direct manipulation - drag down lowers the camera, drag up raises it. Setting persists with the rest of the plugin data.

## [3.13.3] - 2026-05-21

### Fixed

- **Floating action icons and 3D zoom buttons no longer disappear after the first render.** `previewContainer.empty()` was wiping every child element on every render - including the overlays added at modal open. Replaced with `clearPreviewContent()` that only removes the SVG / 3D root, leaving overlays intact.

### Added

- **Per-coordinate-system axis labels.** Polar and Cartesian modes now have separate X/Y label storage (`axis_label_x_polar`, `axis_label_y_polar`), so customising one set doesn't trample the other. The Axis tab's label inputs swap to the right pair when you toggle Coordinate system, and the exported pgfplots emits the polar labels when polar is selected.

## [3.13.2] - 2026-05-21

### Added

- **Floating action icons on the preview.** A small vertical strip of icons sits on the right edge of the preview, vertically centered: Fit (auto-fit axis ranges to the live functions/surfaces), Reset (restore default axis ranges + reset 3D zoom), and Toggle major grid. Surfaces the most-used commands without diving into the Axis or Grid tabs.

### Changed

- **Box axis borders are now drawn with `--text-normal` and stroke-width 2** (previously `--text-muted` at 1.5), so the top and bottom horizontal bars read clearly against the canvas in both light and dark themes.
- **SVG preview now caps at `max-width: 100%` / `max-height: 100%`** so the chart always fits inside the preview area. Previously, a large preview width could push the bottom border and X-axis tick labels below the visible region.

## [3.13.1] - 2026-05-21

### Fixed

- **Tab bar overflow on narrow screens (e.g. 13" MacBook Air).** The tab bar now scrolls horizontally with a thin styled scrollbar, and tab button padding tightens under 1280px viewport width so all seven tabs fit without scrolling in the common case.
- **Reference tab text was not selectable on macOS.** Obsidian's modal applies `user-select: none` to descendants, so the recipes and code examples couldn't be highlighted to copy. Force `user-select: text` and a text cursor on the Reference content (including `<pre>` code blocks) so paragraphs, list items, and code samples can all be copied.

## [3.13.0] - 2026-05-21

### Added

- **"Axes" axis style.** The Axis tab's "Axis style" dropdown now offers a third option, "Axes (no box)", which renders the x and y axes as an L-shape at the lower-left of the plot with arrowheads, instead of an enclosing rectangle. The exported TikZ emits `axis lines = left`.
- **3D zoom buttons.** A small overlay in the top-right of the preview area exposes +, −, and reset buttons in 3D mode. Each click scales the projected box by 1.25x (clamped to 0.3–4.0). Useful since scroll-wheel zoom is disabled in 3D.

### Changed

- **Box axis style** now renders the top and bottom horizontal bars as explicit lines mirroring the left and right verticals, with tick marks on all four sides for symmetry.
- The previous `axis_allaround` boolean setting is now a tri-state `axis_style` dropdown (`box` | `middle` | `axes`).

## [3.12.0] - 2026-05-21

### Added

- **Parametric curves (2D).** Each function card gains a Parametric toggle. When on, the Expression field becomes x(t), a y(t) field appears, and the Domain field is now the t range. Both components can use the full Math.* suite. The exported TikZ emits `\addplot[parametric, ...]({x(t)}, {y(t)})`. Parametric overrides polar at the per-function level.
- Reference tab gains a Parametric section with copy-ready recipes: Lissajous figures, epicycloids, classic cubic, circle.

## [3.11.0] - 2026-05-21

### Added

- **Polar coordinates.** A "Coordinate system" dropdown on the Graph tab toggles between Cartesian and Polar. In Polar mode the expression is interpreted as `r(theta)` and the domain is the theta range in radians. The preview transforms to Cartesian internally (so existing axes, ticks, annotations, and drag all keep working); the exported TikZ becomes a parametric `\addplot ({r*cos(deg(\t))}, {r*sin(deg(\t))})` with `axis equal`. The variable can be written as `theta` or `x`.
- Reference tab gains a Polar section with copy-ready recipes: cardioid, rose curves, Archimedean and logarithmic spirals.

## [3.10.0] - 2026-05-21

### Added

- **Drag annotations on the preview (2D).** Click any annotation label in the live preview and drag it to a new position. The x and y inputs in the Annotations tab update live, and the exported TikZ uses the new coordinates. Drag is clamped to the visible axis range. 3D drag is not yet supported; edit those via the input fields for now.

### Changed

- 2D annotation `<text>` elements now have `pointer-events: bounding-box` and a `grab` cursor, so the entire text bounding box is hittable.

## [3.9.1] - 2026-05-21

### Added

- **Snap-to-extrema tangent.** Type `min` or `max` in a function card's Tangent point field, hit Enter (or click away), and the field snaps to the x value of the nearest local minimum or maximum on the domain. Append a digit (`min2`, `max3`) to pick the n-th. The Reference tab gains a paragraph describing the shortcut.

## [3.9.0] - 2026-05-21

### Added

- **Auto-fit button on the Axis tab.** One click samples every enabled function (or surface in 3D), drops the top and bottom 1 percent so vertical asymptotes do not blow out the range, adds 5 percent padding, and writes the result to xmin/xmax/ymin/ymax (and zmin/zmax in 3D). The range inputs and the live preview update immediately.

## [3.8.0] - 2026-05-21

### Added

- **Function templates.** Each function card on the Functions tab now has a Template dropdown. Built-in 2D templates: Parabola, Cubic, Sine wave, Cosine, Damped oscillation, Gaussian, Logistic, Hyperbola, Tangent (clipped), Upper half-circle. Built-in 3D templates: Ripple, Paraboloid, Saddle, Gaussian bump, Wave interference, Pringle. Selecting one fills the expression, domain(s), and a sensible color in a single click.
- **User-defined templates.** Each card has a "Save as" button. Type a name, and the current expression/domain/color is saved to Obsidian's plugin data store. Saved templates appear in the same Template dropdown under a "Saved" group and persist across sessions.

### Changed

- Plugin class renamed internally from `SimpleTikzPlugin` to `EasyTikzPlugin` and gained a small data layer for the user templates above.

## [3.7.0] - 2026-05-21

### Changed

- **3D preview now matches pgfplots framing.** The 3D scene is wrapped in a real bounding cuboid (12 edges, back-vs-front classified by camera orientation) instead of axes through the origin. Tick marks are short outward strokes on the back-facing edges; tick numbers and axis names (`x`, `y`, `z`) sit just outside the box. Drag through 360 degrees and the framing always opens toward the viewer.
- Box edges layered with the surface via the existing back-surface-front pass: back edges sit behind the surface (faint), front edges sit on top (stronger). Tick marks and labels live in the front layer so they are never occluded.
- The Canvas2D fast path uses the same box geometry, so what you see during drag matches what you see at rest.

The visual gap with the compiled pgfplots output is much smaller now.

## [3.6.1] - 2026-05-21

### Changed

- README gains a "Live rendering" section that explains the in-process render pipeline, the two output paths (SVG for export, Canvas2D for interaction), the sample/compile caches, and the actual frame budgets at different sample densities.

## [3.6.0] - 2026-05-20

### Changed

- **Canvas2D fast path for 3D interaction.** While dragging, scrolling, or sliding a 3D control, the renderer paints to a `<canvas>` with no DOM ops in the inner loop. Once the interaction settles (180 ms after the last event), it re-renders to the SVG and swaps back. Visually identical, dramatically faster for dense surfaces (samples=80+).
- The 3D renderer now owns a root `<div>` that holds both the SVG and the canvas; the modal attaches the root once. CSS toggles which sibling is visible.
- Copy SVG and Copy PNG force a fresh SVG render before serialising, so exports work correctly even mid-rotation.

### Performance numbers (default `sin(x)*cos(y)` surface)

| Density | Quads | SVG render | Canvas render |
| --- | --- | --- | --- |
| samples=20 | 400 | < 5 ms | < 2 ms |
| samples=40 (default) | 1600 | ~ 12 ms | ~ 5 ms |
| samples=80 | 6400 | ~ 45 ms | ~ 15 ms |
| samples=120 | 14400 | ~ 100 ms | ~ 32 ms |

Drag should feel real-time across the full slider range now.

## [3.5.0] - 2026-05-20

### Changed

- **Real-time 3D rotation.** Rotation, drag pan, and wheel zoom now render on `requestAnimationFrame` instead of the 150 ms debounce, so the FPS cap moves from ~7 to whatever the renderer can sustain (60+ on typical surfaces).
- **3D renderer is stateful.** The SVG, its child groups, and a polygon pool are built once per modal open and mutated in place across rotations. No more `createElementNS` storm per frame.
- **Sampled surface data is cached.** Cache key encodes the expression, both domains, the z range, and the sample count. Pure camera changes (rotation, view zoom) skip the function evaluation pass entirely; the cache is rebuilt only when one of those inputs changes.
- **Projection in one pass.** Each grid vertex projects once into a Float64Array; quads then read from the buffer instead of calling project four times per cell.

Settings that change the data (expression, domain, samples) still use the 150 ms debounce so text editing does not re-sample on every keystroke. The two paths cooperate: a pending fast render cancels a pending debounced render and vice versa.

No behaviour change. The visual output of any given config is identical; only the performance budget is different.

## [3.4.0] - 2026-05-20

### Added

- **Copy SVG** button on the action bar. Copies the live preview as an SVG with a transparent background. CSS variables are resolved at export time so the file renders correctly outside the plugin (Inkscape, Figma, Obsidian as `<img>`).
- **Copy PNG** button on the action bar. Rasterises the SVG at 2x resolution and copies a PNG to the clipboard, also with a transparent background.
- Reference tab gets a new "Exporting the preview" section covering the four output options.

### Changed

- **Renderer performance.** The 2D renderer used to recompile every expression `new Function()` on every one of the 500 samples per render; the 3D renderer did the same for every cell of its 40x40 grid. Compiled functions are now cached on the expression string (capped at 128 entries with LRU eviction), so a render compiles each expression once.
- 2D inner loop converted from per-sample object allocation and `try/catch` to a pair of `Float64Array`s plus inline screen-coordinate math. Drag-pan and wheel-zoom feel noticeably tighter, especially with tangents and extrema on.
- 3D `sampleSurface` switched from a nested array-of-arrays to a flat `Float64Array` with a 1D index. Same numerical output, fewer allocations per render.
- Action bar wraps to a second line on narrow modal widths instead of overflowing.

## [3.3.0] - 2026-05-20

### Added

- **Annotations tab.** New tab to place text labels at any (x, y) (or x, y, z in 3D) point. Each label has color, size (small/normal/large), and anchor (above/below/left/right/center). Rendered in the live preview and emitted as `\node` commands in the exported TikZ.
- **2D fill patterns.** Fill toggle now exposes a Fill pattern dropdown: Solid, Horizontal lines, Vertical lines, Crosshatch, Dots, NE diagonal, NW diagonal. Each pattern is supported in the SVG preview (via `<pattern>` defs) and in the exported pgfplots code (`pattern=...`).
- **2D fill opacity slider.** Per-function opacity from 0.05 to 1.0. Same value used by the preview and the exported code (was previously hardcoded and different between the two).
- **3D Samples slider** on every surface card (8 to 80, default 40). Higher = smoother surface in the preview and a higher `samples=` value in the exported `\addplot3`.

### Changed

- **Preview aspect ratio follows Width/Height (cm).** The live SVG used to be a fixed 0.7 ratio regardless of the configured cm dimensions. It now matches the cm aspect (clamped to a reasonable range), so the preview is a much closer match for the compiled pgfplots output.
- Reference tab gets Annotations, expanded Function options coverage, Samples in 3D options, and a new "Preview vs exported code" section explaining the two-pipeline architecture.

## [3.2.0] - 2026-05-20

### Added

- **Larger live preview by default.** Bumped the SVG render size from 550x400 to 760x532 so it no longer floats lost in the right pane.
- **Preview size slider** on the Graph tab (400 to 1400 px wide). Controls the live preview only; the exported TikZ dimensions stay under Width / Height (cm).
- **Mouse-wheel zoom in 2D.** Scrolling on the preview zooms in or out around the cursor. The new range writes back to xmin/xmax/ymin/ymax, so the generated TikZ code reflects what you see.
- **Click-and-drag pan in 2D.** Drag the preview to move the view; the axis range inputs and the generated code follow along. 3D drag still rotates the camera.

### Changed

- Axis range text inputs are now kept in sync when the view is zoomed or panned, so what's on screen is always what gets exported.
- Preview area grab/grabbing cursor styles unified across 2D and 3D.

## [3.1.2] - 2026-05-20

### Fixed

- Reference tab code blocks were getting flex-shrunk to a single line. Switched the panel to normal block flow and pinned `<pre>` blocks against shrinking.

### Added

- Reference tab is now much richer: Function options, Tangent, Extrema, 3D surface options, Camera controls, Grid, a Recipes table with copy-ready expressions/domains/ranges, and a Troubleshooting section.

## [3.1.1] - 2026-05-20

### Fixed

- Active tab no longer lags behind when scrolling the settings column. Replaced the IntersectionObserver-based tracking (which only fired when sections crossed a threshold) with a scroll listener throttled by `requestAnimationFrame` that picks whichever section is currently at the active line.

## [3.1.0] - 2026-05-20

### Added

- New **Reference** tab inside the modal with full function syntax docs: operators, trig (including hyperbolic), exp/log, roots, rounding, constants, and worked examples for both 2D and 3D.
- Bare Math functions are now in scope inside expressions: `tan(x)`, `tanh(x)`, `sin(x)`, `cos(x)`, `exp(x)`, `log(x)`, `sqrt(x)`, and the rest. `Math.tan(x)` still works. Constants `PI`, `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E`, `SQRT2` are also accessible.
- New **Major divisions** slider on the Grid tab. Controls how many major grid cells span the X axis (Y follows proportionally). Renamed the existing slider to **Minor subdivisions** so the relationship is clear.

### Changed

- Settings tabs (Graph, Axis, Functions, Grid) now share one continuous scrollable column. Tab clicks smooth-scroll to the corresponding section; scrolling manually updates the active tab via an IntersectionObserver. Code and Reference remain standalone panels.
- Code panel: full-height editable textarea, no resize handle, no rounded border. Manual edits in the textarea round-trip out through "Copy TikZ code" and "Insert into note". Settings changes still refresh the code, unless the textarea is currently focused.
- Modal max-width 1200 to 1400 px (92vw). Axis min/max inputs no longer crash into each other.
- Tab bar background matches the content area; active tab no longer fills with a contrasting block. Focus ring switched from an outline to an inset box-shadow.
- Function cards: top-left and bottom-left corners squared so the colored stripe is flush.
- Action bar background harmonised with the rest of the chrome; padding and divider tone softened.
- Logo refined: thinner axes (3.5 px), thinner curve (6 px), tick marks on both axes, a very light grey background grid, and refined arrowheads. Pure black-on-white with no fills or border.

## [3.0.2] - 2026-05-20

### Changed

- Redrew the logo: downward parabola with sharp butt-cap line ends, larger arrowheads, no border.
- Trimmed the README: shorter "Why" section, simpler Permissions list, tightened feature captions.

## [3.0.1] - 2026-05-20

### Fixed

- `.gitignore` accidentally matched `src/styles.css` as well as the root build output, so CI builds failed with ENOENT when the inline-import plugin tried to read the stylesheet. Anchored the ignore rules to the repo root so only build artefacts are excluded.

This is the first 3.x release with working GitHub-Actions artifacts. 3.0.0 metadata exists in history but no release assets were published.

## [3.0.0] - 2026-05-20

### Migration from 2.x

The plugin was renamed from "Tikz Graph Helper" to "Easy TikZ" and the folder
changed from `tikz_graph_helper` to `easy-tikz` to follow the Obsidian
community convention. Existing BRAT or manual users:

1. Disable the plugin in Settings, Community plugins.
2. Rename `.obsidian/plugins/tikz_graph_helper/` to `.obsidian/plugins/easy-tikz/`.
3. Re-enable the plugin.

Plugin settings carry over with the rename. No data is lost.

### Changed

- Plugin renamed to "Easy TikZ" with id `easy-tikz` (was "Tikz Graph Helper" / `tikz_graph_helper`).
- Hardened release pipeline: tag-vs-manifest version check, build provenance attestation, Node 20, `npm ci`, release notes sourced from this changelog.
- Consolidated three duplicate color maps into one shared `src/colors.ts` module.
- Extracted `niceInterval`, `formatTick`, `stripLatex`, and color helpers into a shared `src/util.ts` module.
- Replaced the inline error banner with Obsidian `Notice` toasts for transient errors.
- Modal microcopy clarified for camera angles, function syntax help, and button labels.
- Manifest description rewritten to start with an action verb and pass community-store guidelines.

### Added

- Hero image, animated demo, feature grid, and logo in the README.
- Keyboard support for 3D rotation: focus the preview and use the arrow keys.
- ARIA roles on the tab bar, labels on icon-only buttons, and a `tabindex` on the preview.
- Numeric validation on axis-range inputs with a Notice on invalid entries.
- Per-function syntax help text under the expression input.
- Named constants for renderer padding, sampling, drag rates, and derivative step (no more magic numbers).
- JSDoc on every exported math helper, renderer, and color utility.

### Fixed

- Memory leak: window `mousemove` and `mouseup` listeners are now removed when the modal closes.
- Memory leak: the injected `<style>` tag is now removed when the modal closes.
- 3D renderer used a hardcoded `#888888` that was effectively invisible in light theme. Now uses Obsidian's `--text-normal` and shades it correctly.
- Three `console.error` calls on routine user-input parsing failures removed.
- `parseDomain` now validates that the domain string is well-formed and that min is less than max.

## [2.2.0] - 2026-03-23

### Changed

- Iterative tuning of the previous release pipeline.

## [2.1.0] - 2026-03-23

### Added

- Quality-of-life refinements over 2.0.x.

## [2.0.1] - 2026-03-23

### Fixed

- Patch release on top of 2.0.0.

## [2.0.0] - 2026-03-23

### Added

- First public release. Live SVG preview, 2D and 3D plotting, tangent lines, extrema detection, TikZ and pgfplots code generation, dark/light theme support.
