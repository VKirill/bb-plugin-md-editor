# Changelog

## 0.1.12 — 2026-12-03

- Fix context menus, autosave, and switching to View in documents with a standalone Markdown image. Images within text stay inline ([#8](https://github.com/VKirill/bb-plugin-md-editor/issues/8), thanks @Kromeshn).

## 0.1.11 — 2026-12-03

- Fix installation on BB 0.51.0 while keeping Mermaid diagrams lazy-loaded ([#9](https://github.com/VKirill/bb-plugin-md-editor/pull/9), thanks @fzrx-ego).
- Check that the bundle only imports JavaScript files that BB will serve.

## 0.1.10 — 2026-11-29

- Resolve Windows drive and UNC paths across file links, directory trees, and image previews, including remote Windows hosts on POSIX servers ([#3](https://github.com/VKirill/bb-plugin-md-editor/pull/3), thanks @fzrx-ego).
- Scope image preview roots to the document's owning project and host ([#4](https://github.com/VKirill/bb-plugin-md-editor/pull/4), thanks @fzrx-ego).
- Offer BB's standard preview from the actions menu with an **Edit** action to return to Markdown PRO ([#5](https://github.com/VKirill/bb-plugin-md-editor/pull/5), thanks @fzrx-ego).
- Refresh mounted image sources when the asynchronous preview URL arrives and ignore stale responses ([#6](https://github.com/VKirill/bb-plugin-md-editor/pull/6), thanks @fzrx-ego).
- Add an `agentSkill` setting to turn off the Markdown PRO agent skill and its instructions while keeping the rich editor available ([#7](https://github.com/VKirill/bb-plugin-md-editor/pull/7), thanks @JazzShapka).

## 0.1.9 — 2026-11-13

- Keep the scroll position when switching between chats.

## 0.1.8 — 2026-10-17

- Keep View / Code / Edit and the actions menu consistent across panel widths.
- Keep the formatting toolbar visible in Edit when narrowing the panel; controls wrap to fit. Save, font size, and autosave use the same menu at every width.

Thanks @wiliam for the original mobile controls in [#2](https://github.com/VKirill/bb-plugin-md-editor/pull/2).

## 0.1.7 — 2026-10-17

- Place compact View / Code / Edit controls and the actions menu beside the file name and path to save vertical space. Long names and paths truncate while the controls remain visible.

Thanks @wiliam for the original mobile controls in [#2](https://github.com/VKirill/bb-plugin-md-editor/pull/2).

## 0.1.4 — 2026-10-16

- Follow BB’s typography by default in formatted text and source editors.
- Add an optional 10–32 px font size override through **Aa** in the editor header, with English and Russian labels. The preference persists in this browser and updates open documents.
- Scale formatted code blocks with document text.

Thanks @yusuf8834 for suggesting this improvement in [#1](https://github.com/VKirill/bb-plugin-md-editor/issues/1) and for helping make Markdown PRO better!
