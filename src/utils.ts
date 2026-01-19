/**
 * @fileoverview Utility functions for encryption key derivation.
 *
 * @author Aditya Chaphekar <aditya.chaphekar@techbulls.com>
 * @license MIT
 */
import { scrypt, ScryptOptions as NodeScryptOptions } from 'node:crypto';
import { promisify } from 'node:util';
import { ScryptOptions } from './types.js';

/** Promisified version of Node.js scrypt function */
const scryptAsync = promisify<string | Buffer, Buffer, number, NodeScryptOptions, Buffer>(scrypt);

/** Default scrypt parameters */
const DEFAULT_SCRYPT_N = 16384; // 2^14
const DEFAULT_SCRYPT_R = 8;
const DEFAULT_SCRYPT_P = 1;

/**
 * Derives a 256-bit encryption key from a password using scrypt.
 *
 * Scrypt is a memory-hard key derivation function that provides strong
 * resistance against brute-force attacks, including GPU-based attacks.
 *
 * Default security parameters:
 * - N (cost): 16384 (2^14) - CPU/memory cost parameter
 * - r (blockSize): 8 - block size parameter
 * - p (parallelization): 1 - parallelization parameter
 * - Output: 32 bytes (256 bits for AES-256)
 *
 * @param key - The user's encryption password/key
 * @param salt - Random salt (should be 16 bytes, stored with encrypted data)
 * @param options - Optional scrypt parameters to override defaults
 * @returns Promise resolving to 32-byte Buffer containing the derived key
 * @throws {Error} If encryption key is empty or not provided
 *
 * @example
 * ```typescript
 * const salt = crypto.randomBytes(16);
 * const derivedKey = await deriveKey('my-secret-password', salt);
 * // derivedKey is a 32-byte Buffer suitable for AES-256
 *
 * // With custom parameters for higher security
 * const derivedKey = await deriveKey('password', salt, { N: 65536 });
 * ```
 *
 * @see https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback
 */
export const deriveKey = async (
  key: string,
  salt: Buffer,
  options?: ScryptOptions
): Promise<Buffer> => {
  if (!key) {
    throw new Error('Encryption key is required');
  }

  const N = options?.N ?? DEFAULT_SCRYPT_N;
  const r = options?.r ?? DEFAULT_SCRYPT_R;
  const p = options?.p ?? DEFAULT_SCRYPT_P;

  /**
   * Derive key using scrypt with secure parameters.
   * - N: Memory cost (must be power of 2)
   * - r: Block size
   * - p: Parallelization factor
   */
  const derivedKey = await scryptAsync(key, salt, 32, { N, r, p });

  return derivedKey as Buffer;
};
