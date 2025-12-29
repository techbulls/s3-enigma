/**
 * @fileoverview Core S3ObjectStore client implementation.
 * Provides transparent encryption/decryption for S3 objects using AES-256-GCM.
 */

import {
  S3Client as BaseS3Client,
  GetObjectCommand,
  GetObjectCommandInput,
  PutObjectCommand,
  PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import { SdkStream } from '@aws-sdk/types';
import { MakeOptional, ModeType, S3Config } from './types.js';
import { deriveKey, getAwsCredentials } from './utils.js';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

// Re-export all AWS S3 SDK exports for convenience
export * from '@aws-sdk/client-s3';

/**
 * S3 client with transparent end-to-end encryption support.
 *
 * Extends the AWS S3 client to provide automatic encryption on upload
 * and decryption on download using AES-256-GCM with Argon2id key derivation.
 *
 * @extends S3Client
 *
 * @example
 * ```typescript
 * // Create an encrypted store
 * const store = new S3ObjectStore({
 *   region: 'us-east-1',
 *   bucket: 'my-secure-bucket',
 *   encryptionKey: 'my-secret-key'
 * });
 *
 * // Upload encrypted data
 * await store.upload({ Key: 'secret.txt', Body: 'Sensitive data' });
 *
 * // Download and decrypt
 * const { Body } = await store.download({ Key: 'secret.txt' });
 * ```
 */
export class S3ObjectStore extends BaseS3Client {
  /** Current operation mode - 'encrypt' or 'passthrough' */
  mode: ModeType;

  /** Encryption key used for AES-256-GCM encryption */
  key: string;

  /** Default S3 bucket for all operations */
  bucket?: string;

  /** Encryption algorithm identifier (always 'aes-256-gcm') */
  algorithm = 'aes-256-gcm';

  /**
   * Creates a new S3ObjectStore instance.
   *
   * @param config - Configuration options for the store
   * @throws {Error} If bucket is not provided
   * @throws {Error} If mode is 'encrypt' but no encryption key is provided
   *
   * @example
   * ```typescript
   * // With explicit credentials
   * const store = new S3ObjectStore({
   *   region: 'us-east-1',
   *   bucket: 'my-bucket',
   *   encryptionKey: 'secret',
   *   credentials: {
   *     accessKeyId: 'AKIA...',
   *     secretAccessKey: '...'
   *   }
   * });
   *
   * // With environment variables (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, ENCRYPTION_KEY)
   * const store = new S3ObjectStore({
   *   region: 'us-east-1',
   *   bucket: 'my-bucket'
   * });
   * ```
   */
  constructor(config: S3Config) {
    // Initialize the base S3 client with credentials (from config or auto-resolved)
    super({ ...config, credentials: config.credentials ?? getAwsCredentials() });

    // Set encryption key from config or environment variable
    this.key = config.encryptionKey || process.env.ENCRYPTION_KEY || '';

    // Auto-determine mode: encrypt if key is available, otherwise passthrough
    this.mode = config.defaultMode || (this.key ? 'encrypt' : 'passthrough');

    this.bucket = config.bucket;

    // Validate required configuration
    if (!this.bucket) {
      throw new Error('Bucket not provided in object store config');
    }
    if (this.mode === 'encrypt' && !this.key) {
      throw new Error('Encryption key not provided.');
    }
  }

  /**
   * Uploads data to S3 with optional encryption.
   *
   * In 'encrypt' mode:
   * - Generates a random 12-byte IV (Initialization Vector)
   * - Generates a random 16-byte salt for key derivation
   * - Derives a 256-bit key using Argon2id
   * - Encrypts the data using AES-256-GCM
   * - Stores encryption metadata (IV, salt, auth tag) in S3 object metadata
   *
   * In 'passthrough' mode:
   * - Uploads data directly without encryption
   *
   * @param input - S3 PutObject parameters (Bucket is optional if configured in constructor)
   * @returns Promise resolving to the S3 PutObject response
   * @throws {Error} If Body is not provided
   * @throws {Error} If Body type is not supported (only string, Buffer, Uint8Array)
   *
   * @example
   * ```typescript
   * // Upload a string
   * await store.upload({ Key: 'file.txt', Body: 'Hello World' });
   *
   * // Upload a Buffer
   * await store.upload({ Key: 'data.bin', Body: Buffer.from([0x01, 0x02]) });
   *
   * // Upload with custom metadata
   * await store.upload({
   *   Key: 'file.txt',
   *   Body: 'content',
   *   ContentType: 'text/plain',
   *   Metadata: { 'custom-header': 'value' }
   * });
   * ```
   */
  async upload(input: MakeOptional<PutObjectCommandInput, 'Bucket'>) {
    if (!input.Body) {
      throw new Error('Body is required for upload');
    }

    // Passthrough mode: upload without encryption
    if (this.mode === 'passthrough') {
      return this.send(
        new PutObjectCommand({
          ...input,
          Bucket: input.Bucket || this.bucket,
        })
      );
    }

    // Encrypt mode: encrypt data before uploading

    // Generate cryptographic random values for encryption
    const iv = randomBytes(12); // 96-bit IV for GCM mode
    const salt = randomBytes(16); // 128-bit salt for Argon2id key derivation

    // Derive encryption key using Argon2id (memory-hard, resistant to GPU attacks)
    const secretKey = await deriveKey(this.key, salt);

    // Create AES-256-GCM cipher
    const cipher = createCipheriv('aes-256-gcm', secretKey, iv);

    // Convert input body to Buffer for encryption
    let data: Buffer;
    if (typeof input.Body === 'string') {
      data = Buffer.from(input.Body, 'utf8');
    } else if (Buffer.isBuffer(input.Body)) {
      data = input.Body;
    } else if (input.Body instanceof Uint8Array) {
      data = Buffer.from(input.Body);
    } else {
      throw new Error('Unsupported Body type: only string, Buffer, or Uint8Array supported');
    }

    // Encrypt the data
    const encryptedBody = Buffer.concat([cipher.update(data), cipher.final()]);

    // Get the GCM authentication tag (ensures data integrity and authenticity)
    const authTag = cipher.getAuthTag();

    // Upload encrypted data with encryption metadata stored in S3 object metadata
    return this.send(
      new PutObjectCommand({
        ...input,
        Bucket: input.Bucket || this.bucket,
        Body: encryptedBody,
        ContentLength: encryptedBody.length,
        Metadata: {
          ...(input.Metadata || {}),
          'x-amz-iv': iv.toString('base64'), // Base64-encoded IV
          'x-amz-salt': salt.toString('base64'), // Base64-encoded salt
          'x-amz-auth-tag': authTag.toString('base64'), // Base64-encoded GCM auth tag
          'x-amz-encryption': 'aes-256-gcm', // Encryption algorithm identifier
        },
      })
    );
  }

  /**
   * Downloads data from S3 with optional decryption.
   *
   * In 'encrypt' mode:
   * - Retrieves encryption metadata (IV, salt, auth tag) from S3 object metadata
   * - Derives the decryption key using Argon2id with the stored salt
   * - Decrypts the data using AES-256-GCM
   * - Verifies data integrity using the authentication tag
   *
   * In 'passthrough' mode:
   * - Returns the data stream directly without decryption
   *
   * @param input - S3 GetObject parameters (Bucket is optional if configured in constructor)
   * @returns Promise resolving to an object containing the decrypted Body stream and metadata
   * @throws {Error} If no body is returned from S3
   * @throws {Error} If encryption metadata is missing or invalid (in encrypt mode)
   * @throws {Error} If authentication tag verification fails (data tampering detected)
   *
   * @example
   * ```typescript
   * const { Body, ContentType } = await store.download({ Key: 'file.txt' });
   *
   * // Read the stream
   * const chunks: Buffer[] = [];
   * for await (const chunk of Body) {
   *   chunks.push(chunk);
   * }
   * const content = Buffer.concat(chunks).toString('utf8');
   * ```
   */
  async download(input: MakeOptional<GetObjectCommandInput, 'Bucket'>) {
    // Fetch the object from S3
    const response = await this.send(
      new GetObjectCommand({ ...input, Bucket: input.Bucket || this.bucket })
    );

    if (!response.Body) {
      throw new Error('No body returned from S3');
    }

    // Passthrough mode: return stream without decryption
    if (this.mode === 'passthrough') {
      return {
        Body: Readable.from(response.Body as SdkStream<Readable>),
        ContentType: response.ContentType,
        ContentLength: response.ContentLength,
        Metadata: response.Metadata,
      };
    }

    // Encrypt mode: decrypt the response

    // Extract encryption metadata from S3 object
    const metadata = response.Metadata || {};
    const ivBase64 = metadata['x-amz-iv'];
    const saltBase64 = metadata['x-amz-salt'];
    const authTagBase64 = metadata['x-amz-auth-tag'];
    const encryption = metadata['x-amz-encryption'];

    // Validate that all required encryption metadata is present
    if (!ivBase64 || !saltBase64 || !authTagBase64 || encryption !== 'aes-256-gcm') {
      throw new Error('Missing or invalid encryption metadata');
    }

    // Decode encryption parameters from Base64
    const iv = Buffer.from(ivBase64, 'base64');
    const salt = Buffer.from(saltBase64, 'base64');
    const authTag = Buffer.from(authTagBase64, 'base64');

    // Derive the decryption key using the same salt used during encryption
    const secretKey = await deriveKey(this.key, salt);

    // Create AES-256-GCM decipher and set the authentication tag
    const decipher = createDecipheriv('aes-256-gcm', secretKey, iv);
    decipher.setAuthTag(authTag);

    // Pipe the encrypted stream through the decipher to get decrypted output
    const decryptedStream = (response.Body as SdkStream<Readable>).pipe(decipher);

    return {
      Body: decryptedStream,
      ContentType: response.ContentType,
      ContentLength: response.ContentLength,
      Metadata: response.Metadata,
    };
  }
}
