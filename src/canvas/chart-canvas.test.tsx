import { expect, onTestFinished, test, vi } from "vitest"
import { cdp, page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { getInstanceByDom } from "echarts/core"
import { Chart } from ".."
import { chartData } from "../../test/chart-anatomy"
import { chartPartConformance } from "../../test/chart-conformance"

chartPartConformance("canvas")

test("series and legend cycle through the scoped palette without filling gaps", async () => {
  const names = Array.from({ length: 12 }, (_, i) => `item${i}`)
  const data = [
    { month: "Jan", ...Object.fromEntries(names.map((id) => [id, 10])) },
  ]
  const chart = (section: boolean) => (
    <Chart.Root
      data={data}
      disableAnimation
      data-testid="palette"
      render={section ? <section /> : <div />}
    >
      <Chart.Plot style={{ position: "relative", width: 500, height: 240 }}>
        <Chart.Canvas data-testid="bars" style={{ position: "absolute" }} />
        {names.map((name) => (
          <Chart.Series
            key={name}
            input={{
              type: "bar",
              name: "month",
              value: name,
              label: name,
              ...(name === "item0" && { color: "chart-12" as const }),
            }}
          />
        ))}
      </Chart.Plot>
      <Chart.Legend>
        {(item) => (
          <Chart.LegendItem value={item.id}>{item.label}</Chart.LegendItem>
        )}
      </Chart.Legend>
    </Chart.Root>
  )
  const screen = await render(chart(false))
  const root = screen.getByTestId("palette").element()
  if (!(root instanceof HTMLElement)) throw new Error("Missing chart root")
  const colors = (index: number) => {
    const bar = screen
      .getByTestId("bars")
      .element()
      .querySelectorAll("svg path[fill]")[index]
    const item = screen
      .getByRole("button", { name: names[index], exact: true })
      .element()
    return [
      bar?.getAttribute("fill"),
      getComputedStyle(item).getPropertyValue("--chart-color"),
    ].map((value) => value?.replaceAll(" ", ""))
  }
  root.style.setProperty("--chart-12", "rgb(12, 12, 12)")
  root.style.setProperty("--chart-7", "rgb(7, 7, 7)")
  await expect.poll(() => colors(6)).toEqual(["rgb(7,7,7)", "rgb(7,7,7)"])
  expect(colors(0)).toEqual(["rgb(12,12,12)", "rgb(12,12,12)"])
  expect(colors(7)).toEqual(["rgb(70,128,195)", "#4680c3"])
  expect(colors(11)).toEqual(["rgb(31,161,193)", "#1fa1c1"])
  root.style.removeProperty("--chart-7")
  await expect.poll(() => colors(6)).toEqual(["rgb(70,128,195)", "#4680c3"])
  root.style.setProperty("--chart-3", "initial")
  await expect.poll(() => colors(2)).toEqual(["rgb(70,128,195)", "#4680c3"])
  expect(colors(0)).toEqual(["rgb(12,12,12)", "rgb(12,12,12)"])
  await screen.rerender(chart(true))
  await expect.poll(() => colors(2)).toEqual(["rgb(130,82,199)", "#8252c7"])
  const plot = screen.getByTestId("bars").element().parentElement!
  plot.style.setProperty("--chart-7", "rgb(7, 7, 7)")
  await expect.poll(() => colors(6)).toEqual(["rgb(7,7,7)", "rgb(7,7,7)"])
  plot.style.setProperty("--chart-12", "rgb(12, 12, 12)")
  await expect.poll(() => colors(0)).toEqual(["rgb(12,12,12)", "rgb(12,12,12)"])
  plot.style.setProperty("--chart-3", "initial")
  await expect.poll(() => colors(2)).toEqual(["rgb(70,128,195)", "#4680c3"])
  plot.style.color = "red"
  plot.style.setProperty("--chart-1", "currentColor")
  await expect.poll(() => colors(2)).toEqual(["rgb(255,0,0)", "rgb(255,0,0)"])
  plot.style.color = "blue"
  await expect.poll(() => colors(2)).toEqual(["rgb(0,0,255)", "rgb(0,0,255)"])
})

test("treemap labels follow distinct namesake leaves after a preceding root hides", async () => {
  const screen = await render(
    <Chart.Root data={[]}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas style={{ position: "absolute" }} />
        <Chart.Series
          input={{
            id: "regions",
            label: "Regions",
            type: "treemap",
            data: [
              { name: "Hidden", value: 10 },
              {
                name: "Powertrain",
                children: ["Europe", "America"].map((name) => ({
                  name,
                  children: [{ name: "Other", value: 10 }],
                })),
              },
            ],
          }}
        >
          <Chart.SeriesLabel data-testid="tile" />
        </Chart.Series>
      </Chart.Plot>
      <Chart.Legend>
        <Chart.LegendItem value="Hidden">Hide first</Chart.LegendItem>
      </Chart.Legend>
    </Chart.Root>
  )
  await expect.poll(() => screen.getByTestId("tile").length).toBe(3)
  await screen.getByRole("button", { name: "Hide first" }).click()
  const positions = () =>
    screen
      .getByTestId("tile")
      .elements()
      .filter((element) => !element.hasAttribute("data-hidden"))
      .map((element) => [element.style.left, element.style.top].join(","))
  await expect
    .poll(
      () => new Set(positions().filter((point) => point.includes("px"))).size
    )
    .toBe(2)
})

test("duplicate boxplot names keep one median per observation and stop repainting", async () => {
  const screen = await render(
    <Chart.Root data={[]} disableAnimation>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas data-testid="boxes" style={{ position: "absolute" }} />
        <Chart.Series
          input={{
            id: "boxes",
            label: "Boxes",
            type: "boxplot",
            data: [
              { name: "A", value: [1, 2, 3, 4, 5] },
              { name: "A", value: [2, 3, 4, 5, 6] },
            ],
          }}
        />
      </Chart.Plot>
    </Chart.Root>
  )
  const canvas = screen.getByTestId("boxes").element()
  const medians = () => canvas.querySelectorAll('path[stroke-linecap="square"]')
  await expect.poll(() => medians().length).toBe(2)
  const chart = getInstanceByDom(canvas as HTMLElement)!
  const rendered = vi.fn()
  chart.on("rendered", rendered)
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
  chart.off("rendered", rendered)
  expect(rendered).not.toHaveBeenCalled()
  expect(medians()).toHaveLength(2)
})

test("system reduced motion settles pie updates and can be switched off live", async () => {
  const media = (value: string) =>
    cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value }],
    })
  onTestFinished(async () => {
    await media("")
  })
  await media("reduce")
  const names = ["Alpha", "Bravo", "Charlie"]
  const screen = await render(
    <Chart.Root data={names.map((name) => ({ name, value: 25 }))}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas data-testid="motion-pie" style={{ position: "absolute" }} />
        <Chart.Series
          input={{ type: "pie", name: "name", value: "value", label: "Mix" }}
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
  const canvas = screen.getByTestId("motion-pie")
  const count = () =>
    canvas.element().querySelectorAll('svg path[stroke-width="2"]').length
  await expect.poll(count).toBe(3)
  const chart = getInstanceByDom(canvas.element() as HTMLElement)!
  expect(chart.getOption().animation).toBe(false)
  const bravo = screen.getByRole("button", { name: "Bravo" })
  await bravo.click()
  await expect.element(bravo).toHaveAttribute("aria-pressed", "false")
  expect(count()).toBe(2)
  await bravo.click()
  await expect.element(bravo).toHaveAttribute("aria-pressed", "true")
  expect(count()).toBe(3)
  await media("no-preference")
  await expect.poll(() => chart.getOption().animation).toBe(true)
  expect(chart.getZr().animation.isFinished()).toBe(true)
  await bravo.click()
  await expect.element(bravo).toHaveAttribute("aria-pressed", "false")
  expect(chart.getZr().animation.isFinished()).toBe(false)
  await media("reduce")
  await expect.poll(() => chart.getOption().animation).toBe(false)
  expect(count()).toBe(2)
})

