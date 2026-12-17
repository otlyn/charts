import * as React from "react"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { Chart } from ".."
import { ChartAnatomy, createProbe } from "../../test/chart-anatomy"
import { expectChartPartConformance } from "../../test/chart-conformance"

for (const mode of ["default", "element", "function"] as const) {
  test(`root preserves headless state hooks and native item clicks with ${mode} rendering`, async () => {
    const probes = createProbe(mode)
    await render(<ChartAnatomy probes={probes} />)
    const root = page.getByCSS('[data-probe="root"]')
    await expect.element(root).not.toHaveAttribute("data-loading")
    await expect
      .element(root)
      .toHaveAttribute("data-loading-attribute", "data-loading")
    await expect.element(root).toHaveAttribute("data-x-variable", "--chart-x")
    await expectChartPartConformance("root", mode, probes)
    expect(root.element().classList.contains("grid")).toBe(false)
    await expect
      .element(page.getByCSS('[data-probe="series"]'))
      .toHaveAttribute("data-type", "bar")
    await expect
      .element(page.getByCSS('[data-probe="legend-item"]'))
      .toHaveAttribute("aria-pressed", "true")
    const canvas = page.getByCSS('[data-probe="canvas"]')
    const bounds = canvas.element().getBoundingClientRect()
    await canvas.hover({
      position: { x: bounds.width / 4, y: bounds.height / 2 },
    })
    const bar = canvas
      .getByCSS('svg path[fill]:not([fill="none"]):not([fill-opacity])')
      .first()
    await expect
      .poll(() => bar.element().getBoundingClientRect().height)
      .toBeGreaterThan(100)
    const barBounds = bar.element().getBoundingClientRect()
    await canvas.click({
      position: {
        x: barBounds.x + barBounds.width / 2 - bounds.x,
        y: barBounds.y + barBounds.height / 2 - bounds.y,
      },
    })
    await expect
      .poll(() => page.getByTestId("click-report").element().textContent)
      .toContain('"reason":"series-item-press"')
  })
}

for (const controlled of [false, true]) {
  for (const cancel of [false, true]) {
    test(`${controlled ? "controlled" : "uncontrolled"} legend changes ${cancel ? "cancel" : "apply"} with native event and trigger`, async () => {
      await render(<ChartAnatomy controlled={controlled} cancel={cancel} />)
      const item = page.getByCSS('[data-probe="legend-item"]')
      await expect.element(item).toHaveAttribute("aria-pressed", "true")
      await item.click()
      const report = page.getByTestId("change-report")
      await expect
        .poll(() => report.element().textContent)
        .toContain('"reason":"legend-item-press"')
      await expect
        .poll(() => report.element().textContent)
        .toContain('"trigger":"legend-item"')
      await expect
        .poll(() => report.element().textContent)
        .toContain('"event":"click"')
      await expect
        .element(item)
        .toHaveAttribute("aria-pressed", cancel ? "true" : "false")
    })
  }
}

test("controlled state does not change without an owner update", async () => {
  await render(<ChartAnatomy controlled accept={false} />)
  const item = page.getByCSS('[data-probe="legend-item"]')
  await expect.element(item).toHaveAttribute("aria-pressed", "true")
  await item.click()
  await expect
    .poll(() => page.getByTestId("change-report").element().textContent)
    .toContain('"hidden":["alpha"]')
  await expect.element(item).toHaveAttribute("aria-pressed", "true")
})

test("imperative actions compose within an event and report their reason", async () => {
  await render(<ChartAnatomy />)
  const item = page.getByCSS('[data-probe="legend-item"]')
  await expect.element(item).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Toggle twice", exact: true }).click()
  await expect
    .poll(() => page.getByTestId("change-report").element().textContent)
    .toContain('"hidden":[]')
  await expect.element(item).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Toggle Alpha", exact: true }).click()
  await expect
    .poll(() => page.getByTestId("change-report").element().textContent)
    .toContain('"reason":"imperative-action"')
  await expect.element(item).toHaveAttribute("aria-pressed", "false")
})

test("conditional series retain JSX order and clean up on unmount", async () => {
  await render(<ChartAnatomy />)
  const labels = page
    .getByTestId("order-legend")
    .getByCSS('[data-slot="chart-legend-label"]')
  await expect
    .poll(() => labels.elements().map((node) => node.textContent))
    .toEqual(["Alpha"])
  await page.getByRole("button", { name: "Toggle early series" }).click()
  await expect
    .poll(() => labels.elements().map((node) => node.textContent))
    .toEqual(["Beta", "Alpha"])
  await page.getByRole("button", { name: "Toggle early series" }).click()
  await expect
    .poll(() => labels.elements().map((node) => node.textContent))
    .toEqual(["Alpha"])
})

class ContextBoundary extends React.Component<
  { children: React.ReactNode },
  { message: string | null }
> {
  state = { message: null }
  static getDerivedStateFromError(error: Error) {
    return { message: error.message }
  }
  render() {
    return this.state.message ? (
      <output data-testid="context-error">{this.state.message}</output>
    ) : (
      this.props.children
    )
  }
}

test("parts outside Root report a useful context error", async () => {
  const onCaughtError = vi.fn()
  await render(
    <ContextBoundary>
      <Chart.Legend />
    </ContextBoundary>,
    { createRootOptions: { onCaughtError } }
  )
  await expect
    .poll(() => page.getByTestId("context-error").element().textContent)
    .toContain("Otlyn Charts:")
  await expect
    .poll(() => page.getByTestId("context-error").element().textContent)
    .toContain("<Chart.Root>")
  expect(onCaughtError).toHaveBeenCalled()
  expect(onCaughtError.mock.calls[0]?.[0]).toBeInstanceOf(Error)
  expect(onCaughtError.mock.calls[0]?.[0].message).toContain("<Chart.Root>")
})
