import * as React from "react"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { ChartAnatomy, createProbe, type RenderMode } from "./chart-anatomy"

export async function expectChartPartConformance(
  name: string,
  mode: RenderMode,
  probes: ReturnType<typeof createProbe>
) {
  const part = page.getByCSS(`[data-probe="${name}"]`).first()
  await expect.element(part).toHaveAttribute("title", `Forwarded ${name}`)
  expect(probes.refs.get(name)).toHaveBeenCalledWith(part.element())
  await expect.element(part).toHaveClass(/probe/)
  if (mode !== "element") await expect.element(part).toHaveClass("probe")
  await expect.element(part).toHaveStyle({ outlineOffset: "3px" })
  if (mode === "element") {
    await expect.element(part).toHaveClass(/render-element/)
    await expect.element(part).toHaveAttribute("data-render-element", "custom")
    await expect.element(part).toHaveStyle({ outlineWidth: "2px" })
    expect(probes.renderRefs.get(name)).toHaveBeenCalledWith(part.element())
  }
  if (mode === "function") {
    await expect
      .poll(() => part.element().getAttribute("data-render-state"))
      .toMatch(/^\{/)
  }
  if (mode !== "default") {
    expect(part.element().tagName.toLowerCase()).toBe(probes.tags.get(name))
  }
}

export function chartPartConformance(name: string) {
  for (const mode of ["default", "element", "function"] as const) {
    test(`${name} forwards props, refs and state styles with ${mode} rendering`, async () => {
      const probes = createProbe(mode)
      await render(React.createElement(ChartAnatomy, { probes }))
      await expect
        .element(page.getByCSS('[data-probe="root"]'))
        .not.toHaveAttribute("data-loading")
      if (name.startsWith("tooltip")) {
        const canvas = page.getByCSS('[data-probe="canvas"]')
        const bounds = canvas.element().getBoundingClientRect()
        await canvas.hover({
          position: { x: bounds!.width / 4, y: bounds!.height / 2 },
        })
        await expect
          .element(page.getByCSS(`[data-probe="${name}"]`).first())
          .toBeVisible()
      }
      await expectChartPartConformance(name, mode, probes)
    })
  }
}
