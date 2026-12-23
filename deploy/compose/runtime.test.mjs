import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindHost } from './runtime.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'runtime.mjs')
test('chooses concrete isolated IPv4; refuses wildcard and multi-network ambiguity', () => {
  const interfaces = { lo: [{ family:'IPv4', address:'127.0.0.1', internal:true }], eth0: [{ family:'IPv4', address:'172.18.0.2', internal:false }] }
  assert.equal(bindHost({}, interfaces), '172.18.0.2')
  assert.equal(bindHost({DSH_LISTEN_HOST:'127.0.0.1'}, interfaces), '127.0.0.1')
  assert.throws(() => bindHost({DSH_LISTEN_HOST:'0.0.0.0'}, interfaces))
  assert.throws(() => bindHost({}, {...interfaces, eth1:[{family:'IPv4',address:'172.19.0.2',internal:false}]}))
})
test('manifest verifies before install, persists success, rejects removal and unsafe paths', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-runtime-test-'))
  try {
    const input=join(root,'input'), home=join(root,'home'), bin=join(root,'bin'), log=join(root,'log')
    for(const path of [input,home,bin]) mkdirSync(path)
    writeFileSync(join(bin,'dsh'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_LOG"\n', {mode:0o755})
    const run=()=>spawnSync(process.execPath,[script,'plugins'],{env:{...process.env,PATH:bin+':'+process.env.PATH,DSH_HOME:home,DSH_PLUGIN_INPUT:input,TEST_LOG:log},encoding:'utf8'})
    const blob='package fixture', hash=createHash('sha256').update(blob).digest('hex'), manifest=join(input,'packages.sha256')
    writeFileSync(join(input,'one.tgz'),blob)
    writeFileSync(manifest,'0'.repeat(64)+'  one.tgz\n')
    assert.notEqual(run().status,0)
    assert.equal(existsSync(log),false)
    writeFileSync(manifest,hash+'  one.tgz\n')
    assert.equal(run().status,0)
    const calls=readFileSync(log,'utf8')
    assert.match(calls,/plugin --profile web add/)
    assert.equal(run().status,0)
    assert.equal(readFileSync(log,'utf8'),calls)
    writeFileSync(manifest,hash+'  ../one.tgz\n')
    assert.notEqual(run().status,0)
    symlinkSync(join(input,'one.tgz'),join(root,'outside'))
    writeFileSync(join(root,'outside.tgz'),blob)
    symlinkSync(join(root,'outside.tgz'),join(input,'outside.tgz'))
    writeFileSync(manifest,hash+' one.tgz\n'+hash+' outside.tgz\n')
    assert.notEqual(run().status,0)
    writeFileSync(manifest,'')
    assert.notEqual(run().status,0)
    assert.equal(readFileSync(log,'utf8'),calls)
  } finally { rmSync(root,{recursive:true,force:true}) }
})

test('failed update leaves successful marker intact and retries pending set', () => {
  const root=mkdtempSync(join(tmpdir(),'dsh-runtime-retry-'))
  try {
    const input=join(root,'input'),home=join(root,'home'),bin=join(root,'bin'),log=join(root,'log'),fail=join(root,'fail')
    for(const path of [input,home,bin]) mkdirSync(path)
    writeFileSync(join(bin,'dsh'),'#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_LOG"\n[ ! -f "$TEST_FAIL" ]\n',{mode:0o755})
    const run=()=>spawnSync(process.execPath,[script,'plugins'],{env:{...process.env,PATH:bin+':'+process.env.PATH,DSH_HOME:home,DSH_PLUGIN_INPUT:input,TEST_LOG:log,TEST_FAIL:fail},encoding:'utf8'})
    const manifest=join(input,'packages.sha256'), marker=join(home,'.compose-plugin-set.sha256')
    const pack=(name,blob)=>{writeFileSync(join(input,name),blob);return createHash('sha256').update(blob).digest('hex')+'  '+name+'\n'}
    const first=pack('one.tgz','one'),second=pack('two.tgz','two'),third=pack('three.tgz','three')
    writeFileSync(manifest,first)
    assert.equal(run().status,0)
    writeFileSync(manifest,first+second+third)
    writeFileSync(fail,'fail')
    assert.notEqual(run().status,0)
    assert.equal(readFileSync(marker,'utf8'),first)
    rmSync(fail)
    assert.equal(run().status,0)
    assert.equal(readFileSync(marker,'utf8'),first+second+third)
    const calls=readFileSync(log,'utf8').trim().split('\n')
    assert.equal(calls.length,3)
    assert.equal(calls[1],calls[2])
    assert.equal(run().status,0)
    assert.equal(readFileSync(log,'utf8').trim().split('\n').length,3)
  } finally {rmSync(root,{recursive:true,force:true})}
})
