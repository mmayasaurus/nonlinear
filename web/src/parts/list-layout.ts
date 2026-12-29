import { ListLayout as Given, Rect } from 'react-aria-components/Virtualizer'

type Drawn = Given<object>['rootNodes']

/** For every long list that draws only what is in sight: `<Virtualizer layout={ListLayout}>`.

    React Aria always draws the line that has the focus, also far out of sight. But its layout
    looks at sizes of areas to tell whether it knows all lines, and the area that it has asked for
    is a third wider than the list. So from about three quarters on, or in a short list that got
    lower, it took itself for complete. A line that it didn't know yet was never drawn then: End
    did nothing, and with arrows that came faster than the list scrolls, the old line went, the
    next one wasn't there, and nothing had the focus.

    And it looks whether it has ever known a line, not whether it is in what it draws from. So after
    lines had come in above, End did nothing either. Or the line with the focus wasn't drawn any
    more, and another one got its element, and the focus with it.

    This one looks for the line itself, and lays out the whole list if it isn't there. That is
    what React Aria does, too, when it notices. So the line with the focus is always there, and
    `useLines` sees to it that it stays in sight. `web/tests/issues.spec.ts` presses these keys. */
export class ListLayout<T extends object> extends Given<T> {
  protected override layoutIfNeeded(rect: Rect) {
    super.layoutIfNeeded(rect)
    for (const key of this.virtualizer?.persistedKeys ?? []) {
      if (!this.lastCollection?.getItem(key) || has(this.rootNodes, key)) continue
      this.requestedRect = new Rect(0, 0, Infinity, Infinity)
      this.rootNodes = this.buildCollection()
      this.requestedRect = new Rect(0, 0, this.contentSize.width, this.contentSize.height)
      return
    }
  }
}

function has(nodes: Drawn, key: string | number): boolean {
  return nodes.some(({ layoutInfo, children }) => layoutInfo.key === key || (children !== undefined && has(children, key)))
}
