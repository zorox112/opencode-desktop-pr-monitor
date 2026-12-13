import { test } from "node:test"
import assert from "node:assert/strict"
import type { SessionMessageInfo } from "@opencode/client"
import { taskContext } from "../src/task-context.ts"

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

test("legacy links use only matching writes, the right task in a batch and the current head in the fork", async () => {
  const url = "https://github.com/shop/app/pull/42"
  const parent = [
    user("Wrong PR"), shell(1, "gh pr create", url + "1"),
    user("A view"), shell(2, "gh pr view 42", url),
    user("Failed creation"), shell(3, "gh pr create", url, 1),
    user("1. qr-retry — Retry on failure\n2. qr — Refresh the code"), shell(4, "gh pr create", url),
    user("An unrelated new task"),
  ]
  const push = "To github.com:shop/app.git\n  cc4e77e..5f19029  HEAD -> qr\n"
  const fork = [
    user("Keep the cart ID"), shell(5, "git push", push),
    user("Unrelated change"), shell(6, "git push", push.replace("5f19029", "1234567")),
    user("Different branch"), shell(7, "git push", push.replace("qr", "qr-retry")),
  ]
  const session = { context: async ({ sessionID }: { sessionID: string }) => sessionID === "parent" ? parent : fork }
  const result = await taskContext(session, [{ ...link, sessionID: "fork" }, link], status, signal)
  assert.deepEqual(result, { original: "2. qr — Refresh the code", update: "Keep the cart ID" })
})

test("a later fix in the original chat preserves legacy creation context and bounds user text", async () => {
  const context = async () => [
    user("Keep one payment"), shell(1, "gh pr create", "https://github.com/shop/app/pull/42"),
    user("Skip ```private``` retry\nTOKEN=hidden\n" + "x".repeat(900)), shell(2, "git push", ""),
    user("Do not include the next task"),
  ]
  const result = await taskContext({ context }, [{ ...link, updatedIn: "m2" }], status, signal)
  assert.equal(result?.original, "Keep one payment")
  assert.equal(result.update?.length, 400)
  assert.match(result.update, /^Skip retry x+$/)
  assert.equal(await taskContext({ context }, [{ ...link, createdIn: "deleted" }], status, signal), undefined)
})
