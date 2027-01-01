import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const root = fileURLToPath(new URL('..', import.meta.url))
const runtimeCandidates = [
  process.env.DSH_CUA_RUNTIME,
  process.env.PLUGIN_DATA ? join(process.env.PLUGIN_DATA, 'runtime') : undefined,
  join(homedir(), '.vibe', 'plugin-data', 'deepseek-computer-use', 'runtime'),
  join(root, 'runtime'),
].filter(candidate => candidate !== undefined)
export const runtime = runtimeCandidates.find(candidate =>
  existsSync(join(candidate, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
) ?? runtimeCandidates[0]
const { Client } = await import(pathToFileURL(join(runtime, 'node_modules', '@modelcontextprotocol', 'client', 'dist', 'index.mjs')).href)
const { StdioClientTransport, getDefaultEnvironment } = await import(pathToFileURL(join(runtime, 'node_modules', '@modelcontextprotocol', 'client', 'dist', 'stdio.mjs')).href)
export const pinnedNode = join(runtime, 'node_modules', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
export const dshBin = join(runtime, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')

export async function connectCua(options = {}) {
  const state = join(root, 'tests', '.state', options.stateName ?? 'desktop')
  const home = join(state, 'dsh-home')
  const workspace = join(state, 'workspace')
  await mkdir(home, { recursive: true })
  await mkdir(workspace, { recursive: true })
  const env = {
    ...getDefaultEnvironment(),
    ...Object.fromEntries(['SystemRoot', 'windir', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']
      .flatMap(key => typeof process.env[key] === 'string' ? [[key, process.env[key]]] : [])),
    DSH_HOME: home,
    DSH_CUA_WORKSPACE: workspace,
    DSH_CUA_CONSENT: options.consent ?? 'allow',
    DSH_PERMISSION_MODE: options.permissionMode ?? 'workspace-write',
  }
  const transport = new StdioClientTransport({
    command: options.command ?? pinnedNode,
    args: options.args ?? [dshBin, '--profile', 'cua-mcp', '--patch', join(root, 'profile', 'animations.patch.yml')],
    env,
    cwd: root,
    stderr: 'pipe',
    maxBufferSize: 64 * 1024 * 1024,
  })
  let stderr = ''
  transport.stderr?.on('data', chunk => { stderr += String(chunk) })
  const client = new Client({ name: options.clientName ?? 'vibe-deepseek-test', version: '1.0.0' })
  await client.connect(transport, { timeout: options.startupTimeoutMs ?? 120000 })
  return {
    client,
    transport,
    home,
    workspace,
    state,
    getStderr: () => stderr,
    close: () => client.close(),
  }
}

export function texts(result) {
  return result.content.flatMap(block => block.type === 'text' ? [block.text] : [])
}

export function images(result) {
  return result.content.flatMap(block => block.type === 'image' ? [block] : [])
}

export async function runCode(client, code, description, timeoutMs = 120000) {
  return await client.callTool({
    name: 'cua_run_code',
    arguments: { code, description, timeoutMs },
  })
}

export async function runJson(client, code, description, timeoutMs = 120000) {
  const result = await runCode(client, code, description, timeoutMs)
  const output = texts(result)
  if (result.isError === true) throw new Error(`${description}: ${output.join('\n')}`)
  const line = output.find(text => text.startsWith('RESULT:'))
  if (line === undefined) throw new Error(`${description}: missing RESULT in ${JSON.stringify(output)}`)
  return { value: JSON.parse(line.slice('RESULT:'.length)), result }
}

export function inspectJson(expression) {
  return `inspect("RESULT:" + JSON.stringify(${expression}))`
}
