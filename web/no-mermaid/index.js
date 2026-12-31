// `overrides` in package.json puts this where Excalidraw expects its Mermaid. It asks for that only in a
// window that a canvas never opens, and for a pasted text that looks like Mermaid: that stays a text.
export const parseMermaidToExcalidraw = () => Promise.reject(new Error('A canvas doesn’t draw Mermaid.'))
