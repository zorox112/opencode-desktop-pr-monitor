import { test } from "node:test"
import assert from "node:assert/strict"
import type { SessionMessageInfo } from "@opencode/client"
import { taskContext } from "../src/task-context.ts"
import { createMonitor } from "../src/monitor.ts"
import { reviewKey } from "../src/adapter.ts"
import { githubAdapter } from "../src/github.ts"

const link = { instance: "github.com", scope: "shop/app", id: "42", sessionID: "parent" }
const status = { revision: "5f19029".padEnd(40, "a"), branch: "qr", state: "open", ci: "failed" } as const
const signal = new AbortController().signal
const user = (text: string): SessionMessageInfo => ({ type: "user", id: "user", time: { created: 0 }, text })
function shell(created: number, command: string, text: string, exit = 0): SessionMessageInfo {
  const time = { created }
  return {
    type: "assistant", id: `m${created}`, time, agent: "build", model: { id: "test", providerID: "test" },
    content: [{ type: "tool", name: "shell", id: "call", time, state: {
      status: "completed", input: { command }, content: [{ type: "text", text }], metadata: { exit },
    } }],
  }
}

test("restore only creations: exclude copied receipts, pushes and views, preserve cached notes and genuine fork PRs", async t => {
  const url = "https://github.com/shop/app/pull/42"
  const parent = [
    user("Different untracked PR"), shell(1, "gh pr create", url + "1"),
    user("A view"), shell(2, "gh pr view 42", url),
    user("Failed creation"), shell(3, "gh pr create", url, 1),
    user("1. qr-retry — Retry on failure\n2. qr — Refresh the code"), shell(4, "gh pr create", url),
    user("An unrelated new task"),
  ]
  const fork = [
    ...parent,
    user("Keep the cart ID"), shell(6, "git push", "To github.com:shop/app.git\n  cc4e77e..5f19029  HEAD -> qr\n"),
    user("Another PR"), shell(7, "gh pr create", "https://github.com/shop/app/pull/43"),
    shell(8, "gh pr view 44", "https://github.com/shop/app/pull/44"),
  ]
  const saved = new Map<string, unknown>()
  for (const value of [{ ...link, sessionID: "fork" }, { ...link, sessionID: "fork", id: "43" },
    { ...link, sessionID: "fork", id: "44", updatedIn: "m6" }, link]) {
    saved.set(`links/v1/${value.sessionID}/${reviewKey(value)}`, value)
    saved.set(`status/v1/${reviewKey(value)}`, { ...status, comment: `Cached ${value.id}` })
  }
  const reads: string[] = []
  const polled: string[] = []
  const session = {
    get: async ({ sessionID }: { sessionID: string }) => ({ time: { created: 5 }, fork: sessionID === "fork" }),
    context: async ({ sessionID }: { sessionID: string }) => {
      reads.push(sessionID)
      if (sessionID === "parent" && reads.filter(id => id === sessionID).length === 1) throw Error("History offline")
      return sessionID === "parent" ? parent : fork
    },
  }
  const ctx = { session, options: {}, storage: {
    async scan({ prefix }: { prefix: string }) {
      return { entries: [...saved].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value })) }
    },
    async get(key: string) { return saved.get(key) },
    async set(key: string, value: unknown) { saved.set(key, value) },
    async remove(key: string) { saved.delete(key) },
  } } as unknown as Parameters<typeof createMonitor>[0]
  const adapter = githubAdapter()
  adapter.status = async ref => { polled.push(ref.id); return status }
  const make = () => createMonitor(ctx, new Map([[adapter.instance, adapter]]), () => {})
  let monitor = make()
  t.after(() => monitor.dispose())
  await monitor.restore()
  assert.deepEqual(polled.splice(0), ["43"])
  assert.ok(saved.has(`status/v1/${reviewKey(link)}`)) // Parent still needs the shared comment.
  assert.ok(!saved.has(`status/v1/${reviewKey({ ...link, id: "44" })}`)) // Only a discarded link.
  for (let n = 0; n < 2; n++) {
    await monitor.dispose()
    monitor = make()
    await monitor.restore()
    const { chats } = monitor.sync({ window: "desktop", active: "" })
    assert.deepEqual(chats.map(c => [c.id, c.rows.map(r => r.number)]), [["fork", ["#43"]], ["parent", ["#42"]]])
    assert.deepEqual(chats[1].rows[0].note, { phase: "ready", text: "Cached 42" })
    assert.deepEqual(polled.splice(0).sort(), ["42", "43"])
  }
  assert.deepEqual(reads, ["fork", "parent", "parent"])
  const original = saved.get(`links/v1/parent/${reviewKey(link)}`) as typeof link
  assert.equal(await taskContext(session, original, status, signal), "2. qr — Refresh the code")
})

test("context comes only from the creation turn, is bounded and ignores later fixes", async () => {
  const context = async () => [
    user("Skip ```private``` retry\nTOKEN=hidden\n" + "x".repeat(900)), shell(1, "gh pr create", "https://github.com/shop/app/pull/42"),
    user("Keep one payment"), shell(2, "git push", ""),
    user("Do not include the next task"),
  ]
  const result = await taskContext({ context }, { ...link, createdIn: "m1" }, status, signal)
  assert.equal(result?.length, 400)
  assert.match(result, /^Skip retry x+$/)
  assert.equal(await taskContext({ context }, { ...link, createdIn: "deleted" }, status, signal), undefined)
})
