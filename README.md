# Markdown PRO for BB

Markdown PRO is a BB plugin that opens Markdown files in a formatted editor and saves changes to the file’s owning machine. It supports source editing, rich Markdown blocks, diagrams, and quoting selected text into chat. Markdown images work on their own line or within a paragraph.

## Quick start

```sh
bb plugin install https://github.com/VKirill/bb-plugin-md-editor.git
```

BB 0.43 or later is required. The plugin registers `.md`, `.markdown`, and `.mdx` file openers.

## Settings

`agentSkill` is enabled by default. It gives agents the `markdown-pro` skill and instructions for writing formatted Markdown. The following command turns both off for new agent sessions. You can still open and edit files in the rich editor.

```sh
bb plugin config md-editor set agentSkill false
```

The composer’s `/` menu may still list the skill after you turn it off. BB tracks this limitation in [get-bb/bb#5215](https://github.com/get-bb/bb/issues/5215).

## Font size

Use **Font size** in the actions menu to adjust typography. See [Markdown editing](docs/editor.md#how-it-works) for the setting’s range, persistence, and fallback behavior.

## Mobile viewing

On screens narrower than 768 px and touch devices up to 1024 px wide, files open formatted and read-only without focusing the editor. **View**, **Code**, and **Edit** switch between formatted reading, read-only Markdown source, and explicit editing. Panels narrower than 880 px use compact controls even on desktop. Resizing preserves your selected mode and unsaved edits.

The mode buttons fit their labels, with larger touch targets on touchscreens. View / Code / Edit and the BB actions menu stay in the same place at every panel width. The menu holds Save, font size, and autosave; saving status stays visible. In Edit, the formatting toolbar stays visible and wraps on narrow panels. The reading context menu retains quoting, comments, and copying references while hiding editing commands. YAML properties remain visible when leaving YAML editing. All controls support English and Russian.

## Scroll position

The opener remembers each file’s formatted and source scroll positions in browser storage across chat switches, unless opened to a specific line range. See [Markdown editing](docs/editor.md#how-it-works) for storage limits and restore behavior.

## Documentation

- [Overview](docs/overview.md) — purpose, stack, and starting points
- [Architecture](docs/architecture.md) — plugin containers and execution paths
- [Markdown editor](docs/editor.md) — rich and source editing, navigation, and tab menu
- [File access](docs/file-access.md) — location resolution and RPC contract
- [Markdown rendering](docs/rendering.md) — supported custom blocks and diagram editing
- [Deployment](docs/deployment.md) — install, build, verify, and rollback
- [Gotchas](docs/gotchas.md) — implementation constraints
- [Demo document](docs/demo.md) — sample Markdown syntax

## Development

```sh
npm install
npm test
npm run typecheck
npm run build
npm run test:artifacts # Check emitted app files after the build.
bb plugin install . --yes
```

## License

MIT
