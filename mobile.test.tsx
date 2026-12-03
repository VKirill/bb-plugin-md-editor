import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Editor } from "@tiptap/core";

const dom = new JSDOM("<!doctype html><html lang='en'><body></body></html>", { url: "https://bb.test", pretendToBeVisual: true });
for (const key of ["window", "Window", "document", "navigator", "HTMLElement", "HTMLImageElement", "HTMLInputElement", "HTMLTextAreaElement", "Element", "Node", "Text", "DOMParser", "MutationObserver", "KeyboardEvent", "MouseEvent", "Event", "CustomEvent", "getComputedStyle", "localStorage"] as const) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) });
let smallScreen = true;
dom.window.matchMedia = (query: string) => ({ matches: smallScreen && query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
Object.assign(globalThis, { matchMedia: dom.window.matchMedia });
let resize: ((entries: { contentRect: { width: number } }[]) => void) | undefined;
class TestResizeObserver {
  constructor(callback: typeof resize) { resize = callback; }
  observe() {} disconnect() {} unobserve() {}
}
Object.assign(globalThis, { ResizeObserver: TestResizeObserver });
Object.assign(dom.window, { ResizeObserver: TestResizeObserver });
Object.assign(dom.window.Range.prototype, { getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), getClientRects: () => [] });

let Opener: any;
const content = "---\ntitle: Mobile document\n---\n\n# Reading\n\nOriginal paragraph.\n";
const writes: unknown[] = [];
const loaded = { content, sha256: "baseline", hostName: "Test", hostId: "host", absPath: "/test/read.md", rootPath: "/test" };
const rpc = { call: async (method: string, input: unknown) => {
  if (method === "open") return loaded;
  if (method === "stat") return { exists: true, sha256: "baseline" };
  if (method === "assetBase") return { baseUrl: "https://bb.test/assets", rootPath: "/test" };
  writes.push(input); return { outcome: "written", sha256: "saved" };
} };
const navigate = { openUrl() {}, toThread() {} };
const composer = { updateText() {}, focus() {} };
(globalThis as any).__bbPluginRuntime = { pluginSdkApp: {
  definePluginApp: (register: any) => { register({ contentScripts: { register() {} }, slots: { fileOpener: (slot: any) => { Opener = slot.component; } } }); return {}; },
  useRpc: () => rpc, useBbNavigate: () => navigate, useComposer: () => composer,
} };
const { PropertiesPanel } = await import("./app.tsx");
const { RichMarkdownEditor } = await import("./rich.tsx");
const { buildContextItems } = await import("./context-menu.tsx");
const { t } = await import("./i18n.ts");

async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); }); }
function host() { const el = document.createElement("div"); document.body.append(el); return { el, root: createRoot(el) }; }
async function click(el: Element | null) { assert.ok(el); await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); }); await flush(); }
function button(el: Element, label: string) { return Array.from(el.querySelectorAll("button")).find(b => b.textContent?.trim() === label) ?? null; }

test("standalone and inline images survive context menu, autosave and View", async () => {
  const { el, root } = host();
  const previousContent = loaded.content;
  const previousAutosave = localStorage.getItem("md-editor:autosave");
  const fixture = '# Demo\n\n![Example](image.png "Title")\n\nText ![Badge](badge.png) stays inline.\n\n- [ ] Pending\n';
  const beforeWrites = writes.length;
  loaded.content = fixture;
  localStorage.removeItem("md-editor:autosave");
  const props = { path: "read.md", source: { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null }, experimental_lineRange: null, Original: () => createElement("p", null, "Host fallback") };
  try {
    await act(async () => root.render(createElement(Opener, props)));
    await flush();
    await click(button(el, t("editShort")));
    const prose = el.querySelector<HTMLElement & { editor?: Editor }>(".mdpro-prose");
    const editor = prose?.editor;
    assert.ok(editor);
    editor.state.doc.check();
    assert.equal(editor.getMarkdown().trimEnd(), fixture.trimEnd());
    assert.ok(prose?.querySelector('p > img[alt="Example"]'));
    assert.ok(prose?.querySelector('p > img[alt="Badge"]'));
    assert.equal(writes.length, beforeWrites, "opening and entering Edit must not save");

    const heading = prose?.querySelector("h1");
    assert.ok(heading);
    editor.view.posAtCoords = () => ({ pos: 2, inside: 0 }); // jsdom does not lay out text.
    await act(async () => { heading.dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    assert.ok(button(el, t("ctxCopyReference")));
    assert.equal(editor.state.selection.from, 2);
    await act(async () => { editor.view.dispatch(editor.state.tr.insertText("Updated Demo", 1, 5)); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1700)); });
    assert.equal(writes.length, beforeWrites + 1);
    const write = writes.at(-1) as { content: string; expectedSha256: string };
    assert.equal(write.expectedSha256, "baseline");
    assert.equal(write.content.trimEnd(), fixture.replace("# Demo", "# Updated Demo").trimEnd());

    await click(button(el, t("formattedShort")));
    assert.equal(el.querySelector(".mdpro-prose"), prose);
    assert.equal(prose?.getAttribute("contenteditable"), "false");
    assert.equal(heading.textContent, "Updated Demo");
    assert.equal(el.querySelector(".mdpro-ctx-root"), null);
  } finally {
    await act(async () => root.unmount());
    el.remove();
    loaded.content = previousContent;
    writes.splice(beforeWrites);
    if (previousAutosave === null) localStorage.removeItem("md-editor:autosave");
    else localStorage.setItem("md-editor:autosave", previousAutosave);
  }
});

