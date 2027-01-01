import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, root, runJson, inspectJson } from './cua-client.mjs'
import { minimizeFixture, readTree, screenshotFixture, selectFixture } from './fixture-helpers.mjs'

const pointerTest = process.argv.includes('--pointer')
if (pointerTest && process.env.DSH_CUA_TEST_HANDOVER !== '1') {
  throw new Error('Pointer visual test requires explicit user handover: set DSH_CUA_TEST_HANDOVER=1')
}
const connection = await connectCua({ stateName: pointerTest ? 'visuals-pointer' : 'visuals-border', clientName: 'vibe-deepseek-visuals' })
const { client } = connection
const probe = join(root, 'tests', 'fixture', 'overlay-probe.exe')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const report = { pointerTest, pixelProof: 'native GPU border checks', steps: [] }

function overlays() {
  return execFileSync(probe, ['windows'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean).map(line => {
    const [pid, caption, visible, alpha] = line.split('\t')
    return { pid: Number(pid), caption, visible: visible === '1', alpha: Number(alpha) }
  })
}

async function waitForOverlay(caption, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const match = overlays().find(overlay => overlay.caption === caption && overlay.visible)
    if (match !== undefined) return match
    await sleep(200)
  }
  throw new Error(`Overlay ${caption} did not appear: ${JSON.stringify(overlays())}`)
}

try {
  await mkdir(connection.state, { recursive: true })
  await selectFixture(client)
  await runJson(client, inspectJson('await fixtureWindow.show()'), 'Restore fixture for visual feedback')
  await sleep(300)
  await readTree(client)
  const border = await waitForOverlay('DSH window border')
  report.steps.push({ step: 'border', border, overlays: overlays() })

  if (pointerTest) {
    await screenshotFixture(client)
    await runJson(client, inspectJson('await fixtureWindow.mouseMove([700, 450], { normalized: true })'), 'Move pointer for visual feedback')
    const pointer = await waitForOverlay('DSH window pointer')
    report.steps.push({ step: 'pointer', pointer, overlays: overlays() })
  }
} finally {
  try {
    await minimizeFixture(client)
  } catch (error) {
    report.cleanupError = String(error)
  }
  await connection.close()
  await sleep(1500)
  report.afterCleanup = overlays()
  report.stderr = connection.getStderr()
  const reportPath = join(connection.state, 'visuals-report.json')
  await writeFile(reportPath, JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ reportPath, ...report }, null, 2))
}
