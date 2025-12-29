/**
 * @fileoverview Utility functions for AWS credentials resolution and encryption key derivation.
 */

import { AwsCredentialIdentity, Provider } from '@aws-sdk/types';
import { fromInstanceMetadata } from '@aws-sdk/credential-providers';
import argon2 from 'argon2';

/**
 * Resolves AWS credentials from available sources.
 *
 * Credential resolution order:
 * 1. Environment variables (AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY)
 * 2. EC2/ECS instance metadata service (for running on AWS infrastructure)
 *
 * @returns AWS credentials object or a provider function that resolves credentials
 *
 * @example
 * ```typescript
 * // Automatically used by S3ObjectStore constructor
 * const credentials = getAwsCredentials();
 *
 * // With environment variables set:
 * // AWS_ACCESS_KEY_ID=AKIA...
 * // AWS_SECRET_ACCESS_KEY=...
 * // Returns: { accessKeyId: 'AKIA...', secretAccessKey: '...' }
 *
 * // On EC2/ECS without env vars:
 * // Returns: Provider function that fetches from instance metadata
 * ```
 */
export const getAwsCredentials = (): AwsCredentialIdentity | Provider<AwsCredentialIdentity> => {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  // Use environment variables if both are present
  if (accessKeyId && secretAccessKey) {
    return {
      accessKeyId,
      secretAccessKey,
    } as AwsCredentialIdentity;
  }

  // Fall back to EC2/ECS instance metadata service
  // This works automatically when running on AWS infrastructure
  return fromInstanceMetadata({
    timeout: 1000, // 1 second timeout for metadata requests
    maxRetries: 3, // Retry up to 3 times on failure
  });
};

/**
 * Derives a 256-bit encryption key from a password using Argon2id.
 *
 * Argon2id is a memory-hard key derivation function that provides strong
 * resistance against brute-force attacks, including GPU-based attacks.
 *
 * Security parameters:
 * - Memory cost: 128 MiB (makes GPU attacks expensive)
 * - Time cost: 3 iterations
 * - Parallelism: 1 (single-threaded)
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
 * @see https://en.wikipedia.org/wiki/Argon2 - Argon2 specification
 */
export const deriveKey = async (key: string, salt: Buffer): Promise<Buffer> => {
  if (!key) {
    throw new Error('Encryption key is required');
  }

  // Hash the key using Argon2id with the provided salt
  const hash = await argon2.hash(key, {
    type: argon2.argon2id, // Hybrid mode: resistant to both side-channel and GPU attacks
    memoryCost: 131072, // 128 MiB - memory-hard to resist GPU/ASIC attacks
    timeCost: 3, // 3 iterations for additional security
    parallelism: 1, // Single-threaded execution
    hashLength: 32, // 32 bytes = 256 bits for AES-256
    salt, // Use provided salt for deterministic key derivation
  });

  // Extract the raw hash bytes from the Argon2 encoded string
  // Argon2 output format: $argon2id$v=19$m=131072,t=3,p=1$<salt>$<hash>
  // The hash is the 6th component (index 5) after splitting by '$'
  return Buffer.from(hash.split('$')[5], 'base64');
};
