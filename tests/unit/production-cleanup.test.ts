import { spawnSync } from 'node:child_process'
import { expect, test } from 'bun:test'

for (const status of [0, 17]) {
  test(`production cleanup waits for both apps and preserves status ${status}`, () => {
    const result = spawnSync('bash', ['-c', `
      set -euo pipefail
      run_dir=$(mktemp -d)
      database_container=business
      access_container=access
      docker() {
        echo "$2" >&2
        if kill -0 "$admin_pid" "$portal_pid" 2>/dev/null; then echo premature >&2; fi
      }
      runtime() {
        trap 'sleep "$1"; echo "Audit access events lost at shutdown { count: 1 }" >&2; exit' TERM
        echo ready >&2
        echo "Audit access events dropped" >&2
        echo "Audit access batch could not be stored" >&2
        while true; do sleep 0.05; done
      }
      runtime 0.05 2>"$run_dir/admin.log" &
      admin_pid=$!
      runtime 0.2 2>"$run_dir/portal.log" &
      portal_pid=$!
      source <(sed -n '/^cleanup() {/,/^trap cleanup EXIT/p' scripts/test-production.sh)
      until [[ -s "$run_dir/admin.log" && -s "$run_dir/portal.log" ]]; do sleep 0.01; done
      exit ${status}
    `], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(status)
    expect(result.stderr).not.toContain('premature')
    expect(result.stderr.match(/Audit access events dropped/g)).toHaveLength(2)
    expect(result.stderr.match(/Audit access batch could not be stored/g)).toHaveLength(2)
    expect(result.stderr.match(/Audit access events lost at shutdown/g)).toHaveLength(2)
    expect(result.stderr).toContain('business\naccess')
  })
}
