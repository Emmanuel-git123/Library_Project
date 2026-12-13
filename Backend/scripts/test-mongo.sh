#!/usr/bin/env bash
# Gets a mongod binary for the test suite when mongodb-memory-server can't
# download one (for example in a sandbox where fastdl.mongodb.org is blocked).
# On a normal laptop you don't need this: `npm test` downloads mongod itself.
#
# It installs mongod from conda-forge with micromamba into ~/.cache/ethesis-mongo,
# then prints the line to export. Usage:
#   eval "$(bash scripts/test-mongo.sh)" && npm test
set -euo pipefail

ROOT="${HOME}/.cache/ethesis-mongo"
MAMBA="${ROOT}/bin/micromamba"
MONGOD="${ROOT}/envs/mongo/bin/mongod"

if [ ! -x "$MONGOD" ]; then
  mkdir -p "$ROOT"
  if [ ! -x "$MAMBA" ]; then
    curl -fsSL https://conda.anaconda.org/conda-forge/linux-64/micromamba-2.9.0-0.tar.bz2 \
      | tar -xj -C "$ROOT" bin/micromamba
  fi
  "$MAMBA" create -y -q -r "$ROOT" -n mongo -c conda-forge mongodb >&2
fi

echo "export MONGOMS_SYSTEM_BINARY=$MONGOD"
