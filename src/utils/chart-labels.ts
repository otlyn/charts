import {
  flattenNodes,
  FUNNEL_INSET,
  funnelLayout,
  nodeValue,
  sunburstDepth,
  sunburstRadius,
  type ChartDatum,
  type ChartNode,
  type FamilySeriesInput,
} from "./chart-families.js"
import {
  BAR_GAP,
  BAR_WIDTH,
  chartItems,
  chartLayout,
  drawnBarValue,
  isCartesian,
  isShown,
  isStackedBar,
  nameTicks,
  PIE_RADIUS,
  pieRing,
  PLOT_BLEED,
  radiusFractions,
  ringMinAngle,
  SEGMENT_GAP,
  stackBounds,
  stackedBarPieces,
  valuePosition,
  type ChartSize,
  type ChartSpec,
  type SeriesSpec,
} from "./chart-options.js"
import { sum } from "./chart-math.js"

// Where <Chart.SeriesLabel> places each item's label, read from the same
// layout ECharts is given, so the labels sit on the shapes it draws.

export type ChartSeriesLabelSide = "inside" | "outside"

// One label's item and where it sits. x and y are fractions of the plot; a
// ring's labels are also offset from there along an angle, in degrees
// clockwise from 12 o'clock, by a radius, as a fraction of half the plot's
// shorter side, so they follow the arc as slices move. dx and dy push the
// label off its anchor by its own size, from -1 to 1. Width and height are
// the item's shape, as fractions of the plot, so a label can fit inside it;
// points and slices have none.
export type SeriesLabelAnchor = {
  /** The legend item the label belongs to. */
  id: string
  /** The point's name, such as its month. */
  name: string
  /** The point's index in the series' data. */
  index: number
  value: number
  /** The value's share of the items it is compared with; see seriesLabelAnchors. */
  share: number
  hidden: boolean
  x: number
  y: number
  angle: number
  radius: number
  dx: number
  dy: number
  width: number
  height: number
  barEnd?: number
}

const LABEL_GAP = 6
const VERTICAL_BAR_LABEL_GAP = 4

export const barLabelGap = (orientation: ChartSpec["orientation"]) =>
  orientation === "horizontal" ? LABEL_GAP : VERTICAL_BAR_LABEL_GAP

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0)

const normalizedBarLabelGap = (
  { orientation }: ChartSpec,
  { width, height }: ChartSize
) => {
  const horizontal = orientation === "horizontal"
  return ratio(
    barLabelGap(orientation),
    (horizontal ? width : height) - 2 * PLOT_BLEED
  )
}

const at = (x: number, y: number, width = 0, height = 0) => ({
  x,
  y,
  angle: 0,
  radius: 0,
  width,
  height,
})

const centered = { dx: 0, dy: 0 }

const radialPush = (angle: number) => {
  const radians = (angle * Math.PI) / 180
  const round = (value: number) => Math.round(value * 1e9) / 1e9 || 0

  return { dx: round(Math.sin(radians)), dy: round(-Math.cos(radians)) }
}

// The series as if it were shown, so the labels of a hidden plain bar or
// line series fade where its shapes would be.
const asShown = (spec: ChartSpec, id: string): ChartSpec => ({
  ...spec,
  hidden: spec.hidden.filter((hidden) => hidden !== id),
})

const plainBars = (spec: ChartSpec) =>
  spec.series.filter(
    (series) =>
      series.type === "bar" &&
      !isStackedBar(series) &&
      isShown(spec.hidden)(series.id)
  )

// A bar's center across its band, as an offset from the band's center, and
// its thickness, in fractions of the plot. ECharts lays shown plain bars side
// by side, a quarter of a bar apart, in the share of the band they take;
// stacked bars are drawn across the middle of it.
const barSlot = (spec: ChartSpec, series: SeriesSpec) => {
  const count = series.names.length
  const band = (count > 0 ? 1 / count : 0) * BAR_WIDTH
  if (isStackedBar(series)) {
    return { offset: 0, thickness: band }
  }
  const bars = plainBars(spec)
  const slot = bars.indexOf(series)
  const thickness = band / (bars.length + BAR_GAP * (bars.length - 1))

  return {
    offset: -band / 2 + slot * thickness * (1 + BAR_GAP) + thickness / 2,
    thickness,
  }
}

