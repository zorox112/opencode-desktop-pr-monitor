import assert from "node:assert/strict"
import { test } from "node:test"
import { setImmediate } from "node:timers/promises"
import type { OpenCodeClient, SessionInfo, SessionMessageInfo } from "@opencode/client"
import { githubAdapter } from "../src/github.ts"
import { recordedCalls, type HistoryBatch } from "../src/history.ts"
import { createMonitor } from "../src/monitor.ts"
import { scanHistory } from "../src/scan.ts"

const signal = new AbortController().signal
const chat = (id: string, created = 0, parent?: string) =>
  ({ id, time: { created }, ...(parent && { fork: { sessionID: parent } }) }) as SessionInfo
const url = (id: number) => `https://github.com/acme/shop/pull/${id}`
function creation(created: number, pr: number, command = "gh pr create", exit = 0): SessionMessageInfo {
  const time = { created }
  return {
    type: "assistant", id: `m${created}`, time, agent: "build", model: { id: "fixture", providerID: "test" },
    content: [{ type: "tool", name: "shell", time, id: "call", state: {
      status: "completed", input: { command }, content: [{ type: "text", text: url(pr) }], metadata: { exit },
    } }],
  }
}

function fixture(chats: SessionInfo[], taskContext = false) {
  const saved = new Map<string, unknown>()
  const requested: string[] = []
  const prompts: string[] = []
  const github = githubAdapter()
  github.status = async ref => {
    requested.push(ref.id)
    await setImmediate()
    if (ref.id === "9") throw Error("offline")
    return {
      state: ref.id === "7" ? "merged" : ref.id === "8" ? "closed" : "open",
      title: `PR ${ref.id}`, ci: "pending", revision: "a",
    }
  }
  const ctx = {
    options: { taskContext },
    session: {
      get: async ({ sessionID }: { sessionID: string }) => chats.find(c => c.id === sessionID),
      context: async () => [{ type: "user", text: "After compaction" }],
    },
    storage: {
      async set(key: string, value: unknown) { saved.set(key, structuredClone(value)) },
    },
    experimental: { generate: { text: async ({ prompt }: { prompt: string }) => {
      prompts.push(prompt)
      return { text: "Checking CI" }
    } } },
  } as unknown as Parameters<typeof createMonitor>[0]
  const service = createMonitor(ctx, new Map([[github.instance, github]]), () => {})
  const rows = () => service.sync({ window: "desktop", active: "" }).chats.map(c => [c.id, c.rows.map(r => r.number)])
  return { service, requested, saved, prompts, rows }
}

test("manual init reads paged history before compaction, skipping archives, subagents and copies at every fork", async t => {
  const parent = chat("parent")
  const fork = chat("fork", 20, parent.id)
  const nested = chat("nested", 30, fork.id)
  const archived = { ...chat("archive"), time: { created: 0, updated: 1, archived: 2 } }
  const orphan = chat("orphan", 40, archived.id)
  const subagent = { ...chat("child"), parentID: parent.id }
  const unreadable = chat("broken")
  const chats = [nested, archived, subagent, unreadable, fork, orphan, parent]
  const f = fixture(chats)
  t.after(f.service.dispose)
  const pages = new Map<string, SessionMessageInfo[]>([
    ["nested", [creation(31, 3), creation(21, 2), creation(1, 1)]],
    ["fork", [creation(23, 1, "git push"), creation(21, 2), creation(20, 6), creation(1, 1)]],
    ["orphan", [creation(41, 4), creation(39, 5)]],
    ["parent", [creation(12, 6, "gh pr view 6"), creation(11, 6, "gh pr create", 1), creation(10, 7)]],
    ["older", [creation(9, 8), creation(8, 9), creation(1, 1)]],
  ])
  const reads: string[] = []
  const queries: unknown[] = []
  const received: string[] = []
  const client = {
    session: { list: async ({ cursor, archived, parentID }: { cursor?: string; archived: boolean; parentID: null }) => {
      queries.push([archived, parentID])
      return cursor ? { data: chats.slice(4), cursor: {} } : { data: chats.slice(0, 5), cursor: { next: "next" } }
    } },
    message: { list: async ({ sessionID, cursor, order }: { sessionID: string; cursor?: string; order?: string }) => {
      const key = cursor ?? sessionID
      reads.push(key)
      if (cursor && order) throw Error("Cursor cannot be combined with order")
      const data = pages.get(key)
      if (!data) throw Error("History unavailable")
      return { data, cursor: { next: key === "parent" ? "older" : sessionID === "parent" ? undefined : "inherited" } }
    } },
    rpc: () => ({
      historyTools: f.service.historyTools,
      importHistory: (batch: HistoryBatch) => {
        received.push(...batch.calls.map(c => c.messageID))
        return f.service.importHistory(batch, signal)
      },
    }),
  } as unknown as OpenCodeClient
  const result = await scanHistory([client], signal)
  assert.deepEqual(result, { chats: 4, added: 4, existing: 0, closed: 2, failed: 2 })
  assert.deepEqual(queries, [[false, null], [false, null]])
  assert.deepEqual(reads, ["nested", "broken", "fork", "orphan", "parent", "older"])
  assert.deepEqual(received, ["m31", "m21", "m41", "m10", "m9", "m8", "m1"])
  assert.deepEqual(f.rows(), [["nested", ["#3"]], ["fork", ["#2"]], ["orphan", ["#4"]], ["parent", ["#1"]]])
  assert.equal(f.prompts.length, 4)
  assert.deepEqual(f.requested.splice(0), ["3", "2", "4", "7", "8", "9", "1"])
  assert.deepEqual(await scanHistory([client], signal), { ...result, added: 0, existing: 4 })
  assert.deepEqual(f.requested, ["7", "8", "9"])
  assert.equal(f.prompts.length, 4)
  assert.equal([...f.saved.keys()].filter(k => k.startsWith("links/")).length, 4)
  assert.doesNotMatch(JSON.stringify([...f.saved]), /gh pr create|https:|acme\/shop\/pull/)
})

