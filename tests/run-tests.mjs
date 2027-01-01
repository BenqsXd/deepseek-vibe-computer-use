import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { pinnedNode, root } from './cua-client.mjs'

const desktop = process.argv.includes('--desktop')
const scripts = desktop
  ? ['mcp-smoke.mjs', 'plugin-launcher.mjs', 'animator-native.mjs', 'desktop-discovery.mjs', 'desktop-actions.mjs', 'desktop-paste.mjs', 'activate-fixture.mjs', 'visuals.mjs', 'activate-fixture.mjs', 'visuals-pointer.mjs', 'desktop-pointer.mjs', 'desktop-lifecycle.mjs']
  : ['mcp-smoke.mjs', 'plugin-launcher.mjs']

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env: process.env, stdio: 'inherit', ...options })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} ${args.join(' ')} exited with ${signal ?? code}`))
    })
  })
}

let fixture
try {
  if (desktop) {
    if (process.platform !== 'win32') throw new Error('The real desktop fixture suite currently supports native Windows only')
    if (process.env.DSH_CUA_TEST_HANDOVER !== '1') {
      throw new Error('Desktop tests require explicit user handover. Set DSH_CUA_TEST_HANDOVER=1 only after the user approves pointer, keyboard, focus, launch, and clipboard testing.')
    }
    const compiler = process.env.CSC_PATH ?? (process.platform === 'win32' ? 'csc.exe' : 'csc')
    const source = join(root, 'tests', 'fixture', 'DshCuaFixture.cs')
    const executable = join(root, 'tests', 'fixture', 'dsh-cua-fixture.exe')
    await run(compiler, ['-nologo', '-target:winexe', `-out:${executable}`, '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', '-r:System.Core.dll', source])
    fixture = spawn(executable, [], { cwd: join(root, 'tests', 'fixture'), stdio: 'ignore' })
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  for (const script of scripts) {
    console.log(`\n=== ${script} ===`)
    await run(pinnedNode, [join(root, 'tests', script)])
  }
} finally {
  if (desktop && process.platform === 'win32') {
    await run('taskkill', ['/IM', 'dsh-cua-fixture.exe', '/T', '/F'], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).catch(() => undefined)
  } else if (fixture !== undefined && fixture.exitCode === null) {
    fixture.kill()
  }
}
