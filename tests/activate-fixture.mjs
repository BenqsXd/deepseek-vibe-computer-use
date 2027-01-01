import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { connectCua, root, runJson, inspectJson } from './cua-client.mjs'
import { selectFixture } from './fixture-helpers.mjs'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
await sleep(1200)
const connection = await connectCua({ stateName: 'activate-fixture', clientName: 'activate-fixture' })
try {
  await selectFixture(connection.client)
  const result = await runJson(connection.client, inspectJson('await fixtureApp.activate()'), 'Activate fixture for visual capture')
  assert.equal(result.value.dispatched, true)
} finally {
  await connection.close()
}
await sleep(1500)
const overlays = execFileSync(join(root, 'tests', 'fixture', 'overlay-probe.exe'), ['windows'], { encoding: 'utf8' })
  .trim().split(/\r?\n/).filter(Boolean)
const visible = overlays.filter(line => line.split('\t')[2] === '1')
assert.deepEqual(visible, [], `Overlays still visible after activation cleanup: ${visible.join('\n')}`)
console.log(JSON.stringify({ activated: true, overlays: visible, stderr: connection.getStderr() }))
