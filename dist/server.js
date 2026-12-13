var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/load-adapters.ts
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// src/github.ts
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

// src/adapter.ts
var reviewKey = (r) => [r.instance, r.scope, r.id].map(encodeURIComponent).join("/");
var object = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var text = (v) => typeof v === "string" && v.trim().length > 0;
function validLink(v) {
  return object(v) && text(v.instance) && text(v.sessionID) && text(v.scope) && text(v.id) && [v.createdIn, v.updatedIn].every((id) => id === void 0 || text(id));
}
function validStatus(v) {
  return object(v) && typeof v.revision === "string" && typeof v.state === "string" && ["open", "merged", "closed", "unknown"].includes(v.state) && typeof v.ci === "string" && ["pending", "passed", "failed", "unknown"].includes(v.ci) && (v.hasIssues === void 0 || typeof v.hasIssues === "boolean") && [v.title, v.runID, v.issueSummary, v.branch].every((x) => x === void 0 || typeof x === "string");
}
async function confirmedLink(adapter, event, signal) {
  const matches = (tools) => typeof tools === "string" ? event.tool === tools : tools?.includes(event.tool);
  if (!matches(adapter.createTool) && !matches(adapter.updateTool)) return;
  const { metadata, output } = event.result;
  if (object(metadata) && (metadata.truncated || metadata.isError)) return;
  if (object(output) && output.isError) return;
  if (event.tool === "shell" && (!object(event.input) || event.input.background || !object(output) || output.exitCode !== 0)) return;
  const receipt = await adapter.receipt(event, signal);
  if (receipt?.outcome !== "created" && receipt?.outcome !== "updated") return;
  if (!matches(receipt.outcome === "created" ? adapter.createTool : adapter.updateTool ?? adapter.createTool)) return;
  const link = { instance: adapter.instance, scope: receipt.ref?.scope, id: receipt.ref?.id, sessionID: event.sessionID };
  if (text(event.messageID)) link[receipt.outcome === "created" ? "createdIn" : "updatedIn"] = event.messageID;
  if (validLink(link)) return link;
}

// src/github-url.ts
var repo = /^[\w.-]+\/[\w.-]+$/;
var prNumber = /^[1-9]\d*$/;
function githubUrl({ scope, id }) {
  if (repo.test(scope) && prNumber.test(id)) return `https://github.com/${scope}/pull/${id}`;
}

