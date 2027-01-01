import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, inspectJson, runCode, runJson, texts } from './cua-client.mjs'
import { expectTree, minimizeFixture, onElement, readTree, screenshotFixture, selectFixture } from './fixture-helpers.mjs'

const connection = await connectCua({ stateName: 'pointer', clientName: 'vibe-deepseek-pointer' })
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

async function freshScreenshot() {
  const result = await screenshotFixture(client)
  assert.notEqual(result.isError, true, texts(result).join('\n'))
  const line = texts(result).find(text => text.startsWith('RESULT:'))
  assert(line !== undefined)
  return JSON.parse(line.slice('RESULT:'.length))
}

async function activateFixture() {
  const result = (await runJson(client, inspectJson('await fixtureApp.activate()'), 'Activate dedicated fixture')).value
  assert.equal(result.dispatched, true)
  await sleep(1100)
  return result
}

try {
  await selectFixture(client)
  await runJson(client, inspectJson('await fixtureWindow.show()'), 'Restore fixture for pointer tests')
  await sleep(300)

  await test('mouseMove absolute screenshot pixels', async () => {
    const screenshot = await freshScreenshot()
    const result = (await runJson(client, inspectJson('await fixtureWindow.mouseMove([600, 300])'), 'Move pointer to absolute pixel')).value
    assert.equal(result.dispatched, true)
    return { screenshot, result }
  })

  await test('mouseMove normalized and moveBy', async () => {
    await freshScreenshot()
    const normalized = (await runJson(client, inspectJson('await fixtureWindow.mouseMove([700, 450], { normalized: true })'), 'Move pointer to normalized point')).value
    assert.equal(normalized.dispatched, true)
    const relative = (await runJson(client, inspectJson('await fixtureWindow.mouseMove([5, 0], { moveBy: true })'), 'Move pointer by relative pixels')).value
    assert.equal(relative.dispatched, true)
    return { normalized, relative }
  })

  await test('toggleMouse down/up and held reminder', async () => {
    await freshScreenshot()
    await runJson(client, inspectJson('await fixtureWindow.mouseMove([700, 450], { normalized: true })'), 'Position pointer for button hold')
    const down = await runCode(client, 'var downResult = await fixtureWindow.toggleMouse("left", "down"); inspect("RESULT:" + JSON.stringify(downResult))', 'Hold left mouse button')
    let up
    try {
      assert.notEqual(down.isError, true, texts(down).join('\n'))
      assert(texts(down).some(text => /held/i.test(text)), texts(down).join('\n'))
      await expectTree(client, 'toggleMouse down', tree => tree.includes('Pointer button: down Left'))
    } finally {
      up = await runCode(client, 'var upResult = await fixtureWindow.toggleMouse("left", "up"); inspect("RESULT:" + JSON.stringify(upResult))', 'Release left mouse button')
      assert.notEqual(up.isError, true, texts(up).join('\n'))
    }
    await expectTree(client, 'toggleMouse up', tree => tree.includes('Pointer button: up Left'))
    return { down: texts(down), up: texts(up) }
  })

  await test('click single and double', async () => {
    await freshScreenshot()
    const single = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true })'), 'Click normalized point')).value
    assert.equal(single.dispatched, true)
    await expectTree(client, 'single click', tree => tree.includes('Pointer click Left') && tree.includes('count=1'))
    await freshScreenshot()
    const double = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true, clickCount: 2 })'), 'Double-click normalized point')).value
    assert.equal(double.dispatched, true)
    await expectTree(client, 'double click', tree => tree.includes('Pointer click Left') && tree.includes('count=2'))
    return { single, double }
  })

  await test('right and middle click', async () => {
    await freshScreenshot()
    const right = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true, mouseButton: "right" })'), 'Right-click normalized point')).value
    assert.equal(right.dispatched, true)
    await expectTree(client, 'right click', tree => tree.includes('Pointer click Right'))
    await freshScreenshot()
    const middle = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true, mouseButton: "middle" })'), 'Middle-click normalized point')).value
    assert.equal(middle.dispatched, true)
    await expectTree(client, 'middle click', tree => tree.includes('Pointer click Middle'))
    return { right, middle }
  })

  await test('click modifiers and holdMs', async () => {
    await freshScreenshot()
    const modified = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true, modifiers: ["control"] })'), 'Control-click normalized point')).value
    assert.equal(modified.dispatched, true)
    await expectTree(client, 'modifier click', tree => tree.includes('Pointer click Left modifiers=Control'))
    await freshScreenshot()
    const held = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true, holdMs: 100 })'), 'Click with short hold')).value
    assert.equal(held.dispatched, true)
    await expectTree(client, 'holdMs click', tree => tree.includes('Pointer click Left'))
    return { modified, held }
  })

  await test('drag with modifier', async () => {
    await freshScreenshot()
    const result = (await runJson(client, inspectJson('await fixtureWindow.drag([650, 350], [800, 600], { normalized: true, modifiers: ["shift"] })'), 'Drag across fixture panel')).value
    assert.equal(result.dispatched, true)
    await expectTree(client, 'drag', tree => tree.includes('Pointer up Left modifiers=Shift') && tree.includes(' from ') && tree.includes(' to '))
    return result
  })

  await test('scroll uses system wheel on fixture', async () => {
    await activateFixture()
    await freshScreenshot()
    const result = (await runJson(client, inspectJson('await fixtureWindow.scroll({ x: 700, y: 450, deltaLinesX: 0, deltaLinesY: 3, normalized: true })'), 'Scroll fixture panel')).value
    assert.equal(result.dispatched, true)
    await expectTree(client, 'scroll', tree => tree.includes('Pointer wheel delta='))
    return result
  })

  await test('system mouseMove click and toggleMouse', async () => {
    await activateFixture()
    await freshScreenshot()
    const move = (await runJson(client, inspectJson('await fixtureWindow.mouseMove([700, 450], { normalized: true, useSystemInput: true })'), 'System pointer move on fixture')).value
    assert.equal(move.dispatched, true)
    assert.equal(move.hoverRoute, 'system-pointer')
    const click = (await runJson(client, inspectJson('await fixtureWindow.click([700, 450], { normalized: true, useSystemInput: true })'), 'System click on fixture')).value
    assert.equal(click.dispatched, true)
    await expectTree(client, 'system click', tree => tree.includes('Pointer click Left'))
    const down = await runCode(client, 'var downResult = await fixtureWindow.toggleMouse("right", "down", { useSystemInput: true }); inspect("RESULT:" + JSON.stringify(downResult))', 'Hold system right button')
    let up
    try {
      assert.notEqual(down.isError, true, texts(down).join('\n'))
      assert(texts(down).some(text => /held/i.test(text)), texts(down).join('\n'))
    } finally {
      up = await runCode(client, 'var upResult = await fixtureWindow.toggleMouse("right", "up", { useSystemInput: true }); inspect("RESULT:" + JSON.stringify(upResult))', 'Release system right button')
      assert.notEqual(up.isError, true, texts(up).join('\n'))
    }
    return { move, click, down: texts(down), up: texts(up) }
  })

  await test('system drag', async () => {
    await activateFixture()
    await freshScreenshot()
    const result = (await runJson(client, inspectJson('await fixtureWindow.drag([650, 350], [800, 600], { normalized: true, useSystemInput: true })'), 'System drag on fixture')).value
    assert.equal(result.dispatched, true)
    await expectTree(client, 'system drag', tree => tree.includes('Pointer up Left'))
    return result
  })

  await test('system pressKey and sendKeyEvent', async () => {
    await onElement(client, 'InputTextBox', 'Prepare system keyboard text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "system");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    await activateFixture()
    const id = await (async () => {
      const tree = await readTree(client)
      const line = tree.split('\n').find(line => line.includes('automationId="InputTextBox"'))
      return line.match(/\[([^\]]+)\]/)[1]
    })()
    const pressed = (await runJson(client, `
      var clickResult = await fixtureWindow.click(${JSON.stringify(id)}, { useSystemInput: true });
      var endResult = await fixtureWindow.pressKey("End", [], { useSystemInput: true });
      var keyResult = await fixtureWindow.pressKey("Z", [], { useSystemInput: true });
      inspect("RESULT:" + JSON.stringify({ clickResult, endResult, keyResult }))
    `, 'System click and press Z')).value
    assert.equal(pressed.keyResult.dispatched, true)
    await expectTree(client, 'system pressKey', tree => tree.includes('systemz') && tree.includes('Key status: up Z'))
    const down = await runCode(client, 'var downResult = await fixtureWindow.sendKeyEvent("x", "down", { useSystemInput: true }); inspect("RESULT:" + JSON.stringify(downResult))', 'Hold system X key')
    let up
    try {
      assert.notEqual(down.isError, true, texts(down).join('\n'))
      assert(texts(down).some(text => /held/i.test(text)), texts(down).join('\n'))
      await expectTree(client, 'system sendKeyEvent down', tree => tree.includes('Key status: down X'))
    } finally {
      up = await runCode(client, 'var upResult = await fixtureWindow.sendKeyEvent("x", "up", { useSystemInput: true }); inspect("RESULT:" + JSON.stringify(upResult))', 'Release system X key')
      assert.notEqual(up.isError, true, texts(up).join('\n'))
    }
    await expectTree(client, 'system sendKeyEvent up', tree => tree.includes('Key status: up X'))
    return { pressed, down: texts(down), up: texts(up) }
  })

  await test('system pressKey modifier', async () => {
    await onElement(client, 'InputTextBox', 'Prepare system modifier text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "keyboard");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    await activateFixture()
    const tree = await readTree(client)
    const line = tree.split('\n').find(line => line.includes('automationId="InputTextBox"'))
    const id = line.match(/\[([^\]]+)\]/)[1]
    const result = (await runJson(client, `
      var clickResult = await fixtureWindow.click(${JSON.stringify(id)}, { useSystemInput: true });
      var keyResult = await fixtureWindow.pressKey("a", ["control"], { useSystemInput: true });
      inspect("RESULT:" + JSON.stringify({ clickResult, keyResult }))
    `, 'System Control A')).value
    assert.equal(result.keyResult.dispatched, true)
    await sleep(250)
    await expectTree(client, 'system pressKey modifier', current => current.includes('selection=[0,8] selectedText="keyboard"'))
    await runJson(client, inspectJson('await fixtureWindow.pressKey("End", [], { useSystemInput: true })'), 'Clear system modifier selection')
    return result
  })

  await test('resize invalidates old coordinates and fresh capture recovers', async () => {
    await freshScreenshot()
    const before = (await runJson(client, inspectJson('await fixtureApp.getWindows()'), 'Read bounds before fixture resize')).value
    await onElement(client, 'ResizeButton', 'Resize fixture through its button', id => `
      var actionResult = await fixtureWindow.invoke(${JSON.stringify(id)});
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    const after = (await runJson(client, inspectJson('await fixtureApp.getWindows()'), 'Read bounds after fixture resize')).value
    assert.notEqual(after[0].bounds.width, before[0].bounds.width, JSON.stringify({ before, after }))
    let resized = true
    try {
      const stale = await runCode(client, 'var staleResult = await fixtureWindow.click([600, 300]); inspect("RESULT:" + JSON.stringify(staleResult))', 'Probe stale coordinate refusal')
      assert.equal(stale.isError, true)
      assert(/WINDOW_CHANGED|SCREENSHOT_REQUIRED/i.test(texts(stale).join('\n')), texts(stale).join('\n'))
      await freshScreenshot()
      const recovered = (await runJson(client, inspectJson('await fixtureWindow.click([500, 300])'), 'Click after fresh screenshot')).value
      assert.equal(recovered.dispatched, true)
      return { before, after, stale: texts(stale), recovered }
    } finally {
      if (resized) {
        await onElement(client, 'ResizeButton', 'Restore fixture through its button', id => `
          var actionResult = await fixtureWindow.invoke(${JSON.stringify(id)});
          inspect("RESULT:" + JSON.stringify(actionResult))
        `)
      }
    }
  })
} finally {
  try {
    await minimizeFixture(client)
    results.push({ name: 'cleanup minimize fixture', status: 'pass' })
  } catch (error) {
    results.push({ name: 'cleanup minimize fixture', status: 'fail', error: error.stack ?? String(error) })
  }
  const reportPath = join(connection.state, 'pointer-report.json')
  await writeFile(reportPath, JSON.stringify({ results, stderr: connection.getStderr() }, null, 2))
  await connection.close()
  const failed = results.filter(result => result.status === 'fail').length
  console.log(JSON.stringify({ reportPath, passed: results.length - failed, failed, stderr: connection.getStderr() }, null, 2))
  if (failed > 0) process.exitCode = 1
}