test.each(["Bravo", "Delta"])(
  "reversing the %s pie slice continues from its closing outline",
  async (name) => {
    const names = ["Alpha", "Bravo", "Charlie", "Delta"]
    const screen = await render(
      <Chart.Root data={names.map((name) => ({ name, value: 25 }))}>
        <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
          <Chart.Canvas data-testid="pie" style={{ position: "absolute" }} />
          <Chart.Series
            input={{ type: "pie", name: "name", value: "value", label: "Mix" }}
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
    const canvas = screen.getByTestId("pie")
    const paths = () =>
      canvas
        .element()
        .querySelectorAll<SVGPathElement>('svg path[stroke-width="2"]')
    await expect.poll(() => paths().length).toBe(names.length)
    const arcLength = (path: SVGPathElement | undefined) => {
      if (!path) return 0
      const arc = document.createElementNS("http://www.w3.org/2000/svg", "path")
      arc.setAttribute("d", path.getAttribute("d")?.split(/[LZ]/)[0] ?? "")
      return arc.getTotalLength()
    }
    const chart = getInstanceByDom(canvas.element() as HTMLElement)!
    await expect.poll(() => chart.getZr().animation.isFinished()).toBe(true)
    const original = paths()[names.indexOf(name)]
    const fill = original?.getAttribute("fill")
    expect(fill).toBeTruthy()
    const fullLength = arcLength(original)
    expect(fullLength).toBeGreaterThan(50)
    const outlines = () =>
      Array.from(paths()).filter(
        (path) => path.getAttribute("fill") === fill
      )
    const button = screen.getByRole("button", { name, exact: true }).element()
    if (!(button instanceof HTMLButtonElement)) {
      throw new Error("Missing legend button")
    }

    for (const interruption of [0.75, 0.5]) {
      button.click()
      await expect
        .poll(
          () => {
            const length = arcLength(outlines()[0])
            return length > fullLength * 0.2 && length < fullLength * interruption
          },
          { interval: 10 }
        )
        .toBe(true)
      const closingLength = arcLength(outlines()[0])

      button.click()
      await expect.poll(() => button.getAttribute("aria-pressed")).toBe("true")
      expect(outlines()).toHaveLength(1)
      const openingLength = arcLength(outlines()[0])
      expect(openingLength).toBeGreaterThan(closingLength - fullLength * 0.15)
      expect(openingLength).toBeLessThan(fullLength * 0.95)
      await expect
        .poll(() => {
          const current = outlines()
          return current.length === 1 ? arcLength(current[0]) : 0
        })
        .toBeGreaterThan(fullLength * 0.98)
    }

    button.click()
    await expect.poll(() => outlines().length).toBe(0)
    button.click()
    await expect.poll(() => outlines().length).toBe(1)
  }
)

test("native legend emphasis uses legend timing without changing plot hover", async () => {
  const screen = await render(
    <Chart.Root data={[{ month: "Jan", alpha: 50, beta: 50 }]}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas
          data-testid="legend-motion"
          style={{ position: "absolute" }}
        />
        {["alpha", "beta"].map((value) => (
          <Chart.Series
            key={value}
            input={{
              type: "bar",
              name: "month",
              value,
              label: value,
              stack: "total",
            }}
          />
        ))}
      </Chart.Plot>
      <Chart.Legend>
        <Chart.LegendItem value="alpha">Alpha</Chart.LegendItem>
      </Chart.Legend>
    </Chart.Root>
  )
  const canvas = screen.getByTestId("legend-motion")
  await expect.element(canvas.getByCSS("svg")).toBeInTheDocument()
  const chart = getInstanceByDom(canvas.element() as HTMLElement)!
  const opacityDurations = () =>
    chart.getZr().storage.getDisplayList().flatMap((mark) =>
      mark.animators
        .filter((animator) => animator.getTrack("opacity"))
        .map((animator) => animator.getMaxTime())
    )
  await screen.getByRole("button", { name: "Alpha" }).hover()
  await expect.poll(opacityDurations).toContain(500)
  expect(chart.getOption().stateAnimation).toEqual({
    duration: 150,
    easing: "exponentialInOut",
  })
})

test("restoring a pie from empty draws the same frames as initial load", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const names = ["Alpha", "Bravo", "Charlie"]
  const data = names.map((name) => ({ name, value: 25 }))
  const fixture = (hidden: string[]) => (
    <Chart.Root data={data} hidden={hidden}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas
          data-testid="entry-pie"
          style={{ position: "absolute" }}
        />
        <Chart.Series
          input={{ type: "pie", name: "name", value: "value", label: "Mix" }}
        />
      </Chart.Plot>
    </Chart.Root>
  )
  const screen = await render(fixture([]))
  const canvas = screen.getByTestId("entry-pie").element()
  const zr = getInstanceByDom(canvas as HTMLElement)!.getZr()
  const frames = () =>
    [0, 250, 250, 250, 250].map((elapsed) => {
      vi.advanceTimersByTime(elapsed)
      zr.animation.update()
      return Array.from(
        canvas.querySelectorAll('svg path[stroke-width="2"]'),
        (path) => path.getAttribute("d")
      )
    })
  const initial = frames()
  expect(initial[2]).toHaveLength(names.length)
  expect(initial[2]).not.toEqual(initial[4])
  await screen.rerender(fixture(names))
  frames()
  await screen.rerender(fixture([]))
  expect(frames()).toEqual(initial)
})