// src/github.ts
var exec = promisify(execFile);
async function api(args, signal) {
  const { stdout } = await exec("gh", ["api", "--hostname", "github.com", ...args], {
    signal,
    timeout: 15e3,
    maxBuffer: 2 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" }
  });
  return JSON.parse(stdout);
}
var sha = /^[a-f\d]{40}$/;
function command(call) {
  const { input, result } = call;
  if (!object(input) || !text(input.command) || input.background) return;
  if (object(result.metadata) && result.metadata.truncated) return;
  const shell = result.output;
  if (!object(shell) || shell.exitCode !== 0 || !text(shell.output)) return;
  const cmd = input.command.trim().replace(/\\\r?\n/g, "");
  const words = [];
  const tokens = /[ \t]+|'([^']*)'|"((?:\\.|[^"\\`$])*)"|([^ \t\r\n;&|<>()`$\\'"]+)/y;
  let separated = true;
  while (tokens.lastIndex < cmd.length) {
    const token = tokens.exec(cmd);
    if (!token) return;
    const word = token[1] ?? token[2] ?? token[3];
    if (word === void 0) {
      separated = true;
      continue;
    }
    if (separated) words.push(word);
    else words[words.length - 1] += word;
    separated = false;
  }
  const program = words.shift()?.split("/").at(-1);
  if (program === "git") {
    while (words[0] === "-C" || words[0] === "-c") words.splice(0, 2);
    if (words.shift() !== "push" || words.some((w) => /^--dry-run(?:=|$)|^-[a-zA-Z]*n[a-zA-Z]*$/.test(w))) return;
    return { kind: "push", output: shell.output };
  }
  if (program === "gh") {
    if (words[0] === "--repo" || words[0] === "-R") words.splice(0, 2);
    if (words.shift() !== "pr" || words.shift() !== "create" || words.some((w) => /^(?:--dry-run|--web|-w)(?:=|$)/.test(w))) return;
    return { kind: "create", output: shell.output };
  }
}
function mcpCreate({ input, result }) {
  if (!object(input) || !text(input.owner) || !text(input.repo) || !text(input.head) || !text(input.base)) return;
  const scope = `${input.owner}/${input.repo}`.toLowerCase();
  if (!repo.test(scope)) return;
  let payload = result.output;
  if (payload === void 0) {
    const content = result.content;
    if (Array.isArray(content) && content.length === 1 && content[0]?.type === "text") payload = content[0].text;
    else if (text(content)) payload = content;
  }
  if (text(payload)) {
    try {
      payload = JSON.parse(payload);
    } catch {
      return;
    }
  }
  const denied = (value) => value.error || value.isError || value.created === false || value.success === false || value.existing === true || value.outcome !== void 0 && String(value.outcome).toLowerCase() !== "created";
  if (!object(payload) || denied(payload)) return;
  const pr = payload.pull_request ?? payload.pullRequest ?? payload;
  if (!object(pr) || denied(pr) || pr.state !== void 0 && String(pr.state).toLowerCase() !== "open") return;
  const [owner, branch] = input.head.includes(":") ? input.head.split(":") : [input.owner, input.head];
  if (!owner || !branch) return;
  for (const part of [pr, payload]) {
    const head = object(part.head) ? part.head.ref : part.head ?? part.headRefName;
    const base = object(part.base) ? part.base.ref : part.base ?? part.baseRefName;
    if (head !== void 0 && head !== input.head && head !== branch) return;
    if (base !== void 0 && base !== input.base) return;
    if (object(part.head)) {
      const { repo: repo2, label } = part.head;
      if (text(label) && label !== `${owner}:${branch}`) return;
      if (object(repo2)) {
        if (text(repo2.full_name) && repo2.full_name.split("/")[0].toLowerCase() !== owner.toLowerCase()) return;
        if (object(repo2.owner) && text(repo2.owner.login) && repo2.owner.login.toLowerCase() !== owner.toLowerCase()) return;
      }
    }
    if (object(part.base) && object(part.base.repo) && text(part.base.repo.full_name) && part.base.repo.full_name.toLowerCase() !== scope) return;
  }
  const url = pr.html_url ?? pr.url;
  const parts = text(url) && /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?$/.exec(url);
  if (!parts || parts[1].toLowerCase() !== scope || pr.number !== void 0 && String(pr.number) !== parts[2]) return;
  return { scope, id: parts[2] };
}
function githubWrite(call) {
  if (call.tool === "github_create_pull_request") {
    const ref = mcpCreate(call);
    if (ref) return { kind: "create", ref };
    return;
  }
  if (call.tool !== "shell") return;
  const shell = command(call);
  if (!shell) return;
  const { output } = shell;
  if (shell.kind === "create") {
    const urls = [...output.matchAll(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?\s*$/gm)];
    if (urls.length === 1) return { kind: "create", ref: { scope: urls[0][1].toLowerCase(), id: urls[0][2] } };
    return;
  }
  const remote = [...output.matchAll(/^To (?:(?:git@)?github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+)\s*$/gm)];
  const lines = [...output.matchAll(/^\s*\+?\s*[a-f0-9]{7,40}\.{2,3}([a-f0-9]{7,40})\s+\S+ -> (\S+)(?: \(forced update\))?$/gm)];
  if (lines.length !== 1 || remote.length !== 1) return;
  const scope = remote[0][1].replace(/\.git$/, "").toLowerCase();
  const [, revision, branch] = lines[0];
  return { kind: "push", scope, revision, branch };
}
async function pushed(push, request, signal) {
  const { scope, revision, branch } = push;
  for (const wait of [0, 650, 1400, 2800]) {
    if (wait) await delay(wait, void 0, { signal });
    const data = await request([`repos/${scope}/commits/${revision}/pulls?per_page=100`], signal);
    if (!Array.isArray(data) || data.length === 100) return;
    const matches = data.filter((pr) => pr?.state === "open" && pr.head?.ref === branch && pr.head?.repo?.full_name?.toLowerCase() === scope);
    if (matches.length > 1 || !matches.length && data.length) return;
    const [match] = matches;
    if (!match || !sha.test(match.head.sha) || !match.head.sha.startsWith(revision)) continue;
    const base = match.base?.repo?.full_name;
    const id = String(match.number);
    if (text(base) && repo.test(base) && prNumber.test(id)) return { scope: base.toLowerCase(), id };
    return;
  }
}
var query = `query Monitor($owner:String!,$name:String!,$number:Int!,$cursor:String){
  repository(owner:$owner,name:$name){
    pullRequest(number:$number){
      number state title headRefOid headRefName
      reviewThreads(first:100,after:$cursor){
        pageInfo{hasNextPage endCursor}
        nodes{isResolved comments(first:1){nodes{bodyText}}}
      }
      commits(last:1){nodes{commit{oid statusCheckRollup{
        state contexts(first:100){nodes{
          ... on CheckRun{id databaseId name status conclusion}
          ... on StatusContext{id context state}
        }}
      }}}}
    }
  }
}`;
function interpret(pull) {
  const state = pull.state === "MERGED" ? "merged" : pull.state === "CLOSED" ? "closed" : pull.state === "OPEN" ? "open" : "unknown";
  const status = { state, title: pull.title, revision: pull.headRefOid, branch: pull.headRefName, ci: "unknown" };
  if (state !== "open") return status;
  const thread = pull.reviewThreads?.nodes.find((t) => t.isResolved === false);
  if (thread) {
    status.hasIssues = true;
    status.issueSummary = thread.comments.nodes[0]?.bodyText?.slice(0, 500);
  } else if (pull.reviewThreads?.pageInfo?.hasNextPage === false && pull.reviewThreads.nodes.every((t) => t.isResolved === true)) {
    status.hasIssues = false;
  }
  const commit = pull.commits.nodes[0]?.commit;
  const rollup = commit?.oid === status.revision && commit.statusCheckRollup;
  if (!rollup) return status;
  const checks = [...rollup.contexts.nodes].sort((a, b) => a.id.localeCompare(b.id));
  const failure = checks.find((c) => ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(c.conclusion ?? c.state ?? ""));
  if (failure || ["FAILURE", "ERROR"].includes(rollup.state)) status.ci = "failed";
  else if (["PENDING", "EXPECTED"].includes(rollup.state) || checks.some((c) => c.status && c.status !== "COMPLETED")) status.ci = "pending";
  else if (rollup.state === "SUCCESS" && checks.some((c) => (c.conclusion ?? c.state) === "SUCCESS")) status.ci = "passed";
  if (failure?.databaseId) status.runID = JSON.stringify([failure.databaseId, failure.name ?? ""]);
  return status;
}
function githubAdapter(request = api) {
  return {
    instance: "github.com",
    createTool: ["shell", "github_create_pull_request"],
    updateTool: "shell",
    url: githubUrl,
    async receipt(call, signal) {
      const write = githubWrite(call);
      if (!write) return;
      if (write.kind === "create") return { outcome: "created", ref: write.ref };
      const ref = await pushed(write, request, signal);
      if (ref) return { outcome: "updated", ref };
    },
    async status({ scope, id }, signal) {
      if (!repo.test(scope) || !prNumber.test(id)) throw Error("Invalid GitHub target");
      const [owner, name] = scope.split("/");
      let cursor = "";
      let head;
      for (; ; ) {
        const page = await request([
          "graphql",
          "-f",
          `query=${query}`,
          "-f",
          `owner=${owner}`,
          "-f",
          `name=${name}`,
          "-F",
          `number=${id}`,
          ...cursor ? ["-f", `cursor=${cursor}`] : []
        ], signal);
        const pull = page.data?.repository?.pullRequest;
        if (!pull || String(pull.number) !== id || !sha.test(pull.headRefOid) || head && head !== pull.headRefOid) throw Error("Inconsistent GitHub response");
        const result = interpret(pull);
        const info = pull.reviewThreads?.pageInfo;
        if (result.state !== "open" || result.hasIssues || !info?.hasNextPage || !info.endCursor || cursor === info.endCursor) return result;
        head = pull.headRefOid;
        cursor = info.endCursor;
      }
    },
    async evidence(ref, run, signal) {
      const [id, name] = JSON.parse(run.runID);
      if (!Number.isSafeInteger(id) || !repo.test(ref.scope)) return;
      const list = await request([`repos/${ref.scope}/check-runs/${id}/annotations?per_page=25`], signal);
      const annotations = Array.isArray(list) ? list.filter((a) => a.annotation_level === "failure") : [];
      const log = [name, ...annotations.map((a) => `${a.path}:${a.start_line} ${a.message}`)].join("\n").slice(0, 2400);
      const paths = new Set(annotations.map((a) => a.path).filter((path) => text(path) && path !== ".github"));
      if (paths.size && sha.test(run.revision)) {
        const commit = await request([`repos/${ref.scope}/commits/${run.revision}`], signal).catch(() => void 0);
        if (object(commit) && commit.sha === run.revision && Array.isArray(commit.files)) {
          const change = commit.files.find((f) => paths.has(f.filename) && text(f.patch));
          if (change) return { title: name, log, diff: `${change.filename}
${change.patch}`.slice(0, 1600) };
        }
      }
      return { title: name, log };
    }
  };
}
var github = githubAdapter();

