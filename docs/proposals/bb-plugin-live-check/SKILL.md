---
name: bb-plugin-live-check
description: Run a live, read-only check of a BB plugin in the owner's BB web app after an install or update — version, panel, clicks, console errors, narrow view and screenshots.
---

# BB plugin live check

Use this skill after a plugin install or update to confirm that the owner's BB web app really serves the new version and that the plugin's screens still work. It is read-only: it looks, clicks navigation and reads state, but it never saves or deletes anything.

## Parameters

| Parameter | Meaning |
| --- | --- |
| `plugin_id` | The plugin id BB knows, for example `my-posts`. |
| `expected_version` | The version the install or update should have produced, for example `0.2.8`. |
| `screens` | A list of `{name, path under /plugins/<plugin_id>/<plugin_id>, what to check}`. |
| `pm_thread` (optional) | The PM thread id that owns the screenshot folder. |

```yaml
plugin_id: my-posts
expected_version: 0.2.8
screens:
  - name: main
    path: /plugins/my-posts/my-posts
    check: rail button opens the panel, aria-pressed="true", window.__errs empty
  - name: settings
    path: /plugins/my-posts/my-posts/settings
    check: settings render and every control is readable
pm_thread: thr_example
```

## Step 1 — Version

Run `bb plugin list --json` and take the entry whose `id` is `plugin_id`:

```bash
bb plugin list --json
```

The output is `{plugins:[{id, version, enabled, status, source, rootDir}]}`. Check that `version` equals `expected_version` and that the plugin is running (`enabled: true`, `status: "running"`).

Then resolve the source:

```bash
bb plugin source <plugin_id>
```

Check for `tag: v<expected_version>` and the line `resolved: ...@v<expected_version> (<commit>)`. For example, `bb plugin source my-posts` prints:

```text
my-posts
  requested: git:https://github.com/VKirill/bb-plugin-my-posts.git@>=0.1.1 <1.0.0
  resolved: https://github.com/VKirill/bb-plugin-my-posts.git@v0.2.8 (621886e2fd5c)
  tag: v0.2.8
```

Report `CHECK version: pass - ...`. On a mismatch report `CHECK version: fail - ...` and end with `ERRAND: done`; do not continue to the browser.

## Step 2 — Attach

Run `browser-harness doctor` first. browser-harness is confirmed only on `host_7sea4qaad8`.

Form A — the `browser-harness` CLI (`~/.local/bin/browser-harness`) with a heredoc:

```bash
browser-harness <<'PY'
print(page_info())
PY
```

`cdp`, `click_at_xy`, `wait`, `page_info` and the screenshot helper `capture_screenshot` are pre-imported.

Form B — the venv Python at `/Users/vechkasov/Documents/BB-сервис/plugins/jev-ultrafast/.venv/bin/python`:

```python
from browser_harness.admin import ensure_daemon
from browser_harness.helpers import cdp

ensure_daemon()
target = cdp("Target.createTarget", url="about:blank", background=True)["targetId"]
try:
    cdp("Page.navigate", url="https://bb.vechkasov.pro/")
    print(cdp("Target.getTargets"))
finally:
    cdp("Target.closeTarget", targetId=target)
```

## Step 3 — Address

The app address is `https://bb.vechkasov.pro/plugins/<plugin_id>/<plugin_id>[/settings...]`. Reload the app once after an install so the new bundle is served, then navigate to the first screen.

`getbb.app` is only a 'bb connect' landing page and not the app — always open the address above.

## Step 4 — Clicks

Read the plugin rail button's English `aria-label` from the DOM; do not guess a Russian label. A JS `element.click()` may not open the panel, so take the centre of the element rect and call `click_at_xy(x, y)` — for example `click_at_xy(30, 306)` opened `/plugins/my-posts/my-posts`.

Do each select-and-verify step in one script run, and confirm the state with `aria-pressed="true"` / `aria-pressed="false"`:

