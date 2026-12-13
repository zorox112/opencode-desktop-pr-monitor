import assert from "node:assert/strict"
import { test } from "node:test"
import { setImmediate } from "node:timers/promises"
import { createReviewPolling } from "../src/polling.ts"
import type { ReviewStatus } from "../src/adapter.ts"

const ref = { instance: "a", scope: "repo", sessionID: "chat", id: "1" }
const clean: ReviewStatus = { state: "open", ci: "passed", hasIssues: false, revision: "a" }
test("active 30s, background 5min; a shared PR gets one request, closed PRs stop", async t => {
  t.mock.timers.enable({ apis:["Date","setTimeout"], now:1 })
  const reads: string[] = []
  let close = false
  const p = createReviewPolling(async r => {
    reads.push(r.id)
    return r.id === "1" && close ? {...clean,state:"merged"} : clean
  }, () => {})
  t.after(p.dispose)
  p.focus(["chat"])
  p.track(ref)
  p.track({...ref,sessionID:"fork"})
  p.track({...ref,sessionID:"other",id:"2"})
  await setImmediate()
  assert.deepEqual(reads.splice(0),["1","2"])
  p.focus(["fork","chat"])
  t.mock.timers.tick(29_999)
  assert.deepEqual(reads,[])
  t.mock.timers.tick(1)
  p.refresh("fork")
  await setImmediate()
  assert.deepEqual(reads.splice(0),["1"])
  p.focus([])
  t.mock.timers.tick(269_999)
  assert.deepEqual(reads,[])
  t.mock.timers.tick(1)
  await setImmediate()
  assert.deepEqual(reads.splice(0),["2"])
  close = true
  p.focus(["chat"])
  await setImmediate()
  assert.deepEqual(reads.splice(0),["1"])
  p.refresh("fork")
  t.mock.timers.tick(300_000)
  await setImmediate()
  assert.deepEqual(reads,["2"])
})

test("mutation while a request is running supersedes it and unload cancels outstanding work", async () => {
  const pending: ((s:ReviewStatus)=>void)[] = []
  const published: string[] = []
  const p = createReviewPolling(()=>new Promise(resolve=>pending.push(resolve)),(_,s)=>published.push(s!.revision))
  p.track(ref)
  p.track(ref,true)
  pending.shift()!(clean)
  await setImmediate()
  pending.shift()!({...clean,revision:"b"})
  await setImmediate()
  p.refresh("chat")
  p.dispose()
  pending.shift()!({...clean,revision:"c"})
  await setImmediate()
  assert.deepEqual(published,["b"])
})
