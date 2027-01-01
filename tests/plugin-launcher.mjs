import assert from 'node:assert/strict'
import { join } from 'node:path'
import { connectCua, pinnedNode, root, texts } from './cua-client.mjs'

const connection = await connectCua({
  stateName: 'launcher',
  clientName: 'vibe-deepseek-launcher-test',
  command: pinnedNode,
  args: [join(root, 'scripts', 'launch.mjs')],
})
try {
  const { client } = connection
  assert.deepEqual(client.getServerVersion(), { name: 'dsh_cua', version: '0.4.1-alpha.1' })
  const listed = await client.listTools()
  assert.deepEqual(listed.tools.map(tool => tool.name), ['cua_get_api_reference', 'cua_run_code', 'cua_reset'])
  const reference = await client.callTool({ name: 'cua_get_api_reference', arguments: {} })
  assert.notEqual(reference.isError, true, texts(reference).join('\n'))
  console.log(JSON.stringify({ server: client.getServerVersion(), tools: listed.tools.map(tool => tool.name), stderr: connection.getStderr() }, null, 2))
} finally {
  await connection.close()
}
