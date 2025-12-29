/**
 * @fileoverview Main entry point for the S3 Object Store library.
 *
 * This library provides transparent end-to-end encryption for AWS S3 objects
 * using AES-256-GCM encryption with Argon2id key derivation.
 *
 * @module s3-object-store
 *
 * @example
 * ```typescript
 * import { S3ObjectStore } from 's3-object-store';
 *
 * const store = new S3ObjectStore({
 *   region: 'us-east-1',
 *   bucket: 'my-bucket',
 *   encryptionKey: 'my-secret-key'
 * });
 *
 * // Upload with automatic encryption
 * await store.upload({ Key: 'file.txt', Body: 'Hello World' });
 *
 * // Download with automatic decryption
 * const result = await store.download({ Key: 'file.txt' });
 * ```
 */
export * from './client.js';
