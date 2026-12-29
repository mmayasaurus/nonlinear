/** Puts a text where ⌘V finds it. `async`, so that it is also a no if the page may not do that at
    all. */
export async function copyHere(text: string): Promise<void> {
  await navigator.clipboard.writeText(text)
}
