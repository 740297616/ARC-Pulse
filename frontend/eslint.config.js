import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
import ts from 'typescript-eslint'

export default ts.config(
  { ignores: ['node_modules/**', 'dist/**', '.npm-cache/**', 'src/api/generated.d.ts', 'coverage/**', 'test-results/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs['flat/essential'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: ts.parser } },
    // vue-tsc checks globals and type names in SFCs.
    rules: { 'no-undef': 'off', 'vue/multi-word-component-names': 'off' },
  },
)
