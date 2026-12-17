import { test } from "node:test"
import assert from "node:assert/strict"
import { githubAdapter, interpret } from "../src/github.ts"
import { reviewState } from "../src/comment.ts"
import { confirmedLink } from "../src/adapter.ts"

const signal = new AbortController().signal
const url = "https://github.com/acme/pay/pull/42"
const call = (command: string, output: string, exitCode = 0) => ({
  sessionID: "original", tool: "shell", input: { command }, result: { output: { exitCode, output } },
})
const ref = { sessionID: "original", instance: "github.com", scope: "acme/pay", id: "42" }
const output = `To github.com:acme/pay.git\n   cc4e77e..5f19029  HEAD -> feature/retry\n`
const head = "5f19029".padEnd(40, "a")

test("only direct creation can attach a PR; a successful push never queries GitHub", async () => {
  let queries = 0
  const adapter = githubAdapter(async () => { queries++; return [] })
  assert.equal(adapter.url?.(ref), url)
  const receipt = (cmd: string, value = url, exit = 0) => confirmedLink(adapter, call(cmd, value, exit), signal)
  assert.deepEqual(await receipt(`gh pr create --title "PR" --body 'one\ntwo'`, url + "\nhint: more..."), ref)
  assert.deepEqual(await receipt("gh pr create --draft --fill"), ref)
  assert.equal(await receipt("gh pr ready 42"), undefined)
  for (const cmd of ["echo", "gh pr view 42", "gh pr create --dry-run", "gh pr create --web", `gh pr create; echo ${url}`, "gh pr create && gh pr view"]) {
    assert.equal(await receipt(cmd), undefined)
  }
  assert.equal(await receipt("gh pr create", url, 1), undefined)
  assert.equal(await receipt("gh pr create", url + "\n" + url), undefined)
  assert.equal(await receipt("git push origin HEAD", output), undefined)
  assert.equal(await receipt('git -C "some folder" push -u origin HEAD', output + url), undefined)
  assert.equal(await confirmedLink(adapter, { ...call("gh pr create", url), input: {command:"gh pr create", background:true} }, signal), undefined)
  assert.equal(queries, 0)
})

test("GitHub MCP: accept only the create tool and matching structured receipt", async () => {
  const adapter = githubAdapter()
  const event = {
    sessionID: ref.sessionID, tool: "github_create_pull_request",
    input: { owner: "Acme", repo: "pay", head: "feature", base: "main" },
    result: { output: { pull_request: { id: "1234", url } } },
  }
  assert.deepEqual(await confirmedLink(adapter, event, signal), ref)
  assert.deepEqual(await confirmedLink(adapter, { ...event, result: { content: [{ type: "text", text: JSON.stringify({ url }) }] } }, signal), ref)
  assert.equal(await confirmedLink(adapter, { ...event, tool: "github_pull_request_read" }, signal), undefined)
  assert.equal(await confirmedLink(adapter, { ...event, input: { ...event.input, owner: "other" } }, signal), undefined)
  assert.equal(await confirmedLink(adapter, { ...event, result: { output: { url, isError: true } } }, signal), undefined)
  for (const extra of [{ created: false }, { outcome: "existing" }, { head: { ref: "wrong" } }, { base: "other" }]) {
    assert.equal(await confirmedLink(adapter, { ...event, result: { output: { url, ...extra } } }, signal), undefined)
  }
  const fork = (owner: string) => confirmedLink(adapter, { ...event,
    input: { ...event.input, head: "alice:feature/foo" },
    result: { output: { html_url: url, head: { ref: "feature/foo", repo: { full_name: `${owner}/pay` } } } },
  }, signal)
  assert.deepEqual(await fork("Alice"), ref)
  assert.equal(await fork("bob"), undefined)
  assert.equal(await confirmedLink(adapter, { ...event, result: { content: `Review ${url}` } }, signal), undefined)
})

test("only the failed check is used for annotations", async () => {
  const nodes = [
    { id: "one", databaseId: 123, name: "Lint", conclusion: "SUCCESS" },
    { id: "two", databaseId: 456, name: "Checkout", conclusion: "FAILURE" },
  ]
  const commit = { oid: head, statusCheckRollup: { state: "FAILURE", contexts: { nodes } } }
  const pull = { state: "OPEN", number: 42, headRefOid: head, title: "Pay", commits: { nodes: [{ commit }] } }
  const adapter = githubAdapter(async ([path]) => {
    assert.equal(path, "repos/acme/pay/check-runs/456/annotations?per_page=25")
    return [{ annotation_level: "failure", path: ".github", message: "Timeout" }]
  })
  const status = interpret(pull)
  const details = await adapter.evidence!(ref, { revision: status.revision, runID: status.runID! }, signal)
  assert.match(details!.log, /Checkout[\s\S]*Timeout/)
})

test("one outcome, current commit only; unresolved review threads can be on a later page", async () => {
  const checks = { state: "SUCCESS", contexts: { nodes: [{ id: "job", status: "COMPLETED", conclusion: "SUCCESS" }] } }
  const commit = { oid: head, statusCheckRollup: checks }
  const pull = { state:"OPEN", number:42, headRefOid:head, title:"Pay", commits:{nodes:[{commit}]},
    reviewThreads:{ nodes:[], pageInfo:{hasNextPage:false,endCursor:"more"} } }
  const state = () => reviewState(interpret(pull))
  assert.equal(state(),"ok")
  checks.contexts.nodes[0].conclusion = "SKIPPED"
  assert.equal(state(),"unknown")
  checks.contexts.nodes[0].conclusion = "SUCCESS"
  commit.oid = "b".repeat(40)
  assert.equal(state(),"unknown")
  commit.oid = head
  pull.reviewThreads.pageInfo.hasNextPage = true
  assert.equal(state(),"unknown")
  const later = {nodes:[{isResolved:false,comments:{nodes:[{bodyText:"Fix it"}]}}],pageInfo:{hasNextPage:false}}
  const adapter = githubAdapter(async args=>({data:{repository:{pullRequest:{
    ...pull,reviewThreads:args.includes("cursor=more") ? later : pull.reviewThreads,
  }}}}))
  assert.equal(reviewState(await adapter.status(ref,signal)),"issues")
  checks.state = "PENDING"
  assert.equal(state(),"running")
  checks.contexts.nodes[0].conclusion = "FAILURE"
  assert.equal(state(),"bad")
  pull.state = "MERGED"
  assert.equal(state(),null)
})

