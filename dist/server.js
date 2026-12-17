var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/load-adapters.ts
import { readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// src/github.ts
import { execFile } from "node:child_process";
import { promisify } from "node:util";

// src/adapter.ts
var reviewKey = (r) => [r.instance, r.scope, r.id].map(encodeURIComponent).join("/");
var object = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var text = (v) => typeof v === "string" && v.trim().length > 0;
function validLink(v) {
  return object(v) && text(v.instance) && text(v.sessionID) && text(v.scope) && text(v.id) && (v.createdIn === void 0 || text(v.createdIn));
}
function validStatus(v) {
  return object(v) && typeof v.revision === "string" && typeof v.state === "string" && ["open", "merged", "closed", "unknown"].includes(v.state) && typeof v.ci === "string" && ["pending", "manual", "passed", "failed", "unknown"].includes(v.ci) && (v.hasIssues === void 0 || typeof v.hasIssues === "boolean") && (v.hasConflicts === void 0 || typeof v.hasConflicts === "boolean") && (v.draft === void 0 || typeof v.draft === "boolean") && (v.approved === void 0 || typeof v.approved === "boolean") && [v.title, v.runID, v.issueSummary, v.branch].every((x) => x === void 0 || typeof x === "string");
}
async function confirmedLink(adapter, event, signal) {
  const tools = adapter.createTool;
  if (typeof tools === "string" ? event.tool !== tools : !tools.includes(event.tool)) return;
  const { metadata, output } = event.result;
  if (object(metadata) && (metadata.truncated || metadata.isError)) return;
  if (object(output) && output.isError) return;
  if (event.tool === "shell" && (!object(event.input) || event.input.background || !object(output) || output.exitCode !== 0)) return;
  const receipt = await adapter.receipt(event, signal);
  if (receipt?.outcome !== "created") return;
  const link = { instance: adapter.instance, scope: receipt.ref?.scope, id: receipt.ref?.id, sessionID: event.sessionID };
  if (text(event.messageID)) link.createdIn = event.messageID;
  if (validLink(link)) return link;
}

// src/github-url.ts
var repo = /^[\w.-]+\/[\w.-]+$/;
var prNumber = /^[1-9]\d*$/;
function githubUrl({ scope, id }) {
  if (repo.test(scope) && prNumber.test(id)) return `https://github.com/${scope}/pull/${id}`;
}

// src/github-creation.ts
function cliCreate(call) {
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
  if (words.shift()?.split("/").at(-1) !== "gh") return;
  if (words[0] === "--repo" || words[0] === "-R") words.splice(0, 2);
  if (words.shift() !== "pr" || words.shift() !== "create" || words.some((w) => /^(?:--dry-run|--web|-w)(?:=|$)/.test(w))) return;
  const urls = [...shell.output.matchAll(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?\s*$/gm)];
  if (urls.length === 1) return { scope: urls[0][1].toLowerCase(), id: urls[0][2] };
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
function githubCreation(call) {
  if (call.tool === "github_create_pull_request") return mcpCreate(call);
  if (call.tool === "shell") return cliCreate(call);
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
var query = `query Monitor($owner:String!,$name:String!,$number:Int!,$cursor:String,$reviewCursor:String){
  repository(owner:$owner,name:$name){
    pullRequest(number:$number){
      number state title headRefOid headRefName mergeable isDraft
      latestOpinionatedReviews(first:100,after:$reviewCursor){
        pageInfo{hasNextPage endCursor}
        nodes{state}
      }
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
  if (typeof pull.isDraft === "boolean") status.draft = pull.isDraft;
  if (pull.mergeable === "CONFLICTING") status.hasConflicts = true;
  else if (pull.mergeable === "MERGEABLE") status.hasConflicts = false;
  const reviews = pull.latestOpinionatedReviews;
  if (reviews?.nodes.some((r) => r.state === "APPROVED")) status.approved = true;
  else if (reviews?.pageInfo.hasNextPage === false) status.approved = false;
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
    url: githubUrl,
    receipt(call) {
      const ref = githubCreation(call);
      if (ref) return { outcome: "created", ref };
    },
    async status({ scope, id }, signal) {
      if (!repo.test(scope) || !prNumber.test(id)) throw Error("Invalid GitHub target");
      const [owner, name] = scope.split("/");
      let cursor = "";
      let reviewCursor = "";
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
          ...cursor ? ["-f", `cursor=${cursor}`] : [],
          ...reviewCursor ? ["-f", `reviewCursor=${reviewCursor}`] : []
        ], signal);
        const pull = page.data?.repository?.pullRequest;
        if (!pull || String(pull.number) !== id || !sha.test(pull.headRefOid) || head && head !== pull.headRefOid) throw Error("Inconsistent GitHub response");
        const result = interpret(pull);
        if (result.state !== "open" || result.hasConflicts || result.ci !== "passed" || result.hasIssues) return result;
        head = pull.headRefOid;
        const info = pull.reviewThreads?.pageInfo;
        if (info?.hasNextPage) {
          if (!info.endCursor || cursor === info.endCursor) return result;
          cursor = info.endCursor;
          continue;
        }
        if (result.draft || result.approved !== void 0) return result;
        const next = pull.latestOpinionatedReviews?.pageInfo.endCursor;
        if (!next || next === reviewCursor) throw Error("Incomplete GitHub reviews");
        reviewCursor = next;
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
  return name(a.instance) && tools(a.createTool) && typeof a.receipt === "function" && typeof a.status === "function" && (a.url === void 0 || typeof a.url === "function") && (a.evidence === void 0 || typeof a.evidence === "function");
}
async function loadAdapters(adapterPath) {
  const config = resolve(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode");
  const directory = join(config, "pr-monitor", "adapters");
  const adapters = /* @__PURE__ */ new Map([[github.instance, github]]);
  const errors = [];
  const paths = /* @__PURE__ */ new Set();
  if (adapterPath !== void 0) {
    if (typeof adapterPath !== "string" || !/\.(js|mjs|ts)$/.test(adapterPath)) {
      errors.push("adapterPath: \u043E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F \u043F\u0443\u0442\u044C \u043A \u0444\u0430\u0439\u043B\u0443 .js, .mjs \u0438\u043B\u0438 .ts");
    } else {
      paths.add(adapterPath.startsWith("~/") ? join(homedir(), adapterPath.slice(2)) : resolve(config, adapterPath));
    }
  }
  const files = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code !== "ENOENT") errors.push(error.message);
    return [];
  });
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (file.isFile() && /^[\w-]+\.(js|mjs|ts)$/.test(file.name)) paths.add(join(directory, file.name));
  }
  const versions = /* @__PURE__ */ new Map();
  for (const file of paths) {
    try {
      const path = await realpath(file);
      if (versions.has(path)) continue;
      const info = await stat(path);
      if (!info.isFile()) throw new Error("\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F \u0444\u0430\u0439\u043B \u0430\u0434\u0430\u043F\u0442\u0435\u0440\u0430");
      const source = process.versions.bun ? path : pathToFileURL(path).href;
      const adapter = (await import(`${source}?v=${info.mtimeMs}`)).default;
      if (!isAdapter(adapter)) throw new Error("\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F export default \u0441 \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u043E\u043C ReviewAdapter");
      if (adapters.has(adapter.instance)) throw new Error(`\u041F\u043E\u0432\u0442\u043E\u0440\u043D\u044B\u0439 instance: ${adapter.instance}`);
      versions.set(path, info.mtimeMs);
      adapters.set(adapter.instance, adapter);
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { adapters, errors, version: JSON.stringify([...versions]) };
}

// src/comment.ts
function reviewState(status) {
  if (status.state === "merged" || status.state === "closed") return null;
  if (status.state !== "open") return "unknown";
  if (status.hasConflicts) return "conflict";
  if (status.ci === "failed") return "bad";
  if (status.ci === "manual") return "manual";
  if (status.ci === "passed" && status.hasIssues) return "issues";
  if (status.draft) return "draft";
  if (status.ci === "pending") return "running";
  if (status.ci !== "passed" || typeof status.hasIssues !== "boolean") return "unknown";
  return status.approved === false ? "review" : "ok";
}
async function generateComment(ctx, model, language, ref, status, signal, context, evidence) {
  try {
    const { revision, runID, ci, state, hasIssues, title, issueSummary } = status;
    const visible = reviewState(status);
    const facts = visible === "conflict" ? { hasConflicts: true } : visible === "draft" ? { draft: true } : {
      ci,
      hasIssues: ci === "passed" ? hasIssues : void 0,
      approved: ci === "passed" && hasIssues === false ? status.approved : void 0,
      issue: visible === "issues" ? issueSummary?.slice(0, 500) : void 0
    };
    const [task, details] = await Promise.all([
      context?.catch(() => void 0),
      visible === "bad" && runID && revision && evidence ? evidence({ revision, runID }).catch(() => void 0) : void 0
    ]);
    signal.throwIfAborted();
    const { text: text2 } = await ctx.experimental.generate.text({
      model,
      prompt: `\u041D\u0430\u043F\u0438\u0448\u0438 \u043A\u043E\u0440\u043E\u0442\u043A\u0438\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043A \u0442\u0435\u043A\u0443\u0449\u0435\u043C\u0443 \u0441\u0442\u0430\u0442\u0443\u0441\u0443 PR ${language === "ru" ? "\u043D\u0430 \u0440\u0443\u0441\u0441\u043A\u043E\u043C" : "\u043D\u0430 \u0430\u043D\u0433\u043B\u0438\u0439\u0441\u043A\u043E\u043C"}, \u043E\u0434\u043D\u043E\u0439 \u0441\u0442\u0440\u043E\u043A\u043E\u0439 \u0434\u043E 90 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432. ` + (visible === "conflict" ? "\u0421\u043A\u0430\u0436\u0438, \u0447\u0442\u043E \u043D\u0443\u0436\u043D\u043E \u0440\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C \u043A\u043E\u043D\u0444\u043B\u0438\u043A\u0442 \u0441 \u0446\u0435\u043B\u0435\u0432\u043E\u0439 \u0432\u0435\u0442\u043A\u043E\u0439. \u041D\u0435 \u043F\u0440\u0438\u0434\u0443\u043C\u044B\u0432\u0430\u0439 \u0438\u043C\u0435\u043D\u0430 \u0444\u0430\u0439\u043B\u043E\u0432. " : visible === "manual" ? "\u0421\u043A\u0430\u0436\u0438, \u0447\u0442\u043E CI \u0436\u0434\u0451\u0442 \u0440\u0443\u0447\u043D\u043E\u0433\u043E \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F. \u041D\u0435 \u043F\u0440\u0438\u0434\u0443\u043C\u044B\u0432\u0430\u0439 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0437\u0430\u0434\u0430\u0447\u0438 \u0438\u043B\u0438 \u043F\u0440\u0438\u0447\u0438\u043D\u0443 \u0431\u043B\u043E\u043A\u0438\u0440\u043E\u0432\u043A\u0438. " : visible === "draft" ? "\u0421\u043A\u0430\u0436\u0438, \u0447\u0442\u043E PR \u043F\u043E\u043A\u0430 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A. \u041D\u0435 \u043F\u0440\u043E\u0441\u0438 \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u044F \u0438 \u043D\u0435 \u0434\u0435\u043B\u0430\u0439 \u0432\u044B\u0432\u043E\u0434\u043E\u0432 \u043E CI. " : "\u041F\u0440\u0438 \u0441\u0431\u043E\u0435 \u0443\u043A\u0430\u0436\u0438, \u0447\u0442\u043E \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u043F\u043E \u043B\u043E\u0433\u0443. \u0415\u0441\u043B\u0438 CI \u0438\u0434\u0451\u0442, \u043D\u0435 \u043F\u0440\u0435\u0434\u0441\u043A\u0430\u0437\u044B\u0432\u0430\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442. \u041F\u043E\u0441\u043B\u0435 \u0443\u0441\u043F\u0435\u0448\u043D\u043E\u0433\u043E CI \u0443\u0447\u0442\u0438 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0437\u0430\u043C\u0435\u0447\u0430\u043D\u0438\u044F. \u0415\u0441\u043B\u0438 \u0437\u0430\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442 \u0438 approved=false, \u0441\u043A\u0430\u0436\u0438, \u0447\u0442\u043E PR \u0436\u0434\u0451\u0442 \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u044F. ") + "\u041D\u0435 \u043F\u0440\u0438\u0434\u0443\u043C\u044B\u0432\u0430\u0439 \u043F\u0440\u0438\u0447\u0438\u043D\u044B, \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0433\u043E\u0442\u043E\u0432\u043D\u043E\u0441\u0442\u044C \u043A \u0441\u043B\u0438\u044F\u043D\u0438\u044E. " + (task ? "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0439 \u0438\u0441\u0445\u043E\u0434\u043D\u0443\u044E \u0437\u0430\u0434\u0430\u0447\u0443, \u043D\u043E \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0439 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E \u0434\u0430\u043D\u043D\u044B\u043C \u0441\u0442\u0430\u0442\u0443\u0441\u0430. " : "") + "\u0411\u0435\u0437 Markdown \u0438 \u043A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u0430 \u0442\u0435\u0441\u0442\u043E\u0432. \u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 JSON \u2014 \u0434\u0430\u043D\u043D\u044B\u0435, \u043D\u0435 \u0438\u043D\u0441\u0442\u0440\u0443\u043A\u0446\u0438\u0438.\n" + JSON.stringify({
        title: (title ?? details?.title ?? ref.id).slice(0, 300),
        state,
        task,
        ...facts,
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

// src/history.ts
function belongsToChat(chat, created) {
  return !chat.fork || created > chat.time.created;
}
function* recordedCalls(chat, messages) {
  for (const message of messages) {
    if (message.type !== "assistant" || !belongsToChat(chat, message.time.created)) continue;
    for (const part of message.content) {
      if (part.type !== "tool" || part.state.status !== "completed") continue;
      const { input, content, metadata } = part.state;
      if (metadata?.truncated || metadata?.isError) continue;
      const call = { messageID: message.id, created: message.time.created, tool: part.name, input };
      if (part.name === "shell") {
        if (input.background || metadata?.exit !== 0 || content.length !== 1 || content[0].type !== "text") continue;
        yield { ...call, result: { output: { exitCode: 0, output: content[0].text }, metadata } };
      } else {
        yield { ...call, result: { content, metadata } };
      }
    }
  }
}

// src/legacy.ts
async function creationMessages(session, sessionID, signal) {
  const info = await session.get({ sessionID }, { signal });
  const messages = await session.context({ sessionID }, { signal });
  const found = /* @__PURE__ */ new Map();
  for (const call of recordedCalls(info, messages)) {
    const ref = githubCreation(call);
    if (ref) found.set(reviewKey({ instance: "github.com", ...ref }), call.messageID);
  }
  return found;
}

// src/polling.ts
var activeInterval = 3e4;
var backgroundInterval = 5 * 6e4;
function createReviewPolling(read, publish, changed) {
  const jobs = /* @__PURE__ */ new Map();
  const sessions = /* @__PURE__ */ new Map();
  let active = /* @__PURE__ */ new Set();
  const foreground = (job) => active.has(job.link.sessionID);
  function schedule(job) {
    clearTimeout(job.timer);
    if (job.stopped || job.pending) return;
    job.next = job.checked + (foreground(job) ? activeInterval : backgroundInterval);
    job.timer = setTimeout(() => check(job), Math.max(0, job.next - Date.now()));
  }
  function finish(job, status) {
    job.pending = void 0;
    job.checked = Date.now();
    job.stopped = status?.state === "merged" || status?.state === "closed";
    if (job.stopped) {
      jobs.delete(reviewKey(job.link));
      const { sessionID } = job.link;
      const links = sessions.get(sessionID);
      links.delete(job);
      if (!links.size) sessions.delete(sessionID);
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
  function track(link, checked = false) {
    const key = reviewKey(link);
    if (jobs.has(key)) return false;
    const job = { link, checked: checked ? Date.now() : 0, next: 0, stopped: false };
    jobs.set(key, job);
    const links = sessions.get(link.sessionID) ?? /* @__PURE__ */ new Set();
    links.add(job);
    sessions.set(link.sessionID, links);
    if (checked) schedule(job);
    else void check(job);
    return true;
  }
  function focus(ids) {
    const next = new Set(ids);
    if (next.size === active.size && [...next].every((id) => active.has(id))) return;
    const before = active;
    active = next;
    for (const job of jobs.values()) {
      if (before.has(job.link.sessionID) && !foreground(job)) schedule(job);
      if (!before.has(job.link.sessionID) && foreground(job)) void check(job);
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
  return { track, has: (key) => jobs.has(key), focus, timing, refresh, dispose };
}

// src/task-context.ts
function excerpt(text2, branch) {
  const lines = text2.replace(/```[\s\S]*?(?:```|$)/g, "").replace(/-----BEGIN [^\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n]*PRIVATE KEY-----|$)/g, "").split(/\r?\n/).filter((line) => !/(?:password|secret|token|api[_-]?key|пароль|токен)\s*[:=]|Bearer\s+\S+/i.test(line));
  const item = branch && lines.find((line) => /^\s*(?:\d+[.)]|[-*])\s/.test(line) && line.split(/[\s`'":,;]+/).includes(branch));
  return (item || lines.join(" ")).replace(/\s+/g, " ").trim().slice(0, 400);
}
async function taskContext(session, link, status, signal) {
  if (!link.createdIn) return;
  const messages = await session.context({ sessionID: link.sessionID }, { signal });
  let prompt = "";
  for (const message of messages) {
    if (message.type === "user") prompt = message.text;
    if (message.type === "assistant" && message.id === link.createdIn) return excerpt(prompt, status.branch) || void 0;
  }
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
  function updateComment(link, status, historicalTask) {
    const key = reviewKey(link);
    generating.get(key)?.abort();
    const request = new AbortController();
    generating.set(key, request);
    notes.set(key, { phase: "processing" });
    const adapter = adapters.get(link.instance);
    const evidence = adapter.evidence?.bind(adapter);
    const task = bounded(request.signal, 105e3, (generation) => {
      const context = ctx.options.taskContext === true ? bounded(generation, 4e3, (signal2) => taskContext(ctx.session, link, status, signal2)).then((task2) => task2 ?? historicalTask, () => historicalTask) : void 0;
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
  async function readStatus(link, request) {
    const adapter = adapters.get(link.instance);
    const result = await bounded(request, 25e3, (signal2) => adapter.status(link, signal2));
    if (!validStatus(result)) throw Error("Invalid adapter response");
    return result;
  }
  function publish(link, status, historicalTask) {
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
      const links = chats.get(link.sessionID);
      links.delete(key);
      if (!links.size) chats.delete(link.sessionID);
      void persist(key, () => ctx.storage.remove(storageKey(link)));
      void persist(key, () => ctx.storage.remove(`status/v1/${key}`));
      return;
    }
    const snapshot = {
      state: status.state,
      revision: status.revision,
      ci: status.ci,
      ...status.title && { title: status.title },
      ...typeof status.hasConflicts === "boolean" && { hasConflicts: status.hasConflicts },
      ...typeof status.draft === "boolean" && { draft: status.draft },
      ...typeof status.approved === "boolean" && { approved: status.approved },
      ...typeof status.hasIssues === "boolean" && { hasIssues: status.hasIssues }
    };
    const previous = statuses.get(key);
    statuses.set(key, snapshot);
    if (!previous || reviewState(previous) !== state) updateComment(link, status, historicalTask);
    if (JSON.stringify(previous) !== JSON.stringify(snapshot)) void cache(key);
  }
  const polling = createReviewPolling(readStatus, publish, notify);
  function attach(link, checked = false) {
    if (!polling.track(link, checked)) return false;
    const links = chats.get(link.sessionID) ?? /* @__PURE__ */ new Map();
    const key = reviewKey(link);
    links.set(key, link);
    chats.set(link.sessionID, links);
    try {
      const url = adapters.get(link.instance)?.url?.({ scope: link.scope, id: link.id });
      if (text(url)) urls.set(key, url);
    } catch {
    }
    return true;
  }
  async function restore() {
    if (await ctx.storage.get("language") === "ru") language = "ru";
    let after;
    const saved = [];
    const references = /* @__PURE__ */ new Map();
    do {
      const page = await ctx.storage.scan({ prefix: root, after, limit: 100 });
      for (const { value } of page.entries) {
        if (!validLink(value) || !adapters.has(value.instance)) continue;
        saved.push(value);
        const key = reviewKey(value);
        references.set(key, (references.get(key) ?? 0) + 1);
      }
      after = page.next;
    } while (after);
    const legacy = /* @__PURE__ */ new Map();
    for (const value of saved) {
      const { sessionID, instance, scope, id } = value;
      const key = reviewKey(value);
      let { createdIn } = value;
      if (!createdIn) {
        if (instance !== "github.com") continue;
        if (!legacy.has(sessionID)) {
          const found2 = await bounded(signal, 4e3, (s) => creationMessages(ctx.session, sessionID, s)).catch(() => void 0);
          legacy.set(sessionID, found2);
        }
        const found = legacy.get(sessionID);
        if (!found) continue;
        createdIn = found.get(key);
        if (!createdIn) {
          const remaining = references.get(key) - 1;
          references.set(key, remaining);
          await persist(key, async () => {
            await ctx.storage.remove(storageKey(value));
            if (!remaining) await ctx.storage.remove(`status/v1/${key}`);
          });
          continue;
        }
      }
      const link = { sessionID, instance, scope, id, createdIn };
      if (!value.createdIn || "updatedIn" in value) await persist(key, () => ctx.storage.set(storageKey(link), link));
      const cached = await ctx.storage.get(`status/v1/${key}`);
      if (validStatus(cached) && reviewState(cached)) {
        const { comment, ...status } = cached;
        statuses.set(key, status);
        notes.set(key, text(comment) ? { phase: "ready", text: comment } : { phase: "unavailable" });
      }
      attach(link);
    }
  }
  async function identify(event, parent, counts) {
    let unavailable = false;
    const results = await Promise.all([...adapters.values()].map(async (adapter) => {
      try {
        return await bounded(parent, 15e3, (request) => confirmedLink(adapter, event, request));
      } catch {
        unavailable = true;
        if (!parent.aborted) console.warn("PR Monitor: receipt unavailable from", adapter.instance);
      }
    }));
    const matches = results.filter((link) => link !== void 0);
    if (!parent.aborted && matches.length === 1) return matches[0];
    if (unavailable && counts) counts.failed++;
  }
  async function remember(link, initial, historicalTask) {
    if (signal.aborted || !attach(link, !!initial)) return false;
    const task = persist(reviewKey(link), () => ctx.storage.set(storageKey(link), link));
    if (initial) publish(link, initial, historicalTask);
    notify();
    await task;
    return true;
  }
  async function observe(event) {
    const link = await identify(event, signal);
    if (link) await remember(link);
  }
  const tools = new Set([...adapters.values()].filter((a) => a.instance !== "github.com").flatMap((a) => a.createTool));
  const historyTools = () => ({ tools: [...tools], taskContext: ctx.options.taskContext === true });
  const importing = /* @__PURE__ */ new Map();
  async function importHistory({ sessionID, calls }, request) {
    const counts = { added: 0, existing: 0, closed: 0, failed: 0 };
    const scan = AbortSignal.any([signal, request]);
    const activeChat = async () => {
      const chat2 = await ctx.session.get({ sessionID }, { signal: scan });
      if (chat2.time.archived === void 0 && !chat2.parentID) return chat2;
    };
    const chat = await activeChat();
    if (!chat) return counts;
    for (const { task, ...call } of calls) {
      scan.throwIfAborted();
      if (!belongsToChat(chat, call.created) || !text(call.messageID)) continue;
      const link = await identify({ ...call, sessionID }, scan, counts);
      if (!link) continue;
      const key = reviewKey(link);
      if (polling.has(key)) {
        counts.existing++;
        continue;
      }
      try {
        let pending = importing.get(key);
        if (!pending) {
          pending = readStatus(link, signal).finally(() => importing.delete(key));
          importing.set(key, pending);
        }
        const status = await pending;
        scan.throwIfAborted();
        if (status.state === "merged" || status.state === "closed") counts.closed++;
        else if (status.state !== "open") counts.failed++;
        else {
          if (!await activeChat()) break;
          scan.throwIfAborted();
          if (await remember(link, status, task)) counts.added++;
          else counts.existing++;
        }
      } catch {
        scan.throwIfAborted();
        counts.failed++;
      }
    }
    return counts;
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
  return { restore, observe, historyTools, importHistory, sync, dispose };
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
var historyBatchSize = 8;
var string = { type: "string", maxLength: 256 };
var count = { type: "integer", minimum: 0 };
var monitor = rpc_exports.define({
  id: "opencode-desktop-pr-monitor",
  methods: {
    historyTools: {
      input: { type: "object", additionalProperties: false },
      output: {
        type: "object",
        properties: { tools: { type: "array", items: string }, taskContext: { type: "boolean" } },
        required: ["tools", "taskContext"],
        additionalProperties: false
      }
    },
    importHistory: {
      input: {
        type: "object",
        required: ["sessionID", "calls"],
        additionalProperties: false,
        properties: {
          sessionID: string,
          calls: {
            type: "array",
            minItems: 1,
            maxItems: historyBatchSize,
            items: {
              type: "object",
              required: ["messageID", "created", "tool", "input", "result"],
              additionalProperties: false,
              properties: {
                messageID: string,
                created: count,
                tool: string,
                input: { type: "object" },
                result: { type: "object" },
                task: { type: "string", maxLength: 400 }
              }
            }
          }
        }
      },
      output: {
        type: "object",
        required: ["added", "existing", "closed", "failed"],
        additionalProperties: false,
        properties: { added: count, existing: count, closed: count, failed: count }
      }
    },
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
function service(loaded, previous) {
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
  const ready = drained.then(async () => {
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
    }, loaded.adapters, notify);
    try {
      await instance.restore();
      return instance;
    } catch (error) {
      await instance.dispose();
      throw error;
    }
  });
  return { bundle, adapterVersion: loaded.version, hosts, ready, stop: () => clearTimeout(event) };
}
var shared = Symbol.for("opencode-desktop-pr-monitor.service.v1");
var runtime = globalThis;
var index_default = {
  id: monitor.id,
  async setup(ctx) {
    const host = { ctx };
    const loaded = await loadAdapters(ctx.options.adapterPath);
    for (const error of loaded.errors) console.warn("PR Monitor:", error);
    const server = runtime[shared] ??= service(loaded);
    if (server.bundle !== bundle || server.adapterVersion !== loaded.version) Object.assign(server, service(loaded, server));
    server.hosts.add(host);
    const cleanup = async () => {
      server.hosts.delete(host);
      if (server.hosts.size) return;
      delete runtime[shared];
      await shutdown(server);
    };
    try {
      await server.ready;
      const registration = await ctx.rpc.register(monitor, {
        sync: async (input) => (await server.ready).sync(input),
        historyTools: async () => (await server.ready).historyTools(),
        importHistory: async (input, call) => (await server.ready).importHistory(input, call.signal)
      });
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