test("restoring a bar chart from empty replays init timing without remounting", async () => {
  const fixture = (hidden: string[]) => (
    <Chart.Root data={[{ month: "Jan", alpha: 50, beta: 50 }]} hidden={hidden}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas
          data-testid="bar-canvas"
          style={{ position: "absolute" }}
        />
        {["alpha", "beta"].map((value) => (
          <Chart.Series
            key={value}
            input={{
              type: "bar",
              name: "month",
              value,
              label: value,
              stack: "total",
            }}
          />
        ))}
      </Chart.Plot>
    </Chart.Root>
  )

  const screen = await render(fixture([]))
  const canvas = page.getByTestId("bar-canvas")
  await expect.element(canvas.getByCSS("svg")).toBeInTheDocument()
  const chart = getInstanceByDom(canvas.element() as HTMLElement)!
  expect(chart.getOption()).toMatchObject({
    animationDuration: 1000,
    animationEasing: "exponentialInOut",
  })
  await screen.rerender(fixture(["alpha", "beta"]))
  await expect.element(canvas).toHaveAttribute("data-all-hidden")
  await screen.rerender(fixture(["alpha"]))
  await expect.element(canvas).not.toHaveAttribute("data-all-hidden")
  await new Promise(requestAnimationFrame)
  const marks = canvas
    .element()
    .querySelectorAll('svg path[fill]:not([fill="none"])')
  expect(marks.length).toBeGreaterThan(0)
  expect(Array.from(marks).flatMap((mark) => mark.getAnimations())).toEqual([])
  await expect.poll(() => chart.getOption()).toMatchObject({
    animationDuration: 1000,
    animationEasing: "exponentialInOut",
    animationDurationUpdate: 500,
    animationEasingUpdate: "exponentialOut",
  })
  expect(getInstanceByDom(canvas.element() as HTMLElement)).toBe(chart)
})

