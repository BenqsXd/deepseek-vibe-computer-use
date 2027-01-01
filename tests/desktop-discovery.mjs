import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, root, runCode, runJson, texts, images, inspectJson } from './cua-client.mjs'

const fixtureExe = join(root, 'tests', 'fixture', 'dsh-cua-fixture.exe')
const connection = await connectCua({ stateName: 'discovery', clientName: 'vibe-deepseek-discovery' })
const { client } = connection
try {
  const capabilities = (await runJson(client, inspectJson('await cua.getCapabilities()'), 'Read computer capabilities')).value
  const running = (await runJson(client, inspectJson('await cua.listApps()'), 'List running applications')).value
  const found = (await runJson(client, inspectJson(`await cua.findApps(${JSON.stringify(fixtureExe)})`), 'Find dedicated test fixture')).value
  const state = (await runJson(client, inspectJson('await cua.getState()'), 'Read computer state')).value
  const selected = (await runJson(client, `
    var fixtureApp = await cua.getApp(${JSON.stringify(fixtureExe)});
    var fixtureWindows = await fixtureApp.getWindows();
    inspect("RESULT:" + JSON.stringify({ appHandle: fixtureApp.appHandle, windows: fixtureWindows }))
  `, 'Select fixture and list windows')).value
  if (selected.windows.length === 0) throw new Error('Fixture has no windows')
  const windowId = selected.windows[0].windowId
  const treeResult = await runJson(client, `
    var fixtureWindow = await fixtureApp.getWindow(${JSON.stringify(windowId)});
    var fixtureTree = await fixtureWindow.getAccessibilityTree({ details: true, includeMenus: true, maxElements: 5000, maxDepth: 50 });
    inspect("RESULT:" + JSON.stringify({ windowId: fixtureWindow.windowId, tree: fixtureTree }))
  `, 'Read fixture accessibility tree')
  const screenshot = await runCode(client, `
    var fixtureScreenshot = await fixtureWindow.getScreenshot();
    inspect("RESULT:" + JSON.stringify({ attachmentId: fixtureScreenshot.attachmentId, path: fixtureScreenshot.path, width: fixtureScreenshot.width, height: fixtureScreenshot.height }));
    inspect(fixtureScreenshot)
  `, 'Capture fixture window screenshot')
  const screenshotMetaLine = texts(screenshot).find(text => text.startsWith('RESULT:'))
  if (screenshot.isError === true || screenshotMetaLine === undefined) throw new Error(`Screenshot failed: ${texts(screenshot).join('\n')}`)
  const screenshotMeta = JSON.parse(screenshotMetaLine.slice('RESULT:'.length))
  const screenshotImages = images(screenshot)
  if (screenshotImages.length !== 1) throw new Error(`Expected one inline screenshot, got ${screenshotImages.length}`)
  const screenshotPath = join(connection.state, 'fixture-screenshot.png')
  await writeFile(screenshotPath, Buffer.from(screenshotImages[0].data, 'base64'))
  const report = { capabilities, running, found, state, selected, tree: treeResult.value, screenshot: screenshotMeta, screenshotImages: screenshotImages.length, screenshotPath, stderr: connection.getStderr() }
  await writeFile(join(connection.state, 'discovery-report.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({
    capabilities,
    runningCount: running.length,
    found,
    stateApps: state.apps.length,
    selected,
    treeChars: treeResult.value.tree.length,
    treePreview: treeResult.value.tree.slice(0, 5000),
    screenshot: screenshotMeta,
    screenshotImages: screenshotImages.length,
    screenshotPath,
    stderr: connection.getStderr(),
  }, null, 2))
} finally {
  await connection.close()
}
