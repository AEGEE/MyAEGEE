# ADR-0020: Media storage

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

Uploaded images (profile pictures, event images, statutory images) are saved by multer to a Docker volume per service (`core-media` and others). An nginx container serves them read-only under `/media/<service>`. Each service has its own copy of the upload handling (`lib/imageserv.js`), which is set to move into a shared library.

ADR-0003 left open whether media should stay on disk or move to object storage.

## Options

| Option                                         | Upside                                                                      | Downside                                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Disk volumes, as today                         | Nothing new to run; covered by the server backup                            | Media is tied to one server                                                 |
| Object storage (S3-compatible or Azure Blob)   | Survives losing the server; app containers hold no state                    | A new dependency with credentials; local development needs MinIO or similar |
| **Disk now, behind a small storage interface** | Costs almost nothing now; object storage later means one new implementation | A small abstraction to keep                                                 |

## What I propose

1. The shared upload library writes through **a small storage interface** (save, delete, URL), shaped for object storage: services get back a key and a URL, never a file path, so the same calls work against S3-compatible storage or Azure Blob.
2. **Its only implementation for now is the disk.** Volumes and serving stay as today.
3. Moving to object storage later means writing one more implementation of the interface, not touching every service. Whether and when to do that is decided in the private infrastructure repository.
4. **Reasons to move**, raised in review: the media outgrowing what the server's disk and backup handle comfortably, running more than one server, or processing uploads in the background (resizing, scanning) from storage events.

## Benefits I see

- No new infrastructure now.
- The choice of object storage stays open and cheap.

## Consequences / tradeoffs

- Services must not write media files directly once the shared library exists.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: disk now, behind an interface.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: disk doesn't scale well on VMs as media grows, and object storage allows background processing; S3 or Azure Blob would be best.
- WikiRik: keep disk for now, but make the interface fit object storage, and list these points as reasons to move.

## Related sources

- Per-service `lib/imageserv.js`
- ADR-0003, ADR-0006

## Open questions for the team

- None.
