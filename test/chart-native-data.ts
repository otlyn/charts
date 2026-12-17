import type { Chart } from "../src"

export type NativeSeries = Chart.Series.Props["input"]
export type NativeFieldSeries = Extract<NativeSeries, { name: string }>
export const months = ["January", "February", "March", "April", "May", "June"]
export const paired = months.map((month, index) => ({
  month,
  desktop: [186, 305, 237, 73, 209, 214][index]!,
  mobile: [80, 200, 120, 190, 130, 140][index]!,
}))
export const negative = months.map((month, index) => ({
  month,
  product: [186, 205, 237, 173, 209, 214][index]!,
  services: [80, 120, 95, 140, 130, 150][index]!,
  expenses: [-150, -260, -180, -210, -190, -240][index]!,
}))
export const visitors = [
  { name: "Chrome", value: 275 },
  { name: "Safari", value: 200 },
  { name: "Firefox", value: 187 },
  { name: "Edge", value: 173 },
  { name: "Other", value: 90 },
  { name: "Opera", value: 120 },
]
export const conversion = [
  { name: "Visited", value: 12400 },
  { name: "Viewed product", value: 8600 },
  { name: "Added to cart", value: 4200 },
  { name: "Purchased", value: 1800 },
]
export const tiers = [
  { name: "Self-service", value: 9200 },
  { name: "Community", value: 5400 },
  { name: "Support desk", value: 2100 },
  { name: "Engineering", value: 600 },
]
export const traffic = [
  { name: "Chrome", values: [186, 305, 237, 273, 209, 264] },
  { name: "Safari", values: [128, 162, 141, 190, 150, 175] },
  { name: "Firefox", values: [95, 120, 110, 98, 130, 115] },
  { name: "Edge", values: [80, 72, 95, 88, 76, 102] },
  { name: "Opera", values: [45, 60, 52, 70, 58, 64] },
  { name: "Other", values: [30, 42, 38, 35, 48, 40] },
]
export const trafficMonthly = months.map((month, index) => ({
  month: month.slice(0, 3),
  ...Object.fromEntries(
    traffic.map(({ name, values }) => [name, values[index]!])
  ),
}))
export const trafficTotals = traffic.map(({ name, values }) => ({
  name,
  value: values.reduce((sum, value) => sum + value, 0),
}))
export const sources = [
  { value: "direct", label: "Direct", values: [186, 305, 237, 173, 209, 254] },
  { value: "search", label: "Search", values: [120, 180, 210, 160, 240, 280] },
  { value: "social", label: "Social", values: [80, 140, 110, 190, 150, 170] },
  { value: "email", label: "Email", values: [65, 90, 85, 120, 100, 135] },
  { value: "referral", label: "Referral", values: [45, 75, 60, 95, 80, 110] },
  { value: "ads", label: "Ads", values: [95, 130, 105, 80, 115, 145] },
]
export const sourceMonthly = months.map((month, index) => ({
  month,
  ...Object.fromEntries(
    sources.map(({ value, values }) => [value, values[index]!])
  ),
}))
export const trafficFields = (
  type: "line" | "bar" | "radar",
  extra: Partial<
    Omit<NativeFieldSeries, "type" | "name" | "value" | "label">
  > = {}
): readonly NativeFieldSeries[] =>
  traffic.map(({ name }, index) => ({
    type,
    name: "month",
    value: name,
    label: name,
    color: `chart-${index + 1}` as "chart-1",
    ...extra,
  }))
