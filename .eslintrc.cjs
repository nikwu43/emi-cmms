// ===== ESLint 設定（原生 ES Module 專案） =====
// 說明：
//  - 繼承 eslint:recommended 作為基礎規範
//  - 內建自訂規則 no-unsafe-innerhtml：從機制面攔截 XSS
//    （innerHTML 直接塞入含插值的模板字串，且未經 escapeHtml / html`` 包覆即報警告）
//  - 自訂規則透過 `eslint --rulesdir ./eslint-rules` 載入（見 package.json 的 lint 腳本）

module.exports = {
  root: true,
  env: {
    browser: true,
    es2022: true,
    node: true,
  },
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  extends: ['eslint:recommended'],
  rules: {
    // 機制化 XSS 防護：忘記轉義就會在 lint / CI 被擋下
    'no-unsafe-innerhtml': 'warn',
    // 中文全角空格（U+3000）常見於模板/字串內，屬正常排版，不在程式碼縮排處才攔截
    'no-irregular-whitespace': ['error', { skipTemplates: true, skipStrings: true }],
    'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    'no-console': 'off',
    'no-empty': ['error', { allowEmptyCatch: true }],
  },
  ignorePatterns: ['node_modules/', 'dist/', 'tests/fixtures/'],
};
