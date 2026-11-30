# Deployable localhost stack and release path

**Issue:** [#9](https://github.com/wygarner/streusel/issues/9)
**Status:** Implemented (#9). The hosted instance, ngrok tunnel and Google OAuth edge were retired by [#57](https://github.com/wygarner/streusel/issues/57); this document now describes the localhost-only product. See [Server-managed Create AI](../server-managed-create-ai/README.md).

## User problem and outcome

An operator needs a repeatable way to run the complete Streusel service on their own machine from a clean checkout, to run a tagged release without building code locally, and to keep the ability to roll back. The outcome is a packaged stack that each operator runs from their own fork, on localhost only.

The target user is a Streusel operator running their own fork on their own machine. Streusel is not a hosted service. This work does not add end-user features, accounts, or remote access.

## Product behavior

- A clean checkout can bring up web, API, conversion worker, and Postgres together and complete a synthesized end-to-end conversion.
- Browser traffic reaches the web and API through one origin. The API and worker alone can access the shared temporary-upload volume; web and Postgres do not receive that mount.
- Packaged images report the release commit through their health responses, enabling an operator to identify what is running.
- A version-tag release produces multi-architecture images. They are private ([#149](https://github.com/wygarner/streusel/issues/149)): an operator with access pulls them, and everyone else builds the same tag locally.
- Running a release locally applies compatible migrations before the new services take traffic, starts the tagged stack, checks each required component's health, and verifies each reported release SHA matches the tagged commit.
- A previously deployed tag remains available for rollback. An unsuccessful deployment must fail visibly rather than be presented as released.
- The stack is reachable only from the machine running it. Streusel has no login and no access gate, so it never offers a public, tunneled, or other-machine address.
- Operator documentation covers local development setup, release verification, and rollback.

## Non-goals

- Changing the conversion API, worker model behavior, job lifecycle, or data contracts.
- Adding object storage, accounts, authentication, a public sharing service, or customer telemetry.
- A hosted, tunneled (for example ngrok), public-hostname, or multi-machine deployment.
- Publishing credentials, database passwords, or user uploads.
- Declaring a release successful without green CI and verified running health/release SHA values.

## Acceptance criteria

1. From a clean clone, the documented one-command stack starts the necessary services and converts a synthesized fixture end to end.
2. Every service has a health check appropriate to its role; externally verified components report the release commit used to build their image.
3. Version-tag automation builds and publishes the documented AMD64 and ARM64 images with both version and commit identifiers.
4. The documented release procedure executes migrations before traffic shifts, verifies health and the running commit for every component, and documents a prior-tag rollback path.
5. The only shared upload mount is available to the API and worker. Uploads retain the existing temporary-storage deletion and sweep promise.
6. The packaged stack publishes its web entry point only on the local loopback interface, and no other service is reachable from the host or the network.
7. No product or operator documentation instructs operators to expose Streusel through a tunnel, a public hostname, or another network interface.

## Privacy and security

The packaging and deployment path must preserve the no-audio-retention guarantee: uploads are temporary, shared only by the API and worker, and never copied into images, backups, or logs. Secrets, including the operator's Anthropic key, remain out of the repository and images. Release logs must not contain audio metadata, filenames, credentials, or customer data.

Localhost is the only access boundary. Streusel has no authentication, so exposing it beyond the operator's machine would let anyone read and change saved tracks, submit audio, and spend the operator's Anthropic credits. The packaged stack must keep that boundary by default.

## Decisions and assumptions

- **Decision:** A release is successful only after green CI and explicit post-deploy health/SHA verification, not when images merely build or a tag merely exists.
- **Decision:** The first release target is version `0.1.0`; it proves the complete stack rather than creating a separate deployment-only milestone.
- **Assumption:** The existing API, worker, and web health contracts remain the authoritative way to verify components.
- **Decision (operator, 2026-11-20, [#57](https://github.com/wygarner/streusel/issues/57)):** Streusel runs strictly on localhost with no accounts or authentication. The hosted instance, its tunnel and OAuth policy, and the optional operator token are retired.
- **Assumption:** `MAX_UPLOAD_MB` remains an operator setting.
- **Decision (operator, 2026-11-30, [#149](https://github.com/wygarner/streusel/issues/149)):** version-tagged images are published privately, because older worker images contain Demucs weights. Operators without access build from the tag.
- **Engineering decision:** Container layout, compose details, release workflow mechanics, migration command wiring, registry configuration, and exact health-check implementation belong to engineering, subject to the required deployment and privacy behavior.

## Risks

- An operator who changes the published address or port mapping could expose an unauthenticated stack to their network.
- Multi-architecture image builds and ML-worker image size can make release feedback slow or fail on a single platform.
- A migration incompatible with the prior image can make rollback unsafe without an explicit rollout plan.

## Related constraints

- [Server-managed Create AI: localhost-only decision](../server-managed-create-ai/README.md)
- [Architecture: deployment shapes, no retention, and access boundary](../../../system-docs/engineering/architecture.md)
- [Stack: deployment, hosting, images, and branch model](../../../system-docs/engineering/stack.md)
- [Job queue: upload-deletion lifecycle](../../../system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
