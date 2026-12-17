import { chromium } from "playwright-core"
import assert from "node:assert/strict"
import { build } from "esbuild"
import { readFileSync } from "node:fs"

const tree = process.env.TREE_BUNDLE
const bundle = await build({
  entryPoints: ["test/desktop.js"], bundle: true, write: false, platform: "browser", conditions: ["browser", "import"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "tree", setup(builder) {
    builder.onResolve({ filter: /^optional-tree$/ }, () => ({ path: "tree", namespace: "fixture" }))
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
      contents: tree ? readFileSync(tree, "utf8") : "export default null",
      resolveDir: process.cwd(),
    }))
  } }],
})

const browser = await chromium.launch({ channel: "chrome" })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 810 }, hasTouch: true })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on("pageerror", e => { errors.push(e); console.error(e) })
  await page.route("http://localhost/**", route => route.fulfill({ contentType: "text/html", body: `<!doctype html>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      * { box-sizing:border-box }
      body { display:flex; margin:0; font:13px system-ui; background:Canvas; color:CanvasText }
      button { font:inherit; border:0; background:none }
      aside { width:235px; padding:6px; flex:none }
      main { min-width:0; flex:1; padding:12px; height:100vh; display:flex; flex-direction:column; align-items:center }
      header { height:40px; align-self:end }
      #feed { width:100%; overflow:auto; flex:1 }
      #feed div { height:1800px }
      #lane, form { width:min(700px,100%); flex:none }
      #lane { height:40px; display:flex; align-items:center }
      form { height:90px; border:1px solid #8885; border-radius:14px; padding:12px }
      @media(max-width:850px) { aside { display:none } }
    </style>
    ${tree ? '<aside id="vertical-tabs-sidebar"><div class="flex size-full min-h-0 flex-col"><div class="flex min-h-0 flex-1 flex-col gap-1"></div></div></aside>' : ""}
    <main>
      <header></header><div id="feed"><div></div></div>
      <div id="lane"></div><form data-component="composer"><div contenteditable>Draft 123</div></form>
    </main><footer></footer>` }))
  await page.goto("http://localhost/")
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const pill = page.locator("#lane button")
  const dialog = page.locator(".prm-dialog")
  const title = page.locator(".prm-title").first()
  const links = dialog.getByRole("link")
  const opened = () => page.evaluate(() => fixture.opened)
  const url = id => `https://github.com/example/payments/pull/${id}`
  const mr = "https://gitlab.example/example/payments/-/merge_requests/140"
  const tooltip = page.locator(".prm-tooltip")
  const frame = () => page.evaluate(() => [
    document.querySelector("form").getBoundingClientRect().toJSON(),
    document.querySelector("[contenteditable]").textContent,
    document.querySelector("#feed").scrollTop, fixture.calls.at(-1).active,
  ])
  await page.waitForSelector(".prm-pill")
  assert.equal((await pill.boundingBox()).height, 28)
  assert.deepEqual(await pill.locator("[data-tone]").evaluateAll(items => items.map(el => el.dataset.tone)),
    ["conflict", "bad", "manual", "issues", "draft", "review", "running", "unknown", "ok"])
  assert.match(await pill.locator('[data-tone="manual"]').getAttribute("title"), /требуется ручное действие/)
  assert.equal(await pill.locator("[data-tone]").first().getAttribute("title"), "Конфликт")
  if (tree) {
    const main = page.locator(".prm-badge[aria-label^=QR]")
    await main.waitFor()
    assert.equal(await main.getAttribute("data-tone"), "conflict")
  }
  assert.equal(await pill.locator('[data-tone="review"]').getAttribute("title"), "Ждёт код-ревью")
  await page.evaluate(() => { document.querySelector("#feed").scrollTop = 320 })
  const initial = await frame()
  await pill.click()
  await dialog.waitFor()
  assert.equal(await dialog.locator("tbody tr").count(), 9)
  assert.equal(await dialog.locator('[data-tone="manual"]').innerText(), "Нужно действие")
  assert.equal(await dialog.locator('[data-tone="draft"]').innerText(), "Черновик")
  assert.equal(await dialog.locator('[data-tone="conflict"]').innerText(), "Конфликт")
  assert.match(await dialog.innerText(), /Ждёт код-ревью/)
  assert.match(await dialog.innerText(), /Агент обрабатывает/)
  assert.deepEqual(await links.evaluateAll(items => items.map(a => a.href)), [...[148, 147, 146, 145, 144, 143, 142, 141].map(url), mr])
  await links.nth(1).click()
  assert.deepEqual(await opened(), [url(147)])
  assert.deepEqual(await frame(), initial)
  for (const width of [1200, 960, 850, 740, 504, 441, 415, 390, 350, 320]) {
    await page.setViewportSize({ width, height: 810 })
    await page.waitForFunction(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect()
      return rect("form").width === rect(".prm-dialog").width && rect("form").x === rect(".prm-dialog").x
    })
    assert.ok(await dialog.evaluate(el => [...el.querySelectorAll(".prm-scroll, .prm-state, .prm-top")].every(n => n.scrollWidth <= n.clientWidth + 1)))
    assert.ok(await pill.locator(".prm-pill").evaluate(el => el.scrollWidth <= el.clientWidth + 1), `summary at ${width}px`)
    assert.ok(await title.evaluate(el => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) * 2 + 1))
  }
  await links.first().tap()
  assert.deepEqual(await opened(), [url(147), url(148)])
  await title.hover()
  await tooltip.waitFor()
  assert.equal(await tooltip.textContent(), await title.textContent())
  await page.mouse.move(0, 0)
  await tooltip.waitFor({ state: "hidden" })
  await title.tap()
  await tooltip.waitFor()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "hidden" })
  await pill.click()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  assert.deepEqual(await opened(), [url(147), url(148), url(148)])
  await page.keyboard.press("Tab")
  await tooltip.waitFor()
  await page.keyboard.press("Escape")
  await page.setViewportSize({ width: 1200, height: 810 })
  await page.mouse.move(0, 0)
  await page.waitForFunction(() => document.querySelector(".prm-dialog").clientWidth > 690)
  if (process.env.PREVIEW) {
    for (const locale of ["ru", "en"]) {
      if (locale === "en") {
        await page.evaluate(() => {
          fixture.setLocale("en")
          const notes = ["Check the timeout after refreshing the QR code.", "One question about how the total is announced.",
            "CI passed. Waiting for approval.", "All checks passed and the PR is approved.", "", "No check results yet.",
            "Resolve the conflict with the target branch.", "The refund preview is still a draft.", "Run the required CI step manually."]
          fixture.chats[0].rows.forEach((row, i) => { if (notes[i]) row.note.text = notes[i] })
          fixture.change()
        })
          if (!await dialog.isVisible()) await pill.click()
          await page.getByText("PRs in this chat").waitFor()
      }
      for (const color of ["light", "dark"]) {
        await page.evaluate(color => { document.documentElement.style.colorScheme = color }, color)
        const { x, y, width, height } = await dialog.boundingBox()
        const path = `docs/${color}${locale === "en" ? "-en" : ""}.png`
        await page.screenshot({ path, clip: { x: x - 16, y: y - 16, width: width + 32, height: height + 66 } })
      }
    }
    await page.evaluate(() => fixture.setLocale("ru"))
    if (!await dialog.isVisible()) await pill.click()
  }
  await dialog.locator("button").first().click()
  await page.waitForSelector('.prm-dialog[aria-busy="true"]')
  assert.equal(await page.evaluate(() => fixture.calls.at(-1).refresh), "main")
  await page.evaluate(() => { fixture.chats[0].refreshing = false; fixture.chats[0].rows.shift(); fixture.change() })
  await page.waitForSelector('.prm-dialog[aria-busy="false"]')
  assert.equal(await dialog.locator("tbody tr").count(), 8)
  assert.deepEqual(await frame(), initial)
  await page.keyboard.press("Escape")
  if (tree) {
    const badge = page.locator(".prm-badge[aria-label^=Cancellation]")
    await badge.waitFor()
    assert.equal(await badge.getAttribute("data-tone"), "review")
    await page.evaluate(() => { fixture.chats[1].rows.push(fixture.chats[0].rows.at(-2)); fixture.change() })
    await page.waitForSelector('.prm-badge[data-tone="draft"]')
    assert.equal(await badge.innerText(), "2")
    const prIcon = await badge.locator("path").getAttribute("d")
    await page.evaluate(() => { fixture.chats[1].rows[1] = fixture.chats[0].rows.at(-1); fixture.change() })
    await page.waitForSelector('.prm-badge[data-tone="manual"]')
    assert.notEqual(await badge.locator("path").getAttribute("d"), prIcon)
    assert.match(await badge.getAttribute("title"), /Нужно действие: 1/)
    await page.evaluate(() => { fixture.chats[1].rows.pop(); fixture.change() })
    await page.waitForSelector('.prm-badge[data-tone="review"]')
    assert.equal(await page.locator(".ocft-chat").count(), 3)
    assert.equal(await page.locator(".prm-badge").count(), 2)
    // Click the original coordinates without giving Playwright a chance to follow
    // a moving target as the row reveals its archive button.
    for (const target of [page.locator(".prm-badge").first(), badge]) {
      await page.mouse.move(900, 600)
      const before = await target.boundingBox()
      await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2)
      await dialog.waitFor()
      assert.deepEqual(await target.boundingBox(), before)
      assert.deepEqual(await frame(), initial)
      if (target !== badge) await page.keyboard.press("Escape")
    }
    assert.match(await dialog.innerText(), /Cancellation/)
    assert.match(await dialog.innerText(), /#29/)
    await links.click()
    assert.equal((await opened()).at(-1), url(29))
    assert.deepEqual(await frame(), initial)
    await dialog.locator("button").first().click()
    assert.equal(await page.evaluate(() => fixture.calls.at(-1).refresh), "fork")
    await page.evaluate(() => fixture.stopTree())
    await dialog.waitFor({ state: "hidden" })
  }
  await page.evaluate(() => { fixture.setLocale("en"); fixture.move() })
  await page.locator(".prm-header").click()
  assert.match(await dialog.innerText(), /PRs in this chat/)
  assert.match(await dialog.innerText(), /Awaiting review/)
  assert.match(await dialog.innerText(), /Conflict/)
  assert.equal(await dialog.locator('[data-tone="draft"]').innerText(), "Draft")
  assert.equal(await dialog.locator('[data-tone="manual"]').innerText(), "Action required")
  await links.first().click()
  assert.equal((await opened()).at(-1), url(147))
  await page.evaluate(() => {
    const rows = fixture.chats[0].rows
    delete rows[0].url
    Object.assign(rows[1], { instance: "private", url: "javascript:alert(1)" })
    Object.assign(rows[2], { instance: "private", url: undefined })
    Object.assign(rows[3], { instance: "private", url: "https://review.example/CR-9" })
    fixture.change()
  })
  await page.waitForFunction(() => document.querySelectorAll("a.prm-ref").length === 6)
  assert.deepEqual(await links.evaluateAll(items => items.map(a => a.href)), [url(147), "https://review.example/CR-9", url(143), url(142), url(141), mr])
  assert.match(await dialog.innerText(), /#146/)
  await page.evaluate(() => fixture.select("empty"))
  await dialog.waitFor({ state: "hidden" })
  assert.equal(await page.locator(".prm-header").count(), 0)
  assert.deepEqual(await page.evaluate(() => fixture.imports), [])
  assert.deepEqual(await page.evaluate(() => {
    const init = fixture.commands.init
    const title = init().title
    const slash = init().slash.name
    const pending = init().run()
    const busy = !init().enabled && fixture.toasts[0].variant === "loading"
    init().run()
    return pending.then(() => [title, slash, busy, init().enabled, fixture.imports, fixture.toasts.map(t => t.variant)])
  }), ["PR Monitor: find PRs in unarchived chats", "pr-init", true, true, ["empty"], ["success"]])
  assert.match(await page.evaluate(() => fixture.toasts[0].description), /Chats checked: 3 · PRs added: 1/)
  await page.locator(".prm-header").click()
  assert.match(await dialog.innerText(), /#28/)
  await page.keyboard.press("Escape")
  await page.evaluate(() => fixture.setLocale("ru"))
  assert.match(await page.evaluate(() => fixture.commands.init().title), /найти PR в неархивных чатах/)
  await page.evaluate(() => {
    const pending = fixture.commands.init().run()
    fixture.toasts.at(-1).actions[0].run()
    return pending
  })
  assert.match(await page.evaluate(() => fixture.toasts.at(-1).title), /поиск остановлен/)
  assert.deepEqual(await page.evaluate(() => fixture.imports), ["empty"])
  await page.evaluate(() => { fixture.move(); fixture.select("main") })
  await pill.click()
  await page.evaluate(() => { fixture.chats.splice(0); fixture.change() })
  await dialog.waitFor({ state: "hidden" })
  await page.evaluate(() => fixture.stop())
  assert.equal(await page.locator(".prm").count(), 0)
  assert.deepEqual(errors, [])
  console.log(`PASS compiled GUI${tree ? " + Session Tree" : ""}: PR search, cancellation, external links, layout, input, scroll, long titles, touch, keyboard, refresh, locale, placement, merge and unload`)
} finally {
  await browser.close()
}