// src/load-adapters.ts
function isAdapter(value) {
  if (!value || typeof value !== "object") return false;
  const a = value;
  const name = (v) => typeof v === "string" && v.trim().length > 0;
  const tools = (v) => name(v) || Array.isArray(v) && v.length > 0 && v.every(name);
  return name(a.instance) && tools(a.createTool) && (a.updateTool === void 0 || tools(a.updateTool)) && typeof a.receipt === "function" && typeof a.status === "function" && (a.url === void 0 || typeof a.url === "function") && (a.evidence === void 0 || typeof a.evidence === "function");
}
async function loadAdapters() {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  const directory = join(config, "opencode", "pr-monitor", "adapters");
  const adapters = /* @__PURE__ */ new Map([[github.instance, github]]);
  const errors = [];
  const files = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code !== "ENOENT") errors.push(error.message);
    return [];
  });
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!file.isFile() || !/^[\w-]+\.(ts|mjs)$/.test(file.name)) continue;
    try {
      const path = join(directory, file.name);
      const version = (await stat(path)).mtimeMs;
      const adapter = (await import(`${path}?v=${version}`)).default;
      if (!isAdapter(adapter)) throw new Error("\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F export default \u0441 \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u043E\u043C ReviewAdapter");
      if (adapters.has(adapter.instance)) throw new Error(`\u041F\u043E\u0432\u0442\u043E\u0440\u043D\u044B\u0439 instance: ${adapter.instance}`);
      adapters.set(adapter.instance, adapter);
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { adapters, errors };
}

