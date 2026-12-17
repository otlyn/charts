import type { ChartMap } from "../src"
import {
  months,
  traffic,
  trafficMonthly,
  trafficTotals,
  trafficFields,
  type NativeSeries,
} from "./chart-native-data"

export const nativeVariants = [
  "bar",
  "grouped-bar",
  "horizontal-bar",
  "stacked-horizontal-bar",
  "percent-bar",
  "stacked-area",
  "percent-area",
  "streamgraph",
  "line",
  "linear-line",
  "step-line",
  "radar",
  "custom",
  "pie",
  "donut",
  "rose",
  "area",
  "treemap",
  "funnel",
  "pile",
  "sunburst",
  "scatter",
  "effectScatter",
  "boxplot",
  "candlestick",
  "heatmap",
  "gauge",
  "pictorial-bar",
  "graph",
  "chord",
  "sankey",
  "tree",
  "parallel",
  "map",
  "lines",
] as const
export type NativeVariant = (typeof nativeVariants)[number]
export type NativeSurface = "standalone" | "switcher"
export const shortMonths = months.map((month) => month.slice(0, 3))
export const total = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0)
const percentages = trafficMonthly.map((row, index) => {
  const sum = total(traffic.map(({ values }) => values[index]!))
  return {
    month: row.month,
    ...Object.fromEntries(
      traffic.map(({ name, values }) => [name, (100 * values[index]!) / sum])
    ),
  }
})
const hierarchy = traffic.map(({ name, values }) => ({
  name,
  value: total(values),
  children: values.map((value, index) => ({
    name: `${name} - ${shortMonths[index]}`,
    value,
  })),
}))
const connections = traffic.map(({ name, values }, index) => ({
  source: name,
  target: traffic[(index + 1) % traffic.length]!.name,
  value: Math.round(total(values) / 4),
}))
const regions = [
  "North West",
  "North",
  "North East",
  "South West",
  "South",
  "South East",
]
const map: ChartMap = {
  name: "native-test-regions",
  geoJSON: {
    type: "FeatureCollection",
    features: regions.map((name, index) => {
      const x = (index % 3) * 10
      const y = index < 3 ? 10 : 0
      return {
        type: "Feature",
        properties: { name },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [x, y],
              [x + 10, y],
              [x + 10, y + 10],
              [x, y + 10],
              [x, y],
            ],
          ],
        },
      }
    }),
  },
}
const quantile = (values: readonly number[], fraction: number) => {
  const sorted = [...values].sort((a, b) => a - b)
  const index = (sorted.length - 1) * fraction
  return (
    sorted[Math.floor(index)]! +
    (sorted[Math.ceil(index)]! - sorted[Math.floor(index)]!) *
      (index - Math.floor(index))
  )
}
export const standaloneConversion = [
  { name: "Visited", value: 1200 },
  { name: "Viewed product", value: 960 },
  { name: "Added to cart", value: 540 },
  { name: "Started checkout", value: 360 },
  { name: "Purchased", value: 240 },
]
export type NativeFamily = {
  data?: readonly object[]
  inputs: readonly NativeSeries[]
  axis?: boolean
  horizontal?: boolean
  clip?: boolean
  labels?: boolean
}