test("images already mounted are refreshed when the preview URL arrives", async () => {
  const { el, root } = host();
  const previousContent = loaded.content;
  const previousCall = rpc.call;
  let resolveBase!: (value: { baseUrl: string; rootPath: string }) => void;
  const pending = new Promise<{ baseUrl: string; rootPath: string }>(resolve => { resolveBase = resolve; });
  loaded.content = "# Read\n\nA slide ![Slide](assets/slide.png) in the document.\n";
  rpc.call = async (method, input) => method === "assetBase" ? pending : previousCall(method, input);
  const beforeWrites = writes.length;
  localStorage.setItem("md-editor:autosave", "off");
  const props = { path: "read.md", source: { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null }, experimental_lineRange: null, Original: () => null };
  try {
    await act(async () => root.render(createElement(Opener, props)));
    await flush();
    const img = el.querySelector<HTMLImageElement>(".mdpro-prose img");
    assert.ok(img);
    img.dispatchEvent(new dom.window.Event("error"));
    assert.ok(img.classList.contains("mdpro-img-broken"));
    await act(async () => { resolveBase({ baseUrl: "https://bb.test/preview", rootPath: "/test" }); });
    await flush();
    assert.equal(img.src, "https://bb.test/preview/assets/slide.png");
    img.dispatchEvent(new dom.window.Event("load"));
    assert.equal(img.classList.contains("mdpro-img-broken"), false);
    assert.equal(writes.length, beforeWrites, "loading images must not rewrite Markdown");
  } finally {
    await act(async () => root.unmount()); el.remove(); loaded.content = previousContent; rpc.call = previousCall;
  }
});

// This failed in the submitted PR: editingYaml hid both the card and the editor.
test("leaving YAML editing shows properties and hides its editor", async () => {
  const { el, root } = host();
  try {
    await act(async () => root.render(createElement(PropertiesPanel, { value: "title: Review title", onChange() {}, editable: true })));
    await click(el.querySelector("button"));
    await click(button(el, t("editYaml")));
    assert.ok(el.querySelector(".cm-editor"));
    await act(async () => root.render(createElement(PropertiesPanel, { value: "title: Review title", onChange() {}, editable: false })));
    assert.ok(el.textContent?.includes("Review title"));
    assert.equal(el.querySelector(".cm-editor"), null);
  } finally { await act(async () => root.unmount()); el.remove(); }
});

test("node views follow Edit/View without replacing the editor or losing changes", async () => {
  const { el, root } = host();
  let editor: Editor | undefined;
  const markdown = '> [!NOTE] Title\n> Read me.\n\n```json\n{"a":1}\n```\n\n<div>Preserved HTML</div>\n';
  const props = { initialMarkdown: markdown, showToolbar: false, resolveAsset: { current: (src: string) => src }, onReady: (value: Editor) => { editor = value; }, onChange() {}, onLink: () => false, onThread() {}, onQuote() {}, onReference() {}, onEditMath() {}, onEditLink() {} };
  try {
    await act(async () => root.render(createElement(RichMarkdownEditor, { ...props, editable: false })));
    await flush();
    assert.ok(editor);
    const original = editor;
    assert.equal(el.querySelector<HTMLInputElement>(".mdpro-callout-title")?.disabled, true);
    assert.equal(el.querySelector<HTMLInputElement>(".mdpro-code-lang")?.disabled, true);
    assert.equal(el.querySelector(".mdpro-prose")?.getAttribute("contenteditable"), "false");
    const items = buildContextItems(editor, { x: 0, y: 0, link: "https://example.com", image: null, selection: { from: 0, to: 0 } }, { quote() {}, startComment() {}, copyReference() {}, editLink() {}, openLink() {}, openImage() {}, insertItems: () => [] });
    const labels = items.filter(item => item !== "sep").map(item => item.label);
    assert.ok(labels.includes(t("ctxQuoteBlock")));
    assert.ok(labels.includes(t("ctxCopyReference")));
    assert.ok(labels.includes(t("ctxOpenLink")));
    assert.ok(!labels.includes(t("ctxPaste")));
    assert.ok(!labels.includes(t("ctxEditLink")));
    await act(async () => root.render(createElement(RichMarkdownEditor, { ...props, editable: true })));
    assert.equal(editor, original);
    assert.equal(el.querySelector<HTMLInputElement>(".mdpro-callout-title")?.disabled, false);
    assert.equal(el.querySelector<HTMLInputElement>(".mdpro-code-lang")?.disabled, false);
    await act(async () => { editor!.commands.insertContentAt(editor!.state.doc.content.size, "Unsaved text."); });
    const edited = editor.getMarkdown();
    await click(button(el.querySelector(".mdpro-raw")!, t("editCode")));
    assert.ok(el.querySelector(".mdpro-raw-edit"));
    await act(async () => root.render(createElement(RichMarkdownEditor, { ...props, editable: false })));
    assert.equal(editor, original);
    assert.equal(editor.getMarkdown(), edited);
    assert.equal(el.querySelector<HTMLInputElement>(".mdpro-callout-title")?.disabled, true);
    assert.equal(el.querySelector<HTMLInputElement>(".mdpro-code-lang")?.disabled, true);
    assert.equal(el.querySelector(".mdpro-raw-edit"), null);
  } finally { await act(async () => root.unmount()); el.remove(); }
});

