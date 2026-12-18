"use client"
import { mergeProps } from "@base-ui/react/merge-props"
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { useMergedRefs } from "@base-ui/utils/useMergedRefs"
import * as React from "react"
import { chartColorVar, isShown } from "../utils/chart-options.js"
import { chartColorStyle, useChartContext } from "../root/chart-root-context.js"
import { resolveStateValue } from "../utils/use-part-render.js"

export type ChartLegendItemProps = Omit<
  TogglePrimitive.Props<string>,
  "value"
> & {
  /** The id of the item it shows and hides. */
  value: string
}

/**
 * A toggle that shows and hides one item. Hover or keyboard focus emphasizes
 * the visible item. Pressed while the item is shown.
 * Renders a `<button>` element.
 */
export function ChartLegendItem({
  value,
  className,
  style,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  onPressedChange,
  ref,
  ...props
}: ChartLegendItemProps) {
  const itemRef = React.useRef<HTMLElement>(null)
  const mergedRef = useMergedRefs(itemRef, ref)
  const {
    items,
    spec,
    legendItem,
    plotItem,
    setLegendHover,
    setLegendFocus,
    themeColors,
  } = useChartContext()
  const item = items.find(({ id }) => id === value)
  const color =
    item &&
    (themeColors[`--chart-${item.color + 1}`] || chartColorVar(item.color))
  const clearHover = React.useCallback(
    () => setLegendHover((current) => (current === value ? null : current)),
    [setLegendHover, value]
  )
  const clearFocus = React.useCallback(
    () => setLegendFocus((current) => (current === value ? null : current)),
    [setLegendFocus, value]
  )

  React.useEffect(
    () => () => {
      clearHover()
      clearFocus()
    },
    [clearHover, clearFocus]
  )

  const hoverProps = mergeProps<"button">(
    {
      onPointerEnter: (event) => {
        if (event.pointerType !== "touch") {
          setLegendHover(value)
        }
      },
      onPointerLeave: clearHover,
      onFocus: (event) => {
        if (event.currentTarget.matches(":focus-visible")) {
          setLegendFocus(value)
        }
      },
      onBlur: clearFocus,
    },
    { onPointerEnter, onPointerLeave, onFocus, onBlur }
  )

  return (
    <TogglePrimitive
      data-slot="chart-legend-item"
      data-highlighted={
        isShown(spec.hidden)(value) &&
        (legendItem === value || plotItem === value)
          ? ""
          : undefined
      }
      className={(state) => resolveStateValue(className, state)}
      style={(state) => ({
        ...chartColorStyle(color),
        ...resolveStateValue(style, state),
      })}
      {...props}
      {...hoverProps}
      ref={mergedRef}
      onPressedChange={(pressed, details) => {
        // Toggle creates its details without a trigger and passes the same
        // object on to the group, so <Chart.Legend> receives it through this.
        details.trigger = itemRef.current ?? undefined
        onPressedChange?.(pressed, details)
      }}
      value={value}
    />
  )
}

export declare namespace ChartLegendItem {
  type Props = ChartLegendItemProps
  type State = TogglePrimitive.State
  type CssVariables = "--chart-color"
}