// A stacked line's value at a point: ECharts adds it to the shown series
// before it in its stack whose values there have the same sign.
const stackedLineValue = (
  spec: ChartSpec,
  series: SeriesSpec,
  index: number
) => {
  const value = series.values[index] ?? 0
  if (series.stack === undefined) {
    return value
  }
  const before = spec.series
    .slice(0, spec.series.indexOf(series))
    .filter(
      (other) =>
        other.type === "line" &&
        other.stack === series.stack &&
        isShown(spec.hidden)(other.id)
    )
    .map((other) => other.values[index] ?? 0)
    .filter((other) => other >= 0 === value >= 0)

  return value + sum(before)
}

// A bar's or point's extent along the value axis, from its base to its end.
const valueExtent = (
  spec: ChartSpec,
  series: SeriesSpec,
  size: ChartSize,
  index: number
) => {
  if (isStackedBar(series)) {
    const { position, at: piecesAt } = stackedBarPieces(spec, series, size)
    const piece = piecesAt(index)[position]

    return { from: piece?.start ?? 0, to: piece?.end ?? 0 }
  }
  if (series.type === "bar") {
    return {
      from: 0,
      to: drawnBarValue(spec, size)(series, series.values[index] ?? 0),
    }
  }
  const value = stackedLineValue(spec, series, index)

  return { from: value, to: value }
}

const cartesianAnchors = (
  spec: ChartSpec,
  series: SeriesSpec,
  size: ChartSize,
  side: ChartSeriesLabelSide
): readonly SeriesLabelAnchor[] => {
  // Plain bars and lines leave when hidden; a stacked segment stays and
  // collapses in place, so its label goes with it.
  const shown = isStackedBar(series) ? spec : asShown(spec, series.id)
  const horizontal = spec.orientation === "horizontal"
  const valueAt = valuePosition(shown, size)
  const gap = series.type === "bar" ? normalizedBarLabelGap(shown, size) : 0
  const { offset, thickness } =
    series.type === "bar" ? barSlot(shown, series) : { offset: 0, thickness: 0 }
  const ticks = nameTicks(shown, size)
  const compared = shown.series.filter(
    (other) => isCartesian(other) && isShown(shown.hidden)(other.id)
  )

  return series.values.map((value, index) => {
    const { from, to } = valueExtent(shown, series, size, index)
    const unstackedBar = series.type === "bar" && !isStackedBar(series)
    const end = unstackedBar ? Math.max(from, to) : to
    const sign = (series.type === "bar" ? end - from : end) < 0 ? -1 : 1
    const along = (ticks[index]?.position ?? 0) + offset
    const across =
      side === "inside"
        ? valueAt((from + to) / 2)
        : valueAt(end) + (horizontal ? sign : -sign) * gap
    const length =
      series.type === "bar" ? Math.abs(valueAt(to) - valueAt(from)) : 0
    const push =
      side === "inside"
        ? centered
        : horizontal
          ? { dx: sign, dy: 0 }
          : { dx: 0, dy: -sign }

    return {
      id: series.id,
      name: series.names[index] ?? "",
      index,
      value,
      share: ratio(
        Math.abs(value),
        sum(compared.map((other) => Math.abs(other.values[index] ?? 0)))
      ),
      hidden: !isShown(spec.hidden)(series.id),
      ...(horizontal
        ? at(across, along, length, thickness)
        : at(along, across, thickness, length)),
      ...push,
      barEnd:
        series.type === "bar" && side === "outside" ? valueAt(end) : undefined,
    }
  })
}

