import assert from "node:assert/strict"
import { test } from "node:test"
import { setImmediate } from "node:timers/promises"
import { createMonitor } from "../src/monitor.ts"
import type { ReviewAdapter, ReviewStatus } from "../src/adapter.ts"
import corp from "../examples/corp-adapter.js"

const view = { window: "desktop", active: "parent", language: "ru" }
const published = (sessionID: string, create = false, exitCode = 0) => ({
  sessionID, messageID: `m-${sessionID}`, tool: "shell", input: { command: `corp review ${create ? "create" : "publish CR-42"} --json` },
  result: { output: { exitCode, output: JSON.stringify({
    space: "shop/one", reviewID: "CR-42", outcome: create ? "CREATED" : "REVISION_PUBLISHED",
  }) } },
})

function fixture() {
  const saved = new Map<string, unknown>()
  const prompts: string[] = []
  const completions: ((text: string) => void)[] = []
  const evidence: string[] = []
  const history: string[] = []
  let reads = 0
  const status: ReviewStatus = { state: "open", ci: "pending", revision: "a", runID: "r1", title: "Pay" }
  const adapter: ReviewAdapter = {
    ...corp,
    async status() { reads++; return { ...status } },
    async evidence(_, run) {
      evidence.push(run.runID)
      return { title: "Pay", log: "Checkout timeout", diff: "+return pay()" }
    },
  }
  const ctx = {
    options: {},
    session: { async context({ sessionID }: { sessionID: string }) { history.push(sessionID); return [] } },
    storage: {
      async scan({ prefix }: { prefix: string }) {
        return { entries: [...saved].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value })) }
      },
      async get(key: string) { return saved.get(key) },
      async set(key: string, value: unknown) { saved.set(key, structuredClone(value)) },
      async remove(key: string) { saved.delete(key) },
    },
    experimental: { generate: { text: ({ prompt }: { prompt: string }) => {
      prompts.push(prompt)
      return new Promise(resolve => completions.push(text => resolve({ text })))
    } } },
  } as unknown as Parameters<typeof createMonitor>[0]
  const make = (...additional: ReviewAdapter[]) => createMonitor(ctx,
    new Map([adapter, ...additional].map(item => [item.instance, item])), () => {})
  return { make, saved, prompts, completions, adapter, status, evidence, history, options: ctx.options, reads: () => reads }
}

test("no Git: publishing a fix cannot link a fork or refresh the original; restoration keeps its note offline", async t => {
  const f = fixture()
  let service = f.make()
  t.after(() => service.dispose())
  const chats = (refresh?: string) => service.sync({ ...view, refresh }).chats
  await service.observe(published("parent", true))
  await setImmediate()
  assert.equal(chats()[0].rows[0].note?.phase, "processing")
  f.completions.shift()!("Waiting for CI.")
  await service.observe(published("fork", false, 1))
  await service.observe({ ...published("fork"), input: { command: "corp review show CR-42 --json" } })
  assert.deepEqual(chats().map(c => c.id), ["parent"])
  const reads = f.reads()
  await service.observe(published("fork"))
  await service.observe(published("parent"))
  await setImmediate()
  assert.deepEqual(chats().map(c => c.id), ["parent"])
  assert.equal(f.reads(), reads)
  assert.equal(f.prompts.length, 1)
  assert.deepEqual(f.history, [])
  await service.dispose()
  const before = f.reads()
  service = f.make()
  await service.restore()
  const snapshot = chats()
  assert.deepEqual(snapshot[0].rows[0].note, { phase: "ready", text: "Waiting for CI." })
  await setImmediate()
  assert.equal(f.reads(), before + 1)
  assert.equal(f.prompts.length, 1)
  const read = f.adapter.status
  f.adapter.status = async () => { throw Error("offline") }
  chats("parent")
  await setImmediate()
  assert.ok(chats().every(c => c.rows[0].stale && c.rows[0].note?.phase === "ready"))
  f.adapter.status = read
  f.status.state = "merged"
  chats("parent")
  await setImmediate()
  assert.deepEqual(chats(), [])
  assert.deepEqual([...f.saved.keys()], ["language"])
  assert.equal(f.prompts.length, 1)
})

test("an older private adapter reporting an update cannot add an existing review", async t => {
  const f = fixture()
  const service = f.make()
  t.after(service.dispose)
  f.adapter.receipt = () => JSON.parse('{"outcome":"updated","ref":{"scope":"shop","id":"CR-42"}}')
  await service.observe(published("fork"))
  assert.deepEqual(service.sync(view).chats, [])
  assert.equal(f.reads(), 0)
  assert.equal(f.prompts.length, 0)
})

test("comments follow each transition; delayed results cannot overwrite a newer generation or a merge", async t => {
  const f = fixture()
  const service = f.make()
  t.after(service.dispose)
  const row = () => service.sync(view).chats[0]?.rows[0]
  async function change(next: Partial<ReviewStatus>) {
    Object.assign(f.status, next)
    service.sync({ ...view, refresh: "parent" })
    await setImmediate()
  }
  await service.observe(published("parent", true))
  await setImmediate()
  await change({ ci: "failed" })
  await change({ hasIssues: true })
  assert.equal(f.prompts.length, 2)
  assert.match(f.prompts[1], /Checkout timeout/)
  assert.match(f.prompts[1], /return pay/)
  f.completions[1]("Inspect the timeout.\nShould be ignored.")
  await setImmediate()
  f.completions[0]("Stale")
  await setImmediate()
  assert.deepEqual(row().note, { phase: "ready", text: "Inspect the timeout." })
  await change({ ci: "passed", issueSummary: "Require a receipt" })
  assert.equal(row().state, "issues")
  assert.equal(row().note?.phase, "processing")
  assert.match(f.prompts[2], /Require a receipt/)
  await change({ issueSummary: "Different unresolved review" })
  assert.equal(f.prompts.length, 3)
  await change({ hasIssues: false })
  assert.equal(row().state, "ok")
  await change({ hasIssues: true })
  assert.match(f.prompts[4], /Different unresolved review/)
  await change({ runID: "r2", ci: "pending" })
  await change({ title: "Rename only" })
  assert.equal(f.prompts.length, 6)
  assert.doesNotMatch(JSON.stringify([...f.saved]), /Require a receipt|Checkout timeout|return pay/)
  await change({ state: "merged" })
  for (const complete of f.completions.slice(2)) complete("Stale")
  await setImmediate()
  assert.equal(row(), undefined)
  assert.deepEqual([...f.saved.keys()], ["language"])
})

