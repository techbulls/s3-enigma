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
