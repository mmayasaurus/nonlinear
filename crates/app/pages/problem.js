// Shows what the app says. Every word is put in as text, because one of them can be the name
// of a folder. A button leads to an address that only stands for it: see src/problem.rs.
const { problem } = window
delete window.problem

function make(kind, ...inside) {
  const made = document.createElement(kind)
  made.append(...inside)
  return made
}

function button({ label, address }) {
  const made = make('button', label)
  made.addEventListener('click', () => {
    location.href = address
  })
  return made
}

if (problem) {
  document.title = problem.title
  for (const name of ['title', 'words']) {
    document.getElementById(name).textContent = problem[name]
  }
  const steps = problem.steps.map((step) => make('li', make('span', step)))
  document.getElementById('steps').append(...steps)
  const buttons = problem.buttons.map(button)
  document.getElementById('buttons').append(...buttons)
  const small = problem.small.map((line) =>
    make('p', ...line.map((part) => (typeof part === 'string' ? part : button(part)))),
  )
  document.getElementById('small').append(...small)
  buttons[0]?.focus()
}
