import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { build, type Plugin, type ViteDevServer } from 'vite'

// One classic script, with its own list of licensed parts. A sandbox with an opaque
// origin can't ask the server for a module. Only these exact bytes may run there.
async function script(noteParts: () => Plugin) {
  const result = await build({
    configFile: false,
    plugins: [noteParts()],
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'src/parts/page/draw-diagram.ts', formats: ['iife'], name: 'diagram' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  const output = bundle && 'output' in bundle ? bundle.output : []
  const one = output[0]
  if (output.length !== 1) throw new Error('Build the diagram renderer as one script.')
  return one.code.replace(/<\/script/gi, '<\\/script').replace(/\r\n?/g, '\n')
}

export function diagram(noteParts: () => Plugin): Plugin {
  const serve = ({ middlewares, config }: Pick<ViteDevServer, 'middlewares' | 'config'>, preview: boolean) => {
    let source: Promise<string> | undefined
    middlewares.use('/diagram', (_asked, answer) => {
      source ??= preview ? Promise.resolve(readFileSync(join(config.build.outDir, 'diagram.js'), 'utf8')) : script(noteParts)
      void source.then((code) => {
        const hash = createHash('sha256').update(code).digest('base64')
        answer.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts`)
        answer.setHeader('Content-Type', 'text/html; charset=utf-8')
        answer.end(`<!DOCTYPE html><title>Diagram</title><body><script>${code}</script>`)
      }, () => {
        answer.statusCode = 500
        answer.end('The diagram renderer could not be built.')
      })
    })
  }
  return {
    name: 'diagram',
    apply: (_config, { mode }) => !['test', 'phone', 'dev', 'shell'].includes(mode),
    configureServer: (server) => { serve(server, false) },
    configurePreviewServer: (server) => { serve(server, true) },
    async buildStart() {
      const { command, root } = this.environment.config
      if (command !== 'build' || !existsSync(join(root, 'src/parts/page/draw-diagram.ts'))) return
      this.emitFile({ type: 'asset', fileName: 'diagram.js', source: await script(noteParts) })
    },
  }
}
