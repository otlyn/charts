"use client"
import * as React from "react"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import { ringCenter, type ChartLayout } from "../utils/chart-options.js"
import {
  loadingAttributes,
  measureChartCenters,
  useChartContext,
  type ChartLoadingStatus,
} from "../root/chart-root-context.js"
import { type PartProps, usePartRender } from "../utils/use-part-render.js"

export type ChartCenterState = {
  layout: ChartLayout
  /**
   * Text alignment against the circle's center. Defaults to `"center"`,
   * including partial rings.
   */
  position: "above" | "center" | "below"
  loadingStatus: ChartLoadingStatus
}

export type ChartCenterProps = PartProps<"div", ChartCenterState>

/**
 * Text at the center of a ring, such as a donut or a gauge.
 * Content is centered on the full circle's origin, including partial rings.
 * Place it in `<Chart.Plot>`. Renders a `<div>` element.
 */
export function ChartCenter(props: ChartCenterProps) {
  const { spec, size, layout, loadingStatus, centerRefs, setSize } =
    useChartContext()
  const elementRef = React.useRef<Element>(null)
  const { x, y, position } = ringCenter(spec, size)

  useIsoLayoutEffect(() => {
    const element = elementRef.current
    if (!element) return
    centerRefs.current.add(element)
    const measure = () => {
      const center = measureChartCenters(centerRefs.current)
      setSize((current) =>
        current.center?.width === center?.width &&
        current.center?.height === center?.height
          ? current
          : { ...current, center }
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      centerRefs.current.delete(element)
      measure()
    }
  }, [centerRefs, setSize])

  return usePartRender({
    tag: "div",
    slot: "chart-center",
    state: React.useMemo(
      () => ({ layout, position, loadingStatus }),
      [layout, position, loadingStatus]
    ),
    props,
    ref: elementRef,
    stateAttributesMapping: loadingAttributes,
    defaultStyle: { "--chart-x": x, "--chart-y": y } as React.CSSProperties,
  })
}

export declare namespace ChartCenter {
  type Props = ChartCenterProps
  type State = ChartCenterState
  type CssVariables = "--chart-x" | "--chart-y"
}
