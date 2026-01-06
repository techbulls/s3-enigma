/**
 * @fileoverview Type definitions for the Encrypted S3 Store library.
 * Contains configuration interfaces and utility types used throughout the library.
 *
 * @author Aditya Chaphekar <aditya.chaphekar@techbulls.com>
 * @license Apache-2.0
 */

import { GetObjectCommandInput, PutObjectCommandInput } from '@aws-sdk/client-s3';

/**
 * Operation mode for the S3ObjectStore.
 * - 'encrypt': Enables transparent AES-256-GCM encryption for all uploads/downloads
 * - 'passthrough': Data is stored and retrieved without encryption
 */
export type ModeType = 'encrypt' | 'passthrough';

/**
 * Upload input options extending S3 PutObjectCommandInput.
 * Allows specifying a per-operation encryption mode override.
 *
 * @extends PutObjectCommandInput
 *
 * @property mode - Optional override for the operation mode. If not specified, uses the client's default mode.
 *
 * @example
 * ```typescript
 * const uploadInput: IUpload = {
 *   Bucket: 'my-bucket',
 *   Key: 'file.txt',
 *   Body: 'content',
 *   mode: 'passthrough' // Override to skip encryption for this upload
 * };
 * ```
 */
export interface IUpload extends PutObjectCommandInput {
  Mode?: ModeType;
}

/**
 * Download input options extending S3 GetObjectCommandInput.
 * Allows specifying a per-operation encryption mode override.
 *
 * @extends GetObjectCommandInput
 *
 * @property mode - Optional override for the operation mode. If not specified, uses the client's default mode.
 *
 * @example
 * ```typescript
 * const downloadInput: IDownload = {
 *   Bucket: 'my-bucket',
 *   Key: 'file.txt',
 *   mode: 'passthrough' // Override to skip decryption for this download
 * };
 * ```
 */
export interface IDownload extends GetObjectCommandInput {
  Mode?: ModeType;
}

/**
 * Metadata returned by custom encrypt function, stored in S3 object metadata.
 * All values must be strings as they are stored in S3 metadata headers.
 */
export interface EncryptionMetadata {
  [key: string]: string;
}

/**
 * Result returned by custom encrypt function.
 *
 * @property data - The encrypted data as a Buffer
 * @property metadata - Key-value pairs to be stored in S3 object metadata for decryption
 */
export interface EncryptResult {
  data: Buffer;
  metadata: EncryptionMetadata;
}

/**
 * Custom encryption function signature.
 *
 * @param data - The plaintext data to encrypt
 * @param key - The encryption key provided to S3ObjectStore
 * @returns The encrypted data and metadata (can be sync or async)
 */
export type EncryptFunction = (data: Buffer, key: string) => Promise<EncryptResult> | EncryptResult;

/**
 * Custom decryption function signature.
 *
 * @param data - The encrypted data to decrypt
 * @param key - The encryption key provided to S3ObjectStore
 * @param metadata - The metadata that was stored during encryption
 * @returns The decrypted plaintext data (can be sync or async)
 */
export type DecryptFunction = (
  data: Buffer,
  key: string,
  metadata: EncryptionMetadata
) => Promise<Buffer> | Buffer;

/**
 * Custom encryption handler interface.
 * Both encrypt and decrypt functions must be provided together.
 *
 * @example
 * ```typescript
 * const customEncryption: CustomEncryption = {
 *   encrypt: (data, key) => {
 *     const iv = crypto.randomBytes(16);
 *     const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
 *     const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
 *     return { data: encrypted, metadata: { iv: iv.toString('base64') } };
 *   },
 *   decrypt: (data, key, metadata) => {
 *     const iv = Buffer.from(metadata.iv, 'base64');
 *     const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
 *     return Buffer.concat([decipher.update(data), decipher.final()]);
 *   }
 * };
 * ```
 */
export interface CustomEncryption {
  encrypt: EncryptFunction;
  decrypt: DecryptFunction;
}
