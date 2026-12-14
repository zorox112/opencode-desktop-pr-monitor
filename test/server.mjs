// Real OpenCode server, temporary profile, scripted model, and a non-Git CLI.
import { OpenCode } from "@opencode/client"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { monitor } from "../src/rpc.ts"

const binary = process.env.OPENCODE_BIN ?? "/Applications/OpenCode.app/Contents/Resources/opencode-cli"
const plugin = resolve(process.env.PLUGIN_DIR ?? ".")
const home = mkdtempSync(resolve(tmpdir(), "opencode-monitor-"))
const config = `${home}/config/opencode`
const folder = `${config}/pr-monitor/adapters`
const adapter = "My Tools/Ревью команды.js"
const source = readFileSync(`${plugin}/examples/corp-adapter.js`, "utf8")
mkdirSync(folder, { recursive: true })
mkdirSync(`${home}/bin`)
mkdirSync(`${home}/My Tools`)
writeFileSync(`${home}/${adapter}`, source)
writeFileSync(`${folder}/bad.mjs`, "export default {}")
writeFileSync(`${home}/bin/corp`, `#!/bin/sh
case "$*" in
  'review create --json') echo '{"space":"shop","reviewID":"CR-91","outcome":"CREATED"}';;
  'review show CR-91 --json') echo '{"space":"shop","reviewID":"CR-91","outcome":"CREATED"}';;
  'review publish CR-90 --json') echo '{"space":"shop","reviewID":"CR-90","outcome":"REVISION_PUBLISHED"}'; exit 2;;
  'review publish CR-91 --json') echo '{"space":"shop","reviewID":"CR-91","outcome":"REVISION_PUBLISHED"}';;
  'review status --space=shop --id=CR-91 --json') cat "$HOME/review";;
  'review failure --space=shop --id=CR-91 --revision=R1 --run=1.2 --json')
    echo '{"space":"shop","reviewID":"CR-91","revision":"R1","runID":"1.2","log":"Checkout timeout"}';;
  *) exit 99;;
esac
`, { mode: 0o755 })
function status(ci, hasIssues = false, state = "OPEN", revision = "R1", runID = "1.2") {
  writeFileSync(`${home}/review`, JSON.stringify({
    space: "shop", reviewID: "CR-91", title: "Pay", revision, runID, state, ci, hasIssues,
    issueSummary: "Use a receipt",
  }))
}

const commands = []
const comments = []
let serial = 0
const model = createServer(async (req, res) => {
  if (req.url !== "/v1/chat/completions") return res.writeHead(404).end()
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = JSON.parse(Buffer.concat(chunks))
  const background = JSON.stringify(body.messages).includes("короткий комментарий")
  if (background) comments.push(body)
  const command = !background && commands.shift()
  const content = `Comment ${comments.length}`
  const base = { model: "fixture", created: Math.floor(Date.now() / 1000), id: `chatcmpl-${++serial}` }
  if (!body.stream) {
    res.setHeader("content-type", "application/json")
    return res.end(JSON.stringify({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] }))
  }
  res.writeHead(200, { "content-type": "text/event-stream" })
  const send = (delta, finish_reason = null) => res.write("data: " + JSON.stringify({
    ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }],
  }) + "\n\n")
  if (command) send({ role: "assistant", tool_calls: [
    { index: 0, id: `call_${serial}`, type: "function", function: { name: "shell", arguments: JSON.stringify({ command }) } },
  ] })
  else send({ role: "assistant", content })
  send({}, command ? "tool_calls" : "stop")
  res.end("data: [DONE]\n\n")
})

