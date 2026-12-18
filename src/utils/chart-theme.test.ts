import { expect, onTestFinished, test } from "vitest"
import { getThemeKey, subscribeToTheme } from "./chart-theme"

test.each([
  {
    name: "changes when a root token is set inline",
    property: "--chart-1",
    value: "rgb(1, 2, 3)",
    changes: true,
  },
  {
    name: "ignores bar label clearance",
    property: "--chart-label-clearance-top",
    value: "12px",
    changes: false,
  },
  {
    name: "ignores other inline root styles, such as a scroll lock",
    property: "overflow",
    value: "hidden",
    changes: false,
  },
])("the theme key $name", ({ property, value, changes }) => {
  const { style } = document.documentElement
  onTestFinished(() => {
    style.removeProperty(property)
  })
  const before = getThemeKey()

  style.setProperty(property, value)

  expect(getThemeKey() !== before).toBe(changes)
})

test("tracks inherited themes across shadow boundaries in an iframe", async () => {
  const frame = document.createElement("iframe")
  document.body.append(frame)
  onTestFinished(() => frame.remove())
  const doc = frame.contentDocument!
  const css = doc.createElement("style")
  css.textContent = "[data-theme=extended] { --chart-2: blue }"
  doc.head.append(css)
  const host = doc.createElement("div")
  doc.body.append(host)
  const canvas = doc.createElement("div")
  host.attachShadow({ mode: "open" }).append(canvas)
  const sizes: number[] = []
  const unsubscribe = subscribeToTheme(canvas, ({ size }) => sizes.push(size))
  onTestFinished(unsubscribe)
  canvas.style.setProperty("--chart-1", "red")
  await expect.poll(() => sizes).toEqual([0, 1])
  host.dataset.theme = "extended"
  await expect.poll(() => sizes).toEqual([0, 1, 2])
  unsubscribe()
  host.removeAttribute("data-theme")
  doc.defaultView!.dispatchEvent(new Event("resize"))
  await Promise.resolve()
  expect(sizes).toEqual([0, 1, 2])
})

test("tracks themes inherited through a slot", async () => {
  const host = document.createElement("div")
  const wrapper = document.createElement("div")
  wrapper.style.cssText =
    "--chart-1: red; --chart-2: initial; --chart-3: initial"
  wrapper.append(document.createElement("slot"))
  host.attachShadow({ mode: "open" }).append(wrapper)
  const canvas = document.createElement("div")
  host.append(canvas)
  document.body.append(host)
  onTestFinished(() => host.remove())
  const sizes: number[] = []
  onTestFinished(subscribeToTheme(canvas, ({ size }) => sizes.push(size)))
  expect(sizes).toEqual([1])
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  )
  wrapper.style.setProperty("--chart-2", "blue")
  await expect.poll(() => sizes).toEqual([1, 2])
})

test("container queries refresh both palette length and color values", async () => {
  const box = document.createElement("div")
  box.style.cssText = "container-type: inline-size; width: 100px"
  const css = document.createElement("style")
  css.textContent = `
    #responsive-chart { --chart-1: red; --chart-2: initial; --chart-3: initial }
    @container (width > 150px) { #responsive-chart { --chart-2: blue } }
    @container (width > 250px) { #responsive-chart { --chart-2: green } }
    @container (width > 350px) { #responsive-chart { --chart-12: purple } }
    @container (width > 450px) { #responsive-chart { --chart-12: orange } }
  `
  const canvas = document.createElement("div")
  canvas.id = "responsive-chart"
  box.append(css, canvas)
  document.body.append(box)
  onTestFinished(() => box.remove())
  const sizes: number[] = []
  onTestFinished(subscribeToTheme(canvas, ({ size }) => sizes.push(size)))
  box.style.width = "200px"
  await expect.poll(() => sizes).toEqual([1, 2])
  box.style.width = "300px"
  await expect.poll(() => sizes).toEqual([1, 2, 2])
  box.style.width = "400px"
  await expect.poll(() => sizes).toEqual([1, 2, 2, 2])
  box.style.width = "500px"
  await expect.poll(() => sizes).toEqual([1, 2, 2, 2, 2])
})
