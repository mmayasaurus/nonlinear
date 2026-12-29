import { ListLayout as Given, Rect } from 'react-aria-components/Virtualizer'

/** For every long list that draws only what is in sight: `<Virtualizer layout={ListLayout}>`.

    React Aria always draws the line that has the focus, also far out of sight. But its layout
    looks at sizes of areas to tell whether it knows all lines, and the area that it has asked for
    is a third wider than the list. So from about three quarters on, or in a short list that got
    lower, it took itself for complete. A line that it didn't know yet was never drawn then: End
    did nothing, and with arrows that came faster than the list scrolls, the old line went, the
    next one wasn't there, and nothing had the focus.

    This one looks whether it knows the line, and lays out the whole list if it doesn't. That is
    what React Aria does, too, when it notices. `web/tests/issues.spec.ts` presses these keys.

    A line that it knows from before is left alone, also if it isn't drawn now: it went far away
    in its own list, and `useLines` brings it into sight because it isn't drawn. */
export class ListLayout<T extends object> extends Given<T> {
  protected override layoutIfNeeded(rect: Rect) {
    super.layoutIfNeeded(rect)
    for (const key of this.virtualizer?.persistedKeys ?? []) {
      if (this.layoutNodes.has(key) || !this.lastCollection?.getItem(key)) continue
      this.requestedRect = new Rect(0, 0, Infinity, Infinity)
      this.rootNodes = this.buildCollection()
      this.requestedRect = new Rect(0, 0, this.contentSize.width, this.contentSize.height)
      return
    }
  }
}