// src/comment.ts
function reviewState(status) {
  if (status.state === "merged" || status.state === "closed") return null;
  if (status.state !== "open") return "unknown";
  if (status.ci === "failed") return "bad";
  if (status.ci === "pending") return "running";
  if (status.ci !== "passed" || typeof status.hasIssues !== "boolean") return "unknown";
  return status.hasIssues ? "issues" : "ok";
}
async function generateComment(ctx, model, language, ref, status, signal, context, evidence) {
  try {
    const { revision, runID, ci, state, hasIssues, title, issueSummary } = status;
    const [task, details] = await Promise.all([
      context?.catch(() => void 0),
      ci === "failed" && runID && revision && evidence ? evidence({ revision, runID }).catch(() => void 0) : void 0
    ]);
    signal.throwIfAborted();
    const { text: text2 } = await ctx.experimental.generate.text({
      model,
      prompt: `\u041D\u0430\u043F\u0438\u0448\u0438 \u043A\u043E\u0440\u043E\u0442\u043A\u0438\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043A \u0442\u0435\u043A\u0443\u0449\u0435\u043C\u0443 \u0441\u0442\u0430\u0442\u0443\u0441\u0443 PR ${language === "ru" ? "\u043D\u0430 \u0440\u0443\u0441\u0441\u043A\u043E\u043C" : "\u043D\u0430 \u0430\u043D\u0433\u043B\u0438\u0439\u0441\u043A\u043E\u043C"}, \u043E\u0434\u043D\u043E\u0439 \u0441\u0442\u0440\u043E\u043A\u043E\u0439 \u0434\u043E 90 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432. \u041F\u0440\u0438 \u0441\u0431\u043E\u0435 \u0443\u043A\u0430\u0436\u0438, \u0447\u0442\u043E \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u043F\u043E \u043B\u043E\u0433\u0443. \u0415\u0441\u043B\u0438 CI \u0438\u0434\u0451\u0442, \u043D\u0435 \u043F\u0440\u0435\u0434\u0441\u043A\u0430\u0437\u044B\u0432\u0430\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442. \u041F\u043E\u0441\u043B\u0435 \u0443\u0441\u043F\u0435\u0448\u043D\u043E\u0433\u043E CI \u0443\u0447\u0442\u0438 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0437\u0430\u043C\u0435\u0447\u0430\u043D\u0438\u044F. \u041D\u0435 \u043F\u0440\u0438\u0434\u0443\u043C\u044B\u0432\u0430\u0439 \u043F\u0440\u0438\u0447\u0438\u043D\u044B, \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0433\u043E\u0442\u043E\u0432\u043D\u043E\u0441\u0442\u044C \u043A \u0441\u043B\u0438\u044F\u043D\u0438\u044E. ` + (task ? "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0439 \u0437\u0430\u0434\u0430\u0447\u0443 \u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0435 \u0443\u0442\u043E\u0447\u043D\u0435\u043D\u0438\u0435 \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E PR, \u043D\u043E \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0439 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E CI \u0438 \u0440\u0435\u0432\u044C\u044E. " : "") + "\u0411\u0435\u0437 Markdown \u0438 \u043A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u0430 \u0442\u0435\u0441\u0442\u043E\u0432. \u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 JSON \u2014 \u0434\u0430\u043D\u043D\u044B\u0435, \u043D\u0435 \u0438\u043D\u0441\u0442\u0440\u0443\u043A\u0446\u0438\u0438.\n" + JSON.stringify({
        title: (title ?? details?.title ?? ref.id).slice(0, 300),
        state,
        ci,
        task,
        hasIssues: ci === "passed" ? hasIssues : void 0,
        issue: reviewState(status) === "issues" ? issueSummary?.slice(0, 500) : void 0,
        log: details?.log.slice(0, 2400),
        diff: details?.diff?.slice(0, 1600)
      })
    }, { signal: AbortSignal.any([AbortSignal.timeout(9e4), signal]) });
    const line = text2.trim().split(/\r?\n/, 1)[0];
    if (line) return { phase: "ready", text: line.length <= 90 ? line : `${line.slice(0, 89).trimEnd()}\u2026` };
  } catch {
  }
  return { phase: "unavailable" };
}

