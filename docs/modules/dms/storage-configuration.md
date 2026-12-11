# Document Vault — Storage Configuration

The Document Vault (DMS) supports multiple storage backends. The active provider is
selected at startup via the `STORAGE_PROVIDER` environment variable. Switching providers
requires only changing env vars — no code changes.

**Supported providers**

| `STORAGE_PROVIDER` | Backend | Best for |
|---|---|---|
| `local` *(default)* | Local filesystem | Development, single-node deployments |
| `azure` | Azure Blob Storage | Azure-hosted environments |
| `s3` | AWS S3 | AWS-hosted environments |
| `r2` | Cloudflare R2 | Edge/global deployments |
| `seaweedfs` | SeaweedFS | Self-hosted distributed storage |

---

## 1. Local Storage (default)

Files are written to the server's local filesystem. **Not suitable for multi-instance
deployments** — if you run more than one Medusa container, each will have its own
storage volume and files will not be shared.

### Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `STORAGE_PROVIDER` | No | `local` | Must be `local` or omitted |
| `STORAGE_BUCKET` | No | `mo-documents` | Subdirectory under the base path |
| `STORAGE_LOCAL_PATH` | No | `./storage-data` | Absolute or relative base directory |
| `STORAGE_LOCAL_BASE_URL` | No | `http://localhost:9000/storage` | Public base URL for file links |

### `.env` example

```env
STORAGE_PROVIDER=local
STORAGE_BUCKET=mo-documents
STORAGE_LOCAL_PATH=./storage-data
STORAGE_LOCAL_BASE_URL=http://localhost:9000/storage
```

### Docker Compose (dev / prod)

The Compose file already mounts a named volume for local storage:

```yaml
volumes:
  - medusa_storage:/app/storage-data
```

No additional configuration needed. Files survive container restarts via the
`medusa_storage` Docker volume.

### Notes

- Files are stored at `{STORAGE_LOCAL_PATH}/{STORAGE_BUCKET}/{storage_key}`.
- A `.meta.json` sidecar file is written alongside each upload (stores content-type and metadata).
- Presigned URLs are direct paths — they resolve only if the Medusa server is accessible.

---

## 2. Azure Blob Storage

Uses the `@azure/storage-blob` SDK. Presigned URLs are generated as **SAS tokens**,
equivalent to S3 presigned URLs.

### Prerequisites

1. An **Azure Storage Account** (General Purpose v2 recommended).
2. A **Blob container** — the service will create it automatically on first start if it
   does not exist (private access, no public blob access).
3. A **Storage Account Access Key** (found under *Security + networking → Access keys* in
   the Azure portal).

### Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `STORAGE_PROVIDER` | Yes | — | Must be `azure` |
| `AZURE_STORAGE_ACCOUNT` | **Yes** | — | Storage account name (e.g. `prismerpblobs`) |
| `AZURE_STORAGE_KEY` | **Yes** | — | Storage account access key (base64 string) |
| `STORAGE_BUCKET` | No | `mo-documents` | Blob container name (fallback if `AZURE_STORAGE_CONTAINER` is not set) |
| `AZURE_STORAGE_CONTAINER` | No | `STORAGE_BUCKET` | Explicit container name — overrides `STORAGE_BUCKET` |
| `AZURE_STORAGE_CDN_URL` | No | *(none)* | Optional CDN base URL for public (non-presigned) file links |

> **Startup validation:** The app will refuse to start with `STORAGE_PROVIDER=azure` if
> `AZURE_STORAGE_ACCOUNT` or `AZURE_STORAGE_KEY` are missing.

### `.env` example

```env
STORAGE_PROVIDER=azure
AZURE_STORAGE_ACCOUNT=prismerpblobs
AZURE_STORAGE_KEY=<your-access-key>
STORAGE_BUCKET=mo-documents

# Optional: serve public URLs via a CDN instead of direct blob URLs
# AZURE_STORAGE_CDN_URL=https://cdn.example.com/mo-documents
```

### URL behaviour

| Scenario | URL format |
|---|---|
| No CDN configured | `https://{account}.blob.core.windows.net/{container}/{key}` |
| CDN configured | `{AZURE_STORAGE_CDN_URL}/{key}` |
| Presigned (SAS) URL | `https://{account}.blob.core.windows.net/{container}/{key}?{sas-params}` |

SAS tokens for **downloads** expire after **15 minutes** by default.
SAS tokens for **uploads** expire after **1 hour** by default.

### Container permissions

The container is created with **private access** (no anonymous reads). All downloads
go through the backend, which generates time-limited SAS tokens per request. Do not
change the container to public access — it bypasses the DMS authorization layer.

### Required Azure RBAC / permissions

The storage account key grants full control. If you prefer a more restricted setup,
use a **Shared Access Signature (SAS) at the account level** with the following
minimum permissions: `Read`, `Write`, `Delete`, `List`, `Create` on Blob objects.

---

## 3. AWS S3

Uses the `@aws-sdk/client-s3` SDK with multipart upload support for large files.
The bucket is created automatically on first start if it does not exist.

### Prerequisites

1. An **AWS account** with an IAM user or role that has S3 permissions.
2. A **bucket name** — the service will create the bucket if it does not exist.
3. **AWS credentials** with the permissions listed below.

### Required IAM permissions

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:DeleteObjects",
        "s3:CopyObject",
        "s3:HeadObject",
        "s3:ListBucket",
        "s3:HeadBucket",
        "s3:CreateBucket"
      ],
      "Resource": [
        "arn:aws:s3:::mo-documents",
        "arn:aws:s3:::mo-documents/*"
      ]
    }
  ]
}
```

Replace `mo-documents` with your actual bucket name.

### Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `STORAGE_PROVIDER` | Yes | — | Must be `s3` |
| `AWS_ACCESS_KEY_ID` | **Yes** | — | IAM access key ID |
| `AWS_SECRET_ACCESS_KEY` | **Yes** | — | IAM secret access key |
| `AWS_REGION` | No | `us-east-1` | AWS region where the bucket lives |
| `STORAGE_BUCKET` | No | `mo-documents` | S3 bucket name |

> **Startup validation:** The app will refuse to start with `STORAGE_PROVIDER=s3` if
> `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` are missing.

### `.env` example

```env
STORAGE_PROVIDER=s3
AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
AWS_REGION=ap-south-1
STORAGE_BUCKET=mo-documents
```

### Bucket settings

- **Block all public access** — keep this enabled. All file access goes through the
  backend which generates presigned URLs per request.
- **Versioning** — optional. Enable if you want S3-level version history in addition
  to the DMS version tracking.
- **Server-side encryption** — recommended for production. Enable SSE-S3 or SSE-KMS
  on the bucket.

### Presigned URL expiry

| Operation | Default expiry |
|---|---|
| Upload (PUT) | 1 hour |
| Download (GET) | 1 hour |

### Using an IAM Role instead of access keys (EC2 / ECS)

If Medusa runs on EC2 or ECS with an instance/task role attached, you can omit
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. The AWS SDK will automatically
pick up credentials from the instance metadata service. In this case, set
`STORAGE_PROVIDER=s3` and `AWS_REGION` only.

---

## Switching providers

To switch from one provider to another:

1. Update `STORAGE_PROVIDER` (and provider-specific vars) in your `.env`.
2. Restart the server — the new provider is instantiated at startup.
3. **Existing files are not migrated automatically.** Files uploaded under the old
   provider remain on the old backend and will return 404 if accessed after switching.
   Migrate files manually or drain old uploads before switching in production.
