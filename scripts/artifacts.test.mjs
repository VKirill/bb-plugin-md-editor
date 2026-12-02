import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('package.json', root)));
const meta = JSON.parse(readFileSync(new URL('dist/app.meta.json', root)));

test('app artifacts obey the BB 0.51 chunk contract', () => {
  assert.equal(meta.pluginId, 'md-editor');
  assert.equal(meta.pluginVersion, manifest.version);
  assert.ok(existsSync(new URL('dist/app.js', root)));
  if (meta.chunks === undefined) {
    assert.equal(meta.artifactFormatVersion, 1);
    return;
  }
  assert.equal(meta.artifactFormatVersion, 2);
  assert.ok(Array.isArray(meta.chunks));
  for (const chunk of meta.chunks) {
    assert.match(chunk, /^chunks\/[A-Za-z0-9_-]+\.js$/);
    assert.ok(existsSync(new URL(`dist/${chunk}`, root)), chunk);
  }
  assert.ok(Array.isArray(meta.entryChunks));
  assert.ok(meta.entryChunks.every((chunk) => meta.chunks.includes(chunk)));
  assert.ok(Array.isArray(meta.chunkRuntimeSlots));
  assert.ok(meta.chunkRuntimeSlots.every((slot) => typeof slot === 'string'));
});

test('every generated relative JavaScript import has a deployed artifact', () => {
  for (const file of ['app.js', ...(meta.chunks ?? [])]) {
    const source = readFileSync(new URL(`dist/${file}`, root), 'utf8');
    for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*["'](\.[^"']+\.js)["']/g)) {
      assert.ok(existsSync(new URL(match[1], new URL(`dist/${file}`, root))), `${file}: ${match[1]}`);
    }
  }
});