test("mobile modes keep source read-only and resizing never enables editing", async () => {
  const { el, root } = host();
  localStorage.setItem("md-editor:autosave", "off");
  const props = { path: "read.md", source: { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null }, experimental_lineRange: null, Original: () => null };
  try {
    await act(async () => root.render(createElement(Opener, props)));
    await flush();
    assert.equal(el.querySelector(".mdpro-prose")?.getAttribute("contenteditable"), "false");
    await click(button(el, t("rawShort")));
    assert.equal(el.querySelector(".cm-content")?.getAttribute("contenteditable"), "false");
    await act(async () => { smallScreen = false; resize?.([{ contentRect: { width: 1200 } }]); });
    assert.equal(el.querySelector(".cm-content")?.getAttribute("contenteditable"), "false");
    await click(button(el, t("editShort")));
    assert.equal(el.querySelector(".mdpro-prose")?.getAttribute("contenteditable"), "true");
    await act(async () => { smallScreen = true; resize?.([{ contentRect: { width: 390 } }]); });
    assert.equal(el.querySelector(".mdpro-prose")?.getAttribute("contenteditable"), "true");
    assert.ok(el.querySelector('[role="toolbar"]'), "formatting stays visible in Edit after narrowing the panel");
    await act(async () => { smallScreen = false; resize?.([{ contentRect: { width: 1200 } }]); });
    assert.ok(button(el, t("formattedShort")), "mode controls stay available on wide panels in Edit");
    await click(button(el, t("formattedShort")));
    assert.equal(el.querySelector(".mdpro-prose")?.getAttribute("contenteditable"), "false");
    assert.equal(writes.length, 0);
  } finally { smallScreen = true; await act(async () => root.unmount()); el.remove(); }
});

test("native Windows links survive the rich editor URI validation and click handling", async () => {
  const { el, root } = host();
  const received: string[] = [];
  const markdown = '[drive](<C:\\Project\\a.md>) [forward](C:/Project/b.md) [unc](<\\\\\\\\server\\share\\c.md>) [unsafe](javascript:alert)';
  const props = { initialMarkdown: markdown, editable: false, showToolbar: false, resolveAsset: { current: (src: string) => src }, onReady() {}, onChange() {}, onLink: (href: string) => { received.push(href); return true; }, onThread() {}, onQuote() {}, onReference() {}, onEditMath() {}, onEditLink() {} };
  try {
    await act(async () => root.render(createElement(RichMarkdownEditor, props)));
    await flush();
    for (const label of ['drive', 'forward', 'unc']) {
      const anchor = Array.from(el.querySelectorAll('a')).find(a => a.textContent === label);
      await click(anchor ?? null);
    }
    assert.deepEqual(received, ['C:\\Project\\a.md', 'C:/Project/b.md', '\\\\server\\share\\c.md']);
    assert.equal(el.querySelector('a[href^="javascript:"]'), null);
  } finally { await act(async () => root.unmount()); el.remove(); }
});

