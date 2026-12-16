const {app, BrowserWindow, session, ipcMain} = require('electron')
const assert = require('node:assert/strict')
const {resolve} = require('node:path')
app.whenReady().then(async () => {
  const isolated = session.fromPartition('checkout-button-fixture')
  const variants = [
    '<div class="right-8 bottom-8 z-50"><div class="flex-1 font-normal">Open WebUI v0.14.0 is available upstream.</div></div>',
    '<div class="end-8 bottom-8 z-50"><div><a href="https://github.com/open-webui/open-webui/releases/tag/v0.15.0">Update</a></div></div>'
  ]
  isolated.protocol.handle('http', req => new Response(variants[Number(new URL(req.url).pathname.slice(1))], {
    headers: {'content-type':'text/html'}
  }))
  let requests = 0
  ipcMain.handle('checkout:pull', () => { requests++ })
  const window = new BrowserWindow({show:false, webPreferences:{
    session:isolated, preload:resolve('out/preload/content-preload.js')
  }})
  const wc = window.webContents
  for (const version of [0,1]) {
    await window.loadURL('http://127.0.0.1:5173/' + version)
    await wc.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
    const bounds = await wc.executeJavaScript(`(() => {
      const b = document.querySelector('[data-pull-checkout]')
      if (!b || b.textContent !== 'Pull & restart') return null
      b.click()
      return b.getBoundingClientRect().toJSON()
    })()`)
    assert.ok(bounds)
    assert.equal(requests,version)
    const point = {x:Math.round(bounds.x+bounds.width/2), y:Math.round(bounds.y+bounds.height/2),button:'left',clickCount:1}
    wc.sendInputEvent({...point,type:'mouseDown'})
    wc.sendInputEvent({...point,type:'mouseUp'})
    await new Promise(resolve => setTimeout(resolve,300))
    assert.equal(requests,version+1)
  }
  await window.loadURL('http://127.0.0.1:5174/0')
  assert.equal(await wc.executeJavaScript("document.querySelectorAll('[data-pull-checkout]').length"),0)
  console.log('PASS: old and new toasts, trusted click IPC, blocked synthetic clicks, origin check')
  app.exit(0)
}).catch(err=> {console.error(err);app.exit(1)})
