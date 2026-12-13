import { execFile } from "node:child_process"
import { setTimeout as delay } from "node:timers/promises"
import { promisify } from "node:util"
import { object, text, type ReviewAdapter, type ReviewRef, type ReviewStatus, type ToolResult } from "./adapter.ts"

const exec = promisify(execFile)
async function api(args: string[], signal: AbortSignal): Promise<unknown> {
  const { stdout } = await exec("gh", ["api", "--hostname", "github.com", ...args], {
    signal, timeout: 15_000, maxBuffer: 2 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" },
  })
  return JSON.parse(stdout)
}
type Api = typeof api
const repo = /^[\w.-]+\/[\w.-]+$/
const sha = /^[a-f\d]{40}$/
const prNumber = /^[1-9]\d*$/

// Inspect the completed invocation, never re-run it. Reject compound shell syntax:
// in "gh pr view ...; echo <url>" the final exit code says nothing about a mutation.
function command(call: ToolResult) {
  const { input, result } = call
  if (!object(input) || !text(input.command) || input.background) return
  if (object(result.metadata) && result.metadata.truncated) return
  const shell = result.output
  if (!object(shell) || shell.exitCode !== 0 || !text(shell.output)) return
  const cmd = input.command.trim().replace(/\\\r?\n/g, "")
  // Keep quoted flags (including "--dry-run") and spaces in a quoted -C path.
  const words: string[] = []
  const tokens = /[ \t]+|'([^']*)'|"((?:\\.|[^"\\`$])*)"|([^ \t\r\n;&|<>()`$\\'"]+)/y
  let separated = true
  while (tokens.lastIndex < cmd.length) {
    const token = tokens.exec(cmd)
    if (!token) return
    const word = token[1] ?? token[2] ?? token[3]
    if (word === undefined) { separated = true; continue }
    if (separated) words.push(word)
    else words[words.length - 1] += word
    separated = false
  }
  const program = words.shift()?.split("/").at(-1)
  if (program === "git") {
    while (words[0] === "-C" || words[0] === "-c") words.splice(0, 2)
    if (words.shift() !== "push" || words.some(w => /^--dry-run(?:=|$)|^-[a-zA-Z]*n[a-zA-Z]*$/.test(w))) return
    return { kind: "push", output: shell.output }
  }
  if (program === "gh") {
    if (words[0] === "--repo" || words[0] === "-R") words.splice(0, 2)
    if (words.shift() !== "pr" || words.shift() !== "create" || words.some(w => /^(?:--dry-run|--web|-w)(?:=|$)/.test(w))) return
    return { kind: "create", output: shell.output }
  }
}

// OpenCode emits the concrete MCP invocation even when the agent uses Code Mode.
// Only accept a structured mutation receipt matching the requested repository.
function mcpCreate({ input, result }: ToolResult) {
  if (!object(input) || !text(input.owner) || !text(input.repo) || !text(input.head) || !text(input.base)) return
  const scope = `${input.owner}/${input.repo}`.toLowerCase()
  if (!repo.test(scope)) return
  let payload = result.output
  if (payload === undefined) {
    const content = result.content
    if (Array.isArray(content) && content.length === 1 && content[0]?.type === "text") payload = content[0].text
    else if (text(content)) payload = content
  }
  if (text(payload)) {
    try { payload = JSON.parse(payload) } catch { return }
  }
  const denied = (value: Record<string, unknown>) => value.error || value.isError || value.created === false ||
    value.success === false || value.existing === true ||
    (value.outcome !== undefined && String(value.outcome).toLowerCase() !== "created")
  if (!object(payload) || denied(payload)) return
  const pr = payload.pull_request ?? payload.pullRequest ?? payload
  if (!object(pr) || denied(pr) || (pr.state !== undefined && String(pr.state).toLowerCase() !== "open")) return
  const [owner, branch] = input.head.includes(":") ? input.head.split(":") : [input.owner, input.head]
  if (!owner || !branch) return
  for (const part of [pr, payload]) {
    const head = object(part.head) ? part.head.ref : part.head ?? part.headRefName
    const base = object(part.base) ? part.base.ref : part.base ?? part.baseRefName
    if (head !== undefined && head !== input.head && head !== branch) return
    if (base !== undefined && base !== input.base) return
    if (object(part.head)) {
      const { repo, label } = part.head
      if (text(label) && label !== `${owner}:${branch}`) return
      if (object(repo)) {
        if (text(repo.full_name) && repo.full_name.split("/")[0].toLowerCase() !== owner.toLowerCase()) return
        if (object(repo.owner) && text(repo.owner.login) && repo.owner.login.toLowerCase() !== owner.toLowerCase()) return
      }
    }
    if (object(part.base) && object(part.base.repo) && text(part.base.repo.full_name) &&
      part.base.repo.full_name.toLowerCase() !== scope) return
  }
  const url = pr.html_url ?? pr.url
  const parts = text(url) && /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?$/.exec(url)
  if (!parts || parts[1].toLowerCase() !== scope || (pr.number !== undefined && String(pr.number) !== parts[2])) return
  return { scope, id: parts[2] }
}

