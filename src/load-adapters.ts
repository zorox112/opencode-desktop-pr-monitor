import { readdir, realpath, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import type { ReviewAdapter } from "./adapter.ts"
import { github } from "./github.ts"

function isAdapter(value: unknown): value is ReviewAdapter {
  if (!value || typeof value !== "object") return false
  const a = value as Partial<ReviewAdapter>
  const name = (v: unknown) => typeof v === "string" && v.trim().length > 0
  const tools = (v: unknown) => name(v) || (Array.isArray(v) && v.length > 0 && v.every(name))
  return name(a.instance) && tools(a.createTool) &&
    typeof a.receipt === "function" && typeof a.status === "function" &&
    (a.url === undefined || typeof a.url === "function") &&
    (a.evidence === undefined || typeof a.evidence === "function")
}

export async function loadAdapters(adapterPath?: unknown) {
  const config = resolve(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode")
  const directory = join(config, "pr-monitor", "adapters")
  const adapters = new Map<string, ReviewAdapter>([[github.instance, github]])
  const errors: string[] = []
  const paths = new Set<string>()
  // Resolve relative paths against the global config, never the active project.
  if (adapterPath !== undefined) {
    if (typeof adapterPath !== "string" || !/\.(js|mjs|ts)$/.test(adapterPath)) {
      errors.push("adapterPath: ожидается путь к файлу .js, .mjs или .ts")
    } else {
      paths.add(adapterPath.startsWith("~/") ? join(homedir(), adapterPath.slice(2)) : resolve(config, adapterPath))
    }
  }

  const files = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") errors.push(error.message)
    return []
  })
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (file.isFile() && /^[\w-]+\.(js|mjs|ts)$/.test(file.name)) paths.add(join(directory, file.name))
  }

  const versions = new Map<string, number>()
  for (const file of paths) {
    try {
      const path = await realpath(file)
      if (versions.has(path)) continue
      const info = await stat(path)
      if (!info.isFile()) throw new Error("Ожидается файл адаптера")
      // Bun в OpenCode 2.4.2 сохраняет ключ версии у абсолютного пути, но теряет его у file://.
      const source = process.versions.bun ? path : pathToFileURL(path).href
      const adapter: unknown = (await import(`${source}?v=${info.mtimeMs}`)).default
      if (!isAdapter(adapter)) throw new Error("Ожидается export default с интерфейсом ReviewAdapter")
      if (adapters.has(adapter.instance)) throw new Error(`Повторный instance: ${adapter.instance}`)
      versions.set(path, info.mtimeMs)
      adapters.set(adapter.instance, adapter)
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { adapters, errors, version: JSON.stringify([...versions]) }
}
