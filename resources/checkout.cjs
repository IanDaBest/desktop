// Run inside Desktop's managed PTY. Never take ownership of already running services.
const { spawn } = require('node:child_process')
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { createConnection } = require('node:net')

const root = process.argv[2]
const backend = join(root, 'backend')
const host = '127.0.0.1'
const children = new Set()

function listening(port) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', err => err.code === 'ECONNREFUSED' ? resolve(false) : reject(err))
  })
}

function run(file, args, cwd, env) {
  const child = spawn(file, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' })
  children.add(child)
  child.on('error', fail)
  child.on('exit', code => {
    children.delete(child)
    fail(new Error(file + ' exited with code ' + code))
  })
}

function fail(err) {
  console.error(err.message)
  for (const child of children) child.kill()
  process.exit(1)
}

async function startTerminal() {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA ||
      process.env.OPEN_WEBUI_AUTO_TERMINAL === '0') return
  const python = join(process.env.LOCALAPPDATA, 'OpenWebUI-Fork', 'terminal', 'Scripts', 'python.exe')
  if (!existsSync(python)) return
  if (await listening(8000)) {
    console.log('Port 8000 already in use; leaving the existing service alone')
    return
  }
  // This is optional. A missing connection or a failed terminal must not close chat.
  const child = spawn(python, ['-I', '-X', 'utf8', join(__dirname, 'terminal.py'), root], {
    cwd: root, windowsHide: true, stdio: 'ignore'
  })
  children.add(child)
  child.once('error', () => {
    children.delete(child)
    console.warn('Could not launch Open Terminal')
  })
  child.once('exit', code => {
    children.delete(child)
    console.log(code === 2 ? 'No unambiguous enabled local terminal connection' :
      'Open Terminal stopped (exit code ' + code + ')')
  })
}

async function main() {
  console.log('Using Open WebUI checkout:', root)
  if (await listening(8080)) {
    const r = await fetch('http://127.0.0.1:8080/api/config', { signal: AbortSignal.timeout(5000) })
    if (!r.ok || !(await r.json()).version) throw new Error('Expected Open WebUI on port 8080')
    console.log('Reusing backend on 8080')
  } else {
    run(join(backend, '.venv', 'Scripts', 'python.exe'),
      ['-m', 'uvicorn', 'open_webui.main:app', '--host', host, '--port', '8080'], backend, {
        DATA_DIR: join(backend, 'data'),
        WEBUI_SECRET_KEY: readFileSync(join(backend, '.webui_secret_key'), 'utf8').trim(),
        CORS_ALLOW_ORIGIN: 'http://127.0.0.1:5173;http://127.0.0.1:8080'
      })
  }
  if (await listening(5173)) {
    const r = await fetch('http://127.0.0.1:5173/@vite/client', { signal: AbortSignal.timeout(5000) })
    if (!r.ok || !r.headers.get('content-type')?.includes('javascript')) throw new Error('Expected Vite on port 5173')
    console.log('Reusing frontend on 5173')
  } else {
    run(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
      'dev', '--host', host, '--port', '5173', '--strictPort'], root,
      { WEBUI_BACKEND_URL: 'http://127.0.0.1:8080' })
  }
  await startTerminal().catch(() => console.warn('Open Terminal startup failed'))
  // Keep this session alive even when both services were started externally.
  setInterval(() => {}, 60000)
}
main().catch(fail)
