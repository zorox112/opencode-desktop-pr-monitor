import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { object, text, type ReviewAdapter, type ReviewRef, type ReviewStatus } from "./adapter.ts"
import { githubCreation } from "./github-creation.ts"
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

const query = `query Monitor($owner:String!,$name:String!,$number:Int!,$cursor:String,$reviewCursor:String){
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
}`

type Check = {
  id: string; databaseId?: number; name?: string; conclusion?: string; status?: string; state?: string; context?: string
}
type Pull = {
  number: number; state: string; title: string; headRefOid: string; headRefName?: string
  mergeable?: "CONFLICTING" | "MERGEABLE" | "UNKNOWN"
  isDraft?: boolean
  latestOpinionatedReviews?: {
    nodes: { state: string }[]
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
  }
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
  if (typeof pull.isDraft === "boolean") status.draft = pull.isDraft
  // UNKNOWN means GitHub is still computing mergeability. Branch rules do not count.
  if (pull.mergeable === "CONFLICTING") status.hasConflicts = true
  else if (pull.mergeable === "MERGEABLE") status.hasConflicts = false
  // reviewDecision can be null when branch rules do not require approval.
  // Count each reviewer's latest verdict, not a superseded or dismissed approval.
  const reviews = pull.latestOpinionatedReviews
  if (reviews?.nodes.some(r => r.state === "APPROVED")) status.approved = true
  else if (reviews?.pageInfo.hasNextPage === false) status.approved = false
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
      let reviewCursor = ""
      let head: string | undefined
      for (;;) {
        const page = await request(["graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`,
          "-F", `number=${id}`, ...(cursor ? ["-f", `cursor=${cursor}`] : []),
          ...(reviewCursor ? ["-f", `reviewCursor=${reviewCursor}`] : [])], signal) as {data?: {repository?: {pullRequest?: Pull}}}
        const pull = page.data?.repository?.pullRequest
        if (!pull || String(pull.number) !== id || !sha.test(pull.headRefOid) || (head && head !== pull.headRefOid)) throw Error("Inconsistent GitHub response")
        const result = interpret(pull)
        if (result.state !== "open" || result.hasConflicts || result.ci !== "passed" || result.hasIssues) return result
        head = pull.headRefOid
        const info = pull.reviewThreads?.pageInfo
        if (info?.hasNextPage) {
          if (!info.endCursor || cursor === info.endCursor) return result
          cursor = info.endCursor
          continue
        }
        if (result.draft || result.approved !== undefined) return result
        const next = pull.latestOpinionatedReviews?.pageInfo.endCursor
        if (!next || next === reviewCursor) throw Error("Incomplete GitHub reviews")
        reviewCursor = next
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
