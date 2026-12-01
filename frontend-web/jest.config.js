// Jest com o transformador do próprio Next.js (SWC), para testar a lógica em TypeScript.
const nextJest = require('next/jest')

const createJestConfig = nextJest({ dir: './' })

module.exports = createJestConfig({
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.test.ts']
})
