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
const pr = (sha: string) => ({
  state: "open", number: 42, head: { ref: "feature/retry", repo: {full_name: "Acme/Pay"}, sha },
  base: {repo:{full_name:"acme/pay"}},
})

test("only successful direct mutations can attach a PR", async () => {
  let queries = 0
  const adapter = githubAdapter(async () => { queries++; return [] })
  const receipt = (cmd: string, value = url, exit = 0) => confirmedLink(adapter, call(cmd, value, exit), signal)
  assert.deepEqual(await receipt(`gh pr create --title "PR" --body 'one\ntwo'`, url + "\nhint: more..."), ref)
  for (const cmd of ["echo", "gh pr view 42", "gh pr create --dry-run", "gh pr create --web", `gh pr create; echo ${url}`, "gh pr create && gh pr view"]) {
    assert.equal(await receipt(cmd), undefined)
  }
  assert.equal(await receipt("gh pr create", url, 1), undefined)
  assert.equal(await receipt("git push", output, 2), undefined)
  assert.equal(await receipt("git push --dry-run", output), undefined)
  assert.equal(await receipt('git -C "some folder" push "--dry-run"', output), undefined)
  assert.equal(await receipt("git push -fn", output), undefined)
  assert.equal(await receipt("git push 'x'; echo fake", output), undefined)
  assert.equal(await receipt("git push", "Everything up-to-date"), undefined)
  assert.equal(await receipt("git push", output + output), undefined)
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

test("a push waits for the indexed head and rejects ambiguous or mismatched PRs", async () => {
  const push = call('git -C "/tmp/pay app" push -u origin HEAD', output)
  const answers = [[], [], [pr("c".repeat(40))], [pr(head)], [pr(head), pr(head)], [{...pr(head), state:"closed"}]]
  const adapter = githubAdapter(async ([path]) => {
    assert.match(path, /^repos\/acme\/pay\/commits\/5f19029\/pulls/)
    return answers.shift()
  })
  assert.deepEqual(await confirmedLink(adapter, push, signal), ref)
  assert.equal(await confirmedLink(adapter, push, signal), undefined)
  assert.equal(await confirmedLink(adapter, push, signal), undefined)
})

test("expanding a matrix does not trigger a new attempt; a workflow rerun does", () => {
  const workflowRun = { databaseId: 123, runAttempt: 1 }
  const job = (id: string) => ({ id, status: "IN_PROGRESS", checkSuite: { workflowRun } })
  const nodes = [job("one")]
  const commit = { oid: head, statusCheckRollup: { state: "PENDING", contexts: { nodes } } }
  const pull = { state: "OPEN", number: 42, headRefOid: head, title: "Pay", commits: { nodes: [{ commit }] } }
  const id = interpret(pull).runID
  nodes.unshift(job("two"), job("three"), job("four"))
  assert.equal(interpret(pull).runID, id)
  workflowRun.runAttempt++
  assert.notEqual(interpret(pull).runID, id)
  const other = { databaseId: 456, runAttempt: 1 }
  nodes.push({ ...job("another"), checkSuite: { workflowRun: other } })
  const firstRetry = interpret(pull).runID
  other.runAttempt++
  assert.notEqual(interpret(pull).runID, firstRetry)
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
