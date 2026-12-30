(how, closing) => {
  const detail = { how }
  window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
  const state = typeof detail.state === 'string' ? detail.state : 'none'
  // Only the last question after the server has stopped. A letter between this
  // answer and the Mac closing the window would have nowhere to go. `inert`
  // isn't enough: WebKit still writes into the field that has the focus.
  if (closing) {
    const its = Symbol.for('nonlinear.closing')
    window[its]?.abort()
    if (how !== 'stayed' && (state === 'done' || state === 'none')) {
      const held = new AbortController()
      window[its] = held
      const stop = (event) => {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      for (const type of ['keydown', 'beforeinput', 'paste', 'drop', 'pointerdown', 'mousedown', 'click']) {
        window.addEventListener(type, stop, { capture: true, signal: held.signal })
      }
    }
  }
  return state
}
