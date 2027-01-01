import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const manifestDir = join(root, 'runtime')
const dataRoot = process.env.PLUGIN_DATA ?? join(homedir(), '.vibe', 'plugin-data', 'deepseek-computer-use')
const runtime = join(dataRoot, 'runtime')
const npmCli = process.env.npm_execpath ?? join(dirname(process.execPath), process.platform === 'win32'
  ? 'node_modules/npm/bin/npm-cli.js'
  : '../lib/node_modules/npm/bin/npm-cli.js')

function run(command, args, options = {}) {
  const { env = process.env, ...rest } = options
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', ...rest })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} exited with ${signal ?? code}`))
    })
  })
}

const installedDsh = join(runtime, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
const installedNode = join(runtime, 'node_modules', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
const manifestsMatch = ['package.json', 'package-lock.json'].every(name =>
  existsSync(join(runtime, name))
  && readFileSync(join(runtime, name), 'utf8') === readFileSync(join(manifestDir, name), 'utf8')
)
if (!manifestsMatch || !existsSync(installedDsh) || !existsSync(installedNode)) {
  mkdirSync(runtime, { recursive: true })
  for (const name of ['package.json', 'package-lock.json']) {
    copyFileSync(join(manifestDir, name), join(runtime, name))
  }
  await run(process.execPath, [npmCli, 'ci', '--prefix', runtime, '--no-audit', '--no-fund']).catch(error => {
    throw new Error('Runtime install failed. Close all Vibe sessions using this plugin and retry; native helper files may be locked.', { cause: error })
  })
} else {
  console.log('Runtime dependencies already installed')
}

const modules = join(runtime, 'node_modules')
const node = join(modules, 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
const dsh = join(modules, '@deepseek-ai', 'dsh', 'lib', 'bin.js')
if (!existsSync(node) || !existsSync(dsh)) throw new Error('Pinned Node or DSH executable is missing after install')
await run(node, ['--version'])
await run(node, [dsh, '--version'])
await run(node, [dsh, '--profile', 'cua-mcp', '--patch', join(root, 'profile', 'animations.patch.yml'), '--help'])

const animations = join(modules, '@deepseek-ai', 'dsh-cua-animations')
const target = `${process.platform}-${process.arch}`
const animatorName = process.platform === 'win32' ? 'dsh-cua-animator.exe' : 'dsh-cua-animator'
const animator = join(animations, 'native', 'bin', target, animatorName)
const buildRecord = join(animations, 'native', 'bin', target, 'dsh-cua-animator.json')

function animatorVerified() {
  if (!existsSync(animator) || !existsSync(buildRecord)) return false
  try {
    const record = JSON.parse(readFileSync(buildRecord, 'utf8'))
    const sha256 = createHash('sha256').update(readFileSync(animator)).digest('hex')
    return record.platform === target && record.sha256 === sha256
  } catch {
    return false
  }
}

if (process.platform === 'win32' || process.platform === 'darwin') {
  if (animatorVerified()) {
    console.log(`Animator already verified: ${animator}`)
  } else {
    const localDotnet = join(runtime, 'dotnet', process.platform === 'win32' ? 'dotnet.exe' : 'dotnet')
    const hasLocalDotnet = process.platform === 'win32' && existsSync(localDotnet)
    const env = hasLocalDotnet
      ? { ...process.env, PATH: `${dirname(localDotnet)}${delimiter}${process.env.PATH ?? ''}` }
      : process.env
    console.log('Building the DSH animator. Windows requires .NET 10 SDK; macOS requires the Swift toolchain.')
    await run(node, [join(animations, 'native', 'build.mjs')], { env })
    if (!animatorVerified()) throw new Error(`Animator build record or SHA-256 verification failed: ${animator}`)
    console.log(`Animator built and verified: ${animator}`)
  }
}