export function nativeFamily(
  variant: NativeVariant,
  surface: NativeSurface = "switcher"
): NativeFamily {
  const base = { id: "visitors", label: "Visitors" }
  if (
    [
      "bar",
      "grouped-bar",
      "horizontal-bar",
      "stacked-horizontal-bar",
      "percent-bar",
    ].includes(variant)
  ) {
    return {
      data: variant === "percent-bar" ? percentages : trafficMonthly,
      inputs: trafficFields("bar", {
        ...(["bar", "stacked-horizontal-bar", "percent-bar"].includes(
          variant
        ) && { stack: "visitors" }),
      }),
      axis: true,
      horizontal: variant.includes("horizontal"),
    }
  }
  if (
    [
      "area",
      "stacked-area",
      "percent-area",
      "line",
      "linear-line",
      "step-line",
      "radar",
    ].includes(variant)
  ) {
    return {
      data: variant === "percent-area" ? percentages : trafficMonthly,
      axis: true,
      clip: variant === "area",
      inputs: trafficFields(variant === "radar" ? "radar" : "line", {
        ...(variant.includes("area") && { areaStyle: true }),
        ...(["stacked-area", "percent-area"].includes(variant) && {
          stack: "visitors",
        }),
        ...(["linear-line", "step-line"].includes(variant) && {
          smooth: false,
        }),
        ...(variant === "step-line" && { step: "end" }),
      }),
    }
  }
  if (variant === "pie" || variant === "donut" || variant === "rose") {
    return {
      data: trafficTotals,
      inputs: [
        {
          type: "pie",
          name: "name",
          value: "value",
          label: "Visitors",
          ...(variant === "donut" && { radius: ["55%", "90%"] }),
          ...(variant === "rose" && {
            roseType: "area",
            radius: ["12%", "85%"],
          }),
        },
      ],
    }
  }
  if (variant === "streamgraph")
    return {
      axis: true,
      inputs: [
        {
          ...base,
          type: "themeRiver",
          data: traffic.flatMap(({ name, values }) =>
            values.map((value, index) => ({
              name,
              value,
              time: Date.UTC(2024, index, 1),
            }))
          ),
        },
      ],
    }
  if (variant === "custom")
    return {
      axis: true,
      inputs: [
        {
          type: "custom",
          id: "ranges",
          label: "Monthly visitor range",
          data: traffic.map(({ name, values }) => ({
            name,
            value: [Math.min(...values), Math.max(...values)],
          })),
        },
      ],
    }
  if (variant === "treemap" || variant === "sunburst" || variant === "tree")
    return {
      labels: variant === "treemap",
      inputs: [
        {
          ...base,
          type: variant,
          data:
            variant === "tree"
              ? [{ name: "Visitors", children: hierarchy }]
              : variant === "sunburst"
                ? hierarchy
                : trafficTotals,
        },
      ],
    }
  if (variant === "funnel" || variant === "pile")
    return {
      inputs: [
        {
          ...base,
          type: variant,
          ...(variant === "funnel" &&
            surface === "standalone" && { id: "conversion" }),
          data:
            variant === "funnel" && surface === "standalone"
              ? standaloneConversion
              : trafficTotals,
        },
      ],
    }
  if (variant === "scatter" || variant === "effectScatter")
    return {
      axis: true,
      inputs: traffic.map(({ name, values }, index) => ({
        type: variant,
        id: name,
        label: name,
        color: `chart-${index + 1}` as "chart-1",
        data: values.map((value, month) => ({
          name: shortMonths[month]!,
          value: [month + 1, value],
        })),
      })),
    }
  if (variant === "boxplot")
    return {
      axis: true,
      inputs: [
        {
          type: "boxplot",
          id: "distribution",
          label: "Monthly visitors",
          data: traffic.map(({ name, values }) => ({
            name,
            value: [0, 0.25, 0.5, 0.75, 1].map((fraction) =>
              quantile(values, fraction)
            ) as [number, number, number, number, number],
          })),
        },
      ],
    }
  if (variant === "candlestick")
    return {
      axis: true,
      inputs: [
        {
          type: "candlestick",
          id: "price",
          label: "Sample price",
          data: [
            [180, 220, 160, 240],
            [220, 200, 190, 250],
            [200, 260, 185, 280],
            [260, 235, 210, 290],
            [235, 280, 220, 310],
            [280, 305, 255, 330],
          ].map((value, index) => ({
            name: shortMonths[index]!,
            value: value as [number, number, number, number],
          })),
        },
      ],
    }
  if (variant === "heatmap")
    return {
      axis: true,
      inputs: [
        {
          ...base,
          type: "heatmap",
          xLabels: shortMonths,
          yLabels: traffic.map(({ name }) => name),
          data: traffic.flatMap(({ name, values }, row) =>
            values.map((value, month) => ({
              name: `${name} - ${shortMonths[month]}`,
              value: [month, row, value],
            }))
          ),
        },
      ],
    }
  if (variant === "gauge")
    return {
      inputs:
        surface === "standalone"
          ? [
              {
                type: "gauge",
                id: "completion",
                label: "Completion (%)",
                min: 0,
                max: 100,
                data: [{ name: "Target completion", value: 72 }],
              },
            ]
          : [
              {
                ...base,
                type: "gauge",
                data: trafficTotals,
                max: total(trafficTotals.map(({ value }) => value)),
              },
            ],
    }
  if (variant === "pictorial-bar")
    return {
      axis: true,
      inputs: [{ ...base, type: "pictorialBar", data: trafficTotals }],
    }
  if (variant === "graph" || variant === "chord")
    return {
      inputs: [
        {
          type: variant,
          id: "connections",
          label: "Visitors",
          data: trafficTotals,
          links: connections,
        },
      ],
    }
  if (variant === "sankey")
    return {
      inputs: [
        {
          type: "sankey",
          id: "traffic",
          label: "Visitors",
          data: [...trafficTotals, { name: "Desktop" }, { name: "Mobile" }],
          links: trafficTotals.flatMap(({ name, value }) => [
            { source: name, target: "Desktop", value: Math.round(value * 0.7) },
            {
              source: name,
              target: "Mobile",
              value: value - Math.round(value * 0.7),
            },
          ]),
        },
      ],
    }
  if (variant === "parallel")
    return {
      axis: true,
      inputs: traffic.map(({ name, values }, index) => ({
        type: "parallel",
        id: name,
        label: name,
        color: `chart-${index + 1}` as "chart-1",
        dimensions: shortMonths,
        data: [{ name, value: values }],
      })),
    }
  if (variant === "map")
    return {
      inputs: [
        {
          ...base,
          type: "map",
          id: "regions",
          map,
          data: trafficTotals.map(({ value }, index) => ({
            name: regions[index]!,
            value,
          })),
        },
      ],
    }
  return {
    axis: true,
    inputs: [
      {
        type: "lines",
        id: "routes",
        label: "Traffic",
        data: traffic.map(({ name, values }, index) => ({
          name,
          value: total(values),
          coords: [
            [
              Math.cos((index / 6) * 2 * Math.PI),
              Math.sin((index / 6) * 2 * Math.PI),
            ],
            [
              Math.cos(((index + 1) / 6) * 2 * Math.PI),
              Math.sin(((index + 1) / 6) * 2 * Math.PI),
            ],
          ],
        })),
      },
    ],
  }
}
