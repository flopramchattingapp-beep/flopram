# Flopram End-to-End Encryption and Security Plan

Status: design and audit baseline; implementation is not yet complete.
Target branch: `security/e2e-encryption-foundation`
Baseline: `master` (Flopram 4.4.6 at audit time)

## Security promise and release gate

Flopram must not claim that private chats are end-to-end encrypted until independent tests establish that message plaintext and private identity/session keys are unavailable to the Flopram backend, database operators, logs, analytics, push providers, and storage providers.

Encryption in transit (TLS), encrypted local cache, AES-GCM helpers, and a UI lock indicator are not by themselves end-to-end encryption.

## Initial repository findings

The current default branch contains:
- `client/lib/crypto.ts`: a custom AES-GCM chat-key helper; chat keys are stored in browser `localStorage`. This is not a reviewed end-to-end key agreement or ratcheting protocol.
- `client/components/ChatWindow.tsx`: chat UI imports the custom `ensureChatKey`, `encryptMessage`, `decryptMessage`, and per-chat encryption preference helpers. Encryption is optional and appears client-controlled.
- `server/src/routes/messages.ts` and `server/src/sockets/index.ts`: message REST and Socket.IO paths accept message content. Both paths must be reviewed and changed together so plaintext cannot bypass encryption.
- `server/prisma/schema.prisma`: legacy `UserPreKey`, `UserSignedPreKey`, `UserIdentityKey`, and `UserSession` models include private-key or session-secret fields. These must not remain an active server-readable key store in the target design.
- `server/src/routes/e2ee.ts`: critical finding — the server generates and persists users' private identity/prekey material, computes shared secrets from server-held private keys, accepts client session secrets through `/sessions`, and exposes server-side encrypt/decrypt operations. This means the server is cryptographically inside the trust boundary; the current E2EE endpoints are not genuine end-to-end encryption. They must be retired only after a device-side protocol replacement and compatibility migration are ready.
- `client/lib/e2ee.ts`: browser private identity keys are exported and stored in `localStorage`; session secrets are fetched from the server and cached in `sessionStorage`. This must be replaced with device-held protocol state.
- `server/src/sockets/index.ts` and `server/src/routes/push.ts`: notification payloads can include message text, and push delivery forwards title/body to external push services. E2EE rollout must switch to generic notification payloads by default.
- `android-native/app/src/main/java/com/flopram/nativeapp/OfflineStore.kt`: the offline database encrypts cached JSON and outbox text using an Android Keystore AES-GCM key. This protects the local cache at rest but is not message E2EE.
- `client/package.json` currently does not declare a reviewed Signal-protocol implementation. Android native and desktop implementations also need compatibility assessment.

These findings are an initial static review, not a complete penetration test or proof that every path has been examined.

## Required security invariants

1. Private keys and ratchet/session secrets are generated and retained on user devices; the server stores only public identity/prekey material and opaque encrypted envelopes.
2. Message plaintext is encrypted before leaving the sender device and decrypted only on authorized recipient devices.
3. Use a maintained, independently reviewed protocol implementation. Do not invent a cryptographic protocol or hand-roll a Double Ratchet.
4. Support authenticated identity keys, signed prekeys, one-time prekeys, forward secrecy, and post-compromise recovery as supported by the selected protocol/library.
5. Every REST, Socket.IO, retry, offline queue, sync, export, search, notification, attachment, and group-message path must preserve the same confidentiality boundary.
6. Push notifications contain generic text by default; no message body or sensitive preview is sent to push providers unless the user explicitly opts into a documented less-private mode.
7. Group encryption must use a reviewed group protocol/library; do not reuse one static shared AES key for all group members.
8. Key changes, new devices, and identity mismatches are visible to users and have a verification/recovery flow.
9. Existing plaintext history is not silently described as encrypted or retroactively represented as E2EE.
10. Loss of device keys and account recovery behavior are explicit: server-side password reset must not silently recover private message keys.

## Delivery phases

### Phase 0 — Baseline and threat model
- Map all message creation, retrieval, realtime, push, attachment, backup/export, search, notification, and native offline paths.
- Inventory clients and supported versions (web/PWA, native Kotlin Android, Tauri desktop).
- Select a maintained protocol implementation after checking official protocol documentation, package provenance, release health, supported platforms, and licensing.
- Define attacker model, metadata retained, abuse/reporting workflow, key backup/recovery policy, and compatibility policy.
- Record baseline tests and dependency/build commands.

### Phase 1 — Device identity and key lifecycle
- Generate identity keys on-device using the selected protocol library.
- Store private key material in platform-protected storage (Android Keystore-backed storage; OS-protected desktop storage; web storage with a reviewed threat model and non-extractable keys where supported).
- Publish only public identity keys, signed prekeys, and one-time prekeys through authenticated endpoints.
- Remove server-side private-key/session-secret persistence after a tested migration and only when no supported client depends on it.
- Add device registration, revocation, key rotation, and identity verification.

### Phase 2 — One-to-one message E2EE
- Implement protocol sessions on web, Android, and desktop with cross-client test vectors.
- Define a versioned ciphertext envelope with authenticated associated data (conversation ID, sender device ID, message ID, protocol version, and content type).
- Require encryption for new private-chat messages; server rejects plaintext for E2EE-enabled conversations.
- Persist and broadcast opaque ciphertext only.
- Make retries idempotent and ensure out-of-order/offline delivery is handled by the protocol library.

