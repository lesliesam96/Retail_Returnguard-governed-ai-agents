# ADR-0008 — MinIO image source

**Status:** accepted

**Context.** The originally pinned `minio/minio` and `minio/mc` images are no longer
pullable (Docker Hub denies access; quay.io has no such tag), so `make up` failed.
Chainguard's MinIO images are distroless (no shell), which breaks the compose
healthcheck and the bucket-init script.

**Decision.** Use the frozen Bitnami legacy builds, which contain real MinIO and `mc`
plus a shell and curl: `bitnamilegacy/minio:2025.4.22-debian-12-r2` and
`bitnamilegacy/minio-client:2025.7.21-debian-12-r2`. Data volume mounts at
`/bitnami/minio/data`; healthcheck is `curl /minio/health/ready`. The app is unchanged
because it talks the S3 API.

**Why 2025.4.22 and not newer.** Community MinIO builds from mid-2025 dropped the web console
(verified: the 2025.7.23 build never listens on :9001). The scenarios use the console to show
where uploaded photos land, so the last build that still ships it is pinned.

**Consequences.** These images receive no security updates; acceptable for a local-only
demo. Revisit if a maintained MinIO image or S3-compatible store is needed.
