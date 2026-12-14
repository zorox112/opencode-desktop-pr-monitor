import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loadAdapters } from "../src/load-adapters.ts"

test("standalone JS, TS and MJS adapters load outside the package, isolating errors and duplicate ids", async t => {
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
  await writeFile(join(directory, "team.js"), definition("three"))
  await writeFile(join(directory, "bad.ts"), `throw Error("bad adapter")`)
  await writeFile(join(directory, "collision.mjs"), definition("github.com"))
  await writeFile(join(directory, "missing.ts"), "export default {}")
  const { adapters, errors } = await loadAdapters()
  assert.deepEqual([...adapters.keys()], ["github.com", "one", "two", "three"])
  assert.equal(errors.length, 3)
})

test("adapterPath loads only the named file, once, and resolves relative paths from the global config", async t => {
  const config = await mkdtemp(join(tmpdir(), "pr-adapter-path-"))
  const previous = process.env.XDG_CONFIG_HOME
  t.after(async () => {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = previous
    await rm(config, { recursive: true, force: true })
  })
  process.env.XDG_CONFIG_HOME = config
  const folder = join(config, "opencode", "pr-monitor", "adapters")
  await mkdir(folder, { recursive: true })
  const file = join(config, "СКВ команды.js")
  const definition = `export default { instance: "team", createTool:"create", receipt(){}, async status(){} }`
  await writeFile(file, definition)
  await writeFile(join(config, "unused.js"), `throw Error("should not be loaded")`)
  const external = await loadAdapters(file)
  assert.deepEqual(external.errors, [])
  assert.deepEqual([...external.adapters.keys()], ["github.com", "team"])
  assert.equal((await loadAdapters("../СКВ команды.js")).version, external.version)
  for (const invalid of ["missing.js", "https://example.com/remote.mjs", "bad.json", 7]) {
    const result = await loadAdapters(invalid)
    assert.equal(result.errors.length, 1)
    assert.deepEqual([...result.adapters.keys()], ["github.com"])
  }
  await writeFile(join(folder, "local.js"), definition)
  await symlink(join(folder, "local.js"), join(config, "linked.js"))
  const same = await loadAdapters(join(config, "linked.js"))
  assert.deepEqual(same.errors, [])
  assert.deepEqual([...same.adapters.keys()], ["github.com", "team"])
  const selected = await loadAdapters(file)
  assert.equal(selected.adapters.get("team"), external.adapters.get("team"))
  assert.equal(selected.errors.length, 1)
})
