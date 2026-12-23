# Web deployment (Docker Compose)

This is a single-user, persistent Web deployment of the supported DSH release.
Use Docker Engine with Compose v2+ (Linux containers on amd64/arm64), including
Docker Desktop on macOS. It installs the pinned, published runtime rather than
building a changed core from the checkout. Test a compatible node base and
package versions before changing the build arguments.

```sh
docker compose -f deploy/compose/compose.yml up --build -d
docker compose -f deploy/compose/compose.yml ps
docker compose -f deploy/compose/compose.yml logs harness
```

Visit http://127.0.0.1:18080/. The first launch supplies an authentication
token through the service log; keep it private. The default binding is local
only. For access across a network, put the service behind an authenticated,
TLS-enabled reverse proxy, bind the container port only as needed, and set
`DSH_PUBLIC_URL` to its actual root URL. Do not publish the unauthenticated
container or share its token. DSH performs its own host and token checks.

Configuration lives in named volumes `harness-data` and `harness-workspaces`;
projects intentionally use the latter via /workspace, not the host's home
directory. Plain `down` preserves volumes. Back them up before upgrades;
`down -v` permanently deletes them. The health check verifies the HTTP/auth
listener, not the availability of a model provider or an individual plugin.

## Local plugin inputs

The base stack is intentionally generic. Prepare trusted, compatible DSH npm
plugin packages locally and maintain an input directory outside the checkout.
Nothing in that directory enters the Docker build context. The directory is
mounted read-only; DSH installs packages into the persistent Web profile.
Private dependencies must be available through a suitably authorized local
package registry or be bundled in the plugin package. Never embed registry
credentials in Docker build arguments, image layers, or public manifests.

The optional `packages.sha256` file is a UTF-8 manifest: one lowercase 64
hex-digit SHA-256, whitespace, then a unique package basename ending in
`.tgz`. Empty lines and lines beginning with # are ignored. Basenames may
contain letters, numbers, dots, underscores and hyphens. Absolute paths,
traversal, duplicate names and mismatched content are refused.

For example, with a locally supplied package `extension.tgz`:

```sh
cd /absolute/path/to/private-input
shasum -a 256 extension.tgz > packages.sha256
cd -
DSH_PLUGIN_INPUT=/absolute/path/to/private-input \
  docker compose -f deploy/compose/compose.yml up --build -d
```

The startup script validates all package hashes before installing anything.
It remembers successful installation in persistent profile data. Update a
package by replacing its content at the same input basename and recalculating
the hash. Removal or renaming is intentionally refused until the operator
explicitly reconciles the installed profile and marker or creates a fresh
data volume. Do not bypass DSH's compatibility checks. A failed installation
blocks startup; investigate logs and repair the plugin input.

An optional locally supplied `config.patch.yml` is passed to the Web profile
on launch. Keep any credentials out of Git; use access-controlled runtime
configuration. Desktop-only packages, independent services and non-packaged
frameworks are not interchangeable with runtime plugins and require their own
integration and security review.

## Validation

```sh
node --test deploy/compose/runtime.test.mjs
docker compose -f deploy/compose/compose.yml config -q
```

The core listener chooses a concrete container IPv4 because DSH intentionally
rejects wildcard bindings. Use the default single-network Compose topology.

## Optional fork-source lane

The fast base image uses the versioned published npm runtime. It does not
include later modifications to the source checkout. To build the committed
fork source itself, use the separate source lane (requires BuildKit/Compose
additional build contexts; slower and needing the upstream build tools and
network package access):

```sh
deploy/compose/prepare-source.sh /tmp/dsh-source-snapshot
DSH_SOURCE_SNAPSHOT=/tmp/dsh-source-snapshot docker compose \
  -f deploy/compose/compose.yml -f deploy/compose/source-compose.yml \
  up --build -d
```

The snapshot contains only the committed HEAD tree. Review its tracked
contents before building; do not commit temporary secrets. The source lane
follows the upstream release workflow: frozen pnpm install, official-profile
artifact build, core/vendor/Landlock package generation and packed-install
verification before assembling the runtime. It installs the local package
closure, not a registry substitute for the fork core. The fast lane is useful
as a comparison baseline. The source lane is currently unverified in a Linux
container; do not treat it as a tested release artifact. Platform-specific
optional sandbox packages are omitted in the packed verification/runtime; use
a suitable external isolation boundary and do not expose this as a shared
multi-tenant service.
