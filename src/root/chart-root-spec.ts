import {
  toSeriesSpec,
  namesSide,
  type ChartOrientation,
  type ChartSpec,
} from "../utils/chart-options.js"
import type { PartStore } from "./chart-part-store.js"

export const NO_HIDDEN: readonly string[] = []

export const NO_DATA: readonly object[] = []

export type StoreParts = ReturnType<PartStore["getSnapshot"]>

export const toSpec = (
  parts: StoreParts,
  orientation: ChartOrientation,
  hidden: readonly string[],
  paletteSize?: number
): ChartSpec => {
  const entries = parts.map(({ entry }) => entry)

  const spec: ChartSpec = {
    series: entries
      .flatMap((entry) => (entry.kind === "series" ? [entry] : []))
      .map(({ data, input }, index) =>
        toSeriesSpec(data, input, index, paletteSize)
      ),
    orientation,
    hidden,
    grid: entries.some(({ kind }) => kind === "grid"),
    axis: entries.some(({ kind }) => kind === "axis"),
    tooltip: entries.some(({ kind }) => kind === "tooltip"),
  }
  return {
    ...spec,
    axisSides: [
      ...new Set(
        entries.flatMap((entry) =>
          entry.kind === "axis" ? [entry.side ?? namesSide(spec)] : []
        )
      ),
    ],
  }
}
