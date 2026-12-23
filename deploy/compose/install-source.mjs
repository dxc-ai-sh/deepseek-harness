import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const dependencies = {}, optionalDependencies = {}
const release = '/opt/dsh-release'
function allows(values, actual) {
  if (!values || !values.length) return true
  return !values.includes('!' + actual) && (values.every(x => x.startsWith('!')) || values.includes(actual))
}
const names = new Set()
for (const file of readdirSync(release).filter(x => x.endsWith('.tgz')).sort()) {
  const path = join(release,file)
  const manifest = JSON.parse(execFileSync('tar',['-xOf',path,'package/package.json'],{encoding:'utf8'}))
  if (!manifest.name || !manifest.version || names.has(manifest.name)) throw new Error('Missing or duplicate packed package manifest')
  names.add(manifest.name)
  const target = allows(manifest.os,process.platform) && allows(manifest.cpu,process.arch) ? dependencies : optionalDependencies
  target[manifest.name] = 'file:' + path
}
if (!dependencies['@deepseek-ai/dsh']) throw new Error('Packed core missing')
writeFileSync('/opt/dsh-core/package.json',JSON.stringify({name:'dsh-source-deploy',version:'0.0.0',private:true,dependencies,optionalDependencies}))
