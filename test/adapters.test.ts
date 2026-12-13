import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loadAdapters } from "../src/load-adapters.ts"

test("standalone TS and MJS adapters load outside the package, isolating errors and duplicate ids", async t => {
  const config = await mkdtemp(join(tmpdir(), "pr-adapters-"))
  const previous = process.env.XDG_CONFIG_HOME
  t.after(async () => {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = previous
    await rm(config, { recursive: true, force: true })
  })
  process.env.XDG_CONFIG_HOME = config
  assert.deepEqual([...(await loadAdapters()).adapters.keys()], ["github.com"])
  const directory = join(config, "opencode", "pr-monitor", "adapters")
  await mkdir(directory, { recursive: true })
  const definition = (instance: string) =>
    `export default { instance: "${instance}", createTool:"create", receipt(){}, async status(){} }`
  await writeFile(join(directory, "custom.ts"), `type ID = string;\n${definition("one")}`)
  await writeFile(join(directory, "other.mjs"), definition("two"))
  await writeFile(join(directory, "bad.ts"), `throw Error("bad adapter")`)
  await writeFile(join(directory, "collision.mjs"), definition("github.com"))
  await writeFile(join(directory, "missing.ts"), "export default {}")
  const { adapters, errors } = await loadAdapters()
  assert.deepEqual([...adapters.keys()], ["github.com", "one", "two"])
  assert.equal(errors.length, 3)
})
