/**
 * @fileoverview Utility functions for encryption key derivation.
 *
 * @author Aditya Chaphekar <aditya.chaphekar@techbulls.com>
 * @license Apache-2.0
 */
import { scrypt, ScryptOptions } from 'node:crypto';
import { promisify } from 'node:util';

/** Promisified version of Node.js scrypt function */
const scryptAsync = promisify<string | Buffer, Buffer, number, ScryptOptions, Buffer>(scrypt);

/**
 * Derives a 256-bit encryption key from a password using scrypt.
 *
 * Scrypt is a memory-hard key derivation function that provides strong
 * resistance against brute-force attacks, including GPU-based attacks.
 *
 * Security parameters:
 * - N (cost): 16384 (2^14) - CPU/memory cost parameter
 * - r (blockSize): 8 - block size parameter
 * - p (parallelization): 1 - parallelization parameter
 * - Output: 32 bytes (256 bits for AES-256)
 *
 * @param key - The user's encryption password/key
 * @param salt - Random salt (should be 16 bytes, stored with encrypted data)
 * @returns Promise resolving to 32-byte Buffer containing the derived key
 * @throws {Error} If encryption key is empty or not provided
 *
 * @example
 * ```typescript
 * const salt = crypto.randomBytes(16);
 * const derivedKey = await deriveKey('my-secret-password', salt);
 * // derivedKey is a 32-byte Buffer suitable for AES-256
 * ```
 *
 * @see https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback
 */
export const deriveKey = async (key: string, salt: Buffer): Promise<Buffer> => {
  if (!key) {
    throw new Error('Encryption key is required');
  }

  /**
   * Derive key using scrypt with secure parameters.
   * - N=16384: Memory cost (must be power of 2)
   * - r=8: Block size
   * - p=1: Parallelization factor
   */
  const derivedKey = await scryptAsync(key, salt, 32, {
    N: 16384,
    r: 8,
    p: 1,
  });

  return derivedKey as Buffer;
};
