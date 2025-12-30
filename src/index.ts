/**
 * @fileoverview Main entry point for the Encrypted S3 Store library.
 *
 * This library provides transparent end-to-end encryption for AWS S3 objects
 * using AES-256-GCM encryption with scrypt key derivation.
 *
 * @module encrypted-s3-store
 * @author Aditya Chaphekar <aditya.chaphekar@techbulls.com>
 * @license Apache-2.0
 *
 * @example
 * ```typescript
 * import { S3ObjectStore, S3Client } from '@techbulls/encrypted-s3-store';
 *
 * const s3Client = new S3Client({ region: 'us-east-1' });
 * const store = new S3ObjectStore(s3Client, 'my-secret-key');
 *
 * // Upload with automatic encryption
 * await store.upload({ Bucket: 'my-bucket', Key: 'file.txt', Body: 'Hello World' });
 *
 * // Download with automatic decryption
 * const result = await store.download({ Bucket: 'my-bucket', Key: 'file.txt' });
 * ```
 */
export * from './client.js';
export * from './types.js';