test("standard preview docks Edit in the host header and returns to Markdown PRO", async () => {
  const { el, root } = host();
  const previousCall = rpc.call;
  rpc.call = async (method, input) => {
    if (method === "open") throw new Error("Cannot load in the rich editor");
    return previousCall(method, input);
  };
  const Original = () => createElement("div", null,
    createElement("div", { role: "tablist" },
      createElement("button", { "aria-pressed": true }, "Preview"),
      createElement("button", { "aria-pressed": false }, "Raw")),
    createElement("p", null, "Host document"));
  const props = { path: "read.md", source: { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null }, experimental_lineRange: null, Original };
  try {
    await act(async () => root.render(createElement(Opener, props)));
    await flush();
    await click(button(el, t("standardPreview")));
    assert.ok(el.textContent?.includes("Host document"));
    const toggle = el.querySelector<HTMLElement>('[role="tablist"]');
    assert.equal(toggle?.style.display, "none");
    assert.equal(el.querySelectorAll('[data-mdpro-edit-dock]').length, 1);
    await act(async () => toggle!.appendChild(document.createElement("span")));
    await flush();
    assert.equal(el.querySelectorAll('[data-mdpro-edit-dock]').length, 1);
    rpc.call = previousCall;
    await click(button(el, t("edit")));
    await flush();
    assert.equal(el.querySelector('[data-mdpro-edit-dock]'), null);
    assert.ok(!el.textContent?.includes("Host document"));
  } finally { rpc.call = previousCall; await act(async () => root.unmount()); el.remove(); }
});

test("standard preview keeps Edit available when the host has no mode toggle", async () => {
  const { el, root } = host();
  const previousCall = rpc.call;
  rpc.call = async (method, input) => {
    if (method === "open") throw new Error("Cannot load in the rich editor");
    return previousCall(method, input);
  };
  const props = { path: "read.md", source: { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null }, experimental_lineRange: null, Original: () => createElement("p", null, "Host document") };
  try {
    await act(async () => root.render(createElement(Opener, props)));
    await flush();
    await click(button(el, t("standardPreview")));
    assert.ok(button(el, t("edit")));
    assert.ok(el.textContent?.includes("Host document"));
  } finally { rpc.call = previousCall; await act(async () => root.unmount()); el.remove(); }
});

test("the actions menu opens the standard preview for a loaded document", async () => {
  const { el, root } = host();
  const props = { path: "read.md", source: { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null }, experimental_lineRange: null, Original: () => createElement("p", null, "Standard document") };
  try {
    await act(async () => root.render(createElement(Opener, props)));
    await flush();
    await click(el.querySelector(`[aria-label="${t("moreActions")}"]`));
    await click(button(document.body, t("standardPreview")) ?? Array.from(document.querySelectorAll('[role="menuitem"]')).find(item => item.textContent?.trim() === t("standardPreview")) ?? null);
    assert.ok(el.textContent?.includes("Standard document"));
    assert.ok(button(el, t("edit")));
    await click(button(el, t("edit")));
    assert.ok(el.querySelector(".mdpro-editor"));
    assert.equal(el.querySelector(".mdpro-prose")?.getAttribute("contenteditable"), "true");
  } finally { await act(async () => root.unmount()); el.remove(); }
});

test("a late preview response cannot replace the next document's image base", async () => {
  const { el, root } = host();
  const previousCall = rpc.call;
  let oldBase!: (value: { baseUrl: string; rootPath: string }) => void;
  let newBase!: (value: { baseUrl: string; rootPath: string }) => void;
  const oldPending = new Promise<{ baseUrl: string; rootPath: string }>(resolve => { oldBase = resolve; });
  const newPending = new Promise<{ baseUrl: string; rootPath: string }>(resolve => { newBase = resolve; });
  rpc.call = async (method, input) => {
    const { path } = input as { path: string };
    if (method === "open") return { ...loaded, content: "# Document\n\nInline ![Image](assets/a.png) in the document.\n", absPath: `/${path}`, rootPath: "/" };
    if (method === "assetBase") return path === "first.md" ? oldPending : newPending;
    return previousCall(method, input);
  };
  const source = { kind: "host", experimental_hostId: "host", threadId: null, environmentId: null, projectId: null };
  try {
    await act(async () => root.render(createElement(Opener, { path: "first.md", source, experimental_lineRange: null, Original: () => null })));
    await flush();
    await act(async () => root.render(createElement(Opener, { path: "second.md", source, experimental_lineRange: null, Original: () => null })));
    await flush();
    await act(async () => newBase({ baseUrl: "https://bb.test/new", rootPath: "/" }));
    await flush();
    const img = el.querySelector<HTMLImageElement>(".mdpro-prose img");
    assert.equal(img?.src, "https://bb.test/new/assets/a.png");
    await act(async () => oldBase({ baseUrl: "https://bb.test/old", rootPath: "/" }));
    await flush();
    assert.equal(img?.src, "https://bb.test/new/assets/a.png");
  } finally { rpc.call = previousCall; await act(async () => root.unmount()); el.remove(); }
});