export const stackLabelAnchors = (
  spec: ChartSpec,
  series: SeriesSpec,
  size: ChartSize,
  emphasized?: SeriesSpec
): readonly SeriesLabelAnchor[] => {
  const group = spec.series.filter(
    (item) => item.type === "bar" && item.stack === series.stack
  )
  const shown = isShown(spec.hidden)
  const horizontal = spec.orientation === "horizontal"
  const valueAt = valuePosition(spec, size)
  const gap = normalizedBarLabelGap(spec, size)
  const { at: piecesAt } = stackedBarPieces(spec, series, size)
  const { thickness } = barSlot(spec, series)

  return nameTicks(spec, size).flatMap(({ value: name, position }, index) => {
    const segments = group.filter((item) => (item.values[index] ?? 0) !== 0)
    if (segments.length === 0) return []

    const visible = segments.filter((item) => shown(item.id))
    if (emphasized && !visible.includes(emphasized)) return []

    const value = emphasized
      ? (emphasized.values[index] ?? 0)
      : sum(visible.map((item) => item.values[index] ?? 0))
    const { low, high } = stackBounds(piecesAt(index))
    const across = valueAt(high) + (horizontal ? gap : -gap)
    const length = Math.abs(valueAt(high) - valueAt(low))
    const total = sum(
      spec.series
        .filter((item) => isCartesian(item) && shown(item.id))
        .map((item) => Math.abs(item.values[index] ?? 0))
    )

    return [
      {
        id: emphasized?.id ?? series.id,
        name: String(name),
        index,
        value,
        share: ratio(Math.abs(value), total),
        hidden: visible.length === 0,
        barEnd: valueAt(high),
        ...(horizontal
          ? { ...at(across, position, length, thickness), dx: 1, dy: 0 }
          : { ...at(position, across, thickness, length), dx: 0, dy: -1 }),
      },
    ]
  })
}

// Each slice's start, from the start of the pie's sweep, and size, in
// degrees, as ECharts' pie lays them out over a sweep: slices narrower than
// the minimum angle are raised to it, and the others share what is left in
// proportion. ECharts first spreads the values over a full turn, even for a
// shorter sweep, to find which to raise. A null value draws no slice; it
// sits, at no size, where it would start.
export const pieAngles = (
  values: readonly (number | null)[],
  minAngle: number,
  roseType?: "radius" | "area",
  span = 360
) => {
  const drawn = values.filter((value): value is number => value !== null)
  const total = sum(drawn)
  const unit = 360 / (total || drawn.length || 1)
  const natural = (value: number) =>
    roseType === "area"
      ? span / drawn.length
      : total === 0
        ? unit
        : value * unit
  const raised = values.map(
    (value) => value !== null && natural(value) < minAngle
  )
  const first = values.map((value, index) =>
    value === null ? null : raised[index] ? minAngle : natural(value)
  )
  const rest = span - minAngle * raised.filter(Boolean).length
  const larger = sum(
    values.filter(
      (value, index): value is number => value !== null && !raised[index]
    )
  )
  // ECharts redistributes when a slice was raised or the sweep is shorter
  // than a full turn, sharing the rest by value, whatever the rose type. It
  // keeps every slice at exactly the minimum there, even one that already
  // was. Its threshold is a thousandth of a radian.
  const sizes = !(rest < 360)
    ? first
    : rest <= (1e-3 * 180) / Math.PI
      ? values.map((value) => (value === null ? null : span / drawn.length))
      : values.map((value, index) =>
          value === null
            ? null
            : first[index] === minAngle
              ? minAngle
              : value * ratio(rest, larger)
        )

  return sizes.map((angle, index) => ({
    start: sum(sizes.slice(0, index).map((size) => size ?? 0)),
    angle: angle ?? 0,
  }))
}