test("disabling animation settles the chart and reenabling does not replay entry", async () => {
  const fixture = (disableAnimation: boolean, value: number) => (
    <Chart.Root
      data={[
        { month: "Jan", alpha: value },
        { month: "Feb", alpha: 100 },
      ]}
      disableAnimation={disableAnimation}
    >
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas
          data-testid="motion-canvas"
          style={{ position: "absolute" }}
        />
        <Chart.Series
          input={{ type: "bar", name: "month", value: "alpha", label: "Alpha" }}
        />
      </Chart.Plot>
    </Chart.Root>
  )
  const screen = await render(fixture(false, 50))
  const canvas = page.getByTestId("motion-canvas")
  const bar = canvas
    .getByCSS('svg path[fill]:not([fill="none"]):not([fill-opacity])')
    .first()
  await expect.element(bar).toBeInTheDocument()
  const chart = getInstanceByDom(canvas.element() as HTMLElement)
  expect(chart?.getOption().animation).not.toBe(false)

  expect(chart?.getZr().animation.isFinished()).toBe(false)
  await screen.rerender(fixture(true, 50))
  await expect.poll(() => chart?.getOption().animation).toBe(false)
  expect(chart?.getZr().animation.isFinished()).toBe(true)

  await screen.rerender(fixture(true, 75))
  await expect
    .poll(() => bar.element().getBoundingClientRect().height)
    .toBeGreaterThan(150)
  expect(chart?.getZr().animation.isFinished()).toBe(true)

  const height = bar.element().getBoundingClientRect().height
  await screen.rerender(fixture(false, 75))
  await expect.poll(() => chart?.getOption().animation).toBe(true)
  expect(chart?.getZr().animation.isFinished()).toBe(true)
  expect(bar.element().getBoundingClientRect().height).toBe(height)

  await screen.rerender(fixture(false, 25))
  await expect.poll(() => chart?.getOption().animationDurationUpdate).toBe(500)
  expect(chart?.getZr().animation.isFinished()).toBe(false)
  await expect
    .poll(() => bar.element().getBoundingClientRect().height)
    .toBeLessThan(80)
})

