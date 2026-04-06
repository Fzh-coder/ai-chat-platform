module.exports = {
  // 项目根配置，防止向上级目录继续查找
  root: true,

  // 运行环境
  env: {
    browser: true,
    es2020: true,
    node: true,
  },

  // 基础规则集
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
    'plugin:prettier/recommended',
  ],

  // 统一脚本语法解析器
  parser: '@typescript-eslint/parser',

  // 语法选项
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ecmaFeatures: {
      jsx: true,
    },
  },

  plugins: ['react-refresh', 'prettier'],

  ignorePatterns: [
    'node_modules/',
    'dist/',
    'build/',
    'apps/web/dist/',
    'apps/web/tmp-reencode.js',
    'backend/uploads/',
    '*.min.js',
  ],

  rules: {
    // 减少无效噪音，保留关键约束
    'react/prop-types': 'off',
    'react/display-name': 'off',
    'react/react-in-jsx-scope': 'off',
    'no-async-promise-executor': 'off',
    'no-constant-condition': 'off',
    'react-hooks/exhaustive-deps': 'warn',
    '@typescript-eslint/no-unused-vars': [
      'warn',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
      },
    ],

    // 保留统一格式化规则作为核心格式约束
    'prettier/prettier': 'error',
  },

  settings: {
    react: {
      version: 'detect',
    },
  },

  overrides: [
    {
      files: ['backend/**/*.js'],
      env: {
        node: true,
        browser: false,
      },
      rules: {
        'react-hooks/rules-of-hooks': 'off',
        'react-hooks/exhaustive-deps': 'off',
      },
    },
  ],
};
