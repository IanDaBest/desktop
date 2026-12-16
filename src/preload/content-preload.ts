import { ipcRenderer, contextBridge } from 'electron'

// Bridge the embedded WebUI theme, local model events, and allowed requests.

type EventCallback = (data: any) => void
const eventCallbacks: EventCallback[] = []

// Embedder → Guest (push events from desktop)
ipcRenderer.on('desktop:event', (_event, data) => {
  eventCallbacks.forEach((cb) => cb(data))
})

// ─── Theme Sync: Open WebUI → Desktop ───────────────────
let lastTheme = ''
const syncTheme = (): void => {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return
  const theme = localStorage.getItem('theme') ?? 'system'
  const resolvedTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  const background = document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ||
    (resolvedTheme === 'dark' ? '#171717' : '#ffffff')
  const signature = JSON.stringify({ theme, resolvedTheme, background })
  if (signature === lastTheme) return
  lastTheme = signature
  ipcRenderer.sendToHost('webview:event', {
    type: 'theme:update', data: { theme, resolvedTheme, background }
  })
}

// Run after WebUI finishes changing its classes, palette, and theme-color metadata.
const scheduleTheme = (): void => queueMicrotask(syncTheme)
contextBridge.exposeInMainWorld('applyTheme', scheduleTheme)
window.addEventListener('DOMContentLoaded', () => {
  const observer = new MutationObserver(scheduleTheme)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] })
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) observer.observe(meta, { attributes: true, attributeFilter: ['content'] })
  syncTheme()
  window.addEventListener('unload', () => observer.disconnect(), { once: true })
})

// Expose to the Open WebUI page via contextBridge (secure, unforgeable)
contextBridge.exposeInMainWorld('electronAPI', {
  // Push events: desktop → Open WebUI
  onEvent: (callback: EventCallback): void => {
    eventCallbacks.push(callback)
    ipcRenderer.sendToHost('webview:ready')
  },

  // Request/Response: Open WebUI → desktop
  send: (data: any): Promise<any> => {
    return new Promise((resolve) => {
      const id = Math.random().toString(36).slice(2)
      const handler = (_event: any, response: any) => {
        if (response?._responseId === id) {
          ipcRenderer.removeListener('desktop:response', handler)
          resolve(response.data)
        }
      }
      ipcRenderer.on('desktop:response', handler)
      ipcRenderer.sendToHost('webview:send', { ...data, _requestId: id })
    })
  }
})

// The web checkout updates independently. Support both the original reminder and
// the release-notes toast introduced in 0.14 without changing the checkout.
if (location.origin === 'http://127.0.0.1:5173' && window.top === window) {
  window.addEventListener('DOMContentLoaded', () => {
    const enhance = (): void => {
      const toast = document.querySelector<HTMLElement>('.bottom-8.z-50:is(.right-8,.end-8)')
      if (!toast || toast.querySelector('[data-pull-checkout]')) return
      const link = toast.querySelector<HTMLAnchorElement>('a[href^="https://github.com/open-webui/open-webui/releases"]')
      const reminder = toast.querySelector<HTMLElement>('.flex-1.font-normal')
      const container = link?.parentElement ?? reminder
      if (!container || (!link && !reminder?.textContent?.includes('available upstream'))) return
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.pullCheckout = ''
      button.textContent = 'Pull & restart'
      button.title = 'Pull main from IanDaBest/open-webui and restart the local servers'
      button.style.cssText = 'display:block;margin-top:8px;background:#2563eb;color:white;padding:6px 12px;border-radius:8px;font-weight:600;font-size:13px'
      button.onclick = async (event) => {
        if (!event.isTrusted || button.disabled) return
        button.disabled = true
        button.textContent = 'Checking fork…'
        try {
          await ipcRenderer.invoke('checkout:pull')
        } finally {
          button.disabled = false
          button.textContent = 'Pull & restart'
        }
      }
      if (link) link.textContent = 'View upstream release'
      container.append(button)
    }
    const observer = new MutationObserver(enhance)
    observer.observe(document.body, { childList: true, subtree: true })
    enhance()
    window.addEventListener('unload', () => observer.disconnect(), { once: true })
  })
}
