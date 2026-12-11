// Kör Claude Code headless (`claude -p`) med en bild och ett JSON-schema.
//
// Bilden skickas som ett image-block via --input-format stream-json, så Claude
// ser den direkt utan verktyg (--tools ""). Svaret valideras mot schemat av
// Claude Code själv (--json-schema) och läses från result-radens structured_output.
//
// Sessionen isoleras från användarens egen Claude Code-konfiguration: inga
// inställningar, ingen CLAUDE.md, inget auto-minne, inga MCP-servrar, och bara
// en tillåtelselista av miljövariabler. Annars skulle appen läsa och skriva i
// användarens personliga minne (hemkatalogen är ett git-repo).

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const ENV_ALLOW = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'SHELL', 'TERM'];

function childEnv() {
  const env = {};
  for (const k of ENV_ALLOW) if (process.env[k]) env[k] = process.env[k];
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1';
  env.ENABLE_CLAUDEAI_MCP_SERVERS = 'false';
  return env;
}

/**
 * @param {object} o
 * @param {string} o.system        systemprompt
 * @param {string} o.prompt        användartext
 * @param {{data:string, mediaType:string}} [o.image]  base64-bild
 * @param {object} o.schema        JSON-schema för svaret
 * @param {string} [o.model]       sonnet | opus | haiku | fullt modellnamn
 * @param {string} [o.effort]      low | medium | high
 * @param {string} o.cwd           arbetskatalog (tom, appens egen)
 * @param {number} [o.timeoutMs]
 * @param {(chunk:string)=>void} [o.onDelta]  får svarets JSON bit för bit medan det skrivs
 */
export function runClaude({ system, prompt, image, schema, model = 'sonnet', effort, cwd, timeoutMs = 240_000, onDelta }) {
  mkdirSync(cwd, { recursive: true });
  const args = [
    '-p',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--json-schema', JSON.stringify(schema),
    '--model', model,
    '--tools', '',
    '--setting-sources', '',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--system-prompt', system,
  ];
  if (effort) args.push('--effort', effort);
  if (onDelta) args.push('--include-partial-messages');

  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } });
  content.push({ type: 'text', text: prompt });
  const input = JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';

  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn('claude', args, { cwd, env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); }, timeoutMs);
    let pending = '';
    child.stdout.setEncoding('utf8'); // å/ä/ö kan annars delas mellan två bitar
    child.stdout.on('data', (d) => {
      out += d;
      if (!onDelta) return;
      // Svaret kommer som indata till verktyget StructuredOutput, i input_json_delta-bitar.
      pending += d;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (!line.includes('input_json_delta')) continue;
        try {
          const ev = JSON.parse(line).event;
          if (ev?.delta?.type === 'input_json_delta' && ev.delta.partial_json) onDelta(ev.delta.partial_json);
        } catch { /* inte en hel rad */ }
      }
    });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const lines = out.trim().split('\n');
      let result = null;
      for (let i = lines.length - 1; i >= 0; i--) {
        try {
          const msg = JSON.parse(lines[i]);
          if (msg.type === 'result') { result = msg; break; }
        } catch { /* ofullständig rad */ }
      }
      if (signal === 'SIGTERM') return reject(new Error(`Claude Code svarade inte inom ${Math.round(timeoutMs / 1000)} s`));
      if (!result) return reject(new Error(`Claude Code avslutades (kod ${code}) utan resultat. ${err.slice(-400)}`));
      if (result.is_error || !result.structured_output) {
        return reject(new Error(`Claude Code: ${result.subtype || 'fel'} ${String(result.result || '').slice(0, 300)}`));
      }
      resolve({
        data: result.structured_output,
        ms: Date.now() - started,
        costUSD: result.total_cost_usd ?? null,
      });
    });
    child.stdin.end(input);
  });
}
