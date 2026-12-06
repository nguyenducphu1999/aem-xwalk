module.exports = {
  root: true,
  extends: [
    'airbnb-base',
    'plugin:json/recommended',
    'plugin:xwalk/recommended',
  ],
  env: {
    browser: true,
  },
  parser: '@babel/eslint-parser',
  parserOptions: {
    allowImportExportEverywhere: true,
    sourceType: 'module',
    requireConfigFile: false,
  },
  rules: {
    'import/extensions': ['error', { js: 'always' }], // require js file extensions in imports
    'linebreak-style': ['error', 'unix'], // enforce unix linebreaks
    'no-param-reassign': [2, { props: false }], // allow modifying properties of param
    // per-model cell limits (default 4):
    // - hero renders 4 cells; the rule also counts the `classes` (variant) field
    // - header-item, footer-item and buy-item are data-only rows read by index in
    //   blocks/header, blocks/footer and blocks/product-buy; reducing their cells would
    //   rename fields and drop content already authored in AEM
    'xwalk/max-cells': ['error', {
      hero: 5, 'header-item': 6, 'footer-item': 5, 'buy-item': 6,
    }],
  },
};
