import { describe, it, expect } from 'vitest';
import { deriveKey } from '../utils.js';

describe('deriveKey', () => {
  const testKey = 'my-test-encryption-key';
  const testSalt = Buffer.from('1234567890123456'); // 16 bytes

  it('should derive a 32-byte key', async () => {
    const derivedKey = await deriveKey(testKey, testSalt);

    expect(derivedKey).toBeInstanceOf(Buffer);
    expect(derivedKey.length).toBe(32);
  });

  it('should derive consistent keys from same password and salt', async () => {
    const key1 = await deriveKey(testKey, testSalt);
    const key2 = await deriveKey(testKey, testSalt);

    expect(key1.equals(key2)).toBe(true);
  });

  it('should derive different keys from different passwords', async () => {
    const key1 = await deriveKey('password1', testSalt);
    const key2 = await deriveKey('password2', testSalt);

    expect(key1.equals(key2)).toBe(false);
  });

  it('should derive different keys from different salts', async () => {
    const salt1 = Buffer.from('1234567890123456');
    const salt2 = Buffer.from('6543210987654321');

    const key1 = await deriveKey(testKey, salt1);
    const key2 = await deriveKey(testKey, salt2);

    expect(key1.equals(key2)).toBe(false);
  });

  it('should throw if key is empty', async () => {
    await expect(deriveKey('', testSalt)).rejects.toThrow('Encryption key is required');
  });

  it('should accept custom scrypt parameters', async () => {
    const key1 = await deriveKey(testKey, testSalt, { N: 1024 });
    const key2 = await deriveKey(testKey, testSalt, { N: 2048 });

    // Different N values should produce different keys
    expect(key1.equals(key2)).toBe(false);
    expect(key1.length).toBe(32);
    expect(key2.length).toBe(32);
  });

  it('should use default parameters when options is undefined', async () => {
    const keyWithDefaults = await deriveKey(testKey, testSalt);
    const keyWithExplicitDefaults = await deriveKey(testKey, testSalt, {
      N: 16384,
      r: 8,
      p: 1,
    });

    expect(keyWithDefaults.equals(keyWithExplicitDefaults)).toBe(true);
  });
});
