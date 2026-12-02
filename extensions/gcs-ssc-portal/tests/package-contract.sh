#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 ]]; then
  printf 'Usage: bash tests/package-contract.sh /path/to/gcs-ssc-extensions-0.4.0.tgz\n' >&2
  exit 2
fi

sdk_archive=$(realpath -- "$1")
package_root=$(cd -- "$(dirname -- "$0")/.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

cp -- "$sdk_archive" "$scratch/sdk.tgz"
cp -r -- "$package_root"/{package.json,tsconfig.json,extension.config.ts,server,tests} "$scratch/"
cd -- "$scratch"
bun -e '
  const manifest = await Bun.file("package.json").json()
  delete manifest.peerDependencies["@gcs-ssc/extensions"]
  manifest.devDependencies["@gcs-ssc/extensions"] = "file:./sdk.tgz"
  await Bun.write("package.json", JSON.stringify(manifest))
'
bun install --ignore-scripts
cp -- "$package_root/package.json" .
bun run typecheck
bun run test
