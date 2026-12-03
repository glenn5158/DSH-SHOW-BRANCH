import { isAbsolute } from 'node:path';

export const inject = ['connection', 'webServer', 'sessionQuery', 'workingDirectory', 'subprocess'];
const routePath = '/_dsh-local/git-branch';
const sessionIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const branchPrefix = 'refs/heads/';

export async function readGitHead(subprocess, cwd, signal) {
  if (!isAbsolute(cwd)) return null;
  const git = await subprocess.resolveExecutable('git', undefined, signal);
  // Ignore an inherited repository override; the session directory is authoritative.
  const env = Object.fromEntries(Object.keys(process.env)
    .filter(key => /^GIT_/i.test(key)).map(key => [key, undefined]));
  env.GIT_OPTIONAL_LOCKS = '0';
  env.GIT_TERMINAL_PROMPT = '0';
  const run = async (...args) => {
    const child = subprocess.spawn({
      argv: [git, ...args], cwd, env, signal, graceMs: 300,
      stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 1024 } },
    });
    const { exitCode } = await child.done;
    const output = child.collected.stdout?.readFrom(0);
    return { exitCode, text: output && !output.lossy ? output.text.replace(/\r?\n$/, '') : '' };
  };
  const head = await run('symbolic-ref', '--quiet', 'HEAD');
  if (head.exitCode === 0 && head.text.startsWith(branchPrefix) && head.text.length > branchPrefix.length) {
    return { kind: 'branch', value: head.text.slice(branchPrefix.length) };
  }
  if (head.exitCode !== 1) return null; // Not a repo, or Git could not read it.
  const commit = await run('rev-parse', '--verify', '--short=8', 'HEAD');
  return commit.exitCode === 0 && /^[a-f0-9]{8,64}$/i.test(commit.text)
    ? { kind: 'detached', value: commit.text } : null;
}

function result(head, status = 200) {
  return new Response(JSON.stringify(head), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function apply(ctx) {
  ctx.effect(() => {
    const lifetime = new AbortController();
    const pending = new Map();
    const unregister = ctx.webServer.register({
      kind: 'exact', path: routePath,
      async resource(request) {
        const admission = ctx.connection.admit(request);
        if (!admission.peer) return result(null, admission.rejection);
        if (admission.peer.id !== ctx.connection.browserPeer.id) return result(null, 403);
        if (request.method !== 'GET') return result(null, 405);
        // The browser may only name a session; it never supplies a path or command.
        const id = new URL(request.url).searchParams.get('session');
        if (!id || !sessionIdPattern.test(id)) return result(null, 400);
        let reading = pending.get(id);
        if (!reading) {
          if (pending.size >= 4) return result(null, 503);
          const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(4000)]);
          reading = (async () => {
            const cwd = await ctx.sessionQuery.inspectSession(id, session => ctx.workingDirectory.get(session), signal);
            return readGitHead(ctx.subprocess, cwd, signal);
          })().catch(() => null).finally(() => pending.delete(id));
          pending.set(id, reading);
        }
        return result(await reading);
      },
    });
    return async () => {
      unregister();
      lifetime.abort();
      await Promise.allSettled(pending.values());
    };
  });
}
