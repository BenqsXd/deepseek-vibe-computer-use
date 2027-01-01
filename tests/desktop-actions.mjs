import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, inspectJson, runCode, runJson, texts } from './cua-client.mjs'
import { elementFromTree, elementId, expectTree, minimizeFixture, onElement, readTree, selectFixture } from './fixture-helpers.mjs'

const connection = await connectCua({ stateName: 'actions', clientName: 'vibe-deepseek-actions' })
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

async function buttonCount() {
  const tree = await readTree(client)
  const match = tree.match(/Button clicks: (\d+)/)
  return match === null ? 0 : Number(match[1])
}

try {
  await selectFixture(client)
  await runJson(client, inspectJson('await fixtureWindow.show()'), 'Restore fixture for background tests')
  await sleep(200)

  await test('listActions and getActionSchema', async () => {
    const id = await elementId(client, 'ActionButton')
    const actions = (await runJson(client, inspectJson(`await fixtureWindow.listActions(${JSON.stringify(id)})`), 'List button actions')).value
    assert(actions.includes('Invoke.Invoke'), JSON.stringify(actions))
    const invokeSchema = (await runJson(client, inspectJson('await fixtureWindow.getActionSchema("Invoke.Invoke")'), 'Read invoke action schema')).value
    const valueSchema = (await runJson(client, inspectJson('await fixtureWindow.getActionSchema("Value.SetValue")'), 'Read value action schema')).value
    assert.equal(typeof invokeSchema, 'object')
    assert.equal(typeof valueSchema, 'object')
    return { actions, invokeSchema, valueSchema }
  })

  await test('performAction Invoke.Invoke', async () => {
    const expected = await buttonCount() + 1
    const result = await onElement(client, 'ActionButton', 'Perform button invoke action', id => `
      var actionResult = await fixtureWindow.performAction(${JSON.stringify(id)}, "Invoke.Invoke");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'performAction invoke', tree => tree.includes(`Button clicks: ${expected}`))
    return result.value
  })

  await test('invoke default action', async () => {
    const expected = await buttonCount() + 1
    const result = await onElement(client, 'ActionButton', 'Invoke button default action', id => `
      var actionResult = await fixtureWindow.invoke(${JSON.stringify(id)});
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'invoke', tree => tree.includes(`Button clicks: ${expected}`))
    return result.value
  })

  await test('element click', async () => {
    const expected = await buttonCount() + 1
    const result = await onElement(client, 'ActionButton', 'Click button element', id => `
      var actionResult = await fixtureWindow.click(${JSON.stringify(id)});
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'element click', tree => tree.includes(`Button clicks: ${expected}`))
    return result.value
  })

  await test('setValue', async () => {
    const result = await onElement(client, 'InputTextBox', 'Set input text value', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "hello DSH");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'setValue', tree => tree.includes('hello DSH'))
    return result.value
  })

  await test('performAction Value.SetValue', async () => {
    const result = await onElement(client, 'InputTextBox', 'Perform value set action', id => `
      var actionResult = await fixtureWindow.performAction(${JSON.stringify(id)}, "Value.SetValue", "perform value");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'performAction Value.SetValue', tree => tree.includes('perform value'))
    return result.value
  })

  await test('selectText text and cursor modes', async () => {
    await onElement(client, 'InputTextBox', 'Prepare selection text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "hello DSH");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    const selected = await onElement(client, 'InputTextBox', 'Select literal text', id => `
      var actionResult = await fixtureWindow.selectText(${JSON.stringify(id)}, "DSH", { selectionType: "text" });
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(selected.value.dispatched, true)
    await sleep(250)
    await expectTree(client, 'selectText text', tree => tree.includes('Selection: 6,3,DSH'))
    const before = await onElement(client, 'InputTextBox', 'Place cursor before text', id => `
      var actionResult = await fixtureWindow.selectText(${JSON.stringify(id)}, "DSH", { selectionType: "cursor_before" });
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(before.value.dispatched, true)
    await sleep(250)
    await expectTree(client, 'cursor_before', tree => tree.includes('Selection: 6,0,'))
    const after = await onElement(client, 'InputTextBox', 'Place cursor after text', id => `
      var actionResult = await fixtureWindow.selectText(${JSON.stringify(id)}, "DSH", { selectionType: "cursor_after" });
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(after.value.dispatched, true)
    await sleep(250)
    await expectTree(client, 'cursor_after', tree => tree.includes('Selection: 9,0,'))
    return { selected: selected.value, before: before.value, after: after.value }
  })

  await test('selectText prefix and suffix disambiguation', async () => {
    await onElement(client, 'InputTextBox', 'Prepare repeated selection text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "one DSH two DSH");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    await onElement(client, 'InputTextBox', 'Select text by prefix', id => `
      var actionResult = await fixtureWindow.selectText(${JSON.stringify(id)}, "DSH", { prefix: "two " });
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    await sleep(250)
    await expectTree(client, 'selectText prefix', tree => tree.includes('Selection: 12,3,DSH'))
    await onElement(client, 'InputTextBox', 'Select text by suffix', id => `
      var actionResult = await fixtureWindow.selectText(${JSON.stringify(id)}, "DSH", { suffix: " two" });
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    await sleep(250)
    await expectTree(client, 'selectText suffix', tree => tree.includes('Selection: 4,3,DSH'))
  })

  await test('performAction Toggle.Toggle', async () => {
    const before = await readTree(client)
    const expected = !before.includes('CheckBox "Toggle checkbox" = "true"')
    const result = await onElement(client, 'ToggleCheckBox', 'Toggle checkbox action', id => `
      var actionResult = await fixtureWindow.performAction(${JSON.stringify(id)}, "Toggle.Toggle");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'Toggle.Toggle', tree => tree.includes(`CheckBox "Toggle checkbox" = "${expected}"`))
    return { expected, result: result.value }
  })

  await test('performAction ExpandCollapse', async () => {
    const before = await readTree(client)
    const rootBefore = elementFromTree(before, line => line.includes('TreeItem') && line.includes('"Root node"'))
    const expanded = await runJson(client, `
      var actionResult = await fixtureWindow.performAction(${JSON.stringify(rootBefore.id)}, "ExpandCollapse.Expand");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `, 'Expand tree node')
    assert.equal(expanded.value.dispatched, true)
    const expandedTree = await expectTree(client, 'ExpandCollapse.Expand', tree => tree.split('\n').some(line => line.includes('Root node') && line.includes('expanded=true')))
    const rootExpanded = elementFromTree(expandedTree, line => line.includes('TreeItem') && line.includes('"Root node"'))
    const collapsed = await runJson(client, `
      var actionResult = await fixtureWindow.performAction(${JSON.stringify(rootExpanded.id)}, "ExpandCollapse.Collapse");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `, 'Collapse tree node')
    assert.equal(collapsed.value.dispatched, true)
    await expectTree(client, 'ExpandCollapse.Collapse', tree => tree.split('\n').some(line => line.includes('Root node') && line.includes('expanded=false')))
    return { expanded: expanded.value, collapsed: collapsed.value }
  })

  await test('performAction SelectionItem.Select', async () => {
    const tree = await readTree(client)
    const item = elementFromTree(tree, line => line.includes('ListItem') && line.includes('"Beta"'))
    const result = await runJson(client, `
      var actionResult = await fixtureWindow.performAction(${JSON.stringify(item.id)}, "SelectionItem.Select");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `, 'Select combo item Beta')
    assert.equal(result.value.dispatched, true)
    await expectTree(client, 'SelectionItem.Select', current => current.includes('Combo selection: Beta'))
    return result.value
  })

  await test('menu expand and invoke', async () => {
    const tree = await readTree(client)
    const fileMenu = elementFromTree(tree, line => line.includes('MenuItem "File"'))
    await runJson(client, `
      var actionResult = await fixtureWindow.invoke(${JSON.stringify(fileMenu.id)});
      inspect("RESULT:" + JSON.stringify(actionResult))
    `, 'Open File menu')
    const expandedTree = await expectTree(client, 'menu expand', current => current.includes('Test menu item'))
    const testItem = elementFromTree(expandedTree, line => line.includes('MenuItem "Test menu item"'))
    await runJson(client, `
      var actionResult = await fixtureWindow.invoke(${JSON.stringify(testItem.id)});
      inspect("RESULT:" + JSON.stringify(actionResult))
    `, 'Invoke test menu item')
    await expectTree(client, 'menu invoke', current => current.includes('Menu item invoked'))
  })

  await test('typeText after element focus', async () => {
    await onElement(client, 'InputTextBox', 'Prepare typing text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "abc");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    const result = await onElement(client, 'InputTextBox', 'Focus input and type text', id => `
      var clickResult = await fixtureWindow.click(${JSON.stringify(id)});
      var endResult = await fixtureWindow.pressKey("End");
      var typeResult = await fixtureWindow.typeText("D");
      inspect("RESULT:" + JSON.stringify({ clickResult, endResult, typeResult }))
    `)
    assert.equal(result.value.typeResult.dispatched, true)
    await expectTree(client, 'typeText', tree => tree.includes('abcD'))
    return result.value
  })

  await test('pressKey complete keystroke', async () => {
    await onElement(client, 'InputTextBox', 'Prepare keyboard text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "key");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    const result = await onElement(client, 'InputTextBox', 'Press E key', id => `
      var clickResult = await fixtureWindow.click(${JSON.stringify(id)});
      var endResult = await fixtureWindow.pressKey("End");
      var keyResult = await fixtureWindow.pressKey("e");
      inspect("RESULT:" + JSON.stringify({ clickResult, endResult, keyResult }))
    `)
    assert.equal(result.value.keyResult.dispatched, true)
    await sleep(250)
    await expectTree(client, 'pressKey complete keystroke', tree => tree.includes('keye') && tree.includes('Key status: up E'))
    return result.value
  })

  await test('sendKeyEvent down/up and held reminder', async () => {
    await onElement(client, 'InputTextBox', 'Prepare held key text', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "key");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    await onElement(client, 'InputTextBox', 'Focus held key input', id => `
      var clickResult = await fixtureWindow.click(${JSON.stringify(id)});
      var endResult = await fixtureWindow.pressKey("End");
      inspect("RESULT:" + JSON.stringify({ clickResult, endResult }))
    `)
    const down = await runCode(client, 'var downResult = await fixtureWindow.sendKeyEvent("b", "down"); inspect("RESULT:" + JSON.stringify(downResult))', 'Hold B key down')
    try {
      assert.notEqual(down.isError, true, texts(down).join('\n'))
      assert(texts(down).some(text => /held/i.test(text)), `Missing held-input reminder: ${texts(down).join('\n')}`)
      await expectTree(client, 'sendKeyEvent down', tree => tree.includes('Key status: down B'))
    } finally {
      const up = await runCode(client, 'var upResult = await fixtureWindow.sendKeyEvent("b", "up"); inspect("RESULT:" + JSON.stringify(upResult))', 'Release B key')
      assert.notEqual(up.isError, true, texts(up).join('\n'))
      var upTexts = texts(up)
    }
    await expectTree(client, 'sendKeyEvent up', tree => tree.includes('Key status: up B'))
    return { down: texts(down), up: upTexts }
  })

  await test('accessibility showDiff and read limits', async () => {
    await readTree(client)
    await onElement(client, 'InputTextBox', 'Change text for diff', id => `
      var actionResult = await fixtureWindow.setValue(${JSON.stringify(id)}, "diff value");
      inspect("RESULT:" + JSON.stringify(actionResult))
    `)
    const diff = (await runJson(client, `
      var diffTree = await fixtureWindow.getAccessibilityTree({ showDiff: true, details: true });
      inspect("RESULT:" + JSON.stringify({ tree: diffTree }))
    `, 'Read accessibility diff')).value.tree
    assert.equal(typeof diff, 'string')
    assert(diff.length > 0)
    const shallow = await readTree(client, { maxDepth: 1 })
    assert(shallow.split('\n').length <= 3, shallow)
    const limited = await readTree(client, { maxElements: 5 })
    assert(limited.split('\n').length <= 12, limited)
    return { diffPreview: diff.slice(0, 1000), shallow, limited }
  })

  await test('Windows app-scope refusals', async () => {
    const treeBefore = await readTree(client)
    const ax = await runCode(client, 'var appAx = await fixtureApp.getAccessibilityTree(); inspect("RESULT:" + JSON.stringify(appAx))', 'Probe app-level accessibility refusal')
    assert.equal(ax.isError, true)
    assert(texts(ax).join('\n').includes('Application-level accessibility is not supported'))
    const keyboard = await runCode(client, 'var appKeys = await fixtureApp.typeText("SHOULD NOT TYPE"); inspect("RESULT:" + JSON.stringify(appKeys))', 'Probe app-level keyboard refusal')
    assert.equal(keyboard.isError, true)
    assert(texts(keyboard).join('\n').includes('App-scoped keyboard input is not supported'))
    const treeAfter = await readTree(client)
    assert(!treeAfter.includes('SHOULD NOT TYPE'))
    return { ax: texts(ax), keyboard: texts(keyboard), unchanged: treeBefore.includes('diff value') && treeAfter.includes('diff value') }
  })
} finally {
  try {
    await minimizeFixture(client)
    results.push({ name: 'cleanup minimize fixture', status: 'pass' })
  } catch (error) {
    results.push({ name: 'cleanup minimize fixture', status: 'fail', error: error.stack ?? String(error) })
  }
  const reportPath = join(connection.state, 'actions-report.json')
  await writeFile(reportPath, JSON.stringify({ results, stderr: connection.getStderr() }, null, 2))
  await connection.close()
  const failed = results.filter(result => result.status === 'fail').length
  console.log(JSON.stringify({ reportPath, passed: results.length - failed, failed, stderr: connection.getStderr() }, null, 2))
  if (failed > 0) process.exitCode = 1
}
