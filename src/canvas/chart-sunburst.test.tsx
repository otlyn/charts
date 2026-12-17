import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { getInstanceByDom } from "echarts/core"
import { flushSync } from "react-dom"
import { Chart } from ".."

const names = ["Alpha", "Bravo", "Charlie"]
const data = names.map((name) => ({
  name,
  children: ["One", "Two"].map((child) => ({
    name: `${name} ${child}`,
    value: 10,
    ...(name === "Charlie" && child === "One" && {
      children: [{ name: "Detail", value: 10 }],
    }),
  })),
}))

const arc = (path: SVGPathElement) => {
  const d = path.getAttribute("d") ?? ""
  const [, startX, startY] = d.match(/^M(-?[\d.]+) (-?[\d.]+)/) ?? []
  const [, radius, endX, endY] =
    d.match(/A([\d.]+) [\d.]+ 0 [01] [01] (-?[\d.]+) (-?[\d.]+)/) ?? []
  if (!radius || !startX || !startY || !endX || !endY) return undefined
  const outer = document.createElementNS("http://www.w3.org/2000/svg", "path")
  outer.setAttribute("d", d.split(/[LZ]/)[0] ?? "")
  const { width, height } = path.ownerSVGElement!.getBoundingClientRect()
  const angle = (x: string, y: string) =>
    Math.atan2(Number(y) - height / 2, Number(x) - width / 2)
  return {
    radius: Number(radius),
    span: outer.getTotalLength() / Number(radius),
    start: angle(startX, startY),
    end: angle(endX, endY),
  }
}

const angleDifference = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

test.each(["Bravo", "Charlie"])(
  "Sunburst closes and reverses %s as one branch",
  async (name) => {
    const screen = await render(
      <Chart.Root>
        <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
          <Chart.Canvas data-testid="sunburst" style={{ position: "absolute" }} />
          <Chart.Series
            input={{ type: "sunburst", id: "parts", label: "Parts", data }}
          />
        </Chart.Plot>
        <Chart.Legend>
          {names.map((name) => (
            <Chart.LegendItem key={name} value={name}>
              {name}
            </Chart.LegendItem>
          ))}
        </Chart.Legend>
      </Chart.Root>
    )
    const canvas = screen.getByTestId("sunburst")
    const outlines = () =>
      Array.from(
        canvas
          .element()
          .querySelectorAll<SVGPathElement>('svg path[stroke-width="2"]')
      )
    await expect.poll(() => outlines().length).toBe(10)
    const chart = getInstanceByDom(canvas.element() as HTMLElement)!
    await expect.poll(() => chart.getZr().animation.isFinished()).toBe(true)
    const fill = outlines()[names.indexOf(name) * 3]?.getAttribute("fill")
    expect(fill).toBeTruthy()
    const branch = () =>
      outlines().filter((outline) => outline.getAttribute("fill") === fill)
    const peer = () =>
      outlines().find((outline) => outline.getAttribute("fill") !== fill)
    const angles = () =>
      branch()
        .flatMap((outline) => arc(outline) ?? [])
        .sort((a, b) => a.radius - b.radius)
    const button = screen.getByRole("button", { name, exact: true }).element()
    const toggle = () => flushSync(() => (button as HTMLButtonElement).click())
    const [full] = angles()
    const sectorCount = name === "Charlie" ? 4 : 3
    const peerRadius = arc(peer()!)?.radius
    expect(full?.span).toBeCloseTo((2 * Math.PI) / 3, 2)
    expect(peerRadius).toBe(full?.radius)

    for (const threshold of [1.6, 1.2]) {
      toggle()
      expect(button).toHaveAttribute("aria-pressed", "false")
      expect(branch()).toHaveLength(sectorCount)
      await expect
        .poll(() => angles()[0]?.span, { interval: 10 })
        .toBeLessThan(threshold)
      const [parent, first, second] = angles()
      if (!parent || !first || !second) throw new Error("Incomplete branch")
      expect(parent.span).toBeGreaterThan(0.3)
      expect(parent.radius).toBe(full?.radius)
      expect(first.span + second.span).toBeCloseTo(parent.span, 2)
      const [leading, trailing] = [first, second].sort(
        (a, b) =>
          angleDifference(a.start, parent.start) -
          angleDifference(b.start, parent.start)
      )
      expect(angleDifference(leading!.start, parent.start)).toBeCloseTo(0, 2)
      expect(angleDifference(leading!.end, trailing!.start)).toBeCloseTo(0, 2)
      expect(angleDifference(trailing!.end, parent.end)).toBeCloseTo(0, 2)

      toggle()
      expect(button).toHaveAttribute("aria-pressed", "true")
      expect(branch()).toHaveLength(sectorCount)
      expect(angles()[0]?.span).toBeCloseTo(parent.span, 2)
      await expect.poll(() => angles()[0]?.span).toBeGreaterThan(2)
    }

    toggle()
    await expect.poll(() => branch().length).toBe(0)
    expect(arc(peer()!)?.radius).toBe(peerRadius)
  }
)