### Phase 3 — Groups, media, and ephemeral content
- Implement reviewed group E2EE, membership-change rekeying, and sender/device authorization.
- Encrypt attachments on-device before upload; use random per-file keys wrapped for recipients; avoid public plaintext media URLs.
- Apply encryption to voice notes, images, files, status replies, and other private payloads where supported.
- Define disappearing-message behavior as client-side deletion with clear limitations (recipients can still save/capture content).

### Phase 4 — Metadata, notifications, and transport
- Remove message bodies and sensitive identifiers from logs, analytics, crash reports, and push payloads.
- Use TLS for REST and Socket.IO; validate authorization on every event and room operation.
- Minimize stored metadata and retention; document metadata that remains visible to the service.
- Harden rate limits, session revocation, upload validation, secrets management, database access, backups, and dependency supply chain.

### Phase 5 — Verification and release
- Unit tests for key lifecycle, encryption/decryption, tampering, replay, duplicate delivery, out-of-order messages, and identity changes.
- Cross-platform interoperability tests (web ↔ Android ↔ desktop).
- Server tests proving it receives and stores ciphertext only and cannot decrypt it.
- Tests covering REST, Socket.IO, offline queue, push, attachment, group membership, export, and search leakage.
- Static analysis, dependency and secret scans, API authorization tests, and an independent cryptographic/security review.
- Build web, server, desktop, and Android artifacts; publish only after all required gates pass.
- Maintain a rollback and staged migration plan.

## Immediate implementation rules

- Do not simply switch the existing localStorage AES key helper on globally.
- Do not mark old messages as E2EE.
- Do not remove legacy key columns/tables until data dependencies and migration behavior are verified.
- Do not change the production default branch directly. Work on this feature branch and submit a reviewable pull request.
- Do not publish a security claim or release APK until the cross-client and server-blindness tests pass.

## Acceptance criteria

A release is eligible for the E2EE claim only when:
- The backend, database, logs, push payloads, and object storage contain no private-chat plaintext or private encryption keys.
- A server-side database dump is insufficient to decrypt messages.
- An authorized recipient device can decrypt messages, and an unauthorized account/device cannot.
- Tampering and identity-key substitution are detected.
- Web, native Android, and desktop pass interoperability tests.
- All existing message paths have regression coverage and the builds pass.


## Cross-client library compatibility decision (2026-12-12)

A separate decision record is maintained at [SECURITY_E2EE_COMPATIBILITY_DECISION.md](SECURITY_E2EE_COMPATIBILITY_DECISION.md).

The current Flopram clients are not three interchangeable JavaScript runtimes:
- Web is Next.js/React in the browser.
- Desktop is a Tauri v1 WebView plus Rust host.
- Android is a native Kotlin/Jetpack Compose application.

The official Signal libsignal project is the strongest candidate for a reviewed protocol core and publishes Android Java artifacts, but its own README says external use is unsupported, it is AGPL-3.0, its Node package is a native addon rather than a browser build, and there is no supported official Tauri/WebView binding. A custom browser WASM bridge would need a separate engineering and security review.

The OpenE2EE Signal Protocol SDK documents browser, Node, Expo/React Native support and MIT OR Apache-2.0 licensing. However, its own documentation says it has not received an independent security audit, documents JavaScript runtime/memory limitations, and explicitly states it is not wire-compatible with Signal/libsignal. It does not directly integrate into Flopram's existing native Kotlin Android application.

**Decision:** no assessed library is approved as a single production implementation for all current Flopram clients. Do not mix incompatible protocol implementations across clients. Do not deploy a custom cryptographic port. Resolve this blocker with a cross-client proof of concept, licensing review, and independent cryptographic review before production key/message migration.

## Immediate privacy hardening in this branch

The existing FCM and Web Push paths now replace message notification title/body with generic values ("Flopram" / "New message") and omit sender/chat names from message-notification data. Call/transaction notification text is preserved. Regression tests were added for both behaviors.

This reduces message-preview leakage to push providers and lock-screen surfaces. It does not encrypt message bodies, attachments, or existing database records, and it does not repair the server-side E2EE endpoints. Those remain blocked for production E2EE claims until the device-side migration is implemented and verified.


The chat UI has also been corrected on this branch: the legacy localStorage AES-GCM option is no longer labelled “End-to-end encryption” and no longer uses a lock icon. Users cannot newly enable it; an existing opt-in can still be turned off, and the UI warns that this legacy mode is local-only and not E2EE. This avoids making a false security promise while the real device-based protocol is being built.

The UI audit also found unconditional “End-to-end encrypted” pills in the shared chat header and call screens, plus a reusable security badge. The chat-header claims have been removed; the reusable badge now describes legacy local encryption/E2EE unavailability without a lock or verified shield; call UI now describes encrypted transport rather than E2EE. These are honesty safeguards, not proof of call E2EE.

While legacy local encryption remains enabled for an existing chat, new text, retries, edits, files, voice notes, locations and contact shares are blocked until the user turns that local-only mode off. This prevents the UI from sending new content under a false encryption expectation or mixing encrypted text with unencrypted media.