test("the server rechecks archives and fork times, and two windows import a matching MCP receipt only once", async t => {
  const fork = chat("fork", 2, "archived")
  const archived = { ...chat("archived"), time: { created: 0, updated: 3, archived: 3 } }
  const f = fixture([fork, archived])
  t.after(f.service.dispose)
  const message = creation(3, 42)
  if (message.type !== "assistant") assert.fail()
  const part = message.content[0]
  if (part.type !== "tool" || part.state.status !== "completed") assert.fail()
  part.name = "github_create_pull_request"
  part.state.input = { owner: "Acme", repo: "shop", head: "feature", base: "main" }
  part.state.content = [{ type: "text", text: JSON.stringify({ html_url: url(42) }) }]
  const [call] = recordedCalls(fork, [message])
  const batch = { sessionID: fork.id, calls: [call] }
  await f.service.importHistory({ ...batch, sessionID: archived.id }, signal)
  await f.service.importHistory({ ...batch, calls: [{ ...call, created: 1 }] }, signal)
  assert.deepEqual(f.requested, [])
  const results = await Promise.all([f.service.importHistory(batch, signal), f.service.importHistory(batch, signal)])
  assert.equal(results[0].added + results[1].added, 1)
  assert.equal(results[0].existing + results[1].existing, 1)
  assert.deepEqual(f.requested, ["42"])
  assert.deepEqual(f.rows(), [["fork", ["#42"]]])
  assert.equal(f.prompts.length, 1)
})

test("opted-in init can recover a task outside the current context without storing user text", async t => {
  const fork = chat("fork", 10, "parent")
  const f = fixture([fork], true)
  t.after(f.service.dispose)
  const user = (created: number, text: string) => ({ type: "user", time: { created }, text })
  const client = {
    session: { list: async () => ({ data: [fork], cursor: {} }) },
    message: { list: async ({ type, cursor }: { type: string; cursor?: string }) => {
      if (type === "assistant") return { data: [creation(21, 3), creation(15, 2), creation(11, 1)], cursor: {} }
      if (!cursor) return { data: [user(22, "Later task"), user(20, "Add receipt")], cursor: { next: "older" } }
      return { data: [user(12, "Fix retry\nTOKEN=hidden"), user(9, "Parent task")], cursor: {} }
    } },
    rpc: () => ({
      historyTools: f.service.historyTools,
      importHistory: (batch: HistoryBatch) => f.service.importHistory(batch, signal),
    }),
  } as unknown as OpenCodeClient
  assert.equal((await scanHistory([client], signal)).added, 3)
  await setImmediate()
  assert.match(f.prompts[0], /Add receipt/)
  assert.match(f.prompts[1], /Fix retry/)
  assert.doesNotMatch(f.prompts[2], /"task"/)
  assert.doesNotMatch(f.prompts.join(" "), /After compaction|Later task|Parent task|hidden/)
  assert.doesNotMatch(JSON.stringify([...f.saved]), /Add receipt|Fix retry|hidden/)
})

test("archiving or stopping during a provider check prevents late rows and model calls", async t => {
  const active = chat("active")
  const f = fixture([active])
  t.after(f.service.dispose)
  const batch = { sessionID: active.id, calls: [...recordedCalls(active, [creation(10, 1)])] }
  const stop = new AbortController()
  const cancelled = f.service.importHistory(batch, stop.signal)
  const archived = f.service.importHistory(batch, signal)
  await setImmediate()
  assert.deepEqual(f.requested, ["1"])
  stop.abort()
  active.time.archived = 12
  await assert.rejects(cancelled, { name: "AbortError" })
  assert.equal((await archived).added, 0)
  assert.deepEqual(f.rows(), [])
  assert.equal(f.saved.size, 0)
  assert.equal(f.prompts.length, 0)
})