test("canvas redraws its series when a root token is set inline", async () => {
  onTestFinished(() => {
    document.documentElement.style.removeProperty("--chart-1")
  })
  await render(
    <Chart.Root data={chartData}>
      <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
        <Chart.Canvas data-testid="canvas" style={{ position: "absolute" }} />
        <Chart.Series
          input={{ type: "bar", name: "month", value: "alpha", label: "Alpha" }}
        />
      </Chart.Plot>
    </Chart.Root>
  )
  const bar = page
    .getByTestId("canvas")
    .getByCSS('svg path[fill]:not([fill="none"]):not([fill-opacity])')
    .first()
  const fill = () => bar.element().getAttribute("fill")
  await expect.poll(fill).toMatch(/70,\s*128,\s*195/)

  document.documentElement.style.setProperty("--chart-1", "rgb(1, 2, 3)")

  await expect.poll(fill).toMatch(/1,\s*2,\s*3\b/)
})

const keyboardData = [
  { month: "Jan", alpha: 100 },
  { month: "Feb", alpha: 140 },
  { month: "Mar", alpha: 120 },
]

function KeyboardChart({
  type = "bar",
  orientation,
  tooltip = true,
  disableAnimation,
}: {
  type?: "bar" | "line" | "pie"
  orientation?: "vertical" | "horizontal"
  tooltip?: boolean
  disableAnimation?: boolean
}) {
  return (
    <>
      <button data-testid="before">Before</button>
      <Chart.Root
        data={keyboardData}
        orientation={orientation}
        disableAnimation={disableAnimation}
      >
        <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
          <Chart.Canvas
            data-testid="canvas"
            aria-label="Alpha by month"
            style={{ position: "absolute" }}
          />
          <Chart.Series
            input={{ type, name: "month", value: "alpha", label: "Alpha" }}
          />
        </Chart.Plot>
        {tooltip && (
          <Chart.Tooltip data-testid="tooltip">
            {({ payload }) => (
              <Chart.TooltipTitle data-testid="tooltip-title">
                {payload.title}
              </Chart.TooltipTitle>
            )}
          </Chart.Tooltip>
        )}
      </Chart.Root>
      <button data-testid="after">After</button>
    </>
  )
}

const focusCanvas = async () => {
  await page.getByTestId("before").click()
  await userEvent.tab()
  await expect.element(page.getByTestId("canvas")).toHaveFocus()
}

