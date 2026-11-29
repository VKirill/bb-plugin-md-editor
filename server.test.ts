import assert from "node:assert/strict";
import { test } from "node:test";
import { agentConfiguration } from "./server.ts";

test("enabling the agent skill provides markdown-pro and its original instructions", () => {
  assert.deepEqual(agentConfiguration(true), {
    tools: [],
    skills: ["markdown-pro"],
    instructions:
      "When you create or substantially rewrite a Markdown (.md) file for the user, follow the markdown-pro skill: callouts, collapsible details, Mermaid, LaTeX, task lists, status tables, directory trees, ASCII box maps (`┌─┐` / `↓`), YAML front matter, and paired HTML template comments (`<!-- name:start -->` … `<!-- name:end -->`) render as a formatted, editable document in BB's Markdown PRO editor.",
  });
});

test("disabling the agent skill omits markdown-pro and its instructions", () => {
  assert.deepEqual(agentConfiguration(false), { tools: [], skills: [] });
});
