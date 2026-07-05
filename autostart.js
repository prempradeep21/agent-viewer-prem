#!/usr/bin/env node
/**
 * Claude Code SessionStart hook: make sure agentview is running and watching
 * the pinned PROJECT directory.
 *
 * - Server not running → start it (detached) watching PROJECT, then open the
 *   browser once.
 * - Server already running → leave it alone (it's pinned; retargets are ignored).
 *
 * Always exits 0 quickly so it never delays the session.
 */
const { spawn, exec } = require('child_process');
const path = require('path');

const PORT = process.env.AGENTVIEW_PORT || 4600;
const BASE = `http://127.0.0.1:${PORT}`;
// The map is pinned to this project regardless of which session starts it, so it
// never drifts to another folder. Override with AGENTVIEW_DIR to watch elsewhere.
const PROJECT = process.env.AGENTVIEW_DIR || 'D:/Cursor projects/Branch AI';

setTimeout(() => process.exit(0), 6000).unref();

const ping = async () => {
  try {
    const r = await fetch(BASE + '/', { signal: AbortSignal.timeout(400) });
    return r.ok;
  } catch { return false; }
};

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', async () => {
  try {
    // Already running → leave it be; it's pinned to PROJECT and ignores retargets.
    if (await ping()) return process.exit(0);

    spawn(process.execPath, [path.join(__dirname, 'server.js'), PROJECT], {
      detached: true,
      stdio: 'ignore',
    }).unref();

    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 200));
      if (await ping()) break;
    }
    if (process.platform === 'darwin') exec(`open ${BASE}`);
    else if (process.platform === 'win32') exec(`cmd /c start "" ${BASE}`);
    else exec(`xdg-open ${BASE}`);
  } catch { /* never block the session */ }
  process.exit(0);
});
