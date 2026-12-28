// It runs before anything is painted. The server has written into <html> what the owner chose
// (crates/server/src/look.rs), but only the page can know whether the Mac is dark.
{
  const { dataset } = document.documentElement
  if (dataset.mode === 'mac' && matchMedia('(prefers-color-scheme: dark)').matches) {
    dataset.theme = dataset.theme?.replace(/-light$/, '-dark')
  }
}
