import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { root, runtime } from './cua-client.mjs'

if (process.platform !== 'win32') {
  console.log('Animator native checks currently support native Windows only')
  process.exit(0)
}

const animations = join(runtime, 'node_modules', '@deepseek-ai', 'dsh-cua-animations')
const project = join(animations, 'native', 'windows', 'tests', 'CuaAnimator.Tests.csproj')
const animator = join(animations, 'native', 'bin', 'win32-x64', 'dsh-cua-animator.exe')
const buildRecord = join(animations, 'native', 'bin', 'win32-x64', 'dsh-cua-animator.json')
const fixtureSource = join(root, 'tests', 'fixtures', 'window-border-pixels.csv')
const fixtureDestination = join(animations, 'native', 'tests', 'fixtures', 'window-border-pixels.csv')
await mkdir(dirname(fixtureDestination), { recursive: true })
await copyFile(fixtureSource, fixtureDestination)

const record = JSON.parse(await readFile(buildRecord, 'utf8'))
const sha256 = createHash('sha256').update(await readFile(animator)).digest('hex')
if (record.platform !== 'win32-x64' || record.sha256 !== sha256) throw new Error('Animator SHA-256 build record mismatch')

const localDotnet = join(runtime, 'dotnet', 'dotnet.exe')
const dotnet = existsSync(localDotnet) ? localDotnet : 'dotnet'
const env = existsSync(localDotnet)
  ? { ...process.env, PATH: `${dirname(localDotnet)}${delimiter}${process.env.PATH ?? ''}` }
  : process.env

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(dotnet, args, { cwd: root, env, stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`dotnet ${args.join(' ')} exited with ${signal ?? code}`))
    })
  })
}

await run(['run', '--project', project, '--configuration', 'Release', '-p:RestoreLockedMode=true'])
if (!process.argv.includes('--skip-overlays')) {
  await run(['run', '--project', project, '--configuration', 'Release', '--no-build', '--', '--overlays', animator])
  const gpuDirectory = join(root, 'tests', '.state', 'gpu-border')
  await mkdir(gpuDirectory, { recursive: true })
  await run(['run', '--project', project, '--configuration', 'Release', '--no-build', '--', '--gpu-border', gpuDirectory])
}

const report = {
  animator,
  sha256,
  overlays: !process.argv.includes('--skip-overlays'),
  gpuBorder: !process.argv.includes('--skip-overlays'),
  fixtureSha256: createHash('sha256').update(await readFile(fixtureSource)).digest('hex'),
}
await writeFile(join(root, 'tests', '.state', 'animator-native-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