test("tooltip moves, fades in, and fades out with separate timings", async () => {
  await render(<KeyboardChart type="line" />)
  await focusCanvas()
  const tooltip = page.getByTestId("tooltip")
  const title = page.getByTestId("tooltip-title")
  await expect.element(title).toHaveTextContent("Jan")
  const positioner = tooltip.element().parentElement?.parentElement
  if (!positioner) throw new Error("Missing tooltip positioner")
  const motion = () => getComputedStyle(positioner)
  expect(motion().transitionDuration).toBe("0s")
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(title).toHaveTextContent("Feb")
  expect(motion().transitionProperty).toBe("opacity, visibility, transform")
  expect(motion().transitionDuration.split(", ").slice(0, 3)).toEqual([
    "0.5s",
    "0.5s",
    "1.5s",
  ])
  const [opacity, visibility, movement] = motion().transitionTimingFunction.split(
    /(?<=\)), /
  )
  expect(opacity).toMatch(/^linear\(0 0%, 0\.00052 0\.5%/)
  expect(visibility).toBe(opacity)
  expect(movement).toMatch(/^linear\(0 0%, 0\.03406 0\.5%/)

  await userEvent.keyboard("{Escape}")
  await expect.poll(() => positioner.style.visibility).toBe("hidden")
  expect(motion().transitionDuration.split(", ").slice(0, 3)).toEqual([
    "0.5s",
    "0.5s",
    "1.5s",
  ])
  expect(motion().transitionTimingFunction.split(/(?<=\)), /).slice(0, 3))
    .toEqual([movement, movement, movement])
  await expect.element(title).not.toBeVisible()

  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  })
  await expect
    .element(page.getByCSS('[data-slot="chart"]'))
    .toHaveAttribute("data-animation-disabled")
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(title).toHaveTextContent("Mar")
  const currentPositioner = title.element().closest(".otlyn-chart-tooltip-positioner")
  expect(currentPositioner).not.toBeNull()
  expect(getComputedStyle(currentPositioner!).transitionProperty).toBe("none")
})

test("disableAnimation keeps the tooltip interactive without transitions", async () => {
  await render(<KeyboardChart type="line" disableAnimation />)
  await focusCanvas()
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(page.getByTestId("tooltip-title")).toHaveTextContent("Feb")
  const positioner = page.getByTestId("tooltip").element().parentElement
    ?.parentElement
  if (!positioner) throw new Error("Missing tooltip positioner")
  expect(getComputedStyle(positioner).transitionDuration).toBe("0s")
})

test.each([
  {
    name: "vertical charts move with left and right arrows",
    orientation: "vertical",
    back: "{ArrowLeft}",
    forward: "{ArrowRight}",
  },
  {
    name: "horizontal charts move with up and down arrows",
    orientation: "horizontal",
    back: "{ArrowUp}",
    forward: "{ArrowDown}",
  },
] as const)(
  "canvas keyboard: $name",
  async ({ orientation, back, forward }) => {
    await render(<KeyboardChart orientation={orientation} />)
    const canvas = page.getByTestId("canvas")
    const title = page.getByTestId("tooltip-title")
    await expect.element(canvas).toHaveAttribute("role", "application")
    await expect.element(canvas).toHaveAttribute("tabindex", "0")

    await focusCanvas()
    await expect.element(title).toHaveTextContent("Jan")
    await userEvent.keyboard(forward)
    await expect.element(title).toHaveTextContent("Feb")
    await userEvent.keyboard("{End}")
    await expect.element(title).toHaveTextContent("Mar")
    await userEvent.keyboard(forward)
    await expect.element(title).toHaveTextContent("Mar")
    await userEvent.keyboard("{Home}")
    await expect.element(title).toHaveTextContent("Jan")
    await userEvent.keyboard(back)
    await expect.element(title).toHaveTextContent("Jan")
  }
)

test("canvas keyboard: Escape hides the point, the next arrow resumes, and blur hides it", async () => {
  await render(<KeyboardChart type="line" />)
  const canvas = page.getByTestId("canvas")
  const title = page.getByTestId("tooltip-title")
  await focusCanvas()
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(title).toHaveTextContent("Feb")

  await userEvent.keyboard("{Escape}")
  await expect.element(title).not.toBeVisible()
  await expect.element(canvas).toHaveFocus()
  await userEvent.keyboard("{ArrowRight}")
  await expect.element(title).toHaveTextContent("Mar")

  await userEvent.tab()
  await expect.element(page.getByTestId("after")).toHaveFocus()
  await expect.element(title).not.toBeVisible()
})

test("canvas keyboard: the tooltip is an assertive live region", async () => {
  await render(<KeyboardChart />)
  await focusCanvas()
  const tooltip = page.getByTestId("tooltip")
  await expect.element(tooltip).toHaveAttribute("role", "status")
  await expect.element(tooltip).toHaveAttribute("aria-live", "assertive")
})

