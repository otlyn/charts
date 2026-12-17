import { beforeEach } from "vitest"
import { cdp, locators, page, type Locator } from "vitest/browser"
import "vitest-browser-react"

declare module "vitest/browser" {
  interface LocatorSelectors {
    getByCSS(selector: string): Locator
  }
}

locators.extend({
  getByCSS(selector: string) {
    return `css=${selector}`
  },
})

// The headless chart paints with these theme variables.
const theme = document.createElement("style")
theme.textContent = `:root {
  --background: #ffffff;
  --foreground: #141414;
  --muted-foreground: #6b6b6b;
  --card: #ffffff;
  --chart-1: #4680c3;
  --chart-2: #4fa193;
  --chart-3: #8252c7;
  --chart-4: #e77150;
  --chart-5: #1fa1c1;
  --chart-6: #d35a94;
}`
document.head.append(theme)

beforeEach(async () => {
  await page.viewport(1280, 800)
  await cdp().send("Emulation.setEmulatedMedia", { features: [] })
  await cdp().send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 1279,
    y: 0,
  })
})
