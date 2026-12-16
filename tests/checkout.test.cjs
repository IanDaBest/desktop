const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { runInNewContext } = require('node:vm')

for (const ports of [[], [8080], [5173], [8080, 5173]]) {
  test('checkout startup with listening ports ' + JSON.stringify(ports), async () => {
    const root = 'test checkout'
    const calls = []
    await new Promise((resolve, reject) => {
      const modules = {
        'node:path': { join },
        'node:fs': { readFileSync: () => 'test-key' },
        'node:net': {
          createConnection({ port }) {
            const socket = new EventEmitter()
            socket.destroy = () => {}
            queueMicrotask(() => ports.includes(port)
              ? socket.emit('connect')
              : socket.emit('error', { code: 'ECONNREFUSED' }))
            return socket
          }
        },
        'node:child_process': {
          spawn(file, args, options) {
            calls.push({ file, args, ...options })
            return new EventEmitter()
          }
        }
      }
      runInNewContext(readFileSync(join(__dirname, '../resources/checkout.cjs'), 'utf8'), {
        require: id => modules[id], console, AbortSignal, setInterval: () => resolve(),
        process: { argv: ['', '', root], execPath: 'node', env: {}, exit: () => reject(Error('failed')) },
        fetch: async () => ({ ok: true, headers: { get: () => 'text/javascript' }, json: () => ({ version: '1' }) })
      })
    })
    assert.equal(calls.length, 2 - ports.length)
    if (!ports.includes(8080)) {
      assert.equal(calls[0].env.DATA_DIR, join(root, 'backend', 'data'))
      assert.equal(calls[0].env.WEBUI_SECRET_KEY, 'test-key')
      assert.ok(calls[0].args.includes('open_webui.main:app'))
    }
    if (!ports.includes(5173)) {
      assert.equal(calls.at(-1).cwd, root)
      assert.equal(calls.at(-1).env.WEBUI_BACKEND_URL, 'http://127.0.0.1:8080')
    }
  })
}

for (const mode of ['start', 'occupied', 'disabled', 'missing']) {
  test('Windows terminal: ' + mode, async () => {
    const calls = []
    const env = { LOCALAPPDATA: 'local' }
    if (mode === 'disabled') env.OPEN_WEBUI_AUTO_TERMINAL = '0'
    const modules = {
      'node:path': { join },
      'node:fs': { existsSync: () => mode !== 'missing' },
      'node:net': {
        createConnection({ port }) {
          const socket = new EventEmitter()
          socket.destroy = () => {}
          queueMicrotask(() => port !== 8000 || mode === 'occupied'
            ? socket.emit('connect')
            : socket.emit('error', { code: 'ECONNREFUSED' }))
          return socket
        }
      },
      'node:child_process': {
        spawn(file, args, options) {
          const child = new EventEmitter()
          calls.push({ file, args, options, child })
          return child
        }
      }
    }
    await new Promise((resolve, reject) => {
      runInNewContext(readFileSync(join(__dirname, '../resources/checkout.cjs'), 'utf8'), {
        require: id => modules[id], console, AbortSignal, setInterval: resolve,
        __dirname: 'resources',
        process: { argv: ['', '', 'project'], platform: 'win32', env, exit: () => reject(Error('failed')) },
        fetch: async () => ({ ok: true, headers: { get: () => 'text/javascript' }, json: () => ({ version: '1' }) })
      })
    })
    assert.equal(calls.length, mode === 'start' ? 1 : 0)
    if (mode === 'start') {
      assert.equal(calls[0].options.windowsHide, true)
      assert.deepEqual([...calls[0].args], ['-I', '-X', 'utf8', join('resources', 'terminal.py'), 'project'])
      calls[0].child.emit('exit', 1)
    }
  })
}
