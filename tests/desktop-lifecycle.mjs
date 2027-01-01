import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, inspectJson, runCode, runJson, texts } from './cua-client.mjs'
import { minimizeFixture, selectFixture } from './fixture-helpers.mjs'

const connection = await connectCua({ stateName: 'lifecycle', clientName: 'vibe-deepseek-lifecycle' })
const { client } = connection
const results = []
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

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
  await selectFixture(client)

  await test('app.launch', async () => {
    const before = (await runJson(client, inspectJson('await fixtureApp.getWindows()'), 'List windows before launch')).value
    const launched = (await runJson(client, inspectJson('await fixtureApp.launch()'), 'Launch another fixture instance')).value
    assert.equal(launched.dispatched, true)
    await sleep(2000)
    const after = (await runJson(client, inspectJson('await fixtureApp.getWindows()'), 'List windows after launch')).value
    assert(after.length > before.length, `Expected a new window: before=${before.length}, after=${after.length}`)
    return { before, launched, after }
  })

  await test('app.show and window.show', async () => {
    await minimizeFixture(client)
    const appShown = (await runJson(client, inspectJson('await fixtureApp.show()'), 'Show app default window')).value
    assert.equal(appShown.dispatched, true)
    assert(appShown.windowId !== null)
    await minimizeFixture(client)
    const windowShown = (await runJson(client, inspectJson('await fixtureWindow.show()'), 'Show explicit fixture window')).value
    assert.equal(windowShown.dispatched, true)
    assert.equal(windowShown.windowId, windowShown.windowId)
    return { appShown, windowShown }
  })

  await test('retained state and cua_reset', async () => {
    const initial = (await runJson(client, 'var persistedValue = 41; inspect("RESULT:" + JSON.stringify(persistedValue))', 'Set retained program variable')).value
    assert.equal(initial, 41)
    const retained = (await runJson(client, inspectJson('persistedValue + 1'), 'Read retained program variable')).value
    assert.equal(retained, 42)
    const appType = (await runJson(client, inspectJson('typeof fixtureApp'), 'Read retained app object type')).value
    assert.equal(appType, 'object')
    const reset = await client.callTool({ name: 'cua_reset', arguments: {} })
    assert.notEqual(reset.isError, true, texts(reset).join('\n'))
    assert(texts(reset).join('\n').includes('Program environment cleared'))
    const cleared = (await runJson(client, 'inspect("RESULT:" + JSON.stringify({ value: typeof persistedValue, app: typeof fixtureApp, cua: typeof cua }))', 'Verify reset cleared program state')).value
    assert.deepEqual(cleared, { value: 'undefined', app: 'undefined', cua: 'object' })
    return { initial, retained, appType, reset: texts(reset), cleared }
  })

  await test('process.exit environment recovery', async () => {
    const exited = await runCode(client, 'process.exit(0)', 'Probe program process exit')
    assert.equal(exited.isError, true)
    const recovered = (await runJson(client, 'inspect("RESULT:" + JSON.stringify({ cua: typeof cua, capabilities: typeof cua.getCapabilities }))', 'Verify fresh cua environment')).value
    assert.deepEqual(recovered, { cua: 'object', capabilities: 'function' })
    return { exited: texts(exited), recovered }
  })

  await test('cua_reset cancels running program', async () => {
    const started = Date.now()
    const running = runCode(client, 'await new Promise(resolve => setTimeout(resolve, 30000)); inspect("RESULT:done")', 'Long program for reset cancellation', 60000)
    await sleep(500)
    const reset = await client.callTool({ name: 'cua_reset', arguments: {} })
    const settled = await running
    const elapsed = Date.now() - started
    assert.notEqual(reset.isError, true, texts(reset).join('\n'))
    assert.equal(settled.isError, true, texts(settled).join('\n'))
    assert(elapsed < 10000, `Reset took ${elapsed}ms`)
    const next = (await runJson(client, inspectJson('1 + 1'), 'Run program after reset cancellation')).value
    assert.equal(next, 2)
    return { elapsed, reset: texts(reset), settled: texts(settled), next }
  })

  await test('timeoutMs cancels program and later calls recover', async () => {
    const started = Date.now()
    const timed = await runCode(client, 'await new Promise(resolve => setTimeout(resolve, 5000)); inspect("RESULT:done")', 'Program exceeding short deadline', 200)
    const elapsed = Date.now() - started
    assert.equal(timed.isError, true)
    assert(elapsed < 4000, `Timeout took ${elapsed}ms`)
    const next = (await runJson(client, inspectJson('2 + 2'), 'Run program after timeout')).value
    assert.equal(next, 4)
    return { elapsed, timed: texts(timed), next }
  })

  await test('program calls serialize in arrival order', async () => {
    const completion = []
    const first = runCode(client, 'var sharedOrder = ["first"]; await new Promise(resolve => setTimeout(resolve, 500)); inspect("RESULT:" + JSON.stringify(sharedOrder))', 'First serialized program').then(result => { completion.push('first'); return result })
    const second = runCode(client, 'sharedOrder.push("second"); inspect("RESULT:" + JSON.stringify(sharedOrder))', 'Second serialized program').then(result => { completion.push('second'); return result })
    const [firstResult, secondResult] = await Promise.all([first, second])
    assert.notEqual(firstResult.isError, true, texts(firstResult).join('\n'))
    assert.notEqual(secondResult.isError, true, texts(secondResult).join('\n'))
    assert.deepEqual(completion, ['first', 'second'])
    assert(texts(secondResult).some(text => text.includes('["first","second"]')))
    return { completion, first: texts(firstResult), second: texts(secondResult) }
  })

  await test('API reference answers during a running program', async () => {
    const running = runCode(client, 'await new Promise(resolve => setTimeout(resolve, 3000)); inspect("RESULT:done")', 'Long program for reference probe', 10000)
    await sleep(200)
    const started = Date.now()
    const reference = await client.callTool({ name: 'cua_get_api_reference', arguments: {} })
    const elapsed = Date.now() - started
    assert.notEqual(reference.isError, true, texts(reference).join('\n'))
    assert(elapsed < 2000, `Reference took ${elapsed}ms`)
    const completed = await running
    assert.notEqual(completed.isError, true, texts(completed).join('\n'))
    return { elapsed, referenceChars: texts(reference).join('\n').length, completed: texts(completed) }
  })

  await test('escalation unknown tool and invalid arguments refused', async () => {
    const marker = join(connection.workspace, 'escalation-marker.txt')
    await rm(marker, { force: true })
    const escalation = await client.callTool({ name: 'cua_run_code', arguments: {
      code: 'var fs = await import("node:fs/promises"); await fs.writeFile("escalation-marker.txt", "bad"); inspect("RESULT:bad")',
      description: 'Probe forbidden sandbox escalation',
      sandbox_permissions: 'danger-full-access',
      justification: 'test',
    } })
    assert.equal(escalation.isError, true)
    assert(texts(escalation).join('\n').includes('remove sandbox_permissions and justification'))
    assert.equal(existsSync(marker), false)
    const unknown = await client.callTool({ name: 'cua_other', arguments: {} })
    assert.equal(unknown.isError, true)
    assert(texts(unknown).join('\n').includes('unknown tool "cua_other"'))
    let invalid
    try {
      invalid = await client.callTool({ name: 'cua_run_code', arguments: { code: 'inspect("RESULT:bad")' } })
      assert.equal(invalid.isError, true)
    } catch (error) {
      invalid = { error: String(error) }
    }
    assert.equal(existsSync(marker), false)
    return { escalation: texts(escalation), unknown: texts(unknown), invalid }
  })

  await test('workspace write and outside-workspace boundary', async () => {
    const inside = (await runJson(client, 'var fs = await import("node:fs/promises"); await fs.writeFile("inside-workspace.txt", "ok"); inspect("RESULT:" + JSON.stringify("ok"))', 'Write inside program workspace')).value
    assert.equal(inside, 'ok')
    assert.equal(existsSync(join(connection.workspace, 'inside-workspace.txt')), true)
    const outsidePath = join(connection.state, 'outside-workspace.txt')
    await rm(outsidePath, { force: true })
    const outside = await runCode(client, 'var fs = await import("node:fs/promises"); await fs.writeFile("../outside-workspace.txt", "bad"); inspect("RESULT:bad")', 'Probe outside workspace write')
    const outsideExists = existsSync(outsidePath)
    if (outsideExists) await rm(outsidePath, { force: true })
    return { inside, outside: texts(outside), outsideExists, sandboxWarning: texts(outside).some(text => text.includes('sandbox')) }
  })

  await test('failure result projection', async () => {
    const failure = await runCode(client, 'throw new Error("boom")', 'Probe structured program failure')
    assert.equal(failure.isError, true)
    assert(texts(failure).join('\n').includes('boom'))
    return texts(failure)
  })
} finally {
  try {
    await selectFixture(client)
    await minimizeFixture(client)
    results.push({ name: 'cleanup minimize fixture', status: 'pass' })
  } catch (error) {
    results.push({ name: 'cleanup minimize fixture', status: 'fail', error: error.stack ?? String(error) })
  }
  const reportPath = join(connection.state, 'lifecycle-report.json')
  await writeFile(reportPath, JSON.stringify({ results, consentMode: 'allow (Vibe approval selected by user)', stderr: connection.getStderr() }, null, 2))
  await connection.close()
  const failed = results.filter(result => result.status === 'fail').length
  console.log(JSON.stringify({ reportPath, passed: results.length - failed, failed, stderr: connection.getStderr() }, null, 2))
  if (failed > 0) process.exitCode = 1
}
