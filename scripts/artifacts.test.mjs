import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { test } from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const dist = new URL("dist/", root);

function assertServedImports(file, source, servedFiles) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  function visit(node) {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const target = specifier.text;
      if ((target.startsWith("./") || target.startsWith("../")) && target.endsWith(".js")) {
        const resolved = posix.join(posix.dirname(file), target);
        assert.ok(servedFiles.has(resolved), `${file}: ${target} is not served by BB`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}

test("app artifacts obey the BB 0.51 chunk contract", () => {
  const manifest = JSON.parse(readFileSync(new URL("package.json", root)));
  const meta = JSON.parse(readFileSync(new URL("app.meta.json", dist)));
  assert.equal(meta.pluginId, "md-editor");
  assert.equal(meta.pluginVersion, manifest.version);
  if (meta.builtWith?.bbVersion === "0.51.0") {
    assert.equal(meta.artifactFormatVersion, 2, "BB 0.51.0 must emit split artifacts");
    assert.ok(meta.chunks?.length > 0, "BB 0.51.0 must emit chunks");
  }
  const servedFiles = new Set(["app.js"]);
  if (meta.chunks === undefined) {
    assert.equal(meta.artifactFormatVersion, 1);
  } else {
    assert.equal(meta.artifactFormatVersion, 2);
    assert.ok(Array.isArray(meta.chunks));
    for (const chunk of meta.chunks) {
      assert.match(chunk, /^chunks\/[A-Za-z0-9_-]+\.js$/);
      servedFiles.add(chunk);
    }
    assert.ok(Array.isArray(meta.entryChunks));
    assert.ok(meta.entryChunks.every((chunk) => meta.chunks.includes(chunk)));
    assert.ok(Array.isArray(meta.chunkRuntimeSlots));
    assert.ok(meta.chunkRuntimeSlots.every((slot) => typeof slot === "string"));
  }
  // BB serves app.js and the chunks listed in metadata, not other files in dist/.
  for (const file of servedFiles) {
    assertServedImports(file, readFileSync(new URL(file, dist), "utf8"), servedFiles);
  }
});

test("chunk checks cover static, side-effect, re-export and lazy imports", () => {
  for (const source of [
    'import value from "./dep.js";',
    'import "./dep.js";',
    'export * from "./dep.js";',
    'const load = () => import("./dep.js");',
  ]) {
    assert.doesNotThrow(() => assertServedImports("chunks/entry.js", source, new Set(["chunks/dep.js"])));
    assert.throws(() => assertServedImports("chunks/entry.js", source, new Set()), /not served by BB/);
  }
});
