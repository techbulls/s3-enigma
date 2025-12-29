import { S3ClientConfigType } from '@aws-sdk/client-s3';

export type ModeType = 'encrypt' | 'passthrough';

export interface S3Config extends S3ClientConfigType {
  defaultMode?: ModeType;
  encryptionKey?: string;
  bucket?: string;
}

export type MakeOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
