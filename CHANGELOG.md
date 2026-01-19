# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Configurable scrypt parameters (`N`, `r`, `p`) via constructor for custom security levels
- `DownloadResult` interface for explicit typing of download responses
- `UploadBody` type for stricter upload body typing
- Comprehensive unit tests with vitest and aws-sdk-client-mock
- Integration tests for real S3 operations
- GitLab CI/CD pipeline
- Source maps and declaration maps for better debugging
- Input validation for Bucket, Key, and Body parameters

### Changed

- Encryption key is now private and readonly (security improvement)
- Passthrough mode no longer requires an encryption key
- Download in encrypt mode now throws if encryption metadata is missing (instead of returning encrypted data)
- Stricter TypeScript configuration with additional checks
- Updated error messages with S3 bucket/key context for easier debugging
- License headers updated from Apache-2.0 to MIT (matching LICENSE.md)

### Fixed

- Silent data corruption when downloading unencrypted files in encrypt mode
- Custom metadata key collisions with reserved `x-amz-` prefix
- Stream decryption errors now properly propagate

### Security

- Added validation for IV (12 bytes), salt (16 bytes), and auth tag (16 bytes) lengths on decryption
- Added S3 metadata size validation (2KB limit)
- Encryption key property is now private (prevents exposure via `store.key`)
- Custom encryption function results are now validated

## [1.0.6] - 2024-01-06

### Added

- Custom encryption/decryption function support
- Per-operation mode override (`Mode` property)

## [1.0.5] - 2024-01-05

### Added

- Initial public release
- AES-256-GCM encryption with scrypt key derivation
- Transparent encryption/decryption for S3 uploads/downloads
- Support for `encrypt` and `passthrough` modes
- Environment variable support for encryption key (`ENCRYPTION_KEY`)
