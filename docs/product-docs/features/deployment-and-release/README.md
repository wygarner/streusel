# Deployable self-hosted stack and hosted release path

**Issue:** [#9](https://github.com/wygarner/streusel/issues/9)  
**Status:** Ready for engineering planning

## User problem and outcome

An operator needs a repeatable way to run the complete Streusel service from a clean checkout and to release the hosted private instance without building code on the host or losing the ability to roll back. The outcome is a self-hostable product that proves the same packaged stack can serve the hosted instance.

The target user is a Streusel operator: first the hosted Mac-mini operator, and later a self-hoster. This work does not add end-user features, accounts, or a new hosted service.

## Product behavior

- A clean checkout can bring up web, API, conversion worker, and Postgres together and complete a synthesized end-to-end conversion.
- Browser traffic reaches the web and API through one origin. The API and worker alone can access the shared temporary-upload volume; web and Postgres do not receive that mount.
- Packaged images report the release commit through their health responses, enabling an operator to identify what is running.
- A version-tag release produces multi-architecture images that an operator can pull rather than build on the host.
- The hosted deployment process runs compatible migrations before service traffic shifts, starts the tagged stack, checks each required component's health, and verifies each reported release SHA matches the tagged commit.
- A previously deployed tag remains available for rollback. An unsuccessful deployment must fail visibly rather than be presented as released.
- The hosted endpoint requires the documented Google OAuth policy and rejects unauthorised accounts. Its policy file is personal configuration and is not committed.
- Operator documentation covers local development setup, release verification, rollback, and the body-size compatibility check between the tunnel and the configured upload limit.

## Non-goals

- Changing the conversion API, worker model behavior, job lifecycle, or data contracts.
- Adding object storage, a hosted account system, a public sharing service, or customer telemetry.
- Publishing host-specific credentials, personal OAuth policy data, database passwords, or user uploads.
- Declaring a release successful without green CI and verified running health/release SHA values.

## Acceptance criteria

1. From a clean clone, the documented one-command stack starts the necessary services and converts a synthesized fixture end to end.
2. Every service has a health check appropriate to its role; externally verified components report the release commit used to build their image.
3. Version-tag automation builds and publishes the documented AMD64 and ARM64 images with both version and commit identifiers.
4. The hosted release procedure executes migrations before traffic shifts, verifies health and the deployed commit for every component, and documents a prior-tag rollback path.
5. The only shared upload mount is available to the API and worker. Uploads retain the existing temporary-storage deletion and sweep promise.
6. The hosted tunnel requires the approved OAuth policy, rejects an unapproved account, and keeps the real policy outside version control.
7. Documentation records the tunnel request-body compatibility result against the upload limit before the first hosted release is called complete.

## Privacy and security

The packaging and deployment path must preserve the no-audio-retention guarantee: uploads are temporary, shared only by the API and worker, and never copied into images, backups, or logs. Secrets and personal hosted-instance configuration remain out of the repository and images. Release logs must not contain audio metadata, filenames, credentials, tokens, OAuth policy contents, or customer data. The hosted edge remains authenticated; the deployment work must not bypass the optional application-level operator gate available to self-hosters.

## Decisions and assumptions

- **Decision:** A release is successful only after green CI and explicit post-deploy health/SHA verification, not when images merely build or a tag merely exists.
- **Decision:** The first release target is version `0.1.0`; it proves the complete stack rather than creating a separate deployment-only milestone.
- **Assumption:** The existing API, worker, and web health contracts remain the authoritative way to verify components.
- **Assumption:** `MAX_UPLOAD_MB` remains an operator setting; the actual tunnel limit must be measured and documented, not assumed.
- **Engineering decision:** Container layout, compose details, release workflow mechanics, launch-agent implementation, migration command wiring, registry configuration, and exact health-check implementation belong to engineering, subject to the required deployment and privacy behavior.

## Risks

- The tunnel may impose a request-body limit below the configured upload limit, blocking expected uploads.
- Multi-architecture image builds and ML-worker image size can make release feedback slow or fail on a single platform.
- A migration incompatible with the prior image can make rollback unsafe without an explicit rollout plan.
- Host sleep, local networking, or OAuth configuration can make the hosted instance unavailable despite a correct image build.

## Related constraints

- [Architecture: deployment shapes, no retention, and access boundary](../../../system-docs/engineering/architecture.md)
- [Stack: deployment, hosting, images, and branch model](../../../system-docs/engineering/stack.md)
- [Job queue: upload-deletion lifecycle](../../../system-docs/engineering/job-queue.md)
- [Configuration and secrets](../../../system-docs/security/configuration-and-secrets.md)