test("only confirmed GitHub merge conflicts override CI and review, never closure", async () => {
  const checks = { state: "FAILURE", contexts: { nodes: [] } }
  const pull = {
    state: "OPEN", number: 42, title: "Pay", headRefOid: head, mergeable: "CONFLICTING" as const,
    commits: { nodes: [{ commit: { oid: head, statusCheckRollup: checks } }] },
    reviewThreads: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "more" } },
  }
  let calls = 0
  const adapter = githubAdapter(async () => {
    calls++
    return { data: { repository: { pullRequest: pull } } }
  })
  const status = await adapter.status(ref, signal)
  assert.equal(calls, 1)
  assert.equal(status.ci, "failed")
  assert.equal(reviewState(status), "conflict")
  assert.equal(reviewState(interpret({ ...pull, mergeable: "UNKNOWN" })), "bad")
  assert.equal(reviewState(interpret({ ...pull, mergeable: "MERGEABLE" })), "bad")
  assert.equal(reviewState(interpret({ ...pull, commits: { nodes: [] } })), "conflict")
  for (const state of ["merged", "closed"] as const) assert.equal(reviewState({ ...status, state }), null)
  for (const ci of ["pending", "passed"] as const) {
    assert.equal(reviewState({ ...status, ci, hasIssues: true }), "conflict")
    assert.equal(reviewState({ ...status, ci, hasIssues: false, approved: true }), "conflict")
  }
})

test("draft ranks below conflicts, failed CI and open issues, but above approval and pending or missing CI", async () => {
  const rollup = { state: "SUCCESS", contexts: { nodes: [{ id: "ci", state: "SUCCESS" }] } }
  const pull = {
    state: "OPEN", number: 42, title: "Pay", headRefOid: head, isDraft: true,
    commits: { nodes: [{ commit: { oid: head, statusCheckRollup: rollup } }] },
    latestOpinionatedReviews: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "reviews" } },
  }
  let resolved = false
  const adapter = githubAdapter(async args => {
    assert.ok(args.some(arg => arg.includes("isDraft")))
    assert.ok(!args.includes("reviewCursor=reviews"))
    const last = args.includes("cursor=threads")
    const reviewThreads = {
      nodes: last ? [{ isResolved: resolved, comments: { nodes: [] } }] : [],
      pageInfo: { hasNextPage: !last, endCursor: "threads" },
    }
    return { data: { repository: { pullRequest: { ...pull, reviewThreads } } } }
  })
  assert.equal(reviewState(await adapter.status(ref, signal)), "issues")
  resolved = true
  const draft = await adapter.status(ref, signal)
  assert.equal(reviewState(draft), "draft")
  assert.equal(reviewState({ ...draft, hasConflicts: true }), "conflict")
  assert.equal(reviewState({ ...draft, ci: "failed" }), "bad")
  assert.equal(reviewState({ ...draft, ci: "pending" }), "draft")
  assert.equal(reviewState({ ...draft, ci: "unknown", hasIssues: undefined }), "draft")
  assert.equal(reviewState({ ...draft, approved: true }), "draft")
  assert.equal(reviewState({ ...draft, draft: false, approved: false }), "review")
  for (const state of ["closed", "merged"] as const) assert.equal(reviewState({ ...draft, state }), null)
})

test("passing CI waits for a current approval unless there are unresolved threads", async () => {
  const checks = { state: "SUCCESS", contexts: { nodes: [{ id: "ci", state: "SUCCESS" }] } }
  const reviews = { nodes: [] as { state: string }[], pageInfo: { hasNextPage: false, endCursor: "more" } }
  const pull = {
    state: "OPEN", number: 42, title: "Pay", headRefOid: head,
    commits: { nodes: [{ commit: { oid: head, statusCheckRollup: checks } }] },
    latestOpinionatedReviews: reviews,
    reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: "" } },
  }
  const state = () => reviewState(interpret(pull))
  assert.equal(state(), "review")
  reviews.nodes.push({ state: "DISMISSED" }, { state: "COMMENTED" }, { state: "CHANGES_REQUESTED" })
  assert.equal(state(), "review")
  assert.equal(reviewState({ ...interpret(pull), hasIssues: true }), "issues")
  checks.state = "PENDING"
  assert.equal(state(), "running")
  checks.state = "FAILURE"
  assert.equal(state(), "bad")
  checks.state = "SUCCESS"
  reviews.nodes.push({ state: "APPROVED" })
  assert.equal(state(), "ok")
  assert.equal(reviewState({ ...interpret(pull), hasIssues: true }), "issues")
  reviews.nodes.pop()
  reviews.pageInfo.hasNextPage = true
  const adapter = githubAdapter(async args => {
    const later = { nodes: [{ state: "APPROVED" }], pageInfo: { hasNextPage: false, endCursor: null } }
    return { data: { repository: { pullRequest: {
      ...pull, latestOpinionatedReviews: args.includes("reviewCursor=more") ? later : reviews,
    } } } }
  })
  assert.equal(reviewState(await adapter.status(ref, signal)), "ok")
})
