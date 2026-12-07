import react from 'eslint-plugin-react'

export default [{
  files: ['**/*.{js,jsx}'],
  ignores: ['dist/**'],
  plugins: { react },
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
  rules: {
    'no-dupe-keys': 'error',
    'no-duplicate-imports': 'error',
    'no-unreachable': 'error',
    'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
    'react/jsx-key': 'error',
    'react/jsx-uses-vars': 'error',
    'react/jsx-no-duplicate-props': 'error',
  },
}]
