---
title: Markdown editing
type: component
created: 2026-10-11
updated: 2026-11-16
status: active
confidence: medium
tags: [editor, markdown, codemirror, tiptap]
sources:
  - app.tsx
  - rich.tsx
  - editor.tsx
  - scroll-memory.ts
  - tabs.ts
  - i18n.ts
  - frontmatter.ts
  - font-size.ts
---

# Markdown editing

TL;DR: The file opener hosts a Tiptap rich editor and a CodeMirror source editor; both update opener state, while the opener owns persistence, scroll memory, and navigation.

## Purpose

This component presents Markdown as an editable document, preserves a source mode for exact text work, and provides editor actions such as quote-to-chat and line navigation (`app.tsx:201-230`, `rich.tsx:446-461`).

## How it works

### Reading and editing on mobile

On viewports narrower than 768 px, or coarse-pointer devices up to 1024 px, each file starts in formatted read-only mode. **View** reads formatted text, **Code** reads the full source, and **Edit** explicitly enables rich editing. Source editing remains available from the formatting toolbar. Targeted line opens scroll without focusing an editor while reading.

Panels narrower than 880 px use compact controls, including on desktop. Panel resizing changes the layout without changing editability or discarding document state. Save, font size, formatting visibility, and autosave live in BB's responsive actions menu; save status remains visible. Controls use English/Russian strings and Pokecut tokens with BB fallbacks.

Read-only context menus keep quoting, commenting, copying Markdown and references, and opening links/images, while omitting mutations. The shared `EditorEditableContext` reaches Tiptap's React node-view portals, so callout fields, code controls, raw HTML and details update when modes change without recreating the editor. YAML property values remain visible when leaving YAML editing.

`mobile.test.tsx` checks these transitions with real React, Tiptap and CodeMirror instances in jsdom, using a fixture RPC client instead of writing files.

### Document lifecycle

1. The opener constructs a source descriptor from BB’s opener props and requests the file through the typed RPC client (`app.tsx:201-230`, `app.tsx:308-327`).
2. Loaded text is split into front matter and body; the body is passed to the rich editor as Markdown without emitting an edit event (`app.tsx:286-306`).
3. `RichMarkdownEditor` initializes Tiptap from Markdown, installs editing extensions and maps callbacks supplied by the opener (`rich.tsx:463-520`).
4. Rich changes flow through `onChange`; source mode uses CodeMirror and forwards each changed document through its update listener (`rich.tsx:446-461`, `editor.tsx:46-98`).
5. Rich mode compares normalized body and front matter with their baselines; when clean, composition returns the loaded content. Source mode compares the full source string with the loaded content (`app.tsx:263-282`).
6. Source mode can be toggled in either direction; leaving source mode reparses Markdown and restores the rich document (`app.tsx:538-561`).
7. The opener saves on autosave or the save shortcut and owns conflict handling (`app.tsx:354-414`).
8. The **Aa** control applies a browser-stored font size to the rich and source editors; clearing the value follows BB typography (`app.tsx:246-261`, `app.tsx:649-651`, `app.tsx:779-798`, `editor.tsx:12-16`, `rich.tsx:904`).
9. While open, the opener tracks formatted (`.mdpro-scroll`) and source (`scrollDOM`) scroll offsets per host and absolute path in browser `localStorage` and restores them across remounts unless opened to a targeted line range (`scroll-memory.ts:11-59`, `app.tsx:449-536`).

| Mode / state | Input and behavior | Output / failure |
|---|---|---|
| Rich edit | Markdown body and front matter are separated; Tiptap extensions parse the body (`app.tsx:286-306`, `rich.tsx:469-519`). | Dirty state compares normalized body and front matter; clean composition returns the loaded content (`app.tsx:274-282`). |
| Source edit | Full source text is shown through CodeMirror (`app.tsx:538-561`, `editor.tsx:46-112`). | Changed text becomes the save content; invalid Markdown does not block source editing (`editor.tsx:89-92`). |
| YAML properties | Front matter has a separate YAML source editor and properties panel (`app.tsx:119-199`, `app.tsx:265-270`). | Dirty rich content is serialized by joining front matter, body, and the original line ending (`app.tsx:277-282`, `frontmatter.ts:16-20`). |
| Targeted line open | A requested line first seeks a matching rich block, then switches to source view if unmatched (`app.tsx:435-447`, `rich.tsx:417-442`). | Source view selects the requested line range (`editor.tsx:124-130`). |
| Font size | The **Aa** dialog accepts whole pixel values from 10 to 32; blank or invalid stored values follow BB typography (`app.tsx:779-798`, `font-size.ts:1-8`). | The value is stored in browser local storage and synced to open documents; rich and source text use the override or BB’s `--text-base` token (`app.tsx:246-261`, `editor.tsx:12-16`, `rich.tsx:904`). |
| Scroll memory | Capture-phase scroll listeners debounce writes by 200 ms (`SCROLL_SAVE_MS`) and flush on unmount under `md-editor:scroll:<hostId>:<absPath>` (`app.tsx:42`, `app.tsx:452-484`, `app.tsx:516-521`, `scroll-memory.ts:11-13`). | Rich restore retries every 50 ms for up to 1000 ms until the offset holds or user input cancels it; source restore applies on mount. Targeted `experimental_lineRange` opens skip saved offsets, and storage errors or corrupt JSON never throw (`app.tsx:43-44`, `app.tsx:489-536`, `scroll-memory.ts:15-33`, `scroll-memory.ts:52-59`). |
| Read-only rendering | `RichMarkdownEditor` receives editor callbacks and the containing opener’s state (`rich.tsx:446-465`). | Rich rendering errors are handled by block-specific renderers; persistence failures are surfaced by the opener (`app.tsx:354-394`). |

