"use client"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import type { useRender } from "@base-ui/react/use-render"
import * as React from "react"
import { isShown, type ChartItem } from "../utils/chart-options.js"
import {
  useChartContext,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { resolveStateValue } from "../utils/use-part-render.js"

export type ChartLegendSide = "top" | "bottom"

export type ChartLegendState = ToggleGroupPrimitive.State & {
  /** The plot edge the legend sits beside. */
  side: ChartLegendSide
  loadingStatus: ChartLoadingStatus
}

export type ChartLegendProps = Omit<
  ToggleGroupPrimitive.Props,
  | "value"
  | "defaultValue"
  | "onValueChange"
  | "multiple"
  | "className"
  | "style"
  | "render"
  | "children"
> & {
  /**
   * The legend's content, or a function of each item that returns its
   * `LegendItem`. Renders nothing by default.
   */
  children?: React.ReactNode | ((item: ChartItem) => React.ReactNode)
  /**
   * The plot edge the legend sits beside, exposed as `data-side`.
   * @default "bottom"
   */
  side?: ChartLegendSide
  className?: string | ((state: ChartLegendState) => string | undefined)
  style?:
    | React.CSSProperties
    | ((state: ChartLegendState) => React.CSSProperties | undefined)
  /**
   * Replaces the rendered `<div>` with another element, or a function of its
   * props and `ChartLegend.State` that returns one.
   */
  render?: useRender.ComponentProps<"div", ChartLegendState>["render"]
}

/**
 * A group of toggles that show and hide the chart's items. `disabled` makes
 * it display-only. Pass a function as children to render each item's
 * `LegendItem`.
 * Renders a `<div>` element.
 */
export function ChartLegend({
  side = "bottom",
  children,
  className,
  style,
  render,
  ...props
}: ChartLegendProps) {
  const { items, spec, setHidden, loadingStatus } = useChartContext()
  const ids = items.map(({ id }) => id)
  const legendState = (
    state: ToggleGroupPrimitive.State
  ): ChartLegendState => ({
    ...state,
    side,
    loadingStatus,
  })

  return (
    <ToggleGroupPrimitive
      data-slot="chart-legend"
      // Its items come from the series, so it waits for them.
      data-loading={loadingStatus === "loading" ? "" : undefined}
      data-side={side}
      multiple
      value={ids.filter(isShown(spec.hidden))}
      onValueChange={(shown, eventDetails) =>
        setHidden(
          ids.filter((id) => !shown.includes(id)),
          "legend-item-press",
          eventDetails.event,
          eventDetails.trigger
        )
      }
      className={(state) => resolveStateValue(className, legendState(state))}
      style={(state) => resolveStateValue(style, legendState(state))}
      render={
        typeof render === "function"
          ? (renderProps, state) => render(renderProps, legendState(state))
          : render
      }
      {...props}
    >
      {typeof children === "function"
        ? items.map((item) => (
            <React.Fragment key={item.id}>{children(item)}</React.Fragment>
          ))
        : children}
    </ToggleGroupPrimitive>
  )
}

export type ChartLegendPartState = Record<string, never>

export declare namespace ChartLegend {
  type Props = ChartLegendProps
  type State = ChartLegendState
  type Item = ChartItem
}
