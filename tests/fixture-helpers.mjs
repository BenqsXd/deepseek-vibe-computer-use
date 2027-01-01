import { join } from 'node:path'
import { root, runCode, runJson } from './cua-client.mjs'

export const fixtureExe = join(root, 'tests', 'fixture', 'dsh-cua-fixture.exe')

export async function selectFixture(client) {
  const result = await runJson(client, `
    var fixtureApp = await cua.getApp(${JSON.stringify(fixtureExe)});
    var fixtureWindows = await fixtureApp.getWindows();
    var fixtureInfo = fixtureWindows.find(window => window.title === "DSH CUA Test Fixture") ?? fixtureWindows[0];
    if (fixtureInfo === undefined) throw new Error("DSH CUA Test Fixture window not found");
    var fixtureWindow = await fixtureApp.getWindow(fixtureInfo.windowId);
    inspect("RESULT:" + JSON.stringify({ appHandle: fixtureApp.appHandle, window: fixtureInfo }))
  `, 'Select dedicated fixture window')
  return result.value
}

export async function readTree(client, options = {}) {
  const merged = { details: true, includeMenus: true, maxElements: 5000, maxDepth: 50, ...options }
  const result = await runJson(client, `
    var currentTree = await fixtureWindow.getAccessibilityTree(${JSON.stringify(merged)});
    inspect("RESULT:" + JSON.stringify({ tree: currentTree }))
  `, 'Read fresh fixture accessibility tree')
  return result.value.tree
}

export function elementFromTree(tree, predicate) {
  const line = tree.split('\n').find(predicate)
  if (line === undefined) throw new Error(`Element not found in tree: ${tree.slice(0, 4000)}`)
  const match = line.match(/\[([^\]]+)\]/)
  if (match === null) throw new Error(`Element line has no ID: ${line}`)
  return { id: match[1], line }
}

export function byAutomationId(automationId) {
  return line => line.includes(`automationId="${automationId}"`)
}

export async function elementId(client, automationId) {
  const tree = await readTree(client)
  return elementFromTree(tree, byAutomationId(automationId)).id
}

export async function onElement(client, automationId, description, makeCode) {
  const id = await elementId(client, automationId)
  return await runJson(client, makeCode(id), description)
}

export async function expectTree(client, description, predicate) {
  const tree = await readTree(client)
  if (!predicate(tree)) throw new Error(`${description}: verification failed in tree:\n${tree.slice(0, 6000)}`)
  return tree
}

export async function minimizeFixture(client) {
  return await onElement(client, 'DshCuaFixtureForm', 'Minimize dedicated fixture', id => `
    var minimizeResult = await fixtureWindow.performAction(${JSON.stringify(id)}, "Window.SetWindowVisualState", "Minimized");
    inspect("RESULT:" + JSON.stringify(minimizeResult))
  `)
}

export async function screenshotFixture(client) {
  return await runCode(client, `
    var currentScreenshot = await fixtureWindow.getScreenshot();
    inspect("RESULT:" + JSON.stringify({ attachmentId: currentScreenshot.attachmentId, path: currentScreenshot.path, width: currentScreenshot.width, height: currentScreenshot.height }));
    inspect(currentScreenshot)
  `, 'Capture fresh fixture screenshot')
}