## Business rules

- Rich dirty state compares normalized body and front matter to their baselines; clean rich composition returns the loaded file content (`app.tsx:274-282`).
- Source mode submits the full source string, while dirty rich mode combines front matter, editor body, and original line ending (`app.tsx:277-282`, `frontmatter.ts:16-20`).
- A font-size override is shared through browser local storage across open documents; an absent or invalid preference follows BB typography (`app.tsx:246-261`, `font-size.ts:1-8`).
- Scroll positions are stored in a single `md-editor:scroll` `localStorage` object capped at 200 entries; each `saveScroll` updates only the supplied scroller (`rich` or `source`), preserves the other scroller’s value, moves the key to most-recently-used position, and evicts the oldest entries beyond 200 (`scroll-memory.ts:7-8`, `scroll-memory.ts:38-50`).
- Targeted line opens (`experimental_lineRange`) bypass scroll-memory restoration so explicit line navigation takes precedence (`app.tsx:489`, `app.tsx:526`).
- Rich scroll restoration retries every 50 ms up to 1000 ms while async content grows and cancels on `wheel`, `touchmove`, `keydown`, or `pointerdown` (`app.tsx:43-44`, `app.tsx:489-514`).
- CodeMirror’s `Mod-s` invokes the opener save callback (`editor.tsx:88`, `editor.tsx:65-66`); the opener also handles the shortcut at its root (`app.tsx:397-408`).
- The tab context menu closes tabs one at a time after re-querying BB’s tab strip, excludes pinned tabs from close groups, and stores pin names per route (`tabs.ts:16-27`, `tabs.ts:50-58`, `tabs.ts:82-114`).
- Tab menu DOM selectors rely on BB tab-strip data attributes (`tabs.ts:8-12`, `tabs.ts:61-75`).

## Public API or commands

| Import / command | File:line | Purpose |
|---|---|---|
| `MarkdownEditor` | `editor.tsx:46-122` | CodeMirror source editor; accepts `markdown` or `yaml`, change/save callbacks, and optional gutter. |
| `EditorHandle`, `revealLines` | `editor.tsx:44-45`, `editor.tsx:124-130` | Exposes the source view reference and selects a bounded line range. |
| `RichEditorProps`, `AssetResolver`, `Heading`, `RichMarkdownEditor`, `headingsOf`, `scrollToPos`, `revealSourceLine`, `editLinkFlow`, `insertMenuItems`, `RICH_CSS` | `rich.tsx:333-334`, `rich.tsx:389-399`, `rich.tsx:411-442`, `rich.tsx:446-520`, `rich.tsx:732-781`, `rich.tsx:893-952` | Rich editor types, component, navigation helpers, link/menu actions, and styles. |
| `mountTabMenu` | `tabs.ts:61-120` | Installs the side-panel tab context menu. |
| `t`, `detectLocale`, `modKey`, `Locale`, `I18nKey` | `i18n.ts:196`, `i18n.ts:391-407` | Locale type, key type, locale detection, and English/Russian UI string lookup; `t` expands `{mod}` and `{alt}` and normalizes shortcut symbols for the current platform. |
| `FONT_SIZE_KEY`, `parseFontSize` | `font-size.ts:1-8` | Browser preference key and validation for the optional font-size override. |
| `ScrollPos`, `scrollKey`, `saveScroll`, `loadScroll` | `scroll-memory.ts:5-13`, `scroll-memory.ts:38-59` | Scroll offset shape, per-file storage key builder, bounded LRU save, and safe load. |

## Gotchas

- Source and rich views have different dirty comparisons; source compares full text, rich mode compares normalized body and front matter (`app.tsx:274-276`).
- Rich scroll restoration runs once per key per opener mount and stops after 1000 ms if async diagrams or images have not expanded the scroller to the saved offset (`app.tsx:452-454`, `app.tsx:489-514`, `scroll-memory.ts:11-13`).
- Tab pin identity is the tab label under the current route, not a persistent tab identifier (`tabs.ts:26-37`, `tabs.ts:104-112`).

<!-- lane-pilot:backlinks -->
## Referenced by

- [Architecture](architecture.md)
- [Release checklist](demo.md)
- [Markdown PRO overview](overview.md)
