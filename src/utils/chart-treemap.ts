import { graphic, type ECharts } from "echarts/core"
import { type MotionTiming } from "./chart-motion.js"
import { type ChartNode } from "./chart-families.js"
import { type ChartSpec } from "./chart-options.js"

type Rect = InstanceType<typeof graphic.Rect>
type TreeNode = {
  name: string
  dataIndex: number
  children: readonly TreeNode[]
}
type TreemapData = {
  tree: { root: TreeNode }
  getItemGraphicEl(index: number): unknown
}
type TreemapTile = { tile: Rect; branch: string; index: number; series: string }

const branchSize = (node: ChartNode): number =>
  1 +
  (node.children?.reduce((count, child) => count + branchSize(child), 0) ?? 0)

export const treemapBranch = (spec: ChartSpec, name: string | null) =>
  name === null
    ? null
    : (spec.series
        .flatMap(({ family }) =>
          family?.type === "treemap" ? family.data : []
        )
        .find((node) => !spec.hidden.includes(node.name) && node.name === name)
        ?.name ?? null)

const treemapTiles = (chart: ECharts, spec: ChartSpec) => {
  const model = (
    chart as unknown as {
      getModel(): {
        getSeriesByIndex(index: number): { getData(): TreemapData } | undefined
      }
    }
  ).getModel()

  return spec.series.flatMap(({ family, id: series }, index) => {
    if (family?.type !== "treemap") return []
    const data = model.getSeriesByIndex(index)?.getData()
    if (!data) return []

    // Native indices include a virtual root and skip hidden branches.
    const indices = family.data
      .flatMap((root) =>
        Array.from({ length: branchSize(root) }, () => root.name)
      )
      .flatMap((name, index) => (spec.hidden.includes(name) ? [] : [index]))
    const visit = (node: TreeNode, branch: string): TreemapTile[] => {
      const group = data.getItemGraphicEl(node.dataIndex)
      const index = indices[node.dataIndex - 1]
      if (group instanceof graphic.Group && index !== undefined) {
        // ECharts adds the leaf's content rectangle after its background.
        const tile = group.children().at(-1)
        return tile instanceof graphic.Rect && !tile.invisible
          ? [{ tile, branch, index, series }]
          : []
      }
      return node.children.flatMap((child) => visit(child, branch))
    }
    return data.tree.root.children.flatMap((node) => visit(node, node.name))
  })
}

export const treemapLabelFollower = (chart: ECharts, spec: ChartSpec) => {
  const tiles = treemapTiles(chart, spec)
  return (series: string, index: number, element: HTMLElement) => {
    const match = tiles.find(
      (tile) => tile.series === series && tile.index === index
    )
    if (!match) return
    const { tile } = match
    const position = () => {
      const { x, y, width, height } = tile.shape
      tile.getComputedTransform()
      const [left, top] = tile.transformCoordToGlobal(
        x + width / 2,
        y + height / 2
      )
      if (left === undefined || top === undefined) return
      element.style.left = `${left}px`
      element.style.top = `${top}px`
    }
    position()
    chart.on("rendered", position)
    return () => {
      chart.off("rendered", position)
      element.style.removeProperty("left")
      element.style.removeProperty("top")
    }
  }
}

export const startTreemapEntry = (
  chart: ECharts,
  spec: ChartSpec,
  timing: MotionTiming
) => {
  treemapTiles(chart, spec).forEach(({ tile }) => {
    tile.setStyle({ opacity: 0 })
    tile.animateTo(
      { style: { opacity: 1 } },
      { ...timing, scope: "treemap-entry" }
    )
  })
}

export const emphasizeTreemap = (
  chart: ECharts,
  spec: ChartSpec,
  active: string | null,
  timing: MotionTiming
) => {
  treemapTiles(chart, spec).forEach(({ tile, branch }) => {
    const fillOpacity = active === null || branch === active ? 1 : 0.2
    tile.stopAnimation("treemap-emphasis")
    const current = tile.style.fillOpacity ?? 1
    if (current === fillOpacity) return
    if (timing.duration === 0) {
      tile.setStyle({ fillOpacity })
      return
    }
    tile.setStyle({ fillOpacity: current })
    tile.animateTo(
      { style: { fillOpacity } },
      { ...timing, scope: "treemap-emphasis" }
    )
  })
}