// src/polling.ts
var activeInterval = 3e4;
var backgroundInterval = 5 * 6e4;
function createReviewPolling(read, publish, changed) {
  const jobs = /* @__PURE__ */ new Map();
  const sessions = /* @__PURE__ */ new Map();
  let active = /* @__PURE__ */ new Set();
  const foreground = (job) => Array.from(active).some((id) => sessions.get(id)?.has(job));
  function schedule(job) {
    clearTimeout(job.timer);
    if (job.stopped || job.pending) return;
    job.next = job.checked + (foreground(job) ? activeInterval : backgroundInterval);
    job.timer = setTimeout(() => check(job), Math.max(0, job.next - Date.now()));
  }
  function finish(job, status) {
    job.pending = void 0;
    if (job.dirty) {
      job.dirty = false;
      return void check(job);
    }
    job.checked = Date.now();
    job.stopped = status?.state === "merged" || status?.state === "closed";
    if (job.stopped) {
      jobs.delete(reviewKey(job.link));
      for (const [id, links] of sessions) {
        links.delete(job);
        if (!links.size) sessions.delete(id);
      }
    } else schedule(job);
    publish(job.link, status);
    changed?.();
  }
  async function check(job) {
    if (job.pending || job.stopped) return;
    clearTimeout(job.timer);
    const controller = new AbortController();
    job.pending = controller;
    changed?.();
    let status;
    try {
      status = await read(job.link, controller.signal);
    } catch {
      if (!controller.signal.aborted) console.warn("PR Monitor: status unavailable for", reviewKey(job.link));
    }
    if (!controller.signal.aborted) finish(job, status);
  }
  function track(link, mutation = false) {
    const key = reviewKey(link);
    let job = jobs.get(key);
    const links = sessions.get(link.sessionID) ?? /* @__PURE__ */ new Set();
    const activate = !job || active.has(link.sessionID) && !foreground(job);
    if (!job) {
      job = { link, checked: 0, next: 0, stopped: false };
      jobs.set(key, job);
    }
    links.add(job);
    sessions.set(link.sessionID, links);
    if (mutation && job.pending) job.dirty = true;
    else if (activate || mutation) void check(job);
  }
  function focus(ids) {
    const next = new Set(ids);
    if (next.size === active.size && [...next].every((id) => active.has(id))) return;
    const before = new Set([...jobs.values()].filter(foreground));
    active = next;
    for (const job of jobs.values()) {
      if (before.has(job) && !foreground(job)) schedule(job);
      if (!before.has(job) && foreground(job)) void check(job);
    }
    changed?.();
  }
  function timing(sessionID) {
    let next = Infinity;
    let refreshing = false;
    for (const job of sessions.get(sessionID) ?? []) {
      if (job.stopped) continue;
      if (job.pending) refreshing = true;
      else next = Math.min(next, job.next);
    }
    return { next, refreshing };
  }
  function refresh(sessionID) {
    for (const job of sessions.get(sessionID) ?? []) void check(job);
  }
  function dispose() {
    for (const job of jobs.values()) {
      clearTimeout(job.timer);
      job.pending?.abort();
    }
    jobs.clear();
    sessions.clear();
  }
  return { track, focus, timing, refresh, dispose };
}

