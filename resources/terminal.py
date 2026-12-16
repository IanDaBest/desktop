"""Start the local Open Terminal connection without passing its key on the command line."""
import json
import os
from pathlib import Path
import sqlite3
import sys
from contextlib import closing


def connection_key(database):
    with closing(sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)) as db:
        row = db.execute("SELECT value FROM config WHERE key = 'machines.connections'").fetchone()
    connections = json.loads(row[0]) if row else []
    keys = {
        machine['key'].strip() for machine in connections
        if machine.get('enabled', True)
        and machine.get('url', '').rstrip('/') in ('http://127.0.0.1:8000', 'http://localhost:8000')
        and machine.get('auth_type') == 'bearer'
        and isinstance(machine.get('key'), str) and machine['key'].strip()
    }
    return next(iter(keys)) if len(keys) == 1 else None


if __name__ == '__main__':
    root = Path(sys.argv[1]).resolve()
    key = connection_key(root / 'backend' / 'data' / 'webui.db')
    if not key:
        sys.exit(2)
    os.environ.pop('OPEN_TERMINAL_API_KEY_FILE', None)
    os.environ['OPEN_TERMINAL_API_KEY'] = key
    from open_terminal.cli import main
    main(args=['run', '--host', '127.0.0.1', '--port', '8000', '--cwd', str(root)])