// Parsing is also used to locate the original task for pre-message-ID links.
// Never replay a command or query GitHub while reading session history.
export function githubWrite(call: ToolResult) {
  if (call.tool === "github_create_pull_request") {
    const ref = mcpCreate(call)
    if (ref) return { kind: "create" as const, ref }
    return
  }
  if (call.tool !== "shell") return
  const shell = command(call)
  if (!shell) return
  const { output } = shell
  if (shell.kind === "create") {
    const urls = [...output.matchAll(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?\s*$/gm)]
    if (urls.length === 1) return { kind: "create" as const, ref: { scope: urls[0][1].toLowerCase(), id: urls[0][2] } }
    return
  }
  const remote = [...output.matchAll(/^To (?:(?:git@)?github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+)\s*$/gm)]
  const lines = [...output.matchAll(/^\s*\+?\s*[a-f0-9]{7,40}\.{2,3}([a-f0-9]{7,40})\s+\S+ -> (\S+)(?: \(forced update\))?$/gm)]
  if (lines.length !== 1 || remote.length !== 1) return
  const scope = remote[0][1].replace(/\.git$/, "").toLowerCase()
  const [, revision, branch] = lines[0]
  return { kind: "push" as const, scope, revision, branch }
}

async function pushed(push: { scope: string; revision: string; branch: string }, request: Api, signal: AbortSignal) {
  const { scope, revision, branch } = push
  // A branch name alone is not evidence. GitHub must associate the pushed commit
  // with exactly one open PR and report it as the current head of the same ref.
  // Immediately after a push GitHub can already list the PR for the new commit
  // but still return its *previous* head. Keep the SHA check, retry that race.
  for (const wait of [0, 650, 1400, 2800]) {
    if (wait) await delay(wait, undefined, { signal })
    const data = await request([`repos/${scope}/commits/${revision}/pulls?per_page=100`], signal)
    if (!Array.isArray(data) || data.length === 100) return
    const matches = data.filter(pr => pr?.state === "open" && pr.head?.ref === branch &&
      pr.head?.repo?.full_name?.toLowerCase() === scope)
    if (matches.length > 1 || (!matches.length && data.length)) return
    const [match] = matches
    if (!match || !sha.test(match.head.sha) || !match.head.sha.startsWith(revision)) continue
    const base = match.base?.repo?.full_name
    const id = String(match.number)
    if (text(base) && repo.test(base) && prNumber.test(id)) return { scope: base.toLowerCase(), id }
    return
  }
}

const query = `query Monitor($owner:String!,$name:String!,$number:Int!,$cursor:String){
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
}`

type Check = {
  id: string; databaseId?: number; name?: string; conclusion?: string; status?: string; state?: string; context?: string
}
type Pull = {
  number: number; state: string; title: string; headRefOid: string; headRefName?: string
  reviewThreads?: {
    nodes: { isResolved: boolean; comments: { nodes: { bodyText: string }[] } }[]
    pageInfo: { hasNextPage: boolean; endCursor: string }
  }
  commits: {nodes: {commit: {oid: string; statusCheckRollup?: {state: string; contexts: {nodes: Check[]}}}}[]}
}

