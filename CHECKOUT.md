# Windows checkout mode

This fork runs [IanDaBest/open-webui](https://github.com/IanDaBest/open-webui) from source. Keep that checkout in a sibling folder named `open-webui`, or set `OPEN_WEBUI_CHECKOUT` to its absolute path. Use only a trusted checkout. Desktop executes code from that folder.

Prepare the web project first with Node 22, frontend dependencies and Pyodide assets, a Python 3.12 environment at `backend/.venv`, and its backend requirements. Start the web project once with `backend/start_windows.bat` to create the signing key. Use the Windows temp-directory fix in managed.py if your version requires /tmp.

From this Desktop directory in PowerShell, using the standard Node.js installation under Program Files:

```powershell
npm.cmd ci --ignore-scripts
node node_modules/electron/install.js
npm.cmd run typecheck:node
.\node_modules\.bin\electron-vite.cmd build
.\node_modules\.bin\electron.cmd .
```

This uses the Windows x64 node-pty prebuild. Run `node --test tests/checkout.test.cjs` for simulated service startup tests.

Desktop waits for the checkout version through the Vite proxy on 127.0.0.1:5173. Reserve ports 5173 and 8080 for this checkout. Desktop reuses existing services and manages only services it starts. Quit Desktop from the tray to end its session. Chats and settings remain in the web checkout's backend/data folder. Sign in separately in Electron.

Use Git for checkout updates. The packaged upstream installer is a separate distribution and does not include the web checkout.
