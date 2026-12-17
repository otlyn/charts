import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { Chart } from ".."
import { chartPartConformance } from "../../test/chart-conformance"

chartPartConformance("series-label")

test.each(["horizontal", "vertical"] as const)(
  "the headless %s bar reserves space outside and centers labels inside",
  async (orientation) => {
    const fixture = (side: "inside" | "outside") => (
      <Chart.Root
        data={[{ name: "Depot", value: 100 }]}
        orientation={orientation}
        disableAnimation
        style={{
          display: "grid",
          gridTemplateAreas: '"plot"',
          width: 240,
          height: 180,
        }}
      >
        <Chart.Plot
          data-testid="plot"
          style={{
            gridArea: "plot",
            position: "relative",
            containerType: "size",
          }}
        >
          <Chart.Canvas data-testid="canvas" style={{ position: "absolute" }} />
          <Chart.Series
            input={{
              type: "bar",
              name: "name",
              value: "value",
              label: "Units",
            }}
          >
            <Chart.SeriesLabel side={side}>100 units</Chart.SeriesLabel>
          </Chart.Series>
        </Chart.Plot>
      </Chart.Root>
    )
    const screen = await render(fixture("outside"))
    const plot = screen.getByTestId("plot").element()
    const label = screen.getByText("100 units")
    const canvas = screen.getByTestId("canvas").element()
    const margin = () =>
      Number.parseFloat(
        orientation === "horizontal"
          ? getComputedStyle(plot).marginRight
          : getComputedStyle(plot).marginTop
      )
    await expect.poll(margin).toBeGreaterThan(0)
    const bar = () =>
      canvas
        .querySelector('svg path[fill]:not([fill="none"])')
        ?.getBoundingClientRect()
    const gap = () => {
      const shape = bar()
      const bounds = label.element().getBoundingClientRect()
      if (!shape) return Infinity
      return orientation === "horizontal"
        ? bounds.left - shape.right
        : shape.top - bounds.bottom
    }
    const outsideGap = orientation === "horizontal" ? 6 : 4
    await expect.poll(() => Math.abs(gap() - outsideGap)).toBeLessThan(1)

    await screen.rerender(fixture("inside"))
    await expect.poll(margin).toBe(0)
    const centerOffset = () => {
      const shape = bar()
      const bounds = label.element().getBoundingClientRect()
      if (!shape) return Infinity
      return Math.hypot(
        bounds.x + bounds.width / 2 - shape.x - shape.width / 2,
        bounds.y + bounds.height / 2 - shape.y - shape.height / 2
      )
    }
    await expect.poll(centerOffset).toBeLessThan(1)
  }
)