export function interpret(pull: Pull): ReviewStatus {
  const state = pull.state === "MERGED" ? "merged" : pull.state === "CLOSED" ? "closed" : pull.state === "OPEN" ? "open" : "unknown"
  const status: ReviewStatus = { state, title: pull.title, revision: pull.headRefOid, branch: pull.headRefName, ci: "unknown" }
  if (state !== "open") return status
  const thread = pull.reviewThreads?.nodes.find(t => t.isResolved === false)
  if (thread) {
    status.hasIssues = true
    status.issueSummary = thread.comments.nodes[0]?.bodyText?.slice(0, 500)
  } else if (pull.reviewThreads?.pageInfo?.hasNextPage === false && pull.reviewThreads.nodes.every(t => t.isResolved === true)) {
    status.hasIssues = false
  }
  const commit = pull.commits.nodes[0]?.commit
  const rollup = commit?.oid === status.revision && commit.statusCheckRollup
  if (!rollup) return status
  const checks = [...rollup.contexts.nodes].sort((a, b) => a.id.localeCompare(b.id))
  const failure = checks.find(c => ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(c.conclusion ?? c.state ?? ""))
  if (failure || ["FAILURE", "ERROR"].includes(rollup.state)) status.ci = "failed"
  else if (["PENDING", "EXPECTED"].includes(rollup.state) || checks.some(c => c.status && c.status !== "COMPLETED")) status.ci = "pending"
  else if (rollup.state === "SUCCESS" && checks.some(c => (c.conclusion ?? c.state) === "SUCCESS")) status.ci = "passed"
  // Only a failed check needs an identifier, for its annotations.
  if (failure?.databaseId) status.runID = JSON.stringify([failure.databaseId, failure.name ?? ""])
  return status
}

export function githubAdapter(request: Api = api): ReviewAdapter {
  return {
    instance: "github.com", createTool: ["shell", "github_create_pull_request"], updateTool: "shell",
    url({ scope, id }) {
      if (repo.test(scope) && prNumber.test(id)) return `https://github.com/${scope}/pull/${id}`
    },
    async receipt(call, signal) {
      const write = githubWrite(call)
      if (!write) return
      if (write.kind === "create") return { outcome: "created", ref: write.ref }
      const ref = await pushed(write, request, signal)
      if (ref) return { outcome: "updated", ref }
    },
    async status({ scope, id }: ReviewRef, signal) {
      if (!repo.test(scope) || !prNumber.test(id)) throw Error("Invalid GitHub target")
      const [owner, name] = scope.split("/")
      let cursor = ""
      let head: string | undefined
      for (;;) {
        const page = await request(["graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`,
          "-F", `number=${id}`, ...(cursor ? ["-f", `cursor=${cursor}`] : [])], signal) as {data?: {repository?: {pullRequest?: Pull}}}
        const pull = page.data?.repository?.pullRequest
        if (!pull || String(pull.number) !== id || !sha.test(pull.headRefOid) || (head && head !== pull.headRefOid)) throw Error("Inconsistent GitHub response")
        const result = interpret(pull)
        const info = pull.reviewThreads?.pageInfo
        if (result.state !== "open" || result.hasIssues || !info?.hasNextPage || !info.endCursor || cursor === info.endCursor) return result
        head = pull.headRefOid
        cursor = info.endCursor
      }
    },
    async evidence(ref, run, signal) {
      const [id, name] = JSON.parse(run.runID)
      if (!Number.isSafeInteger(id) || !repo.test(ref.scope)) return
      // Only a failed check's annotations, never an entire Actions log.
      const list = await request([`repos/${ref.scope}/check-runs/${id}/annotations?per_page=25`], signal)
      const annotations = Array.isArray(list) ? list.filter(a => a.annotation_level === "failure") : []
      const log = [name, ...annotations.map(a => `${a.path}:${a.start_line} ${a.message}`)].join("\n").slice(0, 2400)
      // Include only a short patch on a file named by a failure, pinned to this revision.
      const paths = new Set(annotations.map(a => a.path).filter(path => text(path) && path !== ".github"))
      if (paths.size && sha.test(run.revision)) {
        const commit = await request([`repos/${ref.scope}/commits/${run.revision}`], signal).catch(() => undefined)
        if (object(commit) && commit.sha === run.revision && Array.isArray(commit.files)) {
          const change = commit.files.find(f => paths.has(f.filename) && text(f.patch))
          if (change) return { title: name, log, diff: `${change.filename}\n${change.patch}`.slice(0, 1600) }
        }
      }
      return { title: name, log }
    },
  }
}

export const github = githubAdapter()