```python
btn = js("""(() => {
  const b = [...document.querySelectorAll('button,[role=button]')]
    .find(e => (e.getAttribute('aria-label') || '').toLowerCase().includes('my-posts'));
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return {label: b.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2};
})()""")
print(btn)
if btn:
    click_at_xy(btn["x"], btn["y"])
    wait(1.0)
    print(js("(() => { const b = [...document.querySelectorAll('button,[role=button]')].find(e => (e.getAttribute('aria-label') || '').toLowerCase().includes('my-posts')); return b ? b.getAttribute('aria-pressed') : null; })()"))
```

## Step 5 — Console and narrow view

Before the checks, inject a `window.__errs` hook that wraps `console.error` and listens to the window `error` and `unhandledrejection` events:

```python
js("""(() => {
  window.__errs = window.__errs || [];
  const orig = console.error;
  console.error = function(...a) { window.__errs.push(a.map(String).join(' ')); return orig.apply(console, a); };
  window.addEventListener('error', e => window.__errs.push('error: ' + (e.message || e)));
  window.addEventListener('unhandledrejection', e => window.__errs.push('unhandledrejection: ' + (e.reason || e)));
  return true;
})()""")
```

Read it after each screen:

```python
print(js("window.__errs"))
```

For the narrow check, override the device metrics and always clear them in `finally`:

```python
cdp("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=2, mobile=True)
try:
    print(page_info())
finally:
    cdp("Emulation.clearDeviceMetricsOverride")
```

Form B has no `js` or `page_info` preloaded; use `cdp("Runtime.evaluate", expression="...")` and `cdp("Page.getLayoutMetrics")` there.

## Step 6 — Screenshots

Save one PNG per screen to `<plugin repo>/.bb/chats/<PM thread>/artifacts/live-<expected_version>/NN-<name>.png`: `NN` is the two-digit order number and `<name>` is the screen name from `screens`. Example: `.bb/chats/thr_example/artifacts/live-0.2.8/01-main.png`.

Form A: `capture_screenshot(path)`. Form B: take `cdp("Page.captureScreenshot", format="png")["data"]`, decode it and write the PNG file directly — do not pipe base64 into sh/bash/zsh.

## Rules

- The skill is read-only: never click Delete, Rename, Save, the language buttons or the model picker. If a screen shows a destructive control, leave it alone and report it.
- The app is `https://bb.vechkasov.pro/plugins/<plugin_id>/<plugin_id>[/settings...]`; reload once after an install. `getbb.app` is only a 'bb connect' landing page and not the app.
- Write files directly (`capture_screenshot(path)` or a Python `open(path, "wb")`); do not pipe base64 into sh/bash/zsh — the hub-guard blocks it ('[hub-guard] base64*|*sh is not available to Lane Pilot agents').
- Do not run `bb browser-automation open`: it fails with invalid_selection ('Desktop sessions require --desktop <instance-id>').
- A 'Подготовка треда' wait longer than 6 minutes is `CHECK <name>: delay - Подготовка треда still running after 6m`, not a fail. Keep waiting or report the delay; it is not a plugin error.

## Step 7 — Finish

Close the tab you opened: `cdp("Target.closeTarget", targetId=target)` (Form B, in `finally`) or `close_tab()` (Form A).

Then print the report: one line per check as `CHECK <name>: pass|fail|delay - <evidence>`, and the last line `ERRAND: done`.

## Example report — my-posts 0.2.8

```text
CHECK version: pass - bb plugin list --json: id=my-posts version=0.2.8 enabled=true status=running; bb plugin source: tag: v0.2.8, resolved: https://github.com/VKirill/bb-plugin-my-posts.git@v0.2.8 (621886e2fd5c)
CHECK panel: pass - click_at_xy(30, 306) opened /plugins/my-posts/my-posts; rail aria-label read from the DOM; aria-pressed="true"
CHECK settings: pass - /plugins/my-posts/my-posts/settings rendered; controls readable
CHECK console: pass - window.__errs empty on every screen
CHECK narrow: pass - 390x844 @2x mobile, no horizontal overflow; Emulation.clearDeviceMetricsOverride called
ERRAND: done
```
