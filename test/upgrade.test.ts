import assert from "node:assert/strict"
import { mkdtemp, mkdir, rename, rm, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { setImmediate } from "node:timers/promises"
import { build } from "esbuild"
import type { Snapshot } from "../src/rpc.ts"

test("overlapping package upgrades replace a shared scheduler once and preserve cached notes", async t => {
  const dir = await mkdtemp(join(tmpdir(), "pr-upgrade-"))
  const previous = process.env.XDG_CONFIG_HOME
  process.env.XDG_CONFIG_HOME = dir
  const cleanups = new Set<() => Promise<void>>()
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup()
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = previous
    await rm(dir, { recursive: true, force: true })
  })
  const folder = join(dir, "opencode/pr-monitor/adapters")
  await mkdir(folder, { recursive: true })
  const status = { revision: "a", state: "open", ci: "passed", hasIssues: false }
  const link = { sessionID: "one", instance: "private", scope: "shop", id: "42", createdIn: "m1" }
  const bundle = await build({ entryPoints: ["src/index.ts"], platform: "node", format: "esm", bundle: true, write: false })
  async function version(n: number) {
    const file = join(dir, `release-${n}.mjs`)
    await writeFile(file, bundle.outputFiles[0].contents)
    if (n > 1) await rename(join(folder, "1.mjs"), join(dir, "retired.mjs"))
    await writeFile(join(folder, `${n}.mjs`), `export default {
      instance:"private", createTool:"create", receipt(){}, url:()=>"https://review.example/v${n}/42",
      async status(){ return ${JSON.stringify(status)} }
    }`)
    return (await import(file)).default
  }
  let restores = 0
  async function mount(plugin: Awaited<ReturnType<typeof version>>, adapterPath?: string) {
    let sync!: (input: { window: string; active: string }) => Promise<Snapshot>
    const cleanup = await plugin.setup({
      options: { adapterPath }, tool: { hook() {} },
      rpc: { register(_: unknown, methods: { sync: typeof sync }) {
        sync = methods.sync
        return { events: { async emit() {} } }
      } },
      storage: {
        async scan() { restores++; return { entries: [{ value: link }] } },
        async get(key: string) { if (key.startsWith("status/")) return { ...status, comment: "Cached" } },
        async set() {},
      },
    })
    cleanups.add(cleanup)
    await setImmediate()
    return async () => (await sync({ window: "desktop", active: "" })).chats[0].rows[0]
  }
  const first = await mount(await version(1))
  assert.equal((await first()).url, "https://review.example/v1/42")
  const next = await version(2)
  const views = await Promise.all([mount(next), mount(next)])
  for (const read of [first, ...views]) {
    const row = await read()
    assert.equal(row.url, "https://review.example/v2/42")
    assert.deepEqual(row.note, { phase: "ready", text: "Cached" })
  }
  assert.equal(restores, 2)

  // Reload one location while the others are still serving the old configuration.
  await rename(join(folder, "2.mjs"), join(dir, "retired2.mjs"))
  const adapterPath = join(dir, "Private review.js")
  const change = (route: string) => writeFile(adapterPath, `export default {
    instance:"private", createTool:"create", receipt(){}, url:()=>"https://review.example/${route}/42",
    async status(){ return ${JSON.stringify(status)} }
  }`)
  await change("external")
  // Keep the two writes distinct even on filesystems with coarse timestamps.
  await utimes(adapterPath, 1, 1)
  const external = await mount(next, adapterPath)
  assert.equal((await first()).url, "https://review.example/external/42")
  await change("reloaded")
  await Promise.all([mount(next, adapterPath), mount(next, adapterPath)])
  for (const read of [first, ...views, external]) {
    const row = await read()
    assert.equal(row.url, "https://review.example/reloaded/42")
    assert.deepEqual(row.note, { phase: "ready", text: "Cached" })
  }
  assert.equal(restores, 4)
})