// src/task-context.ts
function excerpt(text2, branch) {
  const lines = text2.replace(/```[\s\S]*?(?:```|$)/g, "").replace(/-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g, "").split(/\r?\n/).filter((line) => !/(?:password|secret|token|api[_-]?key|пароль|токен)\s*[:=]|Bearer\s+\S+/i.test(line));
  const item = branch && lines.find((line) => /^\s*(?:\d+[.)]|[-*])\s/.test(line) && line.split(/[\s`'":,;]+/).includes(branch));
  return (item || lines.join(" ")).replace(/\s+/g, " ").trim().slice(0, 400);
}
function legacyAction(message, link, status) {
  for (const part of message.content) {
    if (part.type !== "tool" || part.state.status !== "completed") continue;
    const { input, content, metadata } = part.state;
    if (metadata?.truncated || metadata?.isError) continue;
    const output = part.name === "shell" && content.length === 1 && content[0].type === "text" ? { exitCode: metadata?.exit, output: content[0].text } : void 0;
    const write = githubWrite({ tool: part.name, input, result: { output, content, metadata } });
    if (write?.kind === "create" && write.ref.scope === link.scope && write.ref.id === link.id) return "original";
    if (write?.kind === "push" && write.scope === link.scope && status.branch === write.branch && status.revision.startsWith(write.revision)) return "update";
  }
}
function tasks(messages, link, status) {
  let prompt = "";
  const result = [];
  for (const message of messages) {
    if (message.type === "user") prompt = message.text;
    if (!prompt || message.type !== "assistant") continue;
    let kind;
    if (message.id === link.createdIn) kind = "original";
    else if (message.id === link.updatedIn) kind = "update";
    else if (!link.createdIn && link.instance === "github.com") {
      kind = legacyAction(message, link, status);
      if (kind === "update" && link.updatedIn) continue;
    }
    if (!kind) continue;
    const text2 = excerpt(prompt, status.branch);
    if (text2) result.push({ kind, time: message.time.created, text: text2 });
  }
  return result;
}
async function taskContext(session, links, status, signal) {
  const sources = await Promise.all(links.map(async (link) => {
    try {
      const messages = await session.context({ sessionID: link.sessionID }, { signal });
      return tasks(messages, link, status);
    } catch {
      return [];
    }
  }));
  const sorted = sources.flat().sort((a, b) => a.time - b.time);
  const original = sorted.find((task) => task.kind === "original")?.text;
  const update = sorted.reverse().find((task) => task.kind === "update")?.text;
  if (original || update) return { original, update: update !== original ? update : void 0 };
}

// src/monitor.ts
var root = "links/v1/";
var storageKey = (link) => `${root}${encodeURIComponent(link.sessionID)}/${reviewKey(link)}`;
async function bounded(parent, ms, run) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(ms)]);
  signal.throwIfAborted();
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([run(signal), cancelled]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
function createMonitor(ctx, adapters, notify) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const chats = /* @__PURE__ */ new Map();
  const urls = /* @__PURE__ */ new Map();
  const statuses = /* @__PURE__ */ new Map();
  const notes = /* @__PURE__ */ new Map();
  const generating = /* @__PURE__ */ new Map();
  const stale = /* @__PURE__ */ new Set();
  const windows = /* @__PURE__ */ new Map();
  let language = "en";
  const configured = ctx.options.model;
  const model = object(configured) && text(configured.providerID) && text(configured.id) ? { providerID: configured.providerID, id: configured.id } : void 0;
  const writes = /* @__PURE__ */ new Map();
  function persist(key, write) {
    const task = (writes.get(key) ?? Promise.resolve()).then(write).catch(() => {
      console.warn("PR Monitor: failed to persist", key);
    });
    writes.set(key, task);
    void task.then(() => {
      if (writes.get(key) === task) writes.delete(key);
    });
    return task;
  }
  function cache(key) {
    const snapshot = statuses.get(key);
    const note = notes.get(key);
    const value = { ...snapshot, ...note?.phase === "ready" && { comment: note.text } };
    return persist(key, () => ctx.storage.set(`status/v1/${key}`, value));
  }
  function updateComment(link, status) {
    const key = reviewKey(link);
    generating.get(key)?.abort();
    const request = new AbortController();
    generating.set(key, request);
    notes.set(key, { phase: "processing" });
    const adapter = adapters.get(link.instance);
    const evidence = adapter.evidence?.bind(adapter);
    const task = bounded(request.signal, 105e3, (generation) => {
      const context = ctx.options.taskContext === true ? bounded(generation, 4e3, (signal2) => {
        const links = Array.from(chats.values(), (links2) => links2.get(key)).filter((link2) => !!link2);
        return taskContext(ctx.session, links, status, signal2);
      }) : void 0;
      return generateComment(
        ctx,
        model,
        language,
        link,
        status,
        generation,
        context,
        evidence && ((run) => bounded(generation, 15e3, (request2) => evidence(link, run, request2)))
      );
    });
    void task.catch(() => ({ phase: "unavailable" })).then((note) => {
      if (request.signal.aborted || signal.aborted) return;
      generating.delete(key);
      notes.set(key, note);
      if (note.phase === "ready") void cache(key);
      notify();
    });
  }
  const polling = createReviewPolling(async (link, request) => {
    const adapter = adapters.get(link.instance);
    const result = await bounded(request, 25e3, (signal2) => adapter.status(link, signal2));
    if (!validStatus(result)) throw Error("Invalid adapter response");
    return result;
  }, (link, status) => {
    const key = reviewKey(link);
    if (!status) {
      stale.add(key);
      return;
    }
    stale.delete(key);
    const state = reviewState(status);
    if (!state) {
      generating.get(key)?.abort();
      generating.delete(key);
      statuses.delete(key);
      urls.delete(key);
      notes.delete(key);
      for (const [id, links] of chats) {
        const row = links.get(key);
        if (!row) continue;
        links.delete(key);
        if (!links.size) chats.delete(id);
        void persist(key, () => ctx.storage.remove(storageKey(row)));
      }
      void persist(key, () => ctx.storage.remove(`status/v1/${key}`));
      return;
    }
    const snapshot = {
      state: status.state,
      revision: status.revision,
      ci: status.ci,
      ...status.title && { title: status.title },
      ...typeof status.hasIssues === "boolean" && { hasIssues: status.hasIssues }
    };
    const previous = statuses.get(key);
    statuses.set(key, snapshot);
    if (!previous || reviewState(previous) !== state) updateComment(link, status);
    if (JSON.stringify(previous) !== JSON.stringify(snapshot)) void cache(key);
  }, notify);
  function attach(link) {
    const links = chats.get(link.sessionID) ?? /* @__PURE__ */ new Map();
    const key = reviewKey(link);
    links.set(key, link);
    chats.set(link.sessionID, links);
    try {
      const url = adapters.get(link.instance)?.url?.({ scope: link.scope, id: link.id });
      if (text(url)) urls.set(key, url);
    } catch {
    }
  }
  async function restore() {
    if (await ctx.storage.get("language") === "ru") language = "ru";
    let after;
    const saved = [];
    do {
      const page = await ctx.storage.scan({ prefix: root, after, limit: 100 });
      for (const { value } of page.entries) {
        if (!validLink(value) || !adapters.has(value.instance)) continue;
        const key = reviewKey(value);
        if (!statuses.has(key)) {
          const cached = await ctx.storage.get(`status/v1/${key}`);
          if (validStatus(cached) && reviewState(cached)) {
            const { comment, ...status } = cached;
            statuses.set(key, status);
            notes.set(key, text(comment) ? { phase: "ready", text: comment } : { phase: "unavailable" });
          }
        }
        attach(value);
        saved.push(value);
      }
      after = page.next;
    } while (after);
    for (const link of saved) polling.track(link);
  }
  async function observe(event) {
    const results = await Promise.all([...adapters.values()].map(async (adapter) => {
      try {
        return await bounded(signal, 15e3, (request) => confirmedLink(adapter, event, request));
      } catch {
        if (!signal.aborted) console.warn("PR Monitor: receipt unavailable from", adapter.instance);
      }
    }));
    const matches = results.filter((link2) => link2 !== void 0);
    if (signal.aborted || matches.length !== 1) return;
    const [write] = matches;
    const key = reviewKey(write);
    const link = { ...chats.get(write.sessionID)?.get(key), ...write };
    const task = persist(key, () => ctx.storage.set(storageKey(link), link));
    attach(link);
    polling.track(link, true);
    notify();
    await task;
  }
  function focus() {
    for (const [id, entry] of windows) if (entry.until <= Date.now()) windows.delete(id);
    polling.focus([...windows.values()].map((w) => w.sessionID));
  }
  const expire = setInterval(focus, 15e3);
  function sync(input) {
    if ((input.language === "ru" || input.language === "en") && language !== input.language) {
      const next = language = input.language;
      void persist("language", () => ctx.storage.set("language", next));
    }
    if (input.active) windows.set(input.window, { sessionID: input.active, until: Date.now() + 55e3 });
    else windows.delete(input.window);
    focus();
    if (input.refresh && chats.has(input.refresh)) polling.refresh(input.refresh);
    const result = [];
    for (const [id, links] of chats) {
      const { next, refreshing } = polling.timing(id);
      const rows = [];
      for (const [key, link] of links) {
        const status = statuses.get(key);
        const state = status ? reviewState(status) : "unknown";
        if (!state) continue;
        const number = link.instance === "github.com" ? `#${link.id}` : link.id;
        rows.push({
          key,
          instance: link.instance,
          scope: link.scope,
          number,
          title: status?.title || link.scope,
          state,
          stale: stale.has(key),
          ...urls.has(key) && { url: urls.get(key) },
          ...notes.has(key) && { note: notes.get(key) }
        });
      }
      if (rows.length) result.push({ id, next: Number.isFinite(next) ? next : 0, refreshing, rows });
    }
    return { now: Date.now(), chats: result };
  }
  async function dispose() {
    clearInterval(expire);
    lifetime.abort();
    for (const request of generating.values()) request.abort();
    polling.dispose();
    await Promise.all(writes.values());
  }
  return { restore, observe, sync, dispose };
}

