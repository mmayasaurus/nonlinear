// Shows what the app says. Every word is put in as text, because one of them can be the name
// of a folder. A button leads to an address that only stands for it: see src/problem.rs.
const { problem } = window
delete window.problem

if (problem) {
  document.title = problem.title
  for (const name of ['title', 'words', 'small']) {
    document.getElementById(name).textContent = problem[name]
  }
  const buttons = problem.buttons.map(({ label, address }) => {
    const button = document.createElement('button')
    button.textContent = label
    button.addEventListener('click', () => {
      location.href = address
    })
    return button
  })
  document.getElementById('buttons').append(...buttons)
  buttons[0]?.focus()
}
