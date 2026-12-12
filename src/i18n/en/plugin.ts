/* The plugin itself: commands, settings, notices, charts in notes (their problem line, sliders, width and alignment), the chart under a block being edited, the rewrite after changed chart words. Owner: main.ts, src/live.ts, src/settings.ts, src/text/reword.ts. */
export const plugin = {
    'plugin.settings.language.name': 'Interface language',
    'plugin.settings.language.desc':
        'Menus, buttons, settings, messages and the guides in the Help tab. Follow Obsidian uses the language Obsidian is set to, and a language Easy Graphs Charts and TikZ does not have yet shows in English. Formulas and the words of the chart language stay as they are. Command names change after Obsidian restarts.',
    'plugin.settings.language.auto': 'Follow Obsidian ({language})',

    // Commands (named once, when the plugin loads).
    'plugin.command.openEditor': 'Open editor',
    'plugin.command.plotFormula': 'Plot the formula at the cursor',
    'plugin.command.saveSvgFiles': 'Save the charts of this note as SVG files',
    'plugin.command.newFromClipboard': 'New chart from the clipboard', // 6.2.1
    'plugin.notice.svgFilesSaved': 'Saved {count} SVG files in the attachment folder.',
    'plugin.notice.svgFilesSame': 'The SVG files of this note are up to date.',
    'plugin.notice.svgFilesFailed': 'Could not save the SVG files: {error}',
    'plugin.menu.plotFormula': 'Plot this formula',
    'plugin.notice.noFormula': 'Put the cursor in a formula between $ signs.',
    'plugin.notice.formulaUnreadable': 'This formula cannot be drawn: {formula}',
    'plugin.formula.insert': 'Insert chart',
    'plugin.formula.open': 'Open in the editor',
    'plugin.formula.cannotDraw': 'This chart cannot be drawn.',
    'plugin.formula.dialogKind': 'Chart of the formula ({kind})',
    'plugin.formula.kind.function': 'Function',
    'plugin.formula.kind.surface': 'Surface',
    'plugin.formula.kind.polar': 'Polar curve',
    'plugin.formula.kind.equation': 'Curve',
    'plugin.formula.kind.region': 'Region',
    'plugin.formula.kind.complex': 'Complex number', // 6.3.4
    'plugin.formula.kind.complexCurve': 'Complex curve', // 6.3.4
    'plugin.formula.saveDefault': 'Save as default',
    'plugin.formula.defaultSaved': 'Saved: charts of formulas now look like this one.',
    'plugin.formula.saveDefault3D': 'Save as 3D default',
    'plugin.formula.defaultSaved3D': 'Saved: 3D charts of formulas now look like this one.',
    'plugin.settings.formulaMarks.name': 'Highlight formulas in notes',
    'plugin.settings.formulaMarks.desc': 'A dotted line under each formula that has a chart (or a highlight, see the next setting), and a tint under the pointer. Off: formulas look as usual; their chart still opens.',
    'plugin.settings.formulaMarkStyle.name': 'Formula highlight style',
    'plugin.settings.formulaMarkStyle.desc': 'Dotted underline: a line under each formula that has a chart. Highlight: a tint behind it, as a marker makes.',
    'plugin.settings.formulaMarkStyle.underline': 'Dotted underline',
    'plugin.settings.formulaMarkStyle.highlight': 'Highlight',
    'plugin.settings.formulaMarkColour.name': 'Highlight colour',
    'plugin.settings.formulaMarkColour.desc': 'Theme colour: the accent colour of your theme. Custom: a colour of your own.',
    'plugin.settings.formulaMarkColour.theme': 'Theme colour',
    'plugin.settings.formulaMarkColour.custom': 'Custom',
    'plugin.settings.formulaMarkRound.name': 'Rounded highlight corners',
    'plugin.settings.formulaMarkRound.desc': 'Off: the highlight has square corners.',
    'plugin.settings.formulaRecognition.name': 'Formula recognition',
    'plugin.settings.formulaRecognition.desc':
        'Which formulas open a chart and which kind. Smart (default): a small network reads each formula with the words around it, the name of the note and its other formulas, so notation such as 1/(m - 1) in a statistics note gets none and x(t) = x_0 e^{at} gets its curve. Rules: the checks of version 6.1, which chart every formula they can draw.',
    'plugin.settings.formulaRecognition.smart': 'Smart',
    'plugin.settings.formulaRecognition.rules': 'Rules',
    'plugin.settings.formulaSliders.name': 'Sliders in formula charts',
    'plugin.settings.formulaSliders.desc': 'A slider for each letter of the formula (a, b, k) in the chart that opens next to it.',
    'plugin.settings.formulaDefault.name': 'Default chart for formulas',
    'plugin.settings.formulaDefault.descBuiltIn': 'How 2D charts of formulas look: axes, grid, numbers, size and line. Edit sets it up in the editor; now the built-in look.',
    'plugin.settings.formulaDefault.descOwn': 'How 2D charts of formulas look: axes, grid, numbers, size and line. Now your own look; Reset goes back to the built-in one.',
    'plugin.settings.formulaDefault3D.name': 'Default 3D chart for formulas',
    'plugin.settings.formulaDefault3D.descBuiltIn':
        'How 3D charts of formulas look (surfaces such as z = x^2 + y^2): box, colours by height, mesh lines, view, axes and grid. Edit sets it up in the editor on a surface. Until then they take the default chart above and the built-in 3D look.',
    'plugin.settings.formulaDefault3D.descOwn':
        'How 3D charts of formulas look (surfaces such as z = x^2 + y^2): box, colours by height, mesh lines, view, axes and grid. Now your own look; Reset goes back to the default chart above and the built-in 3D look.',
    'plugin.settings.formulaDefault.edit': 'Edit',
    'plugin.settings.formulaDefault.reset': 'Reset',
    'plugin.settings.chartLanguage.name': 'Chart language',
    'plugin.settings.chartLanguage.desc':
        'How new charts are written. Words + LaTeX math: one line per object in words, formulas in $...$, such as plot $f(x) = x^2$ in blue. Full LaTeX: \\begin{chart}, one LaTeX command per line, such as \\plot[blue]{f(x) = x^2}, and \\end{chart}. Both are always read, and a chart you edit keeps its form.',
    'plugin.settings.chartLanguage.words': 'Words + LaTeX math',
    'plugin.settings.chartLanguage.full': 'Full LaTeX',
    'plugin.settings.formulaHover.name': 'Charts for formulas',
    'plugin.settings.formulaHover.desc': 'Rest the pointer on a $...$ formula in a note (on a phone: tap it) to see its chart, with a slider for each letter, Insert chart and Open in the editor.',
    'plugin.command.whatsNew': "Show what's new in Easy Graphs Charts and TikZ 6",
    'plugin.command.copyAiGuide': 'Copy the guide for AI chats (ChatGPT, Claude, Gemini)',

    // Settings.
    'plugin.settings.format.name': 'Write new charts as',
    'plugin.settings.format.desc':
        'Text (default): one line per object, in words, such as plot f(x) = x^2 in blue. JSON: one object with every setting. A chart you edit keeps the format its block has.',
    'plugin.settings.format.text': 'Text',
    'plugin.settings.colours.name': 'Chart colours',
    'plugin.settings.colours.desc':
        'From your theme (default): charts use the colours of your Obsidian theme and follow light and dark mode. As in the LaTeX export: the fixed colours of the exported figure, so the note and the PDF look the same.',
    'plugin.settings.colours.theme': 'From your theme',
    'plugin.settings.colours.export': 'As in the LaTeX export',
    'plugin.settings.look.name': 'Chart look',
    'plugin.settings.look.desc':
        'Clean (default): axes through the middle without arrows, a light grid, small grey numbers, no axis letters unless the chart names its axes, slightly thicker curves and values in soft labels, in the note and in the LaTeX export. Classic: the look of version 6.0. A chart that sets its own look keeps it (axes in a box, with a grid, no grid, grid opacity, axis names, a thickness). The settings below change the axes of either look one by one; one chart can choose its own in the Chart tab of the editor.',
    'plugin.settings.look.clean': 'Clean',
    'plugin.settings.look.classic': 'Classic',
    // 6.2.1: the axes, one by one, in a group under the heading Chart look.
    'plugin.settings.look.row': 'Look',
    'plugin.settings.axes.asTheLook': 'As the look',
    'plugin.settings.axisLines.name': 'Axis lines',
    'plugin.settings.axisLines.desc': 'Thin: light grey lines, as in Clean. Thick: darker, wider lines, as in Classic. As the look (default): the lines of the chosen look. In 3D: the edges of the box.',
    'plugin.settings.axisLines.thin': 'Thin',
    'plugin.settings.axisLines.thick': 'Thick',
    'plugin.settings.axisArrows.name': 'Axis arrows',
    'plugin.settings.axisArrows.desc': 'Arrowheads at the ends of axes through the middle or on the edges (axes in a box have none). As the look (default): none in Clean, arrows in Classic.',
    'plugin.settings.axisArrows.on': 'With arrows',
    'plugin.settings.axisArrows.off': 'Without arrows',
    'plugin.settings.axisNames.name': 'Axis names',
    'plugin.settings.axisNames.desc': 'Always: x and y (z in 3D), unless the chart names its axes otherwise. Only when the chart names them: no x and y. As the look (default): only names the chart gives in Clean, always in Classic.',
    'plugin.settings.axisNames.always': 'Always',
    'plugin.settings.axisNames.named': 'Only when the chart names them',
    'plugin.settings.axisNumbers.name': 'Axis numbers',
    'plugin.settings.axisNumbers.desc': 'The size of the numbers on the axes, in the note and in the LaTeX export. As the look (default): small in Clean, large in Classic.',
    'plugin.settings.axisNumbers.small': 'Small',
    'plugin.settings.axisNumbers.large': 'Large',
    // 6.2.2: numbers a curve or a marked point covers, in the clean look.
    'plugin.settings.coveredNumbers.name': 'Covered numbers',
    'plugin.settings.coveredNumbers.desc':
        'Numbers on the axes that a curve or a marked point covers, in the clean look. Hide (default): such a number is left out. Show: every number stays, and a covered one gets a halo in the colour behind it, so it reads over the curve (a white backdrop in the LaTeX export). Classic always shows its numbers.',
    'plugin.settings.coveredNumbers.hide': 'Hide',
    'plugin.settings.coveredNumbers.show': 'Show',
    'plugin.settings.imageBackground.name': 'Copied images',
    'plugin.settings.imageBackground.desc': 'Background of Copy PNG and Copy SVG. White uses the light theme\'s colours, so the picture reads on paper also from a dark theme.',
    'plugin.settings.imageBackground.transparent': 'Transparent, theme colours',
    'plugin.settings.imageBackground.white': 'White',
    'plugin.settings.svgFiles.name': 'Charts as SVG files',
    'plugin.settings.svgFiles.desc': 'Every chart also lives as an SVG file in the attachment folder (Week 3 · chart 1.svg), white, updated when the note changes. Obsidian Publish, GitHub and other apps show it where the plugin does not run: embed it with ![[Week 3 · chart 1.svg]].',
    // 6.3
    'plugin.settings.inNotes.heading': 'Charts in notes',
    'plugin.settings.chartColumns.name': 'Charts as columns',
    'plugin.settings.chartColumns.desc':
        'Off by default. On: a chart aligned left or right that leaves room beside it gets text of its section as a column: whole paragraphs after it, and the ones above it when there is too little after it, as tall as the chart and its rows, or between the start and the end you drag. Off: every chart stands alone and aligned charts only align; no column lines, no + to add a column or a row, and %% column start %% and %% column end %% lines do nothing. Rows under a chart still show.',
    'plugin.settings.liveChart.name': 'Chart under the block while you edit',
    'plugin.settings.liveChart.desc':
        'On by default. In Live Preview, a block you are editing shows its chart right under its lines, and the chart changes as you type. Off: the chart shows once the cursor leaves the block.',
    'plugin.settings.words.heading': 'Chart words',
    'plugin.settings.words.name': 'Your words',
    'plugin.settings.words.descEmpty':
        'Give the pieces of the chart language your own words, in your language or your own terms (plot can be graph, or zeichne), and bundle options under one word of your own. The built-in words keep working.',
    'plugin.settings.words.descPieces': '{pieces, plural, one {# piece} other {# pieces}} of the chart language with your words. The built-in words keep working.',
    'plugin.settings.words.descPiecesBundles':
        '{pieces, plural, one {# piece} other {# pieces}} of the chart language with your words, and {bundles, plural, one {# word} other {# words}} of your own for several options. The built-in words keep working.',
    'plugin.settings.words.edit': 'Edit words',
    'plugin.settings.wordsWrite.name': 'Write charts with',
    'plugin.settings.wordsWrite.desc':
        'Your words (default): the editor and the AI tools write charts in your words. The built-in words: they write the built-in ones, and your words are only read.',
    'plugin.settings.wordsWrite.yours': 'Your words',
    'plugin.settings.wordsWrite.builtin': 'The built-in words',
    'plugin.settings.animate.name': 'Animate chart changes',
    'plugin.settings.animate.desc':
        'On by default. When a block in a note changes, numbers glide to their new values and new objects pop in. Charts never move when your system asks for reduced motion.',
    'plugin.settings.entrances.name': 'Step entrances',
    'plugin.settings.entrances.desc':
        'On by default. When a step of a chart comes in (Next step, Play the steps), each new object enters in its own way: a curve draws itself, an area sweeps in, points pop, arrows and tangents grow, a surface rises. Off: the objects of a step appear at once. One chart can turn it off with the line set entrances = off. Charts never move when your system asks for reduced motion.',
    'plugin.settings.invertDrag.name': 'Invert vertical drag in 3D',
    'plugin.settings.invertDrag.desc':
        'Off (default): drag down tilts the scene up (camera elevation rises), drag up tilts the scene down - the trackball convention. On: drag down lowers the camera, drag up raises it - direct manipulation.',
    'plugin.settings.samples3D.name': 'Max 3D samples per axis',
    'plugin.settings.samples3D.desc':
        'Upper bound of the Samples slider on each 3D surface card (default 80, at most 120). The exported pgfplots code always uses at most 60 samples per axis, because pdflatex runs out of memory above that. Re-open the Easy Graphs Charts and TikZ modal after changing this.',
    'plugin.settings.pan.name': '2D pan sensitivity',
    'plugin.settings.pan.desc':
        'Default 1.0 - direct manipulation: moving the mouse by N pixels pans the chart by exactly N chart pixels. Lower values dampen the drag for finer control on dense plots (e.g. 0.5 = half-step pan); higher values overshoot. The pan rate also scales with the current axis range, so this multiplier stays consistent as you zoom in or out.',
    'plugin.settings.tikzBlocks.name': 'Also render plain `tikz` blocks',
    'plugin.settings.tikzBlocks.desc':
        'Off by default. When on, the plugin renders blocks tagged plain ```tikz the same way it renders ```easy-tikz blocks. Useful if you want one tag for everything, but conflicts with `obsidian-tikzjax` and other plugins that claim ```tikz. Reload Obsidian after changing this for the registration to take effect.',
    'plugin.settings.whatsNew.name': "Show what's new after updates",
    'plugin.settings.whatsNew.desc':
        'On by default. After an update that brings something new, a short popup shows what changed, once. The command "{command}" and the Help tab of the editor open it at any time.',

    // Settings: AI access.
    'plugin.settings.ai.heading': 'AI access',
    'plugin.settings.ai.server.name': 'Let AI apps make charts',
    'plugin.settings.ai.server.desc':
        'Off by default. Starts a small server on this computer only (127.0.0.1) that AI apps such as Claude Code, Codex, Cursor or VS Code use to read the chart guide, check charts, see them and add them to your notes. Every request needs the token below, web pages cannot use it, and it only adds Easy Graphs Charts and TikZ charts to notes or replaces them, never in files with instructions for AI agents. A notice shows each change, with Undo for changed notes.',
    'plugin.settings.ai.status.name': 'Status',
    'plugin.settings.ai.status.running': 'Running at {mcp} (MCP) and {guide}.',
    'plugin.settings.ai.status.notRunning': 'Not running: {reason}',
    'plugin.settings.ai.status.starting': 'Not running: starting...',
    'plugin.settings.ai.restart': 'Restart',
    'plugin.settings.ai.port.name': 'Port',
    'plugin.settings.ai.port.desc': 'Default 27150. After a change, update the address in your AI apps.',
    'plugin.settings.ai.port.invalid': 'A whole number from 1024 to 65535.',
    'plugin.settings.ai.token.name': 'Token',
    'plugin.settings.ai.token.desc': '{token}. Every request must carry it. Make a new one if it got out, then update your apps.',
    'plugin.settings.ai.token.descNone': '(made when the server starts). Every request must carry it. Make a new one if it got out, then update your apps.',
    'plugin.settings.ai.token.copied': 'Token copied.',
    'plugin.settings.ai.token.new': 'New token',
    'plugin.settings.ai.connect.name': 'Connect an AI app',
    'plugin.settings.ai.connect.desc': 'Pick your app and copy what it needs, once. The app then reads the guide, checks charts and adds them to your notes by itself.',
    'plugin.settings.ai.connect.copied': 'Copied for {app}.',
    'plugin.settings.ai.agents.name': 'Tell AI agents in this vault',
    'plugin.settings.ai.agents.desc':
        'Adds a short Easy Graphs Charts and TikZ section to AGENTS.md and CLAUDE.md at the top of the vault (creating them if needed). Agents such as Claude Code, Codex, Cursor or Copilot read these files and then know how to make charts here, with or without the server.',
    'plugin.settings.ai.agents.done': 'Easy Graphs Charts and TikZ: added the chart section to {files}.',
    /** Two file names in a sentence, joined one after another: 'AGENTS.md and CLAUDE.md'. */
    'plugin.settings.ai.agents.and': '{list} and {name}',
    'plugin.settings.ai.agents.failed': 'Could not write the agent files: {error}',
    'plugin.settings.ai.guide.name': 'Copy the guide for AI chats',
    'plugin.settings.ai.guide.desc':
        'For ChatGPT, Claude, Gemini or any chat that cannot reach this computer: paste the guide into the chat, describe your chart, and paste the block it writes into a note.',

    // The AI server and the guide for AI chats.
    'plugin.ai.noServerHere': 'AI apps connect to Obsidian on a computer; phones and tablets have no AI server.',
    'plugin.ai.couldNotStart': 'Easy Graphs Charts and TikZ could not start the AI server: {error}',
    'plugin.ai.guideCopied': 'Easy Graphs Charts and TikZ: the AI guide is on the clipboard. Paste it into your AI chat, then describe the chart you want.',
    'plugin.ai.guideCopyFailed': 'Could not copy the guide: {error}',
    'plugin.copy.failed': 'Could not copy: {error}',

    // Blocks in notes that cannot be drawn.
    'plugin.block.rawTikz':
        'This looks like raw TikZ / pgfplots code rather than an Easy Graphs Charts and TikZ JSON block. Install obsidian-tikzjax (or similar) to render it, or recreate the chart via the Easy Graphs Charts and TikZ modal.',
    'plugin.block.renderError': 'Easy Graphs Charts and TikZ render error: {error}',
    /** Under a block being edited, while the block cannot be read. */
    'plugin.block.error': 'Easy Graphs Charts and TikZ: {error}',

    // Charts in notes.
    'plugin.chart.label': 'Easy Graphs Charts and TikZ chart. Click to edit.',
    /** Where a problem of a text block is: the source part of its problem line. */
    'plugin.chart.textProblemAt': 'Line {line}, column {column}',
    'plugin.chart.previewFailed': 'Preview failed: {error}',
    /** The problem line under a chart: the count of errors, then the first problem. */
    'plugin.chart.problems': '{count, plural, one {# problem} other {# problems}}: {first}',
    'plugin.chart.sliders': 'Chart sliders',
    'plugin.chart.showMore': 'Show {count} more',
    'plugin.chart.showLess': 'Show less',
    'plugin.chart.connect': 'Connect {name} with the sliders of the same name in the other charts of the note',
    'plugin.chart.resetSliders': 'Reset sliders to the saved values',
    'plugin.chart.alignLeft': 'Align left',
    'plugin.chart.alignCenter': 'Center',
    'plugin.chart.alignRight': 'Align right',
    // 6.3: resize like a pane, charts as columns, rows under a chart.
    'plugin.chart.resize.corner': 'Chart size (corner). Arrow keys: 10 px. Double-click: natural width.',
    'plugin.chart.resize.right': 'Chart width (right edge). Arrow keys: 10 px. Double-click: natural width.',
    'plugin.chart.resize.left': 'Chart width (left edge). Arrow keys: 10 px. Double-click: natural width.',
    'plugin.chart.resize.bottom': 'Chart height (bottom edge). Arrow keys: 10 px.',
    /** The guide line a width snaps to. */
    'plugin.chart.resize.half': 'Half the note',
    /** The readout while a chart is resized: "9.8 × 7 cm · 56 % · text beside". */
    'plugin.chart.resize.readout': '{size} cm · {percent} % · {place}',
    'plugin.chart.resize.beside': 'text beside',
    'plugin.chart.resize.level': 'as tall as the text',
    'plugin.chart.resize.alone': 'stands alone',
    'plugin.chart.resize.tooWide': 'too wide: stands alone',
    'plugin.columns.ends': 'Column ends',
    'plugin.columns.endsHint': 'Drag up or down to choose where the column ends. Arrow keys: one block. Double-click: the column ends by itself.',
    /** The handle's text while it is dragged onto the end the column has by itself (letting go there removes the end line). */
    'plugin.columns.auto': 'Ends by itself',
    /** The grip at the bottom of a column that ends by itself. */
    'plugin.columns.grip': 'Drag to end the column at another paragraph',
    'plugin.columns.startGrip': 'Drag to start the column at another paragraph. Double-click: it starts by itself.',
    'plugin.columns.close': 'End this column',
    'plugin.columns.addLeft': 'Add column to the left',
    'plugin.columns.addRight': 'Add column to the right',
    'plugin.rows.add': 'Add row below',
    'plugin.rows.field': 'Row text (Markdown)',
    'plugin.rows.placeholder': 'Write here (Markdown, $math$ works)',
    'plugin.display.notFound':
        'Easy Graphs Charts and TikZ could not find this chart in the note (it may be inside a callout, use a ~~~ fence, or have been edited), so the change (size, alignment, column or rows) was not saved.',
    'plugin.display.saveFailed': 'Could not save the change to the chart in the note: {error}',

    // Axis ranges that fall back to their defaults (src/settings.ts). The text follows "xmax: ", which stays as it is: the problem line and the range fields read it.
    'plugin.range.notFinite': 'not a finite number',
    'plugin.range.notAboveMin': 'must be greater than {min}',

    // After the chart words changed: charts in the vault that read differently now.
    'plugin.reword.title': 'Rewrite charts with your new words?',
    'plugin.reword.message':
        '{charts, plural, one {# chart} other {# charts}} in {notes, plural, one {# note} other {# notes}} {charts, plural, one {uses words you changed, so it no longer reads} other {use words you changed, so they no longer read}} as before. Rewrite them in your new words? Each line keeps its place and its comments; a chart is only rewritten when it stays exactly the same chart.',
    'plugin.reword.confirm': 'Rewrite {count, plural, one {# chart} other {# charts}}',
    'plugin.reword.done': 'Rewrote {count, plural, one {# chart} other {# charts}} with your new words.',
} as const;