const pieAnchors = (
  spec: ChartSpec,
  series: SeriesSpec,
  size: ChartSize,
  side: ChartSeriesLabelSide
): readonly SeriesLabelAnchor[] => {
  const items = chartItems(spec)
  const minAngle = ringMinAngle(spec, size)
  const shown = items.map(({ id }) => isShown(spec.hidden)(id))
  // Hidden slices are left out; with a minimum angle, so are zero ones.
  const drawn = items.map(({ value }, index) =>
    shown[index] && (value !== 0 || minAngle === 0) ? value : null
  )
  const ring = pieRing(spec, size)
  const angles = pieAngles(drawn, minAngle, series.roseType, ring.span)
  const [inner, outer] = radiusFractions(series.radius ?? PIE_RADIUS)
  const largest = Math.max(0, ...drawn.map((value) => value ?? 0))
  const total = sum(drawn.map((value) => value ?? 0))
  const gap = ratio(LABEL_GAP, Math.min(size.width, size.height) / 2)

  return items.map(({ id, value }, index) => {
    const { start, angle } = angles[index]!
    const middle = ring.start + start + angle / 2
    const reach = series.roseType
      ? inner + (outer - inner) * ratio(value, largest)
      : outer
    return {
      id,
      name: id,
      index,
      value,
      share: ratio(value, shown[index] ? total : total + value),
      hidden: !shown[index],
      x: size.width > 0 ? ring.cx / size.width : 0.5,
      y: size.height > 0 ? ring.cy / size.height : 0.5,
      angle: middle,
      radius: side === "inside" ? (inner + reach) / 2 : reach + gap,
      width: 0,
      height: 0,
      ...(side === "inside" ? centered : radialPush(middle)),
    }
  })
}

// A funnel's labels, from its widest stage to its narrowest. Each stage's
// top edge is as wide as its drawn value and its bottom edge as the next
// stage's, as ECharts draws them; a pile is the funnel turned upside down.
const funnelAnchors = (
  spec: ChartSpec,
  type: "funnel" | "pile",
  data: readonly ChartDatum[],
  size: ChartSize,
  side: ChartSeriesLabelSide
): readonly SeriesLabelAnchor[] => {
  const stages = funnelLayout(data, spec)
  const width = size.width * (1 - 2 * FUNNEL_INSET.side)
  const height = Math.max(0, size.height - 2 * FUNNEL_INSET.end)
  const widest = Math.max(0, ...stages.map(({ drawn }) => drawn))
  const edge = (value: number) => ratio(value, widest) * width
  const visible = stages.filter(({ shown }) => shown)
  const largest = Math.max(0, ...visible.map(({ value }) => value))

  return stages.map((stage, position) => {
    const before = sum(stages.slice(0, position).map(({ height }) => height))
    const middle = FUNNEL_INSET.end + (before + stage.height / 2) * height
    const center = type === "pile" ? size.height - middle : middle
    const span =
      (edge(stage.drawn) + edge(stages[position + 1]?.drawn ?? 0)) / 2

    return {
      id: stage.name,
      name: stage.name,
      index: stage.index,
      value: stage.value,
      share: ratio(stage.value, Math.max(largest, stage.value)),
      hidden: !stage.shown,
      ...at(
        side === "inside" ? 0.5 : 0.5 + ratio(span / 2 + LABEL_GAP, size.width),
        ratio(center, size.height),
        ratio(span, size.width),
        ratio(stage.height * height, size.height)
      ),
      ...(side === "inside" ? centered : { dx: 1, dy: 0 }),
    }
  })
}

type Rect = { x: number; y: number; width: number; height: number }

// ECharts' treemap defaults: the golden ratio tiles aim for, and the
// smallest area, in square pixels, a tile is drawn at.
const SQUARE_RATIO = 0.5 * (1 + Math.sqrt(5))
const VISIBLE_MIN = 10

type Tile = { node: ChartNode; value: number; area: number; order: number }