test("same visible status: no repeated history, logs or model on push, rerun, refresh or reload", async t => {
  const f = fixture()
  Object.assign(f.options, { taskContext: true })
  f.status.ci = "failed"
  let service = f.make()
  t.after(() => service.dispose())
  const row = () => service.sync(view).chats[0].rows[0]
  const refresh = async (delta: Partial<ReviewStatus>) => {
    Object.assign(f.status, delta)
    service.sync({ ...view, refresh: "parent" })
    await setImmediate()
  }
  await service.observe({ ...published("parent", true), messageID: "m1" })
  await setImmediate()
  await refresh({ runID: "r2", title: "Retry" })
  assert.equal(row().note?.phase, "processing")
  f.completions.shift()!("Inspect checkout.")
  await setImmediate()
  f.status.revision = "b"
  await service.observe({ ...published("fork"), messageID: "m2" })
  await setImmediate()
  await refresh({ runID: "r3", issueSummary: "Check retries", hasIssues: true })
  await service.dispose()
  service = f.make()
  await service.restore()
  service.sync(view)
  await setImmediate()
  assert.equal(row().title, "Retry")
  assert.deepEqual(row().note, { phase: "ready", text: "Inspect checkout." })
  assert.deepEqual(f.history, ["parent"])
  assert.deepEqual(f.evidence, ["r1"])
  assert.equal(f.prompts.length, 1)
  await refresh({ ci: "pending" })
  assert.equal(row().state, "running")
  await refresh({ ci: "failed" })
  assert.equal(f.prompts.length, 3)
  assert.deepEqual(f.evidence, ["r1", "r3"])
  f.completions.at(-1)!("")
  await setImmediate()
  await service.dispose()
  service = f.make()
  await service.restore()
  await setImmediate()
  assert.equal(row().note?.phase, "unavailable")
  assert.equal(f.prompts.length, 3)
})

test("a conflict masks CI changes across reloads until resolved, without fetching hidden failure logs", async t => {
  const f = fixture()
  Object.assign(f.status, { ci: "failed", hasConflicts: true })
  let service = f.make()
  t.after(() => service.dispose())
  const row = () => service.sync(view).chats[0].rows[0]
  await service.observe(published("parent", true))
  await setImmediate()
  assert.equal(row().state, "conflict")
  assert.match(f.prompts[0], /"hasConflicts":true/)
  f.completions.shift()!("Resolve the conflict.")
  await setImmediate()
  await service.dispose()
  f.status.ci = "pending"
  service = f.make()
  await service.restore()
  assert.equal(row().state, "conflict")
  await setImmediate()
  assert.deepEqual(row().note, { phase: "ready", text: "Resolve the conflict." })
  assert.equal(f.prompts.length, 1)
  assert.deepEqual(f.evidence, [])
  Object.assign(f.status, { ci: "failed", hasConflicts: false })
  service.sync({ ...view, refresh: "parent" })
  await setImmediate()
  assert.equal(row().state, "bad")
  assert.deepEqual(f.evidence, ["r1"])
  assert.equal(f.prompts.length, 2)
})

test("approval changes trigger one comment per visible transition and survive a reload", async t => {
  const f = fixture()
  Object.assign(f.status, { ci: "passed", hasIssues: false, approved: false })
  let service = f.make()
  t.after(() => service.dispose())
  const row = () => service.sync(view).chats[0].rows[0]
  async function change(delta: Partial<ReviewStatus>) {
    Object.assign(f.status, delta)
    service.sync({ ...view, refresh: "parent" })
    await setImmediate()
  }
  await service.observe(published("parent", true))
  await setImmediate()
  assert.equal(row().state, "review")
  assert.match(f.prompts[0], /"approved":false/)
  f.completions.shift()!("Waiting for approval.")
  await setImmediate()
  await service.dispose()
  service = f.make()
  await service.restore()
  assert.equal(row().state, "review")
  await setImmediate()
  await change({ revision: "b" })
  assert.deepEqual(row().note, { phase: "ready", text: "Waiting for approval." })
  assert.equal(f.prompts.length, 1)
  await change({ approved: true })
  assert.equal(row().state, "ok")
  assert.match(f.prompts[1], /"approved":true/)
  await change({ approved: false })
  assert.equal(row().state, "review")
  await change({ hasIssues: true })
  await change({ approved: true })
  assert.equal(row().state, "issues")
  assert.equal(f.prompts.length, 4)
})

test("different providers never share an id; two adapters claiming one action are ambiguous", async t => {
  const f = fixture()
  const service = f.make({ ...f.adapter, instance: "different.example" })
  t.after(service.dispose)
  await service.observe(published("parent", true))
  assert.deepEqual(service.sync(view).chats, [])
  assert.equal(f.reads(), 0)
})
