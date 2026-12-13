import { build as bundle } from "esbuild"
import { build } from "vite"

await bundle({
  entryPoints: ["src/index.ts"],
  format: "esm",
  platform: "node",
  target: "node22",
  bundle: true,
  outfile: "dist/server.js",
})
await build()
