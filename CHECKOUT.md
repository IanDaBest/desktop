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

## Open Terminal on Windows

Desktop starts Open Terminal on 127.0.0.1:8000 when its dedicated environment is installed
and the checkout has an enabled Bearer machine at http://127.0.0.1:8000 or http://localhost:8000.
The helper reads the existing connection from backend/data/webui.db in read-only mode.
No connection, a blank key, or conflicting keys leave the terminal off. An occupied port is left alone.
The terminal starts in the web checkout and has your Windows account permissions.
The starting folder is not a sandbox. Only enable this for trusted users and projects.

One-time installation in PowerShell on another computer:

```powershell
$dir = "$env:LOCALAPPDATA\OpenWebUI-Fork\terminal"
uv venv --python 3.12 $dir
uv pip install --python "$dir\Scripts\python.exe" open-terminal==0.19.3
```

Quit Desktop from the tray and reopen after changing the machine connection.
Set OPEN_WEBUI_AUTO_TERMINAL=0 before launching Desktop to opt out.
Select the machine in the chat composer when you want to give a model terminal access.
