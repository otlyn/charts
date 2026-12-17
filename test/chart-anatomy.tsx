import * as React from "react"
import { vi, type Mock } from "vitest"
import type { HTMLProps } from "@base-ui/react/types"
import { Chart } from "../src"

export const chartData = [
  { month: "Jan", alpha: 100, beta: 80 },
  { month: "Feb", alpha: 140, beta: 90 },
]

export type RenderMode = "default" | "element" | "function"
type ProbeElementProps = HTMLProps & {
  "data-render-element"?: string
  "data-render-state"?: string
}

export function createProbe(mode: RenderMode = "default") {
  const refs = new Map<string, Mock<(node: Element | null) => void>>()
  const renderRefs = new Map<string, Mock<(node: Element | null) => void>>()
  const tags = new Map<string, string>()
  const probe = (name: string, tag = "span") => {
    const ref = refs.get(name) ?? vi.fn<(node: Element | null) => void>()
    const renderRef =
      renderRefs.get(name) ?? vi.fn<(node: Element | null) => void>()
    refs.set(name, ref)
    renderRefs.set(name, renderRef)
    tags.set(name, tag)
    return {
      "data-probe": name,
      title: `Forwarded ${name}`,
      ref,
      className: () => "probe",
      style: () => ({ outlineOffset: 3 }),
      render:
        mode === "element"
          ? React.createElement<ProbeElementProps>(tag, {
              ref: renderRef,
              className: "render-element",
              style: { outlineWidth: 2 },
              "data-render-element": "custom",
            })
          : mode === "function"
            ? (props: HTMLProps, state: object) =>
                React.createElement<ProbeElementProps>(tag, {
                  ...props,
                  "data-render-state": JSON.stringify(state),
                })
            : undefined,
    }
  }
  return { probe, refs, renderRefs, tags }
}

export function ChartAnatomy({
  probes = createProbe(),
  controlled = false,
  accept = true,
  cancel = false,
}: {
  probes?: ReturnType<typeof createProbe>
  controlled?: boolean
  accept?: boolean
  cancel?: boolean
}) {
  const { probe } = probes
  const actions = React.useRef<Chart.Root.Actions | null>(null)
  const [hidden, setHidden] = React.useState<string[]>([])
  const [late, setLate] = React.useState(false)
  const [report, setReport] = React.useState("")
  const [clickReport, setClickReport] = React.useState("")
  return (
    <>
      <style>{`
        [data-probe=root] { width: 500px; }
        [data-probe=plot] { position: relative; width: 400px; height: 240px; }
        [data-probe=canvas] { position: absolute; }
        [data-probe=grid], [data-probe=center], [data-probe=empty] { position: absolute; pointer-events: none; }
        [data-probe=tooltip-marker] { display: inline-block; width: 8px; height: 8px; }
      `}</style>
      <button onClick={() => setLate((current) => !current)}>
        Toggle early series
      </button>
      <button onClick={() => actions.current?.toggle("alpha")}>
        Toggle Alpha
      </button>
      <button
        onClick={() => {
          actions.current?.toggle("alpha")
          actions.current?.toggle("alpha")
        }}
      >
        Toggle twice
      </button>
      <output data-testid="change-report">{report}</output>
      <output data-testid="click-report">{clickReport}</output>
      <Chart.Root
        {...probe("root", "section")}
        data-loading-attribute={Chart.RootDataAttributes.loading}
        data-x-variable={Chart.SeriesLabelCssVariables.chartX}
        data={chartData}
        hidden={controlled ? hidden : undefined}
        actionsRef={actions}
        onHiddenChange={(next, details) => {
          setReport(
            JSON.stringify({
              hidden: next,
              reason: details.reason,
              event: details.event.type,
              trigger: details.trigger?.getAttribute("data-probe"),
            })
          )
          if (cancel) details.cancel()
          if (controlled && accept && !cancel) setHidden(next)
        }}
      >
        <Chart.Plot {...probe("plot", "div")}>
          <Chart.Canvas {...probe("canvas", "div")} />
          <Chart.Grid {...probe("grid", "div")}>
            <Chart.GridLine {...probe("grid-line", "div")} />
          </Chart.Grid>
          {late && (
            <Chart.Series
              input={{
                type: "bar",
                name: "month",
                value: "beta",
                label: "Beta",
              }}
            />
          )}
          <Chart.Series
            {...probe("series")}
            input={{
              type: "bar",
              name: "month",
              value: "alpha",
              label: "Alpha",
            }}
            onItemClick={(item, details) =>
              setClickReport(JSON.stringify({ item, reason: details.reason }))
            }
          >
            <Chart.SeriesLabel {...probe("series-label")} />
          </Chart.Series>
          <Chart.Center {...probe("center", "div")}>
            <Chart.CenterValue {...probe("center-value")} />
            <Chart.CenterLabel {...probe("center-label")}>
              Total
            </Chart.CenterLabel>
          </Chart.Center>
          <Chart.Empty {...probe("empty", "div")} show>
            <Chart.EmptyPlaceholder {...probe("empty-placeholder", "svg")} />
            <Chart.EmptyTitle {...probe("empty-title", "div")}>
              Empty
            </Chart.EmptyTitle>
            <Chart.EmptyDescription {...probe("empty-description", "div")}>
              Description
            </Chart.EmptyDescription>
            <Chart.EmptyAction {...probe("empty-action", "div")}>
              Action
            </Chart.EmptyAction>
          </Chart.Empty>
        </Chart.Plot>
        <Chart.Axis {...probe("axis", "div")}>
          <Chart.AxisLabel {...probe("axis-label")} />
        </Chart.Axis>
        <Chart.Tooltip {...probe("tooltip", "div")}>
          {({ payload }) => (
            <>
              <Chart.TooltipTitle {...probe("tooltip-title", "div")}>
                {payload.title}
              </Chart.TooltipTitle>
              {payload.items.map((item) => (
                <Chart.TooltipItem
                  {...probe("tooltip-item", "div")}
                  key={item.id}
                >
                  <Chart.TooltipMarker
                    {...probe("tooltip-marker")}
                    color={item.color}
                  />
                  <Chart.TooltipLabel {...probe("tooltip-label")}>
                    {item.label}
                  </Chart.TooltipLabel>
                  <Chart.TooltipValue {...probe("tooltip-value")}>
                    {item.value}
                  </Chart.TooltipValue>
                </Chart.TooltipItem>
              ))}
            </>
          )}
        </Chart.Tooltip>
        <Chart.Legend {...probe("legend", "div")}>
          <Chart.LegendItem {...probe("legend-item", "button")} value="alpha">
            <Chart.LegendMarker {...probe("legend-marker")} />
            <Chart.LegendLabel {...probe("legend-label")}>
              Alpha
            </Chart.LegendLabel>
            <Chart.LegendValue {...probe("legend-value")}>
              240
            </Chart.LegendValue>
          </Chart.LegendItem>
        </Chart.Legend>
        <Chart.Legend data-testid="order-legend">
          {(item) => (
            <Chart.LegendItem value={item.id}>
              <Chart.LegendLabel>{item.label}</Chart.LegendLabel>
            </Chart.LegendItem>
          )}
        </Chart.Legend>
      </Chart.Root>
      <Chart.Root>
        <Chart.Fallback {...probe("fallback", "div")}>Loading</Chart.Fallback>
      </Chart.Root>
    </>
  )
}
