# GitHub Actions CI/CD Setup

This document describes the GitHub Actions workflows configured for this repository.

## Workflow Overview

The CI/CD pipeline (`.github/workflows/ci.yml`) runs on:
- Push to `main` or `develop` branches
- Pull requests to `main` or `develop` branches
- Manual workflow dispatch

## Jobs

### 1. Lint
Runs code quality checks:
- ESLint (`pnpm run lint`)
- Prettier format check (`pnpm run format:check`)

### 2. Build
Compiles TypeScript to JavaScript:
- Runs `pnpm run build`
- Uploads `dist/` as artifact (1-day retention)

### 3. Test (Matrix)
Runs unit tests across multiple Node.js versions:
- Node.js 18, 20, 22
- Executes `pnpm run test:unit`

### 4. Coverage
Generates test coverage reports:
- Runs `pnpm run test:coverage`
- Uploads coverage artifacts (7-day retention)
- Optionally uploads to Codecov

### 5. SonarCloud Analysis
Performs static code analysis:
- Runs only on push events (not on external PRs)
- Uses coverage reports from the coverage job
- Configured via `sonar-project.properties`

### 6. Integration Tests
Runs integration tests against AWS S3:
- Only runs on `main` branch pushes or manual dispatch
- Requires AWS credentials (see secrets below)
- Marked as `continue-on-error: true`

### 7. Publish to npm
Publishes package to npm registry (only on `main` branch):
- Extracts version from `package.json`
- Checks if version tag already exists
- Creates Git tag (e.g., `v1.0.0`)
- Publishes to npm with public access
- Creates GitHub Release

## Required Secrets

Configure these in **Settings > Secrets and variables > Actions > Repository secrets**:

### Required for Publishing
- `NPM_TOKEN` - npm authentication token for publishing
  - Create at: https://www.npmjs.com/settings/YOUR_USERNAME/tokens
  - Token type: "Automation" or "Publish"

### Required for SonarCloud
- `SONAR_TOKEN` - SonarCloud authentication token
  - Create at: https://sonarcloud.io/account/security
  - Project key: `techbulls_s3-enigma`
  - Organization: `techbulls`

### Optional for Integration Tests
- `AWS_ACCESS_KEY_ID` - AWS access key for S3 access
- `AWS_SECRET_ACCESS_KEY` - AWS secret key for S3 access
- `TEST_S3_BUCKET` - S3 bucket name for integration tests
- `AWS_REGION` - AWS region (defaults to `ap-south-1`)

### Optional for Code Coverage
- `CODECOV_TOKEN` - Codecov authentication token
  - Create at: https://codecov.io/
  - Only needed if using Codecov integration

## Publishing a New Version

To publish a new version to npm:

1. Update the version in `package.json`:
   ```bash
   # Patch version (1.0.0 -> 1.0.1)
   pnpm version patch

   # Minor version (1.0.0 -> 1.1.0)
   pnpm version minor

   # Major version (1.0.0 -> 2.0.0)
   pnpm version major
   ```

2. Commit and push to main:
   ```bash
   git add package.json
   git commit -m "chore: bump version to X.Y.Z"
   git push origin main
   ```

3. The workflow will automatically:
   - Create a Git tag `vX.Y.Z`
   - Publish to npm as `@techbulls/s3-enigma@X.Y.Z`
   - Create a GitHub Release

## SonarCloud Setup

1. Go to https://sonarcloud.io/
2. Import your GitHub repository
3. Set organization to `techbulls`
4. Set project key to `techbulls_s3-enigma`
5. Generate a token and add it as `SONAR_TOKEN` secret

## Codecov Setup (Optional)

1. Go to https://codecov.io/
2. Connect your GitHub repository
3. Copy the upload token
4. Add it as `CODECOV_TOKEN` secret

## Workflow Permissions

The `publish` job requires special permissions:
- `contents: write` - For creating Git tags and releases
- `id-token: write` - For npm provenance (enhanced security)

These are configured in the workflow file.

## Differences from GitLab CI

- **SonarCloud** instead of self-hosted SonarQube
- **Codecov** integration available (optional)
- **GitHub Releases** created automatically
- Integration tests run only on main or manual trigger
- Artifacts retention: dist (1 day), coverage (7 days)

## Manual Workflow Dispatch

You can manually trigger the workflow:
1. Go to **Actions** tab
2. Select **CI/CD** workflow
3. Click **Run workflow**
4. Choose branch and click **Run workflow**

This is useful for:
- Running integration tests on a feature branch
- Testing the workflow without pushing commits