// How far a row of tiles is from ECharts' square ratio; lower is better.
const worst = (row: readonly Tile[], fixedLength: number) => {
  const areas = row.map(({ area }) => area).filter((area) => area > 0)
  const rowArea = sum(row.map(({ area }) => area))
  const squareArea = rowArea * rowArea
  const f = fixedLength * fixedLength * SQUARE_RATIO

  return squareArea
    ? Math.max(
        (f * Math.max(0, ...areas)) / squareArea,
        squareArea / (f * Math.min(Infinity, ...areas))
      )
    : Infinity
}

// Lays a row of tiles along the shorter side of what is left, shrinking each
// by half the gap on every side, and returns what is left after it.
const placeRow = (
  row: readonly Tile[],
  fixedLength: number,
  rect: Rect,
  halfGap: number,
  flush: boolean
) => {
  const alongWidth = fixedLength === rect.width
  const [start, extent, crossStart, crossExtent] = alongWidth
    ? [rect.x, rect.width, rect.y, rect.height]
    : [rect.y, rect.height, rect.x, rect.width]
  const rowArea = sum(row.map(({ area }) => area))
  const natural = fixedLength ? rowArea / fixedLength : 0
  const thickness = flush || natural > crossExtent ? crossExtent : natural
  const across = Math.max(thickness - 2 * halfGap, 0)
  // Each tile takes its share of the row; the last one, or one that would
  // overrun it, takes what is left.
  const { placed } = row.reduce(
    (state, tile, index) => {
      const step = thickness ? tile.area / thickness : 0
      const remain = start + extent - state.last
      const length = index === row.length - 1 || remain < step ? remain : step
      const along = Math.max(length - 2 * halfGap, 0)
      const position = {
        along: state.last + Math.min(halfGap, along / 2),
        across: crossStart + Math.min(halfGap, across / 2),
      }
      const rect = alongWidth
        ? {
            x: position.along,
            y: position.across,
            width: along,
            height: across,
          }
        : {
            x: position.across,
            y: position.along,
            width: across,
            height: along,
          }

      return {
        last: state.last + length,
        placed: [...state.placed, { tile, rect }],
      }
    },
    { last: start, placed: [] as readonly { tile: Tile; rect: Rect }[] }
  )
  const rest = alongWidth
    ? { ...rect, y: rect.y + thickness, height: rect.height - thickness }
    : { ...rect, x: rect.x + thickness, width: rect.width - thickness }

  return { placed, rest }
}

// A node's children as ECharts' squarify lays them out in the node's
// rectangle: largest first, equal values in reverse order, too small ones
// dropped, then rows chosen to keep tiles near the square ratio.
const squarify = (
  children: readonly ChartNode[],
  rect: Rect,
  halfGap: number
): readonly { tile: Tile; rect: Rect }[] => {
  const inner = {
    x: rect.x - halfGap,
    y: rect.y - halfGap,
    width: Math.max(rect.width + 2 * halfGap, 0),
    height: Math.max(rect.height + 2 * halfGap, 0),
  }
  const totalArea = inner.width * inner.height
  const sorted = children
    .map((node, order) => ({ node, value: nodeValue(node), order }))
    .sort((a, b) => b.value - a.value || b.order - a.order)
  const total = sum(sorted.map(({ value }) => value))
  // From the smallest up, as ECharts drops them: one too small cuts off
  // every tile after it, but only the too small ones leave the sum.
  const kept = sorted.reduceRight(
    (state, { value }, index) =>
      (value / state.sum) * totalArea < VISIBLE_MIN
        ? { sum: state.sum - value, cut: index }
        : state,
    { sum: total, cut: sorted.length }
  )
  if (total === 0 || kept.sum === 0) {
    return []
  }
  const tiles = sorted.slice(0, kept.cut).map((tile) => ({
    ...tile,
    area: (tile.value / kept.sum) * totalArea,
  }))
  // ECharts' greedy row building: a tile joins the row while that keeps the
  // row's worst ratio from growing; otherwise the row is laid out.
  const step = (
    state: {
      rect: Rect
      fixed: number
      row: readonly Tile[]
      best: number
      placed: readonly { tile: Tile; rect: Rect }[]
    },
    tile: Tile
  ): typeof state => {
    const score = worst([...state.row, tile], state.fixed)
    if (score <= state.best) {
      return { ...state, row: [...state.row, tile], best: score }
    }
    const { placed, rest } = placeRow(
      state.row,
      state.fixed,
      state.rect,
      halfGap,
      false
    )
    return step(
      {
        rect: rest,
        fixed: Math.min(rest.width, rest.height),
        row: [],
        best: Infinity,
        placed: [...state.placed, ...placed],
      },
      tile
    )
  }
  const last = tiles.reduce(step, {
    rect: inner,
    fixed: Math.min(inner.width, inner.height),
    row: [],
    best: Infinity,
    placed: [],
  })

  return [
    ...last.placed,
    ...(last.row.length > 0
      ? placeRow(last.row, last.fixed, last.rect, halfGap, true).placed
      : []),
  ]
}

