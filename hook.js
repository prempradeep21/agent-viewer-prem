#!/usr/bin/env node
/**
 * Claude Code hook forwarder.
 * Claude Code pipes the tool-call payload to stdin; we forward the file path
 * (plus a human-readable detail, the transcript path for token tallying, and
 * Task metadata for sub-agent labelling) to the agentview server.
 * Always exits 0 fast so it never blocks the agent.
 *
 * Wire it up in .claude/settings.json (project) or ~/.claude/settings.json (global):
 *   "hooks": {
 *     "PreToolUse": [{
 *       "matcher": "Edit|Write|MultiEdit|NotebookEdit|Read|Task|Bash|Grep|Glob|WebFetch|WebSearch",
 *       "hooks": [{ "type": "command", "command": "node /ABSOLUTE/PATH/agentview/hook.js", "timeout": 5 }]
 *     }]
 *   }
 */
const PORT = process.env.AGENTVIEW_PORT || 4600;

setTimeout(() => process.exit(0), 1500).unref();

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', async () => {
  try {
    const j = JSON.parse(input);
    const ti = j.tool_input || {};
    const tool = j.tool_name || '';
    const file = ti.file_path || ti.notebook_path || ti.path;

    // a short human-readable "what is it doing" per tool
    let detail = null;
    if (tool === 'Bash') detail = ti.description || (ti.command || '').slice(0, 60);
    else if (tool === 'Grep' || tool === 'Glob') detail = ti.pattern;
    else if (tool === 'Task') detail = ti.description || ti.prompt && ti.prompt.slice(0, 60);
    else if (tool === 'WebFetch') { try { detail = new URL(ti.url).host; } catch { detail = ti.url; } }
    else if (tool === 'WebSearch') detail = ti.query;

    if (!file && !detail) return process.exit(0);
    await fetch(`http://127.0.0.1:${PORT}/event`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session: j.session_id,
        tool,
        phase: j.hook_event_name === 'PostToolUse' ? 'post' : 'pre',
        file,
        cwd: j.cwd,
        detail,
        subagentType: ti.subagent_type,
        transcript: j.transcript_path,
      }),
      signal: AbortSignal.timeout(1000),
    });
  } catch {
    /* server not running — that's fine */
  }
  process.exit(0);
});
