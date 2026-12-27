#!/usr/bin/env bash
# Shared local resource gate. Does not choose or modify a worktree.
set -euo pipefail
if (( $# == 0 )); then
  echo 'Usage: bash with-heavy-gate.sh <command> [args...]' >&2
  exit 64
fi
case "$(pwd -P)" in
  /home/kk/code/project/.worktrees/gbu-20260912-a-teacher-control|/home/kk/code/project/.worktrees/gbu-20260912-b-template-archive|/home/kk/code/project/.worktrees/gbu-20260912-c-teaching-console) ;;
  *) echo 'Run in your assigned lane worktree.' >&2; exit 64 ;;
esac
parallel_gate_dir=/home/kk/code/project/Vibe-Coding-Class-Tool/.codex/runs/2026-09-12-parallel-prep
mkdir -p "$parallel_gate_dir"
exec 9>>"$parallel_gate_dir/heavy-gate.lock"
if ! flock -n 9; then
  echo 'Another lane is running a heavy gate. Exit 75 means wait and retry; do not delete the lock file.' >&2
  exit 75
fi
"$@"
