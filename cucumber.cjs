'use strict';

/**
 * Cucumber e2e (F6.1). Cenários com dependências externas usam tags
 * `@depende-apps`, `@depende-ttl-curto`, `@depende-worker-paralelo` e ficam
 * pending enquanto as variáveis em `.env.e2e` não forem preenchidas.
 */
const tags = process.env.E2E_TAGS || 'not @skip';

module.exports = {
  default: {
    paths: ['features/**/*.feature'],
    requireModule: ['ts-node/register/transpile-only'],
    require: ['features/support/**/*.ts', 'features/steps/**/*.ts'],
    format: ['progress'],
    // pending = dependência ainda não preenchida (não falha o gate local)
    strict: false,
    tags,
  },
};
