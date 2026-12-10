# Security

## Supported versions

Only the latest release gets security fixes. A fix ships as a new patch release. Update in Obsidian under Settings › Community plugins › Check for updates.

## Report a problem

Do not open a public issue for a security problem.

Report it privately: open the repository's **Security** tab and click **Report a vulnerability**. Please include:

- the plugin version, the Obsidian version and your system;
- the steps, a note or a chart block that shows the problem;
- what an attacker can do with it.

The answer comes in the private report. When the fix is released, the advisory is published, with credit to you if you want it.

## What the plugin does

These are the parts that matter for security. [Privacy and permissions](docs/reference.md#privacy-and-permissions) in the reference lists every read and write in detail.

- **Formulas and charts.** The plugin reads formulas and chart lines with its own parser and compiles them into closures. It never runs generated code (no `eval`, no `new Function`).
- **Python blocks.** They run in an interpreter written in TypeScript inside the plugin, not in a real Python. It has no `open`, `eval`, `exec` or `__import__`, only the modules `numpy`, `math`, `cmath`, `random` and `matplotlib` (as the plugin implements them), and limits on steps, call depth and time.
- **AI access** (setting **Let AI apps make charts**, off by default, desktop only). The plugin answers HTTP on `127.0.0.1` only, port 27150 unless you change it. It refuses a request when the Host header is not `127.0.0.1`, `localhost` or `[::1]` with that port, when it has an Origin header (a web page), or when it lacks the token from the settings. It sends no CORS headers. Its tools add or replace `easy-tikz` blocks in Markdown notes and the `%% column end %%` line of a chart, and nothing else. Every write shows a notice.
- **Files.** The plugin writes the chart blocks of your notes when you insert or save a chart, PNG files of coloured planes on Copy LaTeX, SVG files when you switch **Charts as SVG files** on, and a section of `AGENTS.md` and `CLAUDE.md` at the vault root when you press **Tell AI agents in this vault**. It never deletes a file.
- **Network.** The plugin sends nothing to the internet and has no telemetry. The one exception: the What's new popup plays a film from `youtube-nocookie.com` when you press **Play**. Copy PNG reads MathJax's font files from Obsidian's own app files, not from the internet.

## In scope

- A note, a chart block, a Python block or a formula that makes the plugin run code, read or write files it should not, or reach the network.
- A web page or another program that gets past the checks of the AI server.
- A way to read the AI token, or to make the AI tools write outside the places listed above.

## Out of scope

- Problems in Obsidian itself or in other plugins: report them to their makers.
- What an AI app does with the access you gave it.
- Attacks that need someone who already controls your computer or your vault.
