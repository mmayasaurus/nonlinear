(how) => {
  const detail = { how }
  window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
  return typeof detail.state === 'string' ? detail.state : 'none'
}
