import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import "./build.mjs"
import manifest from "../package.json" with { type: "json" }

// The server is self-contained and Desktop supplies the GUI runtime.
const { name, type, exports, files } = manifest
// The workflow run number is stable across retries and advances for new builds.
const version = process.env.RELEASE_BUILD
  ? manifest.version.replace(/\d+$/, process.env.RELEASE_BUILD)
  : manifest.version
const stage = mkdtempSync("dist/zip-")
try {
  const folder = join(stage, name)
  mkdirSync(folder)
  writeFileSync(join(folder, "package.json"), JSON.stringify({ name, version, type, exports }, null, 2) + "\n")
  for (const file of [...files, "README.md", "README.ru.md"]) cpSync(file, join(folder, file), { recursive: true })
  const output = `dist/${name}.zip`
  writeFileSync(output, execFileSync("zip", ["-qXr", "-", name], { cwd: stage }))
  console.log(output)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
