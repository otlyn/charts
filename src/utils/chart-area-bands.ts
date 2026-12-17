export type AreaBand = {
  index: number
  lower: number | undefined
  occluders: readonly number[]
}

export const areaBands = (paths: readonly string[]): readonly AreaBand[] => {
  const distinct = paths.flatMap((path, index) =>
    paths.indexOf(path) === index ? [index] : []
  )
  return paths.map((path, index) => ({
    index,
    lower:
      paths.indexOf(path) === index
        ? distinct.find((next) => next > index)
        : index,
    occluders: distinct.filter((previous) => previous < index),
  }))
}

export const areaOwner = (
  bands: readonly AreaBand[],
  containing: readonly boolean[]
): number | undefined =>
  bands.find(
    ({ index, lower }) =>
      containing[index] && (lower === undefined || !containing[lower])
  )?.index
