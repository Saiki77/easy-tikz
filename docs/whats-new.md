# What's new in Easy Graphs Charts and TikZ

[Overview](../README.md) · [Guides](guides/README.md) · [Reference](reference.md) · [Changelog](../CHANGELOG.md)

## 6.3.6: smarter chart columns

<p align="center">
  <img src="media/readme/columns-section.webp" alt="A note about word embeddings. The chart of the words man, woman, king and queen stands on the right; a long paragraph runs beside it and goes on under it across the page, and the next heading starts below. A dashed line with a grip at each end shows where the column starts and ends." width="100%">
</p>

With **Charts as columns** on, the text beside a chart now reads the note:

- **It stays in the chart's section.** A heading ends the column. Where the section has too little text after the chart, the paragraphs above it join and the chart moves up beside them.
- **Paragraphs stay whole.** A paragraph joins when it fits or has at least three lines beside the chart, and a long one goes on under the chart at the note's full width. Text that ends with a colon stays with its list.
- **You choose both ends.** A grip at the top of the dividing line drags where the column starts (`%% column start %%`), the one at the bottom where it ends. A double-click gives the choice back.
- **The chart stays in place while you type** beside it, and its bottom edge snaps to the end of a paragraph when you resize it.
- Notes you have already use the new rule. A column you ended by hand keeps its end. [Charts as columns](reference.md#charts-as-columns-63)

## 6.3.4: complex numbers in your notes

- **Formulas with i open the complex plane.** Rest the pointer on `$z = re^{i\varphi}$`: the card draws z as an arrow from 0 with sliders for r and φ, and the ring of radius |z|. `$z = 3 + 4i$` and `$z = a + bi$` are arrows too, `$z(t) = e^{it}$` is a curve, and `$r = |1 + e^{i\theta}|$` keeps its polar chart. Before, a formula with i had no card. [Every formula is a chart](reference.md#every-formula-is-a-chart)
- **Greek slider names** show as their letters: φ, λ, ω instead of phi, lambda, omega, in cards, under charts in notes and in the editor.
- **Fixed:** a function field whose values are all complex (`2 + i` as a radius) drew nothing without a word; it now says that the values are complex and how to draw them. In `r(\varphi) = |1 + i\varphi|` the letter i became a slider.

## 6.3.3: formulas highlighted your way

- **Formula highlight style.** The formulas of a note that have a chart carry a dotted line. In the settings, **Formula highlight style** makes it a highlight behind the formula, in the accent colour of your theme or a colour of your own (**Highlight colour**), with round or square corners (**Rounded highlight corners**). [Every formula is a chart](reference.md#every-formula-is-a-chart)
- **The dotted line sits under each formula.** Just under the baseline for plain formulas, and under the lowest part of a vector, a matrix or a fraction. Before, it was 9 to 10 px under inline formulas and touched block formulas.
- **Polar curves in φ.** `$r = 1 + \cos(\varphi)$` and `$r(\varphi) = 2\varphi$` open the card of a polar curve, and `plot r(phi) = 1 + cos(phi)` draws one.
- **A formula in x and y in an empty editor** draws a surface: type `x^2 + y^2` into the start field and press Enter; the chart switches to 3D.
- **Fixed:** with the card of one formula open, the pointer on the next formula of the line opened no card. 3D points were painted over all surfaces; a surface in front of a point now covers it, in the preview and the PDF.

## 6.3.1: axis names where you want them

- **Axis name places.** Each axis name stands at the end of its axis or beside its numbers: `x axis name below` puts the x name under the numbers (a bar chart whose y range starts at 0 had it at the end of the axis), `y axis name at the end` stands the y name upright above its axis. In the editor's **Chart** tab: **x name place** and **y name place**. The PDF puts them at the same place. [Axis name places](reference.md#axis-name-places-631)
- **Charts as columns is a setting now, off by default.** 6.3.0 stored its default with your other settings as if you had chosen it, so 6.3.1 turns it off once for everyone; switch it on under **Charts in notes** if you want columns. [Charts as columns](reference.md#charts-as-columns-63)
- **Fixed:** in Live Preview the **+** beside a chart and its resize handles were cut off at the edge of the text when the chart was about as wide as the note.

## 6.3: charts you shape right in the note

<p align="center">
  <img src="media/readme/columns.webp" alt="A note about projectile motion: the chart of the throw aligned right, the text and the formula of the path beside it, and two rows under the chart with the components of the start speed and the range." width="100%">
</p>

- **Charts as columns.** A chart aligned left or right that leaves room beside it gets the text after it as a column, as tall as the chart and its rows; a `---` or the next chart ends it too. The **+** beside a chart that stands alone makes it a column, the **×** on the dividing line ends it, and the grip at the bottom of the dividing line chooses where it ends (`%% column end %%`). Setting **Charts as columns**: one switch for the whole feature. [Charts as columns](reference.md#charts-as-columns-63)
- **Rows under a chart.** Markdown under a chart, in its column and at its width: the **+** under the chart adds a row, a click writes in it. In the block: `text below:`. [Rows under a chart](reference.md#rows-under-a-chart-63)
- **Resize like a pane.** Handles on the edges and corners of a chart in a note: a corner scales the picture, an edge changes the chart's paper (`size 9.2 x 7`), so ticks, legend and labels lay out again and nothing stretches. The width snaps to half the note; a double click goes back. [Resize like a pane](reference.md#resize-like-a-pane-63)
- **Drag charts in your notes.** A drag on a curve, line, point or label of a 2D chart in a note changes it as in the editor. Nothing is written to the note, and the reset icon at the chart's top left takes it back. Setting **Drag charts in notes**. [Drag to edit](reference.md#drag-to-edit)
- **Move labels.** In the editor, drag the title, an axis name, the legend or the label of an object where it reads best: the block gets `place the x axis name at (4.6, 1.2)`, the PDF puts it at the same place, and a double click gives it back. [Move labels](reference.md#move-labels-63)
- **Numbers to sliders.** The ⋯ menu of a card lists the numbers of its object: **All numbers** makes each a slider, or one at a time; a plane has **Height to a slider**. One undo step. [Sliders and live values](reference.md#sliders-and-live-values)
- **Extrema of surfaces.** `with its extrema` marks the minima, maxima and saddle points of a 3D surface, `with its extrema and their values` writes their coordinates; they follow the sliders and the PDF marks them too. [Plot](reference.md#plot)
- **Also new.** A surface without a range of its own fills the chart's x and y range (and is clipped to the box, as in the PDF), axis names and the title stay inside the chart, and the AI tools know the layout in the note ([Layout in the note](ai.md#layout-in-the-note-63-columns-rows-size-and-labels)).
- **What's new** shows only what is new since the popup you saw: an update from any 6.0, 6.1 or 6.2 release shows the five slides of 6.3, with the surface turning live.

```easy-tikz
3d
turning
show x from -2 to 2, y from -2 to 2 and z from -4.5 to 4.5
box 1 x 1 x 0.6
plot $f(x, y) = x^3 - 3x - y^3 + 3y$ in viridis, opacity 1, mesh 0, with its extrema and their values
```

## 6.0: every idea deserves a picture

Watch the 6.0 film on [YouTube](https://www.youtube.com/watch?v=X--vCnK-u7Q) (2:21).

<p align="center">
  <img src="media/v6-fractal.png" alt="A Julia set of z² + c coloured by the plugin, with the sliders a and b that set c = a + bi under it." width="100%">
</p>

- **Colour the plane.** A formula colours every point of the plane: the Mandelbrot set (`colour the plane by $z_{n+1} = z_n^2 + c$, $z_0 = 0$, $c = x + iy$, 200 steps`), Julia sets with c on sliders, Newton basins, domain colouring of a complex function, and heat maps of f(x, y). The GPU paints it at once, so sliders and a dragged point move it live; the CPU takes over without WebGL and deep in a zoom. The PDF gets it as a PNG beside the `.tex` file. [Iterate and colour the plane](reference.md#iterate-and-colour-the-plane-60)
- **A matrix moves the plane.** `draw the grid`, `draw the basis vectors`, `shade the unit square, labelled`, then `then transform the plane by A`: Play moves the grid to A while det A shows on the square. Also complex maps (`$z \mapsto z^2$`), eigenvectors, spans, 3D space, and î and ĵ you can drag. [Linear algebra and complex maps](reference.md#linear-algebra-and-complex-maps-60)
- **Charts that move.** `then` puts a chart in steps, with Previous, Play and Next in your notes; `frames` puts every step side by side in the PDF. Vector fields with moving particles and their rest points, and the solutions of systems in 2D and 3D, such as the Lorenz attractor. [Charts that move](reference.md#charts-that-move-steps-the-clock-vector-fields-and-systems-60)
- **Ask the curve.** Click a curve in the editor, or in the chart under a block: a menu of questions opens (where is f ≤ 0, where do f and g cross, the tangent here, the area between them, Newton's method from here, ...). Point at one to see its answer; choose it and it becomes a line of the chart. [Ask the curve](reference.md#ask-the-curve-60)
- **Hover reads sets and maps.** Sets, maps, conditions, intervals, Jensen's inequality, matrices, recurrences and sums in your notes open a chart too, with the functions and matrices taken from the note. [Every formula is a chart](reference.md#every-formula-is-a-chart)
- **Values and sums.** Complex numbers, vectors, matrices and lists in every formula; names with `let`; `\sum`, `\prod`, `n!` and `\binom{n}{k}` with sliders in their bounds; vectors as arrows and lists as points. [Values](reference.md#values-complex-numbers-vectors-matrices-and-sums-60)
- **Python.** A `python:` line and the lines indented under it are a script that runs inside the plugin, with no Python install and on phones too: NumPy, matplotlib-style drawing in the chart's look, and `def frame(t):` to play a drawing over time. [Python scripts](ai.md#python-scripts)
- **GeoGebra.** Paste the input lines of a GeoGebra construction as they are (`A = (1, 2)`, `c = Circle(A, 3)`, `Polygon(A, B, C)`); they draw in GeoGebra's look, and GeoGebra commands work in formulas. [GeoGebra lines](ai.md#geogebra-input-lines-and-commands)
- **Machine learning.** Activation functions in formulas as ML notes write them (`\sigma(x)`, `\mathrm{ReLU}(x)`), and a Help section with a network that learns, optimizers on a loss surface, logistic regression, k-means and principal components.
- **Also new.** Orbits (gradient descent too), cobwebs, bifurcation diagrams, Newton's method and Fourier circles; sets on an axis in set notation and the chord of Jensen's inequality; a chart with an x range only fits y to what it draws; charts from formulas keep the function's name.
- **What's new** shows 6.0 in seven live slides: a vector field that flows, the Lorenz attractor in 3D, a network that learns, a matrix in steps, a Julia set on sliders, a chart you can ask, and the 6.0 film, which plays from YouTube only after you press Play.

```easy-tikz
show x from -4.5 to 4.5 and y from -3 to 3
equal scale
let $A = \begin{pmatrix} 1.5 & 1 \\ 0.5 & 2 \end{pmatrix}$
draw the grid
draw the basis vectors
shade the unit square, labelled
then transform the plane by A
then draw the eigenvectors of A, labelled
```

## 5.0: every formula is a chart, LaTeX as the chart language

- **Every formula is a chart.** Rest the pointer on a formula in a note (`$...$` or `$$...$$`, in Reading view and Live Preview): its chart opens next to it, with a slider for each letter. **Insert chart** puts it under the paragraph. On a phone, tap the formula. A dotted line marks the formulas that have a chart (setting **Highlight formulas in notes**), and **Default chart for formulas** gives all of them your look.
- **LaTeX is the chart language.** Formulas in a chart are LaTeX in dollars, as in your notes: `plot $f(x) = \frac{1}{2}x^2 - 2$ in blue`. With the setting **Chart language: Full LaTeX**, new charts are written as LaTeX commands inside `\begin{chart} ... \end{chart}`, as in pgfplots. Both forms are always read.
- **Connected sliders.** Sliders with the same name and `connected` move together in all charts of a note.
- **Charts as SVG files.** With the setting on, every chart is also an SVG file in your attachment folder, so Obsidian Publish and GitHub show it.
- **New pictures.** Data from a Markdown table above the chart with its regression line, normal and binomial distributions with a shaded probability, Riemann sums and the trapezoid rule, slope fields with the solution through a point.
- **What's new** is now a slideshow, with a live chart on every slide.

```easy-tikz
show x from -3 to 3 and y from -3 to 3
axes in the middle
slider a from -1 to 2, starting at 1, connected
plot $f(x) = \frac{x^3}{3} - a x$ in blue, thick, with its extrema
```

## 4.10: axis numbers your way, white images

- **Axis numbers.** Chart, Axes has a Numbers row for each axis (z in 3D). **Auto** is as before. **Every** puts a number on each multiple of a step, also a formula such as `pi/2`; a step in pi prints its numbers in π (π/2, π, 3π/2). **At** puts numbers only at chosen values, each with its own label if you like (`pi/2 "a", 3pi/2 "b"`); sliders and computed values (`P1_x`) work. **Off** leaves out the numbers and the tick marks; the grid stays. The PDF shows the same numbers. Asked for in [issue #5](https://github.com/Saiki77/easy-tikz/issues/5).
- **Copied images on white.** Settings, **Copied images**: Transparent (the theme's colours, as before) or White. White gives Copy PNG and Copy SVG a white background and the light theme's colours, so a chart copied in a dark theme reads on paper.

```easy-tikz
show x from -0.3 to 6.6 and y from -2.6 to 2.6
plot f(x) = 2sin(x) in blue, thick
x numbers every pi/2
y numbers at -2, 2
```

## 4.9: solid surfaces, the grid in 3D, grid and mesh opacity

- **Solid surfaces.** The 3D preview painted the nearest parts first, as if the camera were below the chart: a floor could cover a plateau standing on it, and lines and numbers showed through a surface at 100 % opacity. It now paints from far to near with the same camera as the PDF, so a solid surface hides what lies behind it and a translucent one lets it show through by its transparency.
- **The box of the PDF.** The outline and the edges at the back, as pgfplots draws it; the three edges at the front corner are left out, so no line crosses a surface. The numbers sit outside the box: z on the left outline, x and y on the front edges of the floor.
- **The grid in 3D.** Major grid and Minor grid (Chart, Grid) draw on the floor and the back walls, under the surfaces, in the preview and in the PDF, which had both left them out in 3D.
- **Grid opacity.** A slider in Chart, Grid fades the grid lines in 2D and 3D, in the preview and the PDF (`grid opacity 0.3` in the chart's text). 50 % is the old look.
- **Mesh lines.** A slider on the surface card fades the lines on a filled surface, down to a smooth surface at 0 % (`mesh 0.2` in the surface's line). 40 % is the old look. With a colour map the lines are a darker shade of each facet.

```easy-tikz
3d
cube
show x from -5 to 5, y from -5 to 5 and z from -25 to 25
with a grid
grid opacity 0.3
plot z = x^2 - y^2 for x from -5 to 5 and y from -5 to 5 in viridis, mesh 0.15
```

## 4.8: colours by height, a smarter fit, cubes for 3D

- **Colours by height.** A 3D surface can take a colour map instead of its own colour: Viridis (dark purple to yellow), Heat (black, red, yellow, white), Cool (white, blue, magenta), Diverging (blue below z = 0, white at 0, red above), Rainbow or Greyscale. Pick one in the row **Colours by height** on the surface card, or write it like a colour: `plot z = x^2 - y^2 in viridis`. The colours spread over the z range of the box, and the LaTeX export draws the same ones with pgfplots.
- **A smarter fit.** The fit after the first formula, the fit button in the preview (now **Fit ranges to the chart**) and Chart, Auto-fit pick round ends, such as `-25` to `25` instead of `-27.011` to `27.011`. They hold everything the chart draws: curves, surfaces, points (computed ones too), labels, segments, arrows, and the regions and level curves that are bounded. 0 is taken in when it is near, a nearly symmetric range becomes symmetric, a curve that runs off to an asymptote no longer stretches the view, and fitting twice changes nothing. A function without a domain goes on forever, so x stays and y is fitted over it.
- **Cubes for 3D.** A chart switched to 3D starts in a cube box, so z = x² − y² is a saddle instead of a thin column. Chart, 3D view, **Box** switches to Proportional, the true proportions of the ranges. Charts that are already 3D keep their box. In text, the line `cube` asks for a cube.

```easy-tikz
3d
cube
show x from -5 to 5, y from -5 to 5 and z from -25 to 25
plot z = x^2 - y^2 for x from -5 to 5 and y from -5 to 5 in viridis, opacity 0.9
```

## 4.7: the interface in your language

- **Japanese.** When Obsidian is set to Japanese, so is Easy Graphs Charts and TikZ: every menu, button, setting, notice, dialog and problem message (about 1,400 texts), and the 24 guides in the Help tab. It was asked for in [issue #4](https://github.com/Saiki77/easy-tikz/issues/4) by a reader who offered to check it; corrections are welcome there.
- **Follows Obsidian.** Settings, **Interface language**: Follow Obsidian (default), English or 日本語. A language Easy Graphs Charts and TikZ does not have yet shows in English.
- **What stays as it is.** Formulas, the chart language (`show`, `plot`, ...: give its pieces your own words in Settings, Chart words, Japanese included), the exported TikZ, what the AI tools answer to AI apps, and the guide pages on GitHub.
- **More languages.** Every text has a key; [`src/i18n/README.md`](../src/i18n/README.md) explains how a language is added, with the Japanese style and a glossary.

## 4.6: your own chart words

- **Your words for the chart language.** Settings, Chart words, **Edit words**: every piece of the language (lines such as `plot` and `shade`, phrases such as `the maximum of`, options and colours) can get your own words, in your language or your own terms. Several words for one piece are fine; the first is the one the plugin writes. The built-in words keep working beside yours, so notes from others, the guides and AI apps still draw.
- **One word for several options.** `objective` = `in red, dashed`, then `draw 2x + 3y = c, objective`.
- **Written in your words.** Insert into note, Save changes and the AI tools write your words (setting **Write charts with**: your words or the built-in ones). Your words are read where their pieces go, so a formula, a name, a title or a label is never touched.
- **Share them.** **Copy your words** gives them as text for a class or another vault; paste text into the box to take words over.
- **Change a word later.** Charts in your notes that used the old word are offered for rewriting, line by line, with their comments.
- **AI apps** see your words: the guide they read ends with a list of them.

## 4.5: charts in plain words, drawn as you type

<p align="center">
  <a href="media/text.mp4"><img src="media/text.webp" alt="A 37 second film on graph paper: §3 Charts as text. Write the chart in plain words. A note in Obsidian holds one sentence and no chart. A block is opened with three backticks and easy-tikz; Obsidian closes it, and nothing shows under the empty block. The first line, size 12 x 6, makes the chart fade up under the block on the default range; the next, show x from 0 to 5.5 and y from 0 to 3, makes its axes glide there as the numbers are typed, and axes on the edges moves them to the edges. Then, one line each: shade where x + y &lt;= 4 and x + 3y &lt;= 6 and x &gt;= 0 and y &gt;= 0, numbered (the region fades in), slider c from 0 to 15, starting at 6 (a slider appears under the chart), draw 2x + 3y = c in red, dashed (the dashed line draws itself) and mark the maximum of 2x + 3y in the region, large, with coordinates (the optimum (3, 1) pops in). The 4 in x + y &lt;= 4 becomes a 5: the region grows and the optimum slides to (4.5, 0.5), and a note says: the optimum slides. A click on the note's first line hands the lines over to the chart." width="100%"></a>
</p>
<p align="center">One note in Live Preview, from no chart at all: a block is opened, each line is typed in words, and the chart appears under the block and follows every key. <a href="media/text.mp4">Watch the MP4</a> (37 s).</p>

```easy-tikz
show x from 0 to 5.5 and y from 0 to 3
axes on the edges
size 12 x 6
shade where x + y <= 4 and x + 3y <= 6 and x >= 0 and y >= 0, numbered
slider c from 0 to 15, starting at 6
draw 2x + 3y = c in red, dashed
mark the maximum of 2x + 3y in the region, large, with coordinates
```

- **Lines in plain words.** A line starts with what it does: `show`, `plot`, `shade`, `draw`, `mark` or `write`. Options read like words and need no `|`: `in red, thick and dashed`, `with its tangent at a and its extrema`, `from x = 0 to 4`. `the region` is the chart's only region, and `#` starts a comment. The short forms of 4.4 (`view x 0..5`, `f(x) = x^2 | blue`) keep working and mean the same.
- **The chart under the block.** While you edit a block in Live Preview, its chart sits right under its lines and changes as you type: numbers glide, new objects pop in, and a half-typed line keeps its last working version on screen. Leave the block and Obsidian's own chart takes over in the same frame. Setting **Chart under the block while you edit** (on by default).
- **The editor writes the new lines.** Insert into note and Save changes write lines in words, and lines you did not touch stay as you wrote them. The guides end with their finished chart in this form, and AI apps learn it from the [AI guide](ai.md#the-text-syntax).

**4.5.1.** A new block shows nothing under it until its first line draws something, then its chart fades up; problems under the chart wait until you pause typing.

## 4.4: charts as text, charts that move, phones and tablets

- **Charts as text.** A chart can live in the note as a few lines of text, one line per object, instead of a JSON object. The editor writes text back line by line, keeping your comments; JSON blocks keep working as before.
- **Charts that move.** Change a number and the chart glides to the new value; an object you add pops in. Setting **Animate chart changes**; nothing moves when your system asks for reduced motion.
- **Phones and tablets.** Charts draw in your notes on iPhone, iPad and Android, and the editor fills the screen there.
- **Theme colours.** Charts take the colours of your theme and follow light and dark mode. The setting **Chart colours** can pin the fixed colours of the LaTeX export.

## 4.3: make charts with AI

- **The AI tab.** A local AI server for AI apps on this computer (off until you switch it on), a guide to paste into AI chats with **Paste the chart** to bring the answer back, and a section for `AGENTS.md` and `CLAUDE.md`. See [Make charts with AI](reference.md#make-charts-with-ai).
- **Blocks written by hand or by an AI render even when they are a little off:** `//` and `/* */` comments, trailing commas, and a missing `"v": 4`.

## 4.2: What's new popup and four guides

- **A "What's new" popup.** After you update, Easy Graphs Charts and TikZ shows once what is new, with a live chart whose slider you can drag or play. A new install never shows it. Open it again with the command **Show what's new in version 4** or the link in the Help tab, or switch it off with the setting **Show what's new after updates**.
- **Four guides on live calculations and sliders:** [Animate a chart with play](guides/animate-play.md), [From secant to tangent](guides/secant-tangent.md), [An area that grows with a slider](guides/area-accumulation.md) and [Calculate with computed points](guides/computed-values.md).

## 4.0: drag to edit, live sliders, a new editor

**Drag to edit.** Grab a line, curve, point or label in the preview and the numbers in its formula follow the pointer. Hold Shift and a line turns about a point instead.

<p align="center">
  <img src="media/card-drag.png" alt="Section 1, Drag to edit, a page on graph paper. The text says: drag a line and its numbers follow; hold Shift and it turns about the ringed point instead. Below it, 2x + 3y = c with c = 9 becomes 2.5x + 3y = c with c = 10.5 after a Shift-drag from (1.5, 2) to (1.5, 2.25). Figure 1 shows Shift held over the dashed objective line of the Linear program example, with the pivot ringed at the optimum (3, 1). The hover tip, enlarged beside the figure, reads: C1: 2x + 3y = c. Shift-drag turns around (3, 1). Also changes P1's objective (same text)." width="100%">
</p>

<p align="center">
  <a href="media/clip-drag.mp4"><img src="media/clip-drag.webp" alt="A 19 second film on graph paper. It opens on the page Drag to edit with the Linear program example at c = 5, then moves into the editor. The dashed objective line 2x + 3y = c is dragged up through the feasible region and slider c follows from 5 to 9. With Shift held the line turns about the optimum (3, 1), marked as the pivot, and the tip at the pointer reads C1: 2.5x + 3y = c, c = 10.5, slope -5/6. The card then shows the new equation 2.5x + 3y = c, and the optimum card now reads Max of 2.5x + 3y over R1. The end card shows the install path: Settings, Community plugins, Easy Graphs Charts and TikZ." width="100%"></a>
</p>
<p align="center">Drag the line and slider c follows. Hold Shift and it turns about the optimum, and its formula follows: 2x + 3y = c becomes 2.5x + 3y = c. <a href="media/clip-drag.mp4">Watch the MP4</a> (19 s).</p>

- **Live sliders.** Any number can be a slider: in formulas, conditions, labels and axis ranges. Drag one or press play, and the picture follows while it moves. [Sliders and live values](reference.md#sliders-and-live-values)
- **Live calculations.** Points publish their results (`P1_x`, `P1_val`, `P1_n`), and any formula or label can use them: `z* = {P1_val:2}`.
- **Five general tools, not eleven.** Regions from inequalities, curves from equations, points (intersections, corners, the optimum, integer points), segments and 3D planes. [Tools](reference.md#tools)
- **Charts in your notes keep their sliders.** Moving them never changes the note. [Charts in notes](reference.md#charts-in-notes)
- **A redesigned editor.** Five tabs, one card per object, problems shown under their field (often with a one-click fix), undo, and a draft that survives closing. [The editor](reference.md#the-editor)
- **LaTeX that compiles.** A standalone document by default, in the colours and layers of the preview. [Export](reference.md#export)
- **Guides in the Help tab.** Step-by-step guides with live charts, and the same guides with screenshots on GitHub. [Guides](guides/README.md)

## Coming from 3.x or 2.x

**From 3.x.** Existing `easy-tikz` blocks keep working: they are migrated in memory when they render or open, and the note is only rewritten when you press **Save changes** in the editor. The guide [Coming from 3.x](guides/from-3x.md) shows where the eight old tabs went, and the [Changelog](../CHANGELOG.md) says what migration does.

**From 2.x.** The plugin id changed to `easy-tikz` in 3.0. Rename `.obsidian/plugins/tikz_graph_helper/` to `.obsidian/plugins/easy-tikz/`, then enable it again. Settings carry over.

Every picture and film on these pages shows the plugin running in Obsidian, moved by real mouse and keyboard input. The graph paper, the notes and the arrows around the captures are added afterwards. The scripts that make them are in [`scripts/media`](../scripts/media/README.md).
