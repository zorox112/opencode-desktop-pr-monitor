import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { object, text, type ReviewAdapter, type ReviewRef, type ReviewStatus, type ToolResult } from "./adapter.ts"
import { githubUrl, prNumber, repo } from "./github-url.ts"

const exec = promisify(execFile)
async function api(args: string[], signal: AbortSignal): Promise<unknown> {
  const { stdout } = await exec("gh", ["api", "--hostname", "github.com", ...args], {
    signal, timeout: 15_000, maxBuffer: 2 * 1024 * 1024,
    env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" },
  })
  return JSON.parse(stdout)
}
type Api = typeof api
const sha = /^[a-f\d]{40}$/

// Inspect the completed invocation, never re-run it. Reject compound shell syntax:
// in "gh pr view ...; echo <url>" the final exit code says nothing about creation.
function cliCreate(call: ToolResult) {
  const { input, result } = call
  if (!object(input) || !text(input.command) || input.background) return
  if (object(result.metadata) && result.metadata.truncated) return
  const shell = result.output
  if (!object(shell) || shell.exitCode !== 0 || !text(shell.output)) return
  const cmd = input.command.trim().replace(/\\\r?\n/g, "")
  // Keep quoted flags (including "--dry-run") and spaces in titles and bodies.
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
  if (words.shift()?.split("/").at(-1) !== "gh") return
  if (words[0] === "--repo" || words[0] === "-R") words.splice(0, 2)
  if (words.shift() !== "pr" || words.shift() !== "create" || words.some(w => /^(?:--dry-run|--web|-w)(?:=|$)/.test(w))) return
  const urls = [...shell.output.matchAll(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)\/?\s*$/gm)]
  if (urls.length === 1) return { scope: urls[0][1].toLowerCase(), id: urls[0][2] }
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

export function githubCreation(call: ToolResult) {
  if (call.tool === "github_create_pull_request") return mcpCreate(call)
  if (call.tool === "shell") return cliCreate(call)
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
    instance: "github.com", createTool: ["shell", "github_create_pull_request"],
    url: githubUrl,
    receipt(call) {
      const ref = githubCreation(call)
      if (ref) return { outcome: "created", ref }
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
