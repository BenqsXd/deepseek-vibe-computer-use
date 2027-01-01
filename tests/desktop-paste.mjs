import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, inspectJson, root, runJson } from './cua-client.mjs'
import { expectTree, minimizeFixture, onElement, selectFixture } from './fixture-helpers.mjs'

const connection = await connectCua({ stateName: 'paste', clientName: 'vibe-deepseek-paste' })
const { client } = connection
const results = []
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const ready = join(connection.state, 'clipboard-ready')
const restore = join(connection.state, 'clipboard-restore')
const done = join(connection.state, 'clipboard-done')
for (const path of [ready, restore, done]) await rm(path, { force: true })
const guard = spawn(join(root, 'tests', 'fixture', 'dsh-cua-clipboard-guard.exe'), [ready, restore, done], { stdio: 'ignore' })

async function waitFor(path, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${path}`)
    await sleep(100)
  }
}

async function test(name, run) {
  try {
    const detail = await run()
    results.push({ name, status: 'pass', detail })
    console.log(`PASS ${name}`)
  } catch (error) {
    results.push({ name, status: 'fail', error: error.stack ?? String(error) })
    console.error(`FAIL ${name}: ${error.message}`)
  }
}

try {
  await waitFor(ready)
  await selectFixture(client)
  await runJson(client, inspectJson('await fixtureWindow.show()'), 'Restore fixture for paste tests')
  await sleep(200)

  await test('paste text', async () => {
    await onElement(client, 'InputTextBox', 'Prepare paste text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "paste ");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    const result = await onElement(client, 'InputTextBox', 'Focus input and paste text', id => `
      var clickResult = await fixtureWindow.click(${JSON.stringify(id)});
      var endResult = await fixtureWindow.pressKey("End");
      var pasteResult = await fixtureWindow.paste("DSH", { format: "text" });
      inspect("RESULT:" + JSON.stringify({ clickResult, endResult, pasteResult }))
    `)
    assert.equal(result.value.pasteResult.dispatched, true)
    await expectTree(client, 'paste text', tree => tree.includes('paste DSH'))
    return result.value
  })

  await test('paste HTML format', async () => {
    const result = (await runJson(client, inspectJson('await fixtureWindow.paste("html text", { format: "html" })'), 'Paste HTML format')).value
    assert.equal(result.dispatched, true)
    const tree = await expectTree(client, 'paste HTML read-back', () => true)
    const inputLine = tree.split('\n').find(line => line.includes('automationId="InputTextBox"'))
    return { result, inputLine }
  })
} finally {
  try {
    await minimizeFixture(client)
    results.push({ name: 'cleanup minimize fixture', status: 'pass' })
  } catch (error) {
    results.push({ name: 'cleanup minimize fixture', status: 'fail', error: error.stack ?? String(error) })
  }
  let restoration = 'not run'
  try {
    await writeFile(restore, 'restore')
    await waitFor(done)
    restoration = await readFile(done, 'utf8')
    assert.equal(restoration, 'restored')
    results.push({ name: 'clipboard restored', status: 'pass' })
  } catch (error) {
    restoration = error.stack ?? String(error)
    results.push({ name: 'clipboard restored', status: 'fail', error: restoration })
  } finally {
    if (guard.exitCode === null) guard.kill()
    const reportPath = join(connection.state, 'paste-report.json')
    await writeFile(reportPath, JSON.stringify({ results, restoration, stderr: connection.getStderr() }, null, 2))
    await connection.close()
    const failed = results.filter(result => result.status === 'fail').length
    console.log(JSON.stringify({ reportPath, passed: results.length - failed, failed, restoration, stderr: connection.getStderr() }, null, 2))
    if (failed > 0) process.exitCode = 1
  }
}
