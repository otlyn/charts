"use client"
import * as React from "react"
import { visibleTotal } from "../utils/chart-options.js"
import { useChartContext } from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartCenterValueState = {
  /** The total of the items currently shown. */
  total: number
}

export type ChartCenterValueProps = Omit<
  PartProps<"span", ChartCenterValueState>,
  "children"
> & {
  /** Replaces the total, or formats it when given a function. */
  children?: React.ReactNode | ((total: number) => React.ReactNode)
}

/**
 * The value in the center. Shows the total of the items currently shown,
 * formatted with the root's `format` and `locale`.
 * Renders a `<span>` element.
 */
export function ChartCenterValue({
  children,
  ...props
}: ChartCenterValueProps) {
  const { spec, formatValue } = useChartContext()
  const total = visibleTotal(spec)

  return usePartRender({
    tag: "span",
    slot: "chart-center-value",
    state: React.useMemo(() => ({ total }), [total]),
    props: {
      ...props,
      children:
        typeof children === "function"
          ? children(total)
          : (children ?? formatValue(total)),
    },
    stateAttributesMapping: { total: () => null },
  })
}

export declare namespace ChartCenterValue {
  type Props = ChartCenterValueProps
  type State = ChartCenterValueState
}
