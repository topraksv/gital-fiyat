import broadConfig from "./stryker.config.mjs";
import { mutationScope } from "./scripts/check-mutation-ratchet.mjs";

/**
 * The mutation gate's scope for one runner. `.github/workflows/mutation.yml`
 * passes the empty tree as the base, so `mutationScope`
 * (`scripts/check-mutation-ratchet.mjs`, the kit's diff rule) selects every file
 * in scope on every run and deals it to the shards (docs/ARCHITECTURE.md,
 * decision 27). Only the three constants below are this repository's.
 * `npm run test:mutation` mutates the same scope unsharded, for a local audit.
 */

// This repository's scope.

/**
 * What a run with no base mutates (`npm run test:mutation:ci` by hand): three
 * small domain files, enough to prove the runner still kills mutants. No CI run
 * reaches it: mutation.yml always names a base.
 */
const SENTINEL_SCOPE = ["src/domain/identity/codes.ts", "src/domain/installments.ts", "src/domain/price/parse.ts"];

// The engine: what gital also runs.
const MUTATION_RELEVANT = /^src\/domain\/.*\.ts$/;

// Generated data and the five word tables: static lists every test rereads (stryker.config.mjs).
const MUTATION_EXCLUDED = /^src\/domain\/dictionaries\/(?:.*-data|brands|categories|colors|materials|phrases)\.ts$/;

export const { isMutationScoped, selectMutationScope, shard } = mutationScope(SENTINEL_SCOPE, MUTATION_RELEVANT, MUTATION_EXCLUDED);

export default { ...broadConfig, mutate: shard() };
