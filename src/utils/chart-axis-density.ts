"use client"

import { ownerWindow } from "@base-ui/utils/owner"
import { useIsoLayoutEffect } from "@base-ui/utils/useIsoLayoutEffect"
import * as React from "react"

type LabelBounds = {
  index: number
  position: number
  start: number
  end: number
}

const LABEL_GAP = 8

export function visibleAxisLabelIndices(labels: readonly LabelBounds[]) {
  const grouped = new Map<number, LabelBounds>()
  labels.forEach((label) => {
    const previous = grouped.get(label.index)
    grouped.set(
      label.index,
      previous
        ? {
            ...previous,
            start: Math.min(previous.start, label.start),
            end: Math.max(previous.end, label.end),
          }
        : label
    )
  })
  const ordered = Array.from(grouped.values()).sort(
    (a, b) => a.position - b.position || a.index - b.index
  )
  const atStride = (stride: number) =>
    ordered.filter(
      (_, index) => index % stride === 0 || index === ordered.length - 1
    )
  const stride = Array.from(
    { length: ordered.length },
    (_, index) => index + 1
  ).find((stride) =>
    atStride(stride).every(
      (label, index, selected) =>
        index === 0 || label.start >= selected[index - 1]!.end + LABEL_GAP
    )
  )

  return (stride ? atStride(stride) : ordered.slice(0, 1)).map(
    ({ index }) => index
  )
}

export function useAxisLabelDensity(enabled: boolean, horizontal: boolean) {
  const [element, setElement] = React.useState<Element | null>(null)
  const [visible, setVisible] = React.useState<readonly number[] | null>(null)

  useIsoLayoutEffect(() => {
    if (!enabled || !element) return
    const labels = () =>
      Array.from(
        element.querySelectorAll(
          "[data-slot=chart-axis-label][data-chart-tick]"
        )
      ).filter(
        (label) =>
          label.closest("[data-slot=chart-axis]") === element &&
          !label.closest("[data-slot=chart-axis-sizer]")
      )
    const measure = () => {
      const axisBox = element.getBoundingClientRect()
      if ((horizontal ? axisBox.width : axisBox.height) <= 0) return
      const bounds = labels().map((label): LabelBounds => {
        const index = Number(label.getAttribute("data-chart-tick"))
        const tick = ownerWindow(label)
          .getComputedStyle(label)
          .getPropertyValue("--chart-tick")
          .trim()
        const position = Number(tick)
        if (
          !Number.isInteger(index) ||
          index < 0 ||
          !tick ||
          !Number.isFinite(position)
        ) {
          throw new Error("Otlyn Charts: Invalid axis label position.")
        }
        const box = label.getBoundingClientRect()
        return {
          index,
          position,
          start: horizontal ? box.left : box.top,
          end: horizontal ? box.right : box.bottom,
        }
      })
      const next = visibleAxisLabelIndices(bounds)
      setVisible((previous) =>
        previous?.length === next.length &&
        previous.every((index, offset) => index === next[offset])
          ? previous
          : next
      )
    }
    const resizeObserver = new ResizeObserver(measure)
    const observeLabels = () => {
      resizeObserver.disconnect()
      resizeObserver.observe(element)
      labels().forEach((label) => resizeObserver.observe(label))
    }
    const mutationObserver = new MutationObserver((records) => {
      if (records.some(({ type }) => type === "childList")) observeLabels()
      measure()
    })
    observeLabels()
    mutationObserver.observe(element, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "style", "data-chart-tick"],
    })
    element.addEventListener("transitionend", measure)
    measure()
    return () => {
      resizeObserver.disconnect()
      mutationObserver.disconnect()
      element.removeEventListener("transitionend", measure)
    }
  }, [enabled, horizontal, element])

  return { ref: setElement, visible: enabled ? visible : null }
}
