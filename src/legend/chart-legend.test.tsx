import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { Chart } from ".."
import { chartData } from "../../test/chart-anatomy"
import { chartPartConformance } from "../../test/chart-conformance"

chartPartConformance("legend")

test("legend render functions receive the legend state", async () => {
  await render(
    <Chart.Root data={chartData}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas style={{ position: "absolute" }} />
        <Chart.Series
          input={{ type: "bar", name: "month", value: "alpha", label: "Alpha" }}
        />
      </Chart.Plot>
      <Chart.Legend
        side="top"
        render={({ ref, ...props }, state) => (
          <div
            ref={ref}
            {...props}
            data-testid="legend"
            data-state-side={state.side}
            data-state-loading={state.loadingStatus}
          />
        )}
      />
    </Chart.Root>
  )
  const legend = page.getByTestId("legend")

  await expect.element(legend).toHaveAttribute("data-state-side", "top")
  await expect.element(legend).toHaveAttribute("data-state-loading", "loaded")
})
