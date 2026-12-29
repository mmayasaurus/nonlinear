(how, closing) => {
  const detail = { how }
  window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
  const state = typeof detail.state === 'string' ? detail.state : 'none'
  // Only the last question after the server has stopped. A letter between this
  // answer and the Mac closing the window would have nowhere to go.
  if (closing) {
    if (how === 'stayed') document.documentElement.inert = false
    else if (state === 'done' || state === 'none') document.documentElement.inert = true
  }
  return state
}
