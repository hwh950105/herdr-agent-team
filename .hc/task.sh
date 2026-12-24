#!/usr/bin/env bash
# macOS·Linux: .hc/task.mjs 를 부른다. 사용법과 종료 코드는 그 파일의 머리말에 있다.
command -v node >/dev/null || { echo "경고: node 가 필요합니다" >&2; exit 1; }
exec node "$(dirname "$0")/task.mjs" "$@"
