import { readdir, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import type { ReviewAdapter } from "./adapter.ts"
import { github } from "./github.ts"

function isAdapter(value: unknown): value is ReviewAdapter {
  if (!value || typeof value !== "object") return false
  const a = value as Partial<ReviewAdapter>
  const name = (v: unknown) => typeof v === "string" && v.trim().length > 0
  const tools = (v: unknown) => name(v) || (Array.isArray(v) && v.length > 0 && v.every(name))
  return name(a.instance) && tools(a.createTool) && (a.updateTool === undefined || tools(a.updateTool)) &&
    typeof a.receipt === "function" && typeof a.status === "function" &&
    (a.url === undefined || typeof a.url === "function") &&
    (a.evidence === undefined || typeof a.evidence === "function")
}

export async function loadAdapters() {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  const directory = join(config, "opencode", "pr-monitor", "adapters")
  const adapters = new Map<string, ReviewAdapter>([[github.instance, github]])
  const errors: string[] = []
  const files = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") errors.push(error.message)
    return []
  })

  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!file.isFile() || !/^[\w-]+\.(ts|mjs)$/.test(file.name)) continue
    try {
      const path = join(directory, file.name)
      // Bun в OpenCode 2.4.2 сохраняет ключ версии у абсолютного пути, но теряет его у file://.
      const version = (await stat(path)).mtimeMs
      const adapter: unknown = (await import(`${path}?v=${version}`)).default
      if (!isAdapter(adapter)) throw new Error("Ожидается export default с интерфейсом ReviewAdapter")
      if (adapters.has(adapter.instance)) throw new Error(`Повторный instance: ${adapter.instance}`)
      adapters.set(adapter.instance, adapter)
    } catch (error) {
      errors.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { adapters, errors }
}
