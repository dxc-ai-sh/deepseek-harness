import { networkInterfaces } from 'node:os'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync, realpathSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const options = {
  home: resolve(process.env.DSH_HOME || '/var/lib/dsh'),
  input: resolve(process.env.DSH_PLUGIN_INPUT || '/plugin-input'),
  port: Number(process.env.DSH_LISTEN_PORT || '8080'),
  url: new URL(process.env.DSH_PUBLIC_URL || 'http://127.0.0.1:18080/'),
}
if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) throw new Error('DSH_LISTEN_PORT must be an integer from 1 to 65535')
if (!['http:', 'https:'].includes(options.url.protocol) || options.url.username || options.url.password || options.url.search || options.url.hash) {
  throw new Error('DSH_PUBLIC_URL must be an HTTP(S) root URL without embedded credentials, query or fragment')
}

export function bindHost(env = process.env, interfaces = networkInterfaces()) {
  const addresses = Object.values(interfaces).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address)
  const override = env.DSH_LISTEN_HOST
  if (override) {
    const allIPv4 = Object.values(interfaces).flat().filter(a => a && a.family === 'IPv4').map(a => a.address)
    if (!allIPv4.includes(override)) throw new Error('DSH_LISTEN_HOST is not a concrete local IPv4 address')
    return override
  }
  if (addresses.length !== 1) throw new Error('Expected one non-loopback IPv4 address; explicitly set DSH_LISTEN_HOST for multiple interfaces')
  return addresses[0]
}

function parseManifest(contents) {
  const rows = []
  const seen = new Set()
  for (const raw of contents.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const item = /^([a-f0-9]{64})[ \t]+([A-Za-z0-9][A-Za-z0-9_.-]*\.tgz)$/.exec(line)
    if (!item || seen.has(item[2])) throw new Error('Invalid or duplicate plugin manifest entry: expected lowercase SHA256 and basename.tgz')
    rows.push({ sha: item[1], file: item[2] })
    seen.add(item[2])
  }
  return rows
}

async function digest(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function syncPlugins() {
  const source = join(options.input, 'packages.sha256')
  const contents = existsSync(source) ? readFileSync(source, 'utf8') : ''
  const wanted = parseManifest(contents)
  const marker = join(options.home, '.compose-plugin-set.sha256')
  const applied = existsSync(marker) ? parseManifest(readFileSync(marker, 'utf8')) : []
  const names = new Set(wanted.map(row => row.file))
  if (applied.some(row => !names.has(row.file))) throw new Error('Plugin manifest removes/renames a package. Remove that plugin explicitly with the DSH CLI, then update the marker, or use a new data volume.')
  const actualInput = realpathSync(options.input)
  // Validate every file before mutating the profile. Never follow a symlink
  // outside the configured read-only input directory.
  for (const row of wanted) {
    const file = realpathSync(join(actualInput, row.file))
    if (!file.startsWith(actualInput + sep) || !statSync(file).isFile()) throw new Error('Plugin package must remain inside the input directory')
    if (await digest(file) !== row.sha) throw new Error('Plugin SHA256 does not match the manifest')
  }
  const previous = new Map(applied.map(row => [row.file, row.sha]))
  const pending = wanted.filter(row => previous.get(row.file) !== row.sha)
  if (pending.length) {
    // Install together so pnpm can resolve inter-package peers. A failed
    // compatibility/build check prevents Web launch and does not bless a set.
    const result = spawnSync('dsh', ['plugin', '--profile', 'web', 'add', ...pending.map(row => join(actualInput, row.file))], { stdio: 'inherit' })
    if (result.error || result.status !== 0) throw new Error('DSH plugin installation failed; inspect compatibility diagnostics')
  }
  mkdirSync(options.home, { recursive: true, mode: 0o700 })
  const next = marker + '.tmp'
  writeFileSync(next, wanted.map(row => row.sha + '  ' + row.file + '\n').join(''), { mode: 0o600 })
  renameSync(next, marker)
}

async function health() {
  // The protected root may require login; a 401 proves the HTTP/auth listener
  // is alive without making a token available to the healthcheck.
  const reply = await fetch('http://' + bindHost() + ':' + options.port + '/', { redirect: 'manual', signal: AbortSignal.timeout(3500) })
  if (!(reply.status === 401 || reply.status === 200 || reply.status === 302 || reply.status === 303)) throw new Error('Unexpected HTTP health response: ' + reply.status)
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href) {
  switch (process.argv[2]) {
    case 'host': console.log(bindHost()); break
    case 'authority': console.log(options.url.host); break
    case 'plugins': await syncPlugins(); break
    case 'health': await health(); break
    default: throw new Error('Usage: runtime.mjs {host|authority|plugins|health}')
  }
}
