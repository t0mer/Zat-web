/// <reference types="node" />
import { createHash } from 'node:crypto'
import type { VerifyDigests } from '../../scripts/lib/manifest'

/** Node digests for tests. Synchronous, same as the production digests in scripts/lib/io.ts. */
export const DIGESTS_FOR_TESTS: VerifyDigests = {
  sha256: (d) => new Uint8Array(createHash('sha256').update(d).digest()),
  md5: (d) => new Uint8Array(createHash('md5').update(d).digest()),
}
