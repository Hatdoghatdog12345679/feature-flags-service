# Feature Flags Service

A serverless Feature Flags API built with AWS CDK (TypeScript), Lambda, DynamoDB, API Gateway (REST), and CloudFront.

> **Intern Assignment — Scenario 3: Feature Flags Service**

---

## Tech Stack

| Service | Purpose |
|---|---|
| AWS CDK (TypeScript) | Infrastructure as Code |
| AWS Lambda (Node.js 20.x / ARM64) | Compute — one function per operation |
| Amazon DynamoDB | Data store (single table per environment) |
| Amazon API Gateway (REST) | HTTP access, versioned at `/v1/` |
| Amazon CloudFront | Public distribution (HTTPS only) |
| Jest | Unit testing |

---

## Project Structure

```
feature-flags-service/
├── bin/
│   └── app.ts                    # CDK app entry point
├── lib/
│   └── feature-flags-stack.ts    # Main CDK stack
├── lambda/
│   ├── shared/
│   │   ├── response.ts           # Shared response helpers
│   │   └── types.ts              # Shared TypeScript types
│   └── flags/
│       ├── create/index.ts       # POST   /v1/flags
│       ├── getById/index.ts      # GET    /v1/flags/{id}
│       ├── list/index.ts         # GET    /v1/flags
│       ├── update/index.ts       # PUT    /v1/flags/{id}
│       ├── delete/index.ts       # DELETE /v1/flags/{id}  (soft delete)
│       ├── enable/index.ts       # PATCH  /v1/flags/{id}/enable
│       ├── disable/index.ts      # PATCH  /v1/flags/{id}/disable
│       ├── bulkFetch/index.ts    # POST   /v1/flags/bulk
│       └── restore/index.ts      # PATCH  /v1/flags/{id}/restore
├── test/
│   └── feature-flags.test.ts     # Jest unit tests (all handlers)
├── .env.example                  # Template — copy to .env
├── .gitignore                    # Excludes .env, cdk.out/, node_modules/
├── eslint.config.cjs             # Security ESLint config
├── .git-hooks/pre-commit         # Security gate script
├── cdk.json
├── package.json
└── tsconfig.json
```

---

## Prerequisites

```bash
node --version          # v20+
npm install -g aws-cdk  # CDK v2
aws configure           # Set up AWS credentials
```

## Setup

```bash
# 1. Clone and install
npm install

# 2. Copy and fill in environment variables
cp .env.example .env

# 3. Bootstrap CDK (once per account/region)
cdk bootstrap aws://<account-id>/<region>
```

---

## Deployment

Environment is **always** passed via CDK context:

```bash
# Deploy to dev
cdk deploy --context environment=dev

# Deploy to prod
cdk deploy --context environment=prod

# Destroy dev stack
cdk destroy --context environment=dev
```

> No shared resources exist between environments. All resource names include the environment suffix.

---

## API Reference

Base URL: `https://<cloudfront-domain>/dev/v1` (or `/prod/v1`)

### Feature Flag Schema

```json
{
  "id": "string",
  "enabled": true,
  "description": "string",
  "createdAt": "2025-01-01T00:00:00.000Z",
  "updatedAt": "2025-01-01T00:00:00.000Z",
  "deleted": false
}
```

### Endpoints

| Method | Path | Description | Response |
|---|---|---|---|
| `POST` | `/v1/flags` | Create a feature flag | 201 Created |
| `GET` | `/v1/flags` | List all flags | 200 OK |
| `GET` | `/v1/flags/{id}` | Get flag by ID | 200 OK / 404 |
| `PUT` | `/v1/flags/{id}` | Update flag | 200 OK / 404 |
| `DELETE` | `/v1/flags/{id}` | Soft delete flag | 204 No Content / 404 |
| `PATCH` | `/v1/flags/{id}/enable` | Enable a flag | 200 OK / 404 |
| `PATCH` | `/v1/flags/{id}/disable` | Disable a flag | 200 OK / 404 |
| `POST` | `/v1/flags/bulk` | Bulk fetch by IDs | 200 OK |
| `PATCH` | `/v1/flags/{id}/restore` | Restore deleted flag | 200 OK / 404 |

### Query Parameters (List endpoint)

