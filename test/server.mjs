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
import { scanHistory } from "../src/scan.ts"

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
writeFileSync(`${home}/created`, "CR-91")
writeFileSync(`${home}/bin/corp`, `#!/bin/sh
case "$*" in
  'review create --json') printf '{"space":"shop","reviewID":"%s","outcome":"CREATED"}\\n' "$(cat "$HOME/created")";;
  'review show CR-91 --json') echo '{"space":"shop","reviewID":"CR-91","outcome":"CREATED"}';;
  'review publish CR-90 --json') echo '{"space":"shop","reviewID":"CR-90","outcome":"REVISION_PUBLISHED"}'; exit 2;;
  'review publish CR-91 --json') echo '{"space":"shop","reviewID":"CR-91","outcome":"REVISION_PUBLISHED"}';;
  'review status --space=shop --id=CR-'*' --json') cat "$HOME/\${4#--id=}";;
  'review failure --space=shop --id=CR-91 --revision=R1 --run=1.2 --json')
    echo '{"space":"shop","reviewID":"CR-91","revision":"R1","runID":"1.2","log":"Checkout timeout"}';;
  *) exit 99;;
esac
`, { mode: 0o755 })
function status(ci, { hasIssues = false, state = "OPEN", revision = "R1", runID = "1.2", reviewID = "CR-91",
  approved = false, hasConflicts = false, draft = false } = {}) {
  writeFileSync(`${home}/${reviewID}`, JSON.stringify({
    space: "shop", reviewID, title: "Pay", revision, runID, state, ci, hasIssues, approved, hasConflicts, draft,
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
  status("FAILURE", { revision: "R2", runID: "2.1" })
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
  status("SUCCESS", { hasIssues: true })
  await expect(1, "issues", parent.id)
  assert.match(JSON.stringify(comments.at(-1).messages), /Use a receipt/)
  status("SUCCESS")
  await expect(1, "review", parent.id)
  await client.location.reload({})
  await expect(1, "review")
  assert.equal(comments.length, 4)
  status("SUCCESS", { approved: true })
  await expect(1, "ok", parent.id)
  await expect(1, "ok", parent.id)
  await client.location.reload({})
  await expect(1, "ok")
  assert.equal(comments.length, 5)
  status("FAILURE", { hasIssues: true, hasConflicts: true })
  await expect(1, "conflict", parent.id)
  assert.doesNotMatch(JSON.stringify(comments.at(-1).messages), /Checkout timeout|Use a receipt/)
  status("SUCCESS", { approved: true, hasConflicts: true })
  await expect(1, "conflict", parent.id)
  assert.equal(comments.length, 6)
  status("SUCCESS", { approved: true })
  await expect(1, "ok", parent.id)
  assert.equal(comments.length, 7)
  status("SUCCESS", { draft: true, approved: true })
  await expect(1, "draft", parent.id)
  assert.match(JSON.stringify(comments.at(-1).messages), /draft/)
  assert.doesNotMatch(JSON.stringify(comments.at(-1).messages), /approved/)
  await client.location.reload({})
  await expect(1, "draft")
  status("RUNNING", { draft: true })
  await expect(1, "draft", parent.id)
  assert.equal(comments.length, 8)
  status("SUCCESS", { draft: false })
  await expect(1, "review", parent.id)
  assert.equal(comments.length, 9)
  status("MANUAL", { draft: true, hasIssues: true })
  await expect(1, "manual", parent.id)
  assert.match(JSON.stringify(comments.at(-1).messages), /ручного действия/)
  assert.doesNotMatch(JSON.stringify(comments.at(-1).messages), /Use a receipt|Checkout timeout/)
  await client.location.reload({})
  await expect(1, "manual")
  assert.equal(comments.length, 10)
  status("RUNNING")
  await expect(1, "running", parent.id)
  assert.equal(comments.length, 11)
  for (const call of comments) {
    assert.equal(call.tools?.length ?? 0, 0)
    assert.doesNotMatch(JSON.stringify(call.messages), /Private conversation marker/)
    assert.match(JSON.stringify(call.messages), /Confirm one payment per cart/)
    assert.doesNotMatch(JSON.stringify(call.messages), /Guard the retry when the app returns/)
  }
  status("SUCCESS", { state: "LANDED" })
  await expect(0, "merged", parent.id)
  assert.deepEqual(await context(parent.id), original)
  assert.deepEqual(await context(fork.id), forked)
  assert.equal((await client.session.list({})).data.length, 2)
  console.log("PASS OpenCode: external JS adapter, live edit, isolated fork, original task, approval, conflict, draft → ready, clean histories")

  // Create reviews while the adapter is absent. Fork twice and archive a
  // different parent so inherited creations cannot be filtered by dedup alone.
  async function loadAdapter(code, tools) {
    writeFileSync(`${home}/${adapter}`, code)
    await client.location.reload({})
    await expect(0)
    assert.deepEqual((await rpc.historyTools({})).tools, tools)
  }
  await loadAdapter("export default {}", [])
  async function create(chat, id) {
    writeFileSync(`${home}/created`, id)
    status("SUCCESS", { reviewID: id })
    await run(chat.id, "corp review create --json", `Original task for ${id}`)
  }
  await create(fork, "CR-92")
  const nested = await client.session.fork({ sessionID: fork.id })
  await create(nested, "CR-93")
  const archived = await client.session.fork({ sessionID: nested.id })
  await create(archived, "CR-94")
  const leaf = await client.session.fork({ sessionID: archived.id })
  await create(leaf, "CR-95")
  await client.session.update({ sessionID: archived.id, archived: true })
  await loadAdapter(source, ["shell"])
  const histories = () => Promise.all([parent, fork, nested, archived, leaf].map(chat => context(chat.id)))
  const before = await histories()
  const scan = () => scanHistory([client], AbortSignal.timeout(10_000))
  const first = await scan()
  assert.deepEqual(first, { chats: 4, added: 3, existing: 0, closed: 1, failed: 0 })
  const rows = async () => Object.fromEntries((await sync()).chats.map(c => [c.id, c.rows.map(r => r.number)]))
  const expected = { [fork.id]: ["CR-92"], [nested.id]: ["CR-93"], [leaf.id]: ["CR-95"] }
  assert.deepEqual(await rows(), expected)
  assert.deepEqual(await scan(), { ...first, added: 0, existing: 3 })
  const deadline = Date.now() + 7000
  while (Date.now() < deadline && (await sync()).chats.some(c => c.rows[0].note.phase !== "ready")) await delay(50)
  assert.equal(comments.length, 14)
  for (const id of ["CR-92", "CR-93", "CR-95"]) {
    assert.equal(comments.filter(c => JSON.stringify(c.messages).includes(`Original task for ${id}`)).length, 1)
  }
  assert.deepEqual(await histories(), before)
  await client.location.reload({})
  const reload = Date.now() + 7000
  for (;;) {
    try { await sync(); break } catch (e) {
      if (e.type !== "rpc.unavailable" || Date.now() >= reload) throw e
      await delay(50)
    }
  }
  assert.deepEqual(await rows(), expected)
  assert.equal(comments.length, 14)
  console.log("PASS /pr-init: private adapter, nested forks, archived parent, repeat scan, cached comments and unchanged histories")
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