test.each([
  { name: "keyboard focus keeps showing the first category", keyboard: true },
  { name: "pointer focus shows no keyboard point", keyboard: false },
])("canvas keyboard: $name after the pointer leaves", async ({ keyboard }) => {
  await render(<KeyboardChart />)
  const canvas = page.getByTestId("canvas")
  const title = page.getByTestId("tooltip-title")
  const bounds = canvas.element().getBoundingClientRect()
  await expect.element(canvas).toHaveAttribute("tabindex", "0")
  if (keyboard) {
    await focusCanvas()
  } else {
    await canvas.click({
      position: { x: (bounds.width * 5) / 6, y: bounds.height / 2 },
    })
    await expect.element(canvas).toHaveFocus()
  }
  await page.getByTestId("after").hover()
  await expect.element(canvas).toHaveFocus()

  if (keyboard) {
    await expect.element(title).toHaveTextContent("Jan")
  } else {
    await expect.element(title).toHaveTextContent("Mar")
    await expect.element(title).not.toBeVisible()
  }
})

test.each([
  { name: "a pie chart", type: "pie", tooltip: true },
  { name: "a chart without a tooltip", type: "bar", tooltip: false },
] as const)(
  "canvas keyboard: $name is not a tab stop",
  async ({ type, tooltip }) => {
    await render(<KeyboardChart type={type} tooltip={tooltip} />)
    const canvas = page.getByTestId("canvas")
    await expect
      .element(page.getByTestId("canvas"))
      .toHaveAttribute("data-layout")
    await expect.element(canvas).not.toHaveAttribute("data-loading")
    await expect.element(canvas).not.toHaveAttribute("tabindex")
    await expect.element(canvas).not.toHaveAttribute("role")
    await page.getByTestId("before").click()
    await userEvent.tab()
    await expect.element(page.getByTestId("after")).toHaveFocus()
  }
)

test("canvas keyboard: focus doesn't scroll a container that clips the plot's bleed", async () => {
  await render(
    <>
      <button data-testid="before">Before</button>
      {/* As in a card: a header above, the plot flush with the bottom edge. */}
      <div
        data-testid="clip"
        style={{ overflow: "hidden", width: 400, height: 280 }}
      >
        <div style={{ height: 40 }}>Header</div>
        <Chart.Root data={keyboardData}>
          <Chart.Plot style={{ position: "relative", width: 400, height: 240 }}>
            <Chart.Canvas
              data-testid="canvas"
              aria-label="Alpha by month"
              style={{ position: "absolute" }}
            />
            <Chart.Series
              input={{
                type: "line",
                name: "month",
                value: "alpha",
                label: "Alpha",
              }}
            />
          </Chart.Plot>
          <Chart.Tooltip>
            {({ payload }) => (
              <Chart.TooltipTitle data-testid="tooltip-title">
                {payload.title}
              </Chart.TooltipTitle>
            )}
          </Chart.Tooltip>
        </Chart.Root>
      </div>
    </>
  )
  const clip = page.getByTestId("clip").element()
  await expect.element(page.getByTestId("canvas")).toHaveAttribute("tabindex")
  expect(clip.scrollHeight).toBeGreaterThan(clip.clientHeight)

  await focusCanvas()
  await expect
    .element(page.getByTestId("tooltip-title"))
    .toHaveTextContent("Jan")
  expect({ top: clip.scrollTop, left: clip.scrollLeft }).toEqual({
    top: 0,
    left: 0,
  })
})

test.each([
  { name: "a cartesian chart bleeds past the plot", type: "bar", bleed: 8 },
  { name: "a pie chart stays within the plot", type: "pie", bleed: 0 },
] as const)("canvas --chart-bleed: $name", async ({ type, bleed }) => {
  await render(<KeyboardChart type={type} />)
  const canvas = page.getByTestId("canvas")
  await expect.element(canvas).toHaveAttribute("data-layout")
  const plot = canvas.element().parentElement!.getBoundingClientRect()
  const box = canvas.element().getBoundingClientRect()

  expect({
    variable: getComputedStyle(canvas.element())
      .getPropertyValue("--chart-bleed")
      .trim(),
    overhang: [plot.left - box.left, box.bottom - plot.bottom],
  }).toEqual({ variable: `${bleed}px`, overhang: [bleed, bleed] })
})
