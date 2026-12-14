#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ $# -gt 0 && "$1" != --browser ]]; then
  printf 'Usage: %s [--browser [Playwright options]]\n' "$0" >&2
  exit 2
fi

for app in admin portal; do
  if [[ ! -f "$app/.output/server/index.mjs" ]]; then
    printf 'Build the server first with bun run --cwd %s build\n' "$app" >&2
    exit 1
  fi
done

admin_test_port="${TEST_ADMIN_PORT:-3181}"
portal_test_port="${TEST_PORTAL_PORT:-3180}"
for app_port in "$admin_test_port" "$portal_test_port"; do
  if [[ ! "$app_port" =~ ^[1-9][0-9]{0,4}$ ]] || (( app_port > 65535 )); then
    printf 'Invalid test port: %s\n' "$app_port" >&2
    exit 1
  fi
done
if [[ "$admin_test_port" == "$portal_test_port" ]]; then
  printf 'TEST_ADMIN_PORT and TEST_PORTAL_PORT must be distinct.\n' >&2
  exit 1
fi

database_suffix=
if [[ "${1:-}" == '--browser' ]]; then database_suffix=_demo; fi
database_admin="gcs_admin${database_suffix}"
database_portal="gcs_portal${database_suffix}"
run_dir="$(mktemp -d)"
database_container=
access_container=
admin_pid=
portal_pid=
cleanup() {
  test_result=$?
  trap - EXIT
  set +e
  local pid attempt
  local -a runtimes=()
  for pid in "$admin_pid" "$portal_pid"; do
    if [[ -n "$pid" ]] && kill "$pid" 2>/dev/null; then runtimes+=("$pid"); fi
  done
  if (( ${#runtimes[@]} )); then
    for attempt in {1..100}; do
      kill -0 "${runtimes[@]}" 2>/dev/null || break
      sleep 0.1
    done
    for pid in "${runtimes[@]}"; do
      if kill -KILL "$pid" 2>/dev/null; then
        printf 'Test runtime %s exceeded the 10 second shutdown limit\n' "$pid" >&2
      fi
      wait "$pid" 2>/dev/null
    done
  fi
  if [[ -n "$database_container" ]]; then docker stop "$database_container" >/dev/null || true; fi
  if [[ -n "$access_container" ]]; then docker stop "$access_container" >/dev/null || true; fi
  if (( test_result != 0 )); then
    for runtime_log in "$run_dir"/*.log; do
      if [[ -f "$runtime_log" ]]; then cat "$runtime_log" >&2; fi
    done
  else
    grep -HF -e 'Audit access events dropped' -e 'Audit access batch could not be stored' \
      -e 'Audit access events lost at shutdown' "$run_dir"/*.log >&2
  fi
  rm -f "$run_dir/admin.log" "$run_dir/portal.log"
  rmdir "$run_dir"
  exit "$test_result"
}
trap cleanup EXIT

database_container="$(docker run --detach --rm --publish 127.0.0.1::5432 \
  --env POSTGRES_PASSWORD=disposable-postgres-test \
  postgres:17-alpine@sha256:266d3c257594e195b309ae9d1805e54c788f1d7b375f56bf6c367aac6c917e7b)"
database_port="$(docker port "$database_container" 5432 | cut -d: -f2)"
for attempt in {1..50}; do
  if docker exec "$database_container" pg_isready --host 127.0.0.1 --username postgres >/dev/null; then break; fi
  sleep 0.2
done

sed -e "s/gcs_admin/$database_admin/g" -e "s/gcs_portal/$database_portal/g" scripts/testing/bootstrap-production.sql |
  docker exec -i "$database_container" psql -v ON_ERROR_STOP=1 -q -U postgres
export ADMIN_MIGRATION_DATABASE_URL="postgres://postgres:disposable-postgres-test@127.0.0.1:$database_port/$database_admin"
export PORTAL_MIGRATION_DATABASE_URL="postgres://postgres:disposable-postgres-test@127.0.0.1:$database_port/$database_portal"
bun run migrate:admin
bun run migrate:portal
bun run migrate:admin
bun run migrate:portal
if [[ -n "$database_suffix" ]]; then
  export DEMO_PASSWORD="${DEMO_PASSWORD:-$(openssl rand -hex 16)}"
  bun scripts/testing/seed-browser.ts
fi

docker exec -i "$database_container" psql -v ON_ERROR_STOP=1 -q -U postgres -d "$database_admin" < scripts/testing/grant-admin-runtime.sql
docker exec -i "$database_container" psql -v ON_ERROR_STOP=1 -q -U postgres -d "$database_portal" < scripts/testing/grant-portal-runtime.sql

docker exec -i "$database_container" psql -v ON_ERROR_STOP=1 -q -U postgres -d "$database_admin" < scripts/testing/check-admin-ownership.sql
docker exec -i "$database_container" psql -v ON_ERROR_STOP=1 -q -U postgres -d "$database_portal" < scripts/testing/check-portal-ownership.sql

role_results="$(docker exec "$database_container" psql -v ON_ERROR_STOP=1 -U postgres -d "$database_portal" -Atc "
SELECT has_database_privilege('portal_runtime','$database_admin','CONNECT'),
       has_table_privilege('admin_portal_runtime','business.drafts','SELECT'),
       has_table_privilege('admin_portal_runtime','public.account','SELECT'),
       has_table_privilege('admin_portal_runtime','business.publications','INSERT'),
       has_table_privilege('admin_portal_runtime','audit.change_event','SELECT'),
       has_table_privilege('portal_runtime','audit.change_event','SELECT'),
       has_table_privilege('admin_portal_audit_reader','audit.change_event','SELECT'),
       has_table_privilege('admin_portal_audit_reader','business.submissions','SELECT'),
       has_column_privilege('admin_portal_runtime','business.submissions','business_status','UPDATE'),
       EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'business.submissions'::regclass AND attnum > 0 AND NOT attisdropped
           AND attname <> 'business_status'
           AND has_column_privilege('admin_portal_runtime',attrelid,attnum,'UPDATE')
       );
")"
[[ "$role_results" == 'f|f|f|t|f|f|t|f|t|f' ]]

if [[ -z "$database_suffix" ]]; then
  export TEST_ADMIN_ROOT_EMAIL='root@example.test'
  export TEST_ADMIN_ROOT_PASSWORD='disposable-password-test'
  printf '%s\n' '{"name":"Test Root","email":"root@example.test","password":"disposable-password-test"}' |
    ADMIN_DATABASE_URL="$ADMIN_MIGRATION_DATABASE_URL" bun admin/server/auth/provision-root.ts > /dev/null
fi

access_container="$(docker run --detach --rm --publish 127.0.0.1::5432 \
  --env POSTGRES_PASSWORD=disposable-access-test \
  postgres:17-alpine@sha256:266d3c257594e195b309ae9d1805e54c788f1d7b375f56bf6c367aac6c917e7b)"
access_port="$(docker port "$access_container" 5432 | cut -d: -f2)"
for attempt in {1..50}; do
  if docker exec "$access_container" pg_isready --host 127.0.0.1 --username postgres >/dev/null; then break; fi
  sleep 0.2
done
docker exec -i "$access_container" psql -v ON_ERROR_STOP=1 -q -U postgres < packages/gcs-common-audit/access.sql
docker exec -i "$access_container" psql -v ON_ERROR_STOP=1 -q -U postgres < scripts/testing/grant-access-runtime.sql
export ADMIN_ACCESS_LOG_DATABASE_URL="postgres://admin_audit_writer:admin-audit-writer-test@127.0.0.1:$access_port/postgres"
export PORTAL_ACCESS_LOG_DATABASE_URL="postgres://portal_audit_writer:portal-audit-writer-test@127.0.0.1:$access_port/postgres"
export ADMIN_ACCESS_LOG_READER_DATABASE_URL="postgres://audit_reader:audit-reader-test@127.0.0.1:$access_port/postgres"

export TEST_ADMIN_ORIGIN="http://127.0.0.1:$admin_test_port"
export TEST_PORTAL_ORIGIN="http://127.0.0.1:$portal_test_port"
ADMIN_DATABASE_URL="postgres://admin_runtime:admin-runtime-test@127.0.0.1:$database_port/$database_admin" \
ADMIN_PORTAL_DATABASE_URL="postgres://admin_portal_runtime:admin-portals-test@127.0.0.1:$database_port/$database_portal" \
ADMIN_PORTAL_AUDIT_DATABASE_URL="postgres://admin_portal_audit_reader:admin-portal-audit-test@127.0.0.1:$database_port/$database_portal" \
ADMIN_AUTH_SECRET='disposable-admin-local-test-secret-0000' ADMIN_AUTH_URL="$TEST_ADMIN_ORIGIN" \
NITRO_HOST=127.0.0.1 NITRO_PORT="$admin_test_port" node admin/.output/server/index.mjs > "$run_dir/admin.log" 2>&1 &
admin_pid=$!
PORTAL_DATABASE_URL="postgres://portal_runtime:portal-runtime-test@127.0.0.1:$database_port/$database_portal" \
PORTAL_AUTH_SECRET='disposable-portal-local-test-secret-0000' PORTAL_AUTH_URL="$TEST_PORTAL_ORIGIN" \
NITRO_HOST=127.0.0.1 NITRO_PORT="$portal_test_port" node portal/.output/server/index.mjs > "$run_dir/portal.log" 2>&1 &
portal_pid=$!

wait_for_runtime() {
  local pid="$1" origin="$2" log="$3"
  for attempt in {1..50}; do
    kill -0 "$pid" 2>/dev/null || break
    if grep -Fxq "Listening on $origin" "$log" &&
       curl --silent --fail --max-time 1 --output /dev/null "$origin/v1/auth/get-session" &&
       kill -0 "$pid" 2>/dev/null; then return 0; fi
    sleep 0.2
  done
  printf 'Test runtime did not become ready at %s\n' "$origin" >&2
  return 1
}

wait_for_runtime "$admin_pid" "$TEST_ADMIN_ORIGIN" "$run_dir/admin.log"
wait_for_runtime "$portal_pid" "$TEST_PORTAL_ORIGIN" "$run_dir/portal.log"

if [[ -z "$database_suffix" ]]; then
  bun scripts/testing/runtime.ts
else
  bun scripts/testing/check-browser-fixture.ts
  if [[ "${1:-}" == '--browser' ]]; then
    mkdir -p test-results
    browser_output="$(mktemp -d test-results/production.XXXXXXXX)"
    printf 'Playwright results   %s\n' "$browser_output"
    shift
    bun x playwright test --output "$browser_output" "$@"
    exit
  fi
fi