model.listen(0, "127.0.0.1")
await once(model, "listening")
writeFileSync(`${config}/opencode.json`, JSON.stringify({
  model: "fixture/fixture", plugins: [{ package: plugin, options: { taskContext: true, adapterPath: `~/${adapter}` } }],
  policies: [{ action: "provider.use", resource: "*", effect: "deny" }, { action: "provider.use", resource: "fixture", effect: "allow" }],
  providers: { fixture: {
    env: ["FIXTURE_KEY"], package: "@opencode/ai/providers/openai-compatible",
    settings: { baseURL: `http://127.0.0.1:${model.address().port}/v1` },
    models: { fixture: { type: "chat", name: "Fixture", limit: { context: 64000, output: 8192 } } },
  } },
}))
const child = spawn(binary, ["serve", "--port", "0", "--hostname", "127.0.0.1"], {
  cwd: home, env: {
    HOME: home, TMPDIR: home, PATH: `${home}/bin:/bin`, SHELL: "/bin/sh", FIXTURE_KEY: "local",
    XDG_CONFIG_HOME: `${home}/config`, XDG_DATA_HOME: `${home}/data`, XDG_STATE_HOME: `${home}/state`, XDG_CACHE_HOME: `${home}/cache`,
  },
})
child.stderr.resume()
async function connect() {
  let log = ""
  for await (const data of child.stdout.iterator({ destroyOnReturn: false })) {
    log += data
    const password = log.match(/server password (\S+)/)?.[1]
    const baseUrl = log.match(/listening on (\S+)/)?.[1]
    if (password && baseUrl) return OpenCode.make({
      baseUrl, headers: { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}` },
    })
  }
  throw Error("OpenCode did not start")
}
const timeout = setTimeout(() => child.kill(), 60_000)
try {
  const client = await connect()
  const parent = await client.session.create({
    title: "Payment", location: { directory: home }, model: { id: "fixture", providerID: "fixture" },
  })
  async function run(sessionID, command, text = "Private conversation marker") {
    commands.push(command)
    await client.session.prompt({ sessionID, text })
    await client.experimental.session.wait({ sessionID })
    assert.equal(commands.length, 0)
  }
  const rpc = client.rpc(monitor)
  const context = sessionID => client.session.context({ sessionID })
  const sync = refresh => rpc.sync({ window: "test", active: parent.id, language: "ru", refresh })
  async function expect(n, state, refresh) {
    const deadline = Date.now() + 7000
    while (Date.now() < deadline) {
      try {
        const { chats } = await sync(refresh)
        refresh = undefined
        if (chats.length === n && chats.every(chat => !chat.refreshing && chat.rows.length === 1 &&
          chat.rows[0].number === "CR-91" && chat.rows[0].state === state && chat.rows[0].note?.phase === "ready")) return
      } catch (e) {
        if (e.type !== "rpc.unavailable") throw e
      }
      await delay(50)
    }
    assert.fail(`Expected ${n} ${state} chats: ${JSON.stringify(await sync())}`)
  }
  status("FAILURE")
  await run(parent.id, "corp review create --json", "Confirm one payment per cart.\nAPI_KEY=Private conversation marker")
  const original = await context(parent.id)
  await expect(1, "bad")
  assert.equal((await sync()).chats[0].rows[0].url, "https://review.corp.example/shop/reviews/CR-91")
  assert.match(JSON.stringify(comments[0].messages), /Checkout timeout/)
  assert.match(JSON.stringify(comments[0].messages), /Confirm one payment per cart/)
  const fork = await client.session.fork({ sessionID: parent.id })
  await run(fork.id, "corp review show CR-91 --json")
  await run(fork.id, "corp review publish CR-90 --json")
  assert.deepEqual((await sync()).chats.map(c => c.id), [parent.id])
  status("FAILURE", false, "OPEN", "R2", "2.1")
  await run(fork.id, "corp review publish CR-91 --json", "Guard the retry when the app returns.")
  await run(fork.id, "corp review show CR-91 --json")
  const forked = await context(fork.id)
  await expect(1, "bad", parent.id)
  assert.deepEqual((await sync()).chats.map(c => c.id), [parent.id])
  assert.equal(comments.length, 1)
  writeFileSync(`${home}/${adapter}`, source.replace("/reviews/", "/changes/"))
  await client.location.reload({})
  await expect(1, "bad")
  assert.equal((await sync()).chats[0].rows[0].url, "https://review.corp.example/shop/changes/CR-91")
  assert.equal(comments.length, 1)
  status("RUNNING")
  await expect(1, "running", parent.id)
  status("SUCCESS", true)
  await expect(1, "issues", parent.id)
  assert.match(JSON.stringify(comments.at(-1).messages), /Use a receipt/)
  status("SUCCESS")
  await expect(1, "ok", parent.id)
  await expect(1, "ok", parent.id)
  await client.location.reload({})
  await expect(1, "ok")
  assert.equal(comments.length, 4)
  for (const call of comments) {
    assert.equal(call.tools?.length ?? 0, 0)
    assert.doesNotMatch(JSON.stringify(call.messages), /Private conversation marker/)
    assert.match(JSON.stringify(call.messages), /Confirm one payment per cart/)
    assert.doesNotMatch(JSON.stringify(call.messages), /Guard the retry when the app returns/)
  }
  status("SUCCESS", false, "LANDED")
  await expect(0, "merged", parent.id)
  assert.deepEqual(await context(parent.id), original)
  assert.deepEqual(await context(fork.id), forked)
  assert.equal((await client.session.list({})).data.length, 2)
  console.log("PASS OpenCode: external JS adapter, live edit, creation only, isolated fork, original task, 4 status-only generations, merge and clean histories")
} finally {
  clearTimeout(timeout)
  if (child.exitCode === null && child.signalCode === null) {
    const ended = once(child, "exit")
    child.kill()
    await ended
  }
  model.closeAllConnections()
  model.close()
  rmSync(home, { recursive: true, force: true })
}
