import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { existsSync } from 'node:fs'

const exec = promisify(execFile)
const remote = 'https://github.com/IanDaBest/open-webui.git'

// Only these two local pre-0.14 compatibility edits are superseded by the new
// Windows fallback and Desktop's release reminder. Never stash other edits.
const lock = 'static/pyodide/pyodide-lock.json'
const previousFixes = new Map([
  ['backend/open_webui/utils/machines/managed.py', '6e32bca6352fef87beb2c4d63874256b70f3389c'],
  ['src/lib/components/layout/UpdateInfoToast.svelte', 'f56ca87c62b48b8dccf15290d145a9614695f26f']
])

export function checkoutUpdater(root: string) {
  const nodeDir = join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs')
  const env = {
    ...process.env,
    PATH: [nodeDir, process.env.PATH].join(';'),
    GIT_TERMINAL_PROMPT: '0',
    GCM_INTERACTIVE: 'never',
    CYPRESS_INSTALL_BINARY: '0',
    ONNXRUNTIME_NODE_INSTALL_CUDA: 'skip'
  }
  async function run(file: string, args: string[], timeout = 60000) {
    const result = await exec(file, args, {
      cwd: root,
      windowsHide: true,
      env,
      timeout,
      maxBuffer: 8388608
    })
    return result.stdout.trimEnd()
  }
  const git = (...args: string[]) => run('git', args)
  async function inspect() {
    if (
      (await git('branch', '--show-current')) !== 'main' ||
      (await git('remote', 'get-url', 'origin')) !== remote
    )
      throw new Error('Expected main in IanDaBest/open-webui. Check the branch and origin.')
    const head = await git('rev-parse', 'HEAD')
    const target = await git('rev-parse', 'refs/remotes/origin/main')
    if (target === head)
      throw new Error(
        'Your local copy matches your fork. Sync the upstream release into your GitHub fork first.'
      )
    if ((await git('merge-base', head, target)) !== head)
      throw new Error('Your branch has diverged. Reconcile the commits in Git before updating.')
    const edits: string[] = []
    const generated = await git('config', '--local', '--get', 'desktop.generatedLock').catch(
      () => ''
    )
    const status = await git('status', '--porcelain', '--untracked-files=all')
    for (const line of status.split('\n').filter(Boolean)) {
      const path = line.slice(3)
      if (
        line.startsWith(' M ') &&
        path === lock &&
        generated === (await git('hash-object', lock))
      ) {
        edits.push(path)
        continue
      }
      if (
        head !== '926f826eaef6179c092a936eede6c7363e425975' ||
        !line.startsWith(' M ') ||
        !previousFixes.has(path) ||
        (await git('hash-object', path)) !== previousFixes.get(path)
      )
        throw new Error('Save or stash your local changes first. No files were overwritten.')
      edits.push(path)
    }
    if (
      edits.some((path) => previousFixes.has(path)) &&
      !(await git('show', target + ':backend/open_webui/utils/machines/managed.py')).includes(
        "if Path('/tmp').is_dir() else None"
      )
    )
      throw new Error('The incoming version still needs your Windows fix. Review it in Git first.')
    const version = JSON.parse(await git('show', target + ':package.json')).version
    return { head, target, edits, version }
  }

  async function prepare() {
    if ((await git('remote', 'get-url', 'origin')) !== remote)
      throw new Error('Unexpected Git remote.')
    await git('fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main')
    return inspect()
  }

  async function pull(plan: Awaited<ReturnType<typeof inspect>>) {
    if (JSON.stringify(await inspect()) !== JSON.stringify(plan))
      throw new Error('The checkout changed while waiting. Try again.')
    if (plan.edits.length)
      await git(
        'stash',
        'push',
        '-m',
        'Desktop backup before ' + plan.target.slice(0, 9),
        '--',
        ...plan.edits
      )
    await git('merge', '--ff-only', plan.target)
  }

  async function dependencies(progress: (text: string) => void) {
    const node = join(nodeDir, 'node.exe')
    const npm = join(nodeDir, 'node_modules/npm/bin/npm-cli.js')
    const uv = join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Links/uv.exe')
    progress('Installing frontend dependencies…')
    await run(node, [npm, 'ci', '--force', '--no-audit', '--no-fund'], 900000)
    progress('Verifying assets and preparing browser packages…')
    await run(node, [npm, 'run', 'crypto:verify'])
    await run(node, [npm, 'run', 'pyodide:fetch'], 900000)
    // The asset builder rewrites this tracked file. Only allow its exact output next time.
    await git('config', '--local', 'desktop.generatedLock', await git('hash-object', lock))
    progress('Installing backend dependencies…')
    const winget = join(
      process.env.LOCALAPPDATA || '',
      'Microsoft/WinGet/Packages/astral-sh.uv_Microsoft.Winget.Source_8wekyb3d8bbwe/uv.exe'
    )
    await run(
      [uv, winget].find(existsSync) || 'uv',
      [
        'pip',
        'install',
        '--python',
        join(root, 'backend/.venv/Scripts/python.exe'),
        '-r',
        'backend/requirements.txt'
      ],
      900000
    )
  }
  return { prepare, inspect, pull, dependencies }
}

// Only the original Windows launcher can have left these unmanaged listeners.
// Refuse to terminate anything else, even if it is listening on the same port.
export async function legacyServers(root: string, stop: boolean) {
  const script = `
    $ErrorActionPreference = 'Stop'
    $owners = foreach ($listener in Get-NetTCPConnection -State Listen | Where-Object LocalPort -In 5173,8080) {
      $proc = Get-Process -Id $listener.OwningProcess
      $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.Id)").CommandLine
      $vite = $listener.LocalPort -eq 5173 -and $proc.Name -eq 'node' -and $cmd.Contains("$env:CHECKOUT_ROOT\\node_modules\\") -and $cmd.Contains('\\vite\\bin\\vite.js" dev')
      $api = $listener.LocalPort -eq 8080 -and $proc.Name -eq 'python' -and $cmd.Contains("$env:CHECKOUT_ROOT\\backend\\.venv\\Scripts\\uvicorn.exe") -and $cmd.Contains('open_webui.main:app')
      if ($listener.LocalAddress -ne '127.0.0.1' -or !($vite -or $api)) { throw 'Another program is using a WebUI port. Close it and retry.' }
      $proc
    }
    if ($env:STOP_CHECKOUT -eq 'yes') { foreach ($proc in $owners) { $proc.Kill(); $proc.WaitForExit(10000) } }
  `
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 30000,
    env: { ...process.env, CHECKOUT_ROOT: root, STOP_CHECKOUT: stop ? 'yes' : 'no' }
  })
}
