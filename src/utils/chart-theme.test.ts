import { expect, onTestFinished, test } from "vitest"
import { getThemeKey } from "./chart-theme"

test.each([
  {
    name: "changes when a root token is set inline",
    property: "--chart-1",
    value: "rgb(1, 2, 3)",
    changes: true,
  },
  {
    name: "ignores other inline root styles, such as a scroll lock",
    property: "overflow",
    value: "hidden",
    changes: false,
  },
])("the theme key $name", ({ property, value, changes }) => {
  const { style } = document.documentElement
  onTestFinished(() => {
    style.removeProperty(property)
  })
  const before = getThemeKey()

  style.setProperty(property, value)

  expect(getThemeKey() !== before).toBe(changes)
})