// The tiles a treemap draws its labels on: those without drawn children,
// each with the legend item it belongs to.
const treemapTiles = (
  nodes: readonly ChartNode[],
  rect: Rect,
  spec: ChartSpec,
  item?: string
): readonly { node: ChartNode; item: string; rect: Rect }[] =>
  squarify(
    item === undefined
      ? nodes.filter(({ name }) => isShown(spec.hidden)(name))
      : nodes,
    rect,
    SEGMENT_GAP / 2
  ).flatMap(({ tile, rect }) => {
    const owner = item ?? tile.node.name
    const inner = treemapTiles(tile.node.children ?? [], rect, spec, owner)

    return inner.length > 0 ? inner : [{ node: tile.node, item: owner, rect }]
  })

const treemapAnchors = (
  spec: ChartSpec,
  data: readonly ChartNode[],
  size: ChartSize
): readonly SeriesLabelAnchor[] => {
  const plot = { x: 0, y: 0, ...size }
  const drawn = treemapTiles(data, plot, spec)
  const total = sum(drawn.map(({ node }) => nodeValue(node)))
  // A hidden item's tiles fade where they would be.
  const hidden = data
    .filter(({ name }) => !isShown(spec.hidden)(name))
    .flatMap(({ name }) =>
      treemapTiles(data, plot, asShown(spec, name)).filter(
        ({ item }) => item === name
      )
    )
  const nodes = (items: readonly ChartNode[]): readonly ChartNode[] =>
    items.flatMap((node) => [node, ...nodes(node.children ?? [])])
  const order = nodes(data)

  return [...drawn, ...hidden]
    .map(({ node, item, rect }) => ({
      id: item,
      name: node.name,
      index: order.indexOf(node),
      value: nodeValue(node),
      share: ratio(nodeValue(node), total),
      hidden: !isShown(spec.hidden)(item),
      ...at(
        ratio(rect.x + rect.width / 2, size.width),
        ratio(rect.y + rect.height / 2, size.height),
        ratio(rect.width, size.width),
        ratio(rect.height, size.height)
      ),
      ...centered,
    }))
    .sort((a, b) => a.index - b.index)
}

const heatmapAnchors = (
  spec: ChartSpec,
  input: Extract<FamilySeriesInput, { type: "heatmap" }>
): readonly SeriesLabelAnchor[] => {
  const shown = isShown(spec.hidden)
  const rows = input.yLabels.filter(shown)
  const totals = input.yLabels.map((_, row) =>
    sum(
      input.data
        .filter(({ value }) => value[1] === row)
        .map(({ value }) => Math.abs(value[2]))
    )
  )

  return input.data.map(({ name, value: [column, row, value] }, index) => {
    const id = input.yLabels[row]!
    const slot = input.yLabels.slice(0, row).filter(shown).length
    const hidden = !shown(id)

    return {
      id,
      name,
      index,
      value,
      share: ratio(Math.abs(value), totals[row] ?? 0),
      hidden,
      ...at(
        ratio(column + 0.5, input.xLabels.length),
        ratio(slot + (hidden ? 0 : 0.5), rows.length)
      ),
      ...centered,
    }
  })
}

