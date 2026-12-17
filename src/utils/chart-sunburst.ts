import { graphic, type ECharts } from "echarts/core"
import { type MotionTiming } from "./chart-motion.js"
import { sliceEdges, type SliceAngles } from "./chart-options.js"

type Sector = InstanceType<typeof graphic.Sector>
type SectorShape = Sector["shape"]

type TreeNode = {
  name: string
  dataIndex: number
  children: readonly TreeNode[]
  getLayout(): SectorShape | undefined
}

type SunburstSeries = {
  type: string
  getData(): {
    tree: { root: TreeNode }
    getItemGraphicEl(index: number): unknown
  }
}

type DrawnNode = {
  key: string
  parent: string
  sector: Sector
  shape: SectorShape
}

export type SunburstExits = Map<string, Omit<DrawnNode, "shape">>

const ROOT = ""

const sunburstNodes = (chart: ECharts, target: boolean): DrawnNode[] => {
  const series = (
    chart as unknown as {
      getModel(): { getSeriesByIndex(index: number): SunburstSeries | undefined }
    }
  ).getModel().getSeriesByIndex(0)
  if (series?.type !== "series.sunburst") return []
  const data = series.getData()
  const visit = (node: TreeNode, parent: string): DrawnNode[] => {
    const key = `${parent}/${JSON.stringify(node.name)}`
    const sector = data.getItemGraphicEl(node.dataIndex)
    if (!(sector instanceof graphic.Sector)) return []
    const shape = target ? node.getLayout() : sector.shape
    if (!shape) return []
    return [
      { key, parent, sector, shape: { ...shape } },
      ...node.children.flatMap((child) => visit(child, key)),
    ]
  }
  return data.tree.root.children.flatMap((node) => visit(node, ROOT))
}

export const drawnSunburst = (
  chart: ECharts,
  exits: SunburstExits
): DrawnNode[] => [
  ...sunburstNodes(chart, false),
  ...Array.from(exits.values(), (node) => ({
    ...node,
    shape: { ...node.sector.shape },
  })),
]

export const clearSunburstExits = (chart: ECharts, exits: SunburstExits) => {
  exits.forEach(({ sector }) => {
    sector.stopAnimation()
    chart.getZr().remove(sector)
  })
  exits.clear()
}

const siblingsByParent = (nodes: readonly DrawnNode[]) => {
  const siblings = new Map<string, DrawnNode[]>()
  for (const node of nodes) {
    const group = siblings.get(node.parent)
    if (group) group.push(node)
    else siblings.set(node.parent, [node])
  }
  return siblings
}

const anglesByKey = (nodes: readonly DrawnNode[]) =>
  new Map(nodes.map(({ key, shape }) => [key, shape]))

// Place entering and exiting siblings in one order so they use opposite sides
// of the same seam even when several legend items change together.
const transitionOrder = (before: readonly string[], after: readonly string[]) => {
  const order = [...before]
  const present = new Set(before)
  let following = order.length
  for (const key of [...after].reverse()) {
    if (present.has(key)) {
      following = order.indexOf(key)
    } else {
      order.splice(following, 0, key)
    }
  }
  return order
}

const collapsedAt = (angle: number): SliceAngles => ({
  startAngle: angle,
  endAngle: angle,
})

export const moveSunburstBranches = (
  chart: ECharts,
  drawn: readonly DrawnNode[],
  exits: SunburstExits,
  timing: MotionTiming
) => {
  const targets = sunburstNodes(chart, true)
  clearSunburstExits(chart, exits)
  if (drawn.length === 0 || targets.length === 0) return

  const drawnByParent = siblingsByParent(drawn)
  const targetsByParent = siblingsByParent(targets)

  const move = (
    parent: string,
    parentFrom?: SliceAngles,
    parentTo?: SliceAngles
  ) => {
    const before = (drawnByParent.get(parent) ?? []).sort(
      (a, b) =>
        a.shape.startAngle - b.shape.startAngle ||
        a.shape.endAngle - b.shape.endAngle
    )
    const after = targetsByParent.get(parent) ?? []
    const previous = new Map(before.map((node) => [node.key, node]))
    const next = new Map(after.map((node) => [node.key, node]))
    const order = transitionOrder([...previous.keys()], [...next.keys()])
    const opensAt = sliceEdges(order, anglesByKey(before))
    const closesAt = sliceEdges(order, anglesByKey(after))

    for (const key of order) {
      const old = previous.get(key)
      const current = next.get(key)
      const reference = old ?? current
      if (!reference) continue
      const from =
        old?.shape ??
        collapsedAt(
          opensAt.get(key) ?? parentFrom?.startAngle ?? reference.shape.startAngle
        )
      const to =
        current?.shape ??
        collapsedAt(
          closesAt.get(key) ?? parentTo?.startAngle ?? reference.shape.startAngle
        )

      // Detached exits keep drawing but no longer belong to the native tooltip
      // or hover model. Restored sectors take their angles, not their identity.
      const sector =
        current?.sector ??
        new graphic.Sector({
          silent: true,
          shape: reference.shape,
          style: { ...reference.sector.style },
        })
      if (!current) {
        exits.set(key, { key, parent, sector })
        chart.getZr().add(sector)
      }

      const geometry = current?.shape ?? reference.shape
      sector.animators
        .filter(({ targetName }) => targetName === "shape")
        .forEach((animator) => animator.stop())
      sector.setShape({
        ...geometry,
        startAngle: from.startAngle,
        endAngle: from.endAngle,
      })
      sector.animateTo(
        { shape: { startAngle: to.startAngle, endAngle: to.endAngle } },
        {
          ...timing,
          done: current
            ? undefined
            : () => {
                if (exits.get(key)?.sector !== sector) return
                exits.delete(key)
                chart.getZr().remove(sector)
              },
        }
      )
      move(key, from, to)
    }
  }

  move(ROOT)
  chart.getZr().refreshImmediately()
}
