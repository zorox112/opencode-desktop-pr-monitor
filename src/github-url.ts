import type { ReviewRef } from "./adapter.ts"

export const repo = /^[\w.-]+\/[\w.-]+$/
export const prNumber = /^[1-9]\d*$/

export function githubUrl({ scope, id }: ReviewRef) {
  if (repo.test(scope) && prNumber.test(id)) return `https://github.com/${scope}/pull/${id}`
}
