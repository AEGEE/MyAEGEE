module.exports = {
  root: true,
  env: {
    node: true,
    browser: true
  },
  extends: ['plugin:vue/essential', '@vue/airbnb'],
  rules: {
    'no-console': process.env.NODE_ENV === 'production' ? 'error' : 'off',
    'no-debugger': process.env.NODE_ENV === 'production' ? 'error' : 'off',
    'template-curly-spacing': 'off',
    indent: [
      'error',
      2,
      {
        ignoredNodes: ['TemplateLiteral']
      }
    ],
    'no-restricted-syntax': 'off',
    'vue/no-restricted-syntax': [
      'error',
      {
        // b-table-column is renderless, so a column that comes and goes makes Vue pair the
        // columns after it with other column components: their headers update, their cells don't.
        selector: 'VElement[rawName=/^(b-table-column|BTableColumn)$/] > VStartTag > VAttribute[directive=true][key.name.name=/^(if|else|else-if|show)$/]',
        message: 'Hide table columns with the `:visible` prop, not v-if/v-else/v-show: Buefy columns are renderless, so their cells desync from the headers.'
      },
      {
        selector: 'VElement[rawName=/^(b-table|BTable)$/] > VElement[name=template] > VStartTag > VAttribute[directive=true][key.name.name=/^(if|else|else-if)$/]',
        message: 'Hide table columns with the `:visible` prop instead of wrapping them in a conditional <template>: Buefy columns are renderless, so their cells desync from the headers.'
      }
    ],
    semi: ['error', 'never'],
    'max-len': 'off',
    'comma-dangle': ['error', 'never'],
    'prefer-template': 'off',
    // @vue/eslint-config-airbnb 8 copies the script rules into templates; keep them in line.
    'vue/prefer-template': 'off',
    'object-curly-newline': 'off',
    'arrow-parens': 'off',
    'space-before-function-paren': ['error', 'always'],
    'no-plusplus': 'off',
    'consistent-return': 'off',
    'no-continue': 'off',
    'no-param-reassign': 'off',
    'import/extensions': 'off',
    'no-mixed-operators': 'off',
    'no-multi-assign': 'off',
    'func-names': 'off',
    'guard-for-in': 'off',
    'prefer-destructuring': 'off',
    'no-underscore-dangle': 'off',
    'no-await-in-loop': 'off',
    'no-prototype-builtins': 'off',
    'quote-props': 'off',
    'arrow-body-style': 'off',
    'import/no-extraneous-dependencies': 'off',
    'import/no-unresolved': 'off',
    'dot-notation': 'off',
    'vue/html-button-has-type': 'off',
    'vue/no-mutating-props': 'off',
    'vue/multi-word-component-names': 'off',
    'vue/max-len': 'off',
    'vuejs-accessibility/accessible-emoji': 'off',
    'vuejs-accessibility/alt-text': 'off',
    'vuejs-accessibility/anchor-has-content': 'off',
    'vuejs-accessibility/click-events-have-key-events': 'off',
    'vuejs-accessibility/form-control-has-label': 'off',
    'vuejs-accessibility/label-has-for': 'off',
    'vuejs-accessibility/interactive-supports-focus': 'off'
  },
  parserOptions: {
    parser: '@babel/eslint-parser'
  }
}
