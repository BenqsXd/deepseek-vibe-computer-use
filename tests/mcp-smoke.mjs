import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connectCua, root, texts } from './cua-client.mjs'

const connection = await connectCua({ stateName: 'smoke', clientName: 'vibe-deepseek-smoke' })
const { client } = connection
try {
  const listed = await client.listTools()
  assert.deepEqual(listed.tools.map(tool => tool.name), ['cua_get_api_reference', 'cua_run_code', 'cua_reset'])
  const program = listed.tools.find(tool => tool.name === 'cua_run_code')
  assert.deepEqual(program.inputSchema.required, ['code', 'description'])
  assert.deepEqual(Object.keys(program.inputSchema.properties).sort(), ['code', 'description', 'timeoutMs'])
  assert.equal(program.annotations.destructiveHint, true)
  assert.equal(program.annotations.openWorldHint, true)
  const reference = await client.callTool({ name: 'cua_get_api_reference', arguments: {} })
  assert.notEqual(reference.isError, true, texts(reference).join('\n'))
  const referenceText = texts(reference).join('\n')
  assert(referenceText.length > 1000)
  for (const method of ['getCapabilities', 'listApps', 'findApps', 'getState', 'getApp', 'getAccessibilityTree', 'listActions', 'getActionSchema', 'performAction', 'invoke', 'setValue', 'selectText', 'getScreenshot', 'mouseMove', 'toggleMouse', 'click', 'scroll', 'drag', 'typeText', 'paste', 'pressKey', 'sendKeyEvent']) {
    assert(referenceText.includes(method), `API reference missing ${method}`)
  }
  const report = {
    server: client.getServerVersion(),
    protocol: client.getNegotiatedProtocolVersion(),
    instructions: client.getInstructions(),
    tools: listed.tools,
    reference,
    stderr: connection.getStderr(),
  }
  await writeFile(join(connection.state, 'smoke-report.json'), JSON.stringify(report, null, 2))
  await writeFile(join(root, 'skills', 'computer-use', 'cua-api-reference.md'), referenceText)
  console.log(JSON.stringify({
    server: report.server,
    protocol: report.protocol,
    tools: listed.tools.map(tool => ({ name: tool.name, schema: tool.inputSchema, annotations: tool.annotations })),
    referenceChars: referenceText.length,
    stderr: connection.getStderr(),
  }, null, 2))
} finally {
  await connection.close()
}
