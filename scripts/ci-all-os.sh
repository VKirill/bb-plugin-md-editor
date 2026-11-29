#!/usr/bin/env bash
# Runs typecheck and tests across all three CI machines (macOS mini-ci, Linux ovh-ci, Windows win-ci)
# in parallel before git push. If a green receipt for the exact commit tree already exists locally,
# skips re-running unless CI_ALL_FORCE=1 is set.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

TREE_SHA="$(git rev-parse 'HEAD^{tree}')"
HEAD_SHA="$(git rev-parse --short=12 HEAD)"
DIRTY="$(git status --porcelain --untracked-files=no)"
RECEIPT_DIR="${HOME}/.lane-pilot/test-receipts/bb-plugin-md-editor"
RECEIPT_FILE="${RECEIPT_DIR}/${TREE_SHA}.all-os.ok"

if [ -z "$DIRTY" ] && [ "${CI_ALL_FORCE:-0}" != "1" ] && [ -f "$RECEIPT_FILE" ]; then
  echo "✓ ci-all-os: receipt exists for tree ${TREE_SHA:0:12} (HEAD $HEAD_SHA) — macOS, Linux, Windows verified."
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

ARCHIVE="$TMP_DIR/src.tar"
# Package the tracked files from HEAD (or working tree if dirty)
if [ -z "$DIRTY" ]; then
  git archive --format=tar -o "$ARCHIVE" HEAD
else
  echo "ci-all-os: working tree has uncommitted tracked changes; archiving working tree..." >&2
  git ls-files -z | tar --null -cf "$ARCHIVE" -T -
fi

LOCK_HASH="$(shasum -a 256 package-lock.json | awk '{print $1}')"

run_macos() {
  local log="$TMP_DIR/macos.log"
  echo "→ [macOS mini-ci] starting..."
  (
    ssh -o ConnectTimeout=10 -o BatchMode=yes mini-ci "mkdir -p ~/md-editor-ci"
    scp -q "$ARCHIVE" mini-ci:~/md-editor-ci/src.tar
    ssh -o BatchMode=yes mini-ci "bash -s" "$LOCK_HASH" <<'EOF'
set -euo pipefail
export PATH="$HOME/node/bin:/usr/bin:/bin:/usr/sbin:/sbin"
LOCK_HASH="$1"
cd ~/md-editor-ci
mkdir -p work
find work -mindepth 1 -maxdepth 1 ! -name node_modules ! -name .lock-hash -exec rm -rf {} +
tar -xf src.tar -C work
cd work
if [ ! -d node_modules ] || [ "$(cat .lock-hash 2>/dev/null || true)" != "$LOCK_HASH" ]; then
  npm ci --include=dev --no-audit --no-fund --fetch-retries=5 >/dev/null
  echo "$LOCK_HASH" > .lock-hash
fi
npm run typecheck
npm test
EOF
  ) >"$log" 2>&1
}

run_linux() {
  local log="$TMP_DIR/linux.log"
  echo "→ [Linux ovh-ci] starting..."
  (
    ssh -o ConnectTimeout=10 -o BatchMode=yes ovh-ci "mkdir -p ~/md-editor-ci"
    scp -q "$ARCHIVE" ovh-ci:~/md-editor-ci/src.tar
    ssh -o BatchMode=yes ovh-ci "bash -s" "$LOCK_HASH" <<'EOF'
set -euo pipefail
LOCK_HASH="$1"
cd ~/md-editor-ci
mkdir -p work
find work -mindepth 1 -maxdepth 1 ! -name node_modules ! -name .lock-hash -exec rm -rf {} +
tar -xf src.tar -C work
cd work
if [ ! -d node_modules ] || [ "$(cat .lock-hash 2>/dev/null || true)" != "$LOCK_HASH" ]; then
  npm ci --include=dev --no-audit --no-fund --fetch-retries=5 >/dev/null
  echo "$LOCK_HASH" > .lock-hash
fi
npm run typecheck
npm test
EOF
  ) >"$log" 2>&1
}

run_windows() {
  local log="$TMP_DIR/windows.log"
  echo "→ [Windows win-ci] starting..."
  (
    cat > "$TMP_DIR/win-run.ps1" <<'PSEOF'
param([string]$LockHash)
$ErrorActionPreference = 'Stop'
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
$base = Join-Path $env:USERPROFILE 'md-editor-ci'
$work = Join-Path $base 'work'
if (-not (Test-Path $work)) { New-Item -ItemType Directory $work | Out-Null }
Get-ChildItem -Path $work -Force | Where-Object { $_.Name -ne 'node_modules' -and $_.Name -ne '.lock-hash' } | Remove-Item -Recurse -Force
tar -xf (Join-Path $base 'src.tar') -C $work
Set-Location $work
$prevHash = if (Test-Path '.lock-hash') { (Get-Content '.lock-hash' -Raw).Trim() } else { '' }
if ((-not (Test-Path 'node_modules')) -or ($prevHash -ne $LockHash)) {
  cmd /c "npm ci --include=dev --no-audit --no-fund --fetch-retries=5 > npm.log 2>&1"
  if ($LASTEXITCODE -ne 0) { Get-Content npm.log -Tail 40; exit $LASTEXITCODE }
  Set-Content -Path '.lock-hash' -Value $LockHash -NoNewline
}
cmd /c "npm run typecheck 2>&1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
cmd /c "npm test 2>&1"
exit $LASTEXITCODE
PSEOF
    ssh -o ConnectTimeout=15 -o BatchMode=yes win-ci 'New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\md-editor-ci" | Out-Null'
    scp -q "$ARCHIVE" win-ci:md-editor-ci/src.tar
    scp -q "$TMP_DIR/win-run.ps1" win-ci:md-editor-ci/win-run.ps1
    ssh -o BatchMode=yes win-ci "powershell -NoProfile -ExecutionPolicy Bypass -File \"\$env:USERPROFILE\\md-editor-ci\\win-run.ps1\" -LockHash \"$LOCK_HASH\""
  ) >"$log" 2>&1
}

run_macos & pid_mac=$!
run_linux & pid_lin=$!
run_windows & pid_win=$!

rc_mac=0; wait $pid_mac || rc_mac=$?
rc_lin=0; wait $pid_lin || rc_lin=$?
rc_win=0; wait $pid_win || rc_win=$?

report() {
  local name="$1" rc="$2" log="$3"
  if [ "$rc" -eq 0 ]; then
    local summary
    summary="$(grep -E 'ℹ (tests|pass|fail|duration_ms)' "$log" | tr '\n' ' ' || true)"
    echo "✓ [$name] PASS $summary"
  else
    echo "✗ [$name] FAIL (exit $rc)" >&2
    tail -n 60 "$log" >&2
  fi
}

report "macOS mini-ci" "$rc_mac" "$TMP_DIR/macos.log"
report "Linux ovh-ci" "$rc_lin" "$TMP_DIR/linux.log"
report "Windows win-ci" "$rc_win" "$TMP_DIR/windows.log"

if [ "$rc_mac" -ne 0 ] || [ "$rc_lin" -ne 0 ] || [ "$rc_win" -ne 0 ]; then
  exit 1
fi

if [ -z "$DIRTY" ]; then
  mkdir -p "$RECEIPT_DIR"
  date -u +%Y-%m-%dT%H:%M:%SZ > "$RECEIPT_FILE"
fi
echo "✓ All 3 OS checks passed (macOS, Linux, Windows)."
