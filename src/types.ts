/**
 * @fileoverview Type definitions for the S3 Object Store library.
 * Contains configuration interfaces and utility types used throughout the library.
 */

import { S3ClientConfigType } from '@aws-sdk/client-s3';

/**
 * Operation mode for the S3ObjectStore.
 * - 'encrypt': Enables transparent AES-256-GCM encryption for all uploads/downloads
 * - 'passthrough': Data is stored and retrieved without encryption
 */
export type ModeType = 'encrypt' | 'passthrough';

/**
 * Configuration options for the S3ObjectStore client.
 * Extends the standard AWS S3 client configuration with encryption-specific options.
 *
 * @extends S3ClientConfigType
 *
 * @property defaultMode - Operation mode ('encrypt' or 'passthrough'). Defaults to 'encrypt' if encryptionKey is provided, otherwise 'passthrough'.
 * @property encryptionKey - Secret key used for AES-256-GCM encryption. Can also be set via ENCRYPTION_KEY environment variable.
 * @property bucket - Default S3 bucket name for all operations. Required.
 *
 * @example
 * ```typescript
 * const config: S3Config = {
 *   region: 'us-east-1',
 *   bucket: 'my-secure-bucket',
 *   encryptionKey: 'my-secret-key',
 *   defaultMode: 'encrypt'
 * };
 * ```
 */
export interface S3Config extends S3ClientConfigType {
  defaultMode?: ModeType;
  encryptionKey?: string;
  bucket?: string;
}

/**
 * Utility type that makes specified keys optional in a type.
 * Used to allow omitting the 'Bucket' parameter when a default bucket is configured.
 *
 * @template T - The original type
 * @template K - The keys to make optional
 *
 * @example
 * ```typescript
 * // Makes 'Bucket' optional in PutObjectCommandInput
 * type OptionalBucketInput = MakeOptional<PutObjectCommandInput, 'Bucket'>;
 * ```
 */
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