| Param | Values | Description |
|---|---|---|
| `enabled` | `true` / `false` | Filter by enabled status |
| `includeDeleted` | `true` | Include soft-deleted flags (default: false) |

### Example Requests

**Create a flag:**
```bash
curl -X POST https://<url>/v1/flags \
  -H "Content-Type: application/json" \
  -d '{"description": "Dark mode toggle", "enabled": false}'
```

**Bulk fetch:**
```bash
curl -X POST https://<url>/v1/flags/bulk \
  -H "Content-Type: application/json" \
  -d '{"ids": ["flag-001", "flag-002"]}'
```

---

## Development

```bash
# Build TypeScript
npm run build

# Watch mode
npm run watch

# Run linting
npm run lint

# Run stricter security linting
npm run lint:security

# Run tests
npm test
```

---

## Security

Following the AWS CDK Best Practices Guide (Section 7):

- **SAST**: ESLint with `eslint-plugin-security` — catches insecure code patterns
- **SCA**: `npm audit` — finds CVEs in dependencies
- **Secret Scanning**: TruffleHog — prevents committed credentials
- **Pre-commit hook**: Husky runs security checks automatically before commits

### ESLint Security Rules

ESLint is configured with security plugin to detect:
- Buffer operations without allocation checks
- Unsafe child process spawning
- Dynamic regex patterns
- Unsafe file operations (non-literal filenames)
- Possible timing attacks
- Unsafe use of pseudorandom number generation

Run linting:
```bash
npm run lint          # Standard linting (warnings allowed)
npm run lint:security # Strict mode (no warnings)
```

### TruffleHog Setup

TruffleHog scans for high entropy strings and secrets in git history.

**Option 1: Python (Official Tool)**
```bash
# Install TruffleHog
pip install truffleHog

# Scan repository
truffleHog filesystem . --config .trufflehog.json

# Use in pre-commit hook
truffleHog git . --config .trufflehog.json
```

**Option 2: Docker**
```bash
docker run -v "$PWD:$PWD" ghcr.io/trufflesecurity/trufflehog:latest filesystem "$PWD"
```

### Pre-commit Hook

Husky automatically runs ESLint before each commit:
```bash
npm install
# Pre-commit hook is auto-configured
```

To manually run pre-commit checks:
```bash
.husky/pre-commit
```

---

## Naming Conventions

All resources follow the guide's `{projectcallsign}-servicesdoes-{env}` pattern:

| Resource | Name Pattern | Example |
|---|---|---|
| DynamoDB Table | `ffs-dynamodb-{env}` | `ffs-dynamodb-dev` |
| Lambda Functions | `ffs-lambda-{operation}-{env}` | `ffs-lambda-create-flag-dev` |
| API Gateway | `ffs-apigw-{env}` | `ffs-apigw-prod` |
| CloudFront | `ffs-cloudfront-{env}` | `ffs-cloudfront-dev` |
| Log Groups | `ffs-logs-apigw-{env}` | `ffs-logs-apigw-dev` |
| DLQs | `ffs-{operation}-dlq-{env}` | `ffs-create-flag-dlq-dev` |

---

## DynamoDB Design

**Table:** `ffs-dynamodb-{env}`
**Partition Key:** `id` (string)

**GSIs:**
- `EnabledIndex` — query by `enabled` status
- `DeletedIndex` — query by `deleted` status

**ACID Compliance:**
- Create: `ConditionExpression: 'attribute_not_exists(id)'` — prevents duplicate IDs
- Update/Enable/Disable: `ConditionExpression: 'attribute_exists(id) AND deleted = :notDeleted'`
- Restore: `ConditionExpression: 'attribute_exists(id) AND deleted = :isDeleted'`

---

## IAM (Least Privilege)

Each Lambda function gets only the DynamoDB permissions it needs:

| Function | Grant |
|---|---|
| create | `grantWriteData` |
| getById, list, bulkFetch | `grantReadData` |
| update, delete, enable, disable, restore | `grantReadWriteData` |

---

## Cost Optimization

- Lambda uses **ARM_64 (Graviton2)** — ~20% cheaper than x86
- All log groups have **1-month retention** (avoids infinite log costs)
- CloudFront caching is **disabled** for flags (real-time values needed)
- DynamoDB uses **PAY_PER_REQUEST** billing
- Dead Letter Queues on all Lambdas for failure visibility