const sunburstAnchors = (
  spec: ChartSpec,
  data: readonly ChartNode[],
  size: ChartSize,
  side: ChartSeriesLabelSide
): readonly SeriesLabelAnchor[] => {
  const shown = isShown(spec.hidden)
  const valueOf = (node: ChartNode) => Math.max(0, nodeValue(node))
  const roots = data.filter(({ name }) => shown(name))
  const total = sum(roots.map(valueOf))
  if (total === 0) return []

  const depth = sunburstDepth(data)
  const indices = new Map(
    flattenNodes(data).map((node, index) => [node, index])
  )
  const degrees = 360 / total
  const outsideRadius =
    sunburstRadius(depth, depth) / 100 +
    ratio(LABEL_GAP, Math.min(size.width, size.height) / 2)

  const branch = (
    siblings: readonly ChartNode[],
    start: number,
    ring: number,
    owner?: string
  ): readonly SeriesLabelAnchor[] => {
    const ordered = siblings
      .filter(({ name }) => shown(name))
      .sort((a, b) => valueOf(b) - valueOf(a))
    const sweep = (node: ChartNode) => valueOf(node) * degrees

    return ordered.flatMap((node, slot) => {
      const value = valueOf(node)
      const angle = start + sum(ordered.slice(0, slot).map(sweep))
      const middle = angle + sweep(node) / 2
      const id = owner ?? node.name
      const children = branch(node.children ?? [], angle, ring + 1, id)
      const radius =
        side === "inside"
          ? sunburstRadius(ring + 0.5, depth) / 100
          : outsideRadius
      const label = {
        ...at(0.5, 0.5),
        id,
        name: node.name,
        index: indices.get(node)!,
        value,
        share: ratio(value, total),
        hidden: false,
        angle: middle,
        radius,
        ...(side === "inside" ? centered : radialPush(middle)),
      }

      return value > 0 && (side === "inside" || children.length === 0)
        ? [label, ...children]
        : children
    })
  }

  return branch(roots, 0, 0)
}

// Where labels sit unless a side is given: past the end of bars and above
// points, and inside slices, stages and tiles.
export const defaultLabelSide = (spec: ChartSpec): ChartSeriesLabelSide =>
  chartLayout(spec) === "cartesian" ? "outside" : "inside"

export const labelSide = (
  spec: ChartSpec,
  id: string,
  side?: ChartSeriesLabelSide
): ChartSeriesLabelSide => {
  const type = spec.series.find((series) => series.id === id)?.family?.type
  return type === "treemap" || type === "heatmap"
    ? "inside"
    : (side ?? defaultLabelSide(spec))
}

export const seriesLabelAnchors = (
  spec: ChartSpec,
  id: string,
  size: ChartSize,
  side: ChartSeriesLabelSide = defaultLabelSide(spec)
): readonly SeriesLabelAnchor[] => {
  const series = spec.series.find((item) => item.id === id)
  const layout = chartLayout(spec)

  if (!series) {
    return []
  }
  if (layout === "cartesian" && isCartesian(series)) {
    return cartesianAnchors(spec, series, size, side)
  }
  if (layout === "pie" && series === spec.series[0]) {
    return pieAnchors(spec, series, size, side)
  }
  if (series.family?.type === "funnel" || series.family?.type === "pile") {
    return funnelAnchors(
      spec,
      series.family.type,
      series.family.data,
      size,
      side
    )
  }
  if (series.family?.type === "treemap") {
    return treemapAnchors(spec, series.family.data, size)
  }
  if (series.family?.type === "heatmap") {
    return heatmapAnchors(spec, series.family)
  }
  if (series.family?.type === "sunburst") {
    return sunburstAnchors(spec, series.family.data, size, side)
  }

  return []
}
