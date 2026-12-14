import { plugin } from 'bun'
import { readFileSync } from 'node:fs'
import { h } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

const compilerOptions = { isCustomElement: tag => tag.startsWith('gcds-') }
plugin({
  name: 'survey-components',
  setup(build) {
    build.onLoad({ filter: /\.vue$/ }, ({ path }) => {
      const { descriptor } = parse(readFileSync(path, 'utf8'), { filename: path, templateParseOptions: compilerOptions })
      const { content } = compileScript(descriptor, {
        id: path, inlineTemplate: true,
        templateOptions: { compilerOptions },
      })
      return { contents: content, loader: 'ts' }
    })
  },
})
const { default: Renderer } = await import('../../shared/forms/components/SurveyRenderer.vue')
const { default: Inspector } = await import('../../shared/forms/components/FormInspector.vue')
for (const props of JSON.parse(readFileSync(0, 'utf8'))) {
  console.log(JSON.stringify(await renderToString(h(props.target ? Inspector : Renderer, props))))
}