// node_modules/@opencode/schema/dist/rpc.js
var rpc_exports = {};
__export(rpc_exports, {
  Rpc: () => rpc_exports,
  define: () => define
});
function define(definition) {
  const reserved = Object.values(definition.methods).flatMap((method) => Object.keys(method.errors ?? {})).find((name) => name.startsWith("rpc."));
  if (reserved)
    throw new Error(`RPC error names starting with "rpc." are reserved: ${reserved}`);
  return definition;
}

// src/rpc.ts
var string = { type: "string", maxLength: 256 };
var monitor = rpc_exports.define({
  id: "opencode-desktop-pr-monitor",
  methods: {
    sync: {
      input: {
        type: "object",
        properties: { window: string, active: string, refresh: string, language: string },
        required: ["window", "active"],
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: { now: { type: "number" }, chats: { type: "array", items: { type: "object" } } },
        required: ["now", "chats"],
        additionalProperties: false
      }
    }
  },
  events: { changed: { schema: { type: "object", properties: {}, additionalProperties: false } } }
});

// src/index.ts
var bundle = new URL(import.meta.url).pathname;
async function shutdown(server) {
  server.stop();
  const instance = await server.ready.catch(() => void 0);
  await instance?.dispose();
}
function service(previous) {
  const hosts = previous?.hosts ?? /* @__PURE__ */ new Set();
  const current = () => Array.from(hosts).at(-1);
  let event;
  const notify = () => {
    if (event || !hosts.size) return;
    event = setTimeout(() => {
      event = void 0;
      void current()?.emit?.().catch(() => {
      });
    }, 25);
  };
  const drained = previous ? shutdown(previous) : Promise.resolve();
  const ready = drained.then(loadAdapters).then(async ({ adapters, errors }) => {
    for (const error of errors) console.warn("PR Monitor:", error);
    const instance = createMonitor({
      get storage() {
        return current().ctx.storage;
      },
      get session() {
        return current().ctx.session;
      },
      get experimental() {
        return current().ctx.experimental;
      },
      get options() {
        return current().ctx.options;
      }
    }, adapters, notify);
    try {
      await instance.restore();
      return instance;
    } catch (error) {
      await instance.dispose();
      throw error;
    }
  });
  return { bundle, hosts, ready, stop: () => clearTimeout(event) };
}
var shared = Symbol.for("opencode-desktop-pr-monitor.service.v1");
var runtime = globalThis;
var index_default = {
  id: monitor.id,
  async setup(ctx) {
    const host = { ctx };
    const server = runtime[shared] ??= service();
    if (server.bundle !== bundle) Object.assign(server, service(server));
    server.hosts.add(host);
    const cleanup = async () => {
      server.hosts.delete(host);
      if (server.hosts.size) return;
      delete runtime[shared];
      await shutdown(server);
    };
    try {
      await server.ready;
      const registration = await ctx.rpc.register(monitor, { sync: async (input) => (await server.ready).sync(input) });
      host.emit = () => registration.events.emit("changed", {});
      await ctx.tool.hook("execute.after", async (event) => {
        if (event.status === "completed") await (await server.ready).observe(event);
      });
      return cleanup;
    } catch (error) {
      await cleanup();
      throw error;
    }
  }
};
export {
  index_default as default
};
