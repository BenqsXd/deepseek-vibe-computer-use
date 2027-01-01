import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dataRoot = process.env.PLUGIN_DATA ?? join(homedir(), '.vibe', 'plugin-data', 'deepseek-computer-use')
const runtimeCandidates = [
  join(dataRoot, 'runtime', 'node_modules'),
  join(homedir(), '.vibe', 'plugin-data', 'deepseek-computer-use', 'runtime', 'node_modules'),
  join(root, 'runtime', 'node_modules'),
]
const nodeBinary = process.platform === 'win32' ? 'node.exe' : 'node'
const runtime = runtimeCandidates.find(candidate =>
  existsSync(join(candidate, 'node', 'bin', nodeBinary))
  && existsSync(join(candidate, '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
) ?? runtimeCandidates[0]
const node = join(runtime, 'node', 'bin', nodeBinary)
const dsh = join(runtime, '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const animationsPatch = join(root, 'profile', 'animations.patch.yml')

if (!existsSync(node) || !existsSync(dsh) || !existsSync(animationsPatch)) {
  console.error('DeepSeek Computer Use runtime is missing. Run `npm run install:runtime` in the plugin directory.')
  process.exit(1)
}

const child = spawn(node, [dsh, '--profile', 'cua-mcp', '--patch', animationsPatch, ...process.argv.slice(2)], {
  env: process.env,
  stdio: 'inherit',
})

const signalNumbers = { SIGINT: 2, SIGTERM: 15, SIGHUP: 1 }
const signalHandlers = new Map()
for (const signal of Object.keys(signalNumbers)) {
  const forward = () => {
    if (!child.killed) child.kill(signal)
  }
  signalHandlers.set(signal, forward)
  process.on(signal, forward)
}

child.on('error', error => {
  console.error(`DeepSeek Computer Use launcher failed: ${error.message}`)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  for (const [signalName, forward] of signalHandlers) {
    process.removeListener(signalName, forward)
  }
  process.exit(signal === null ? code ?? 1 : 128 + signalNumbers[signal])
})
