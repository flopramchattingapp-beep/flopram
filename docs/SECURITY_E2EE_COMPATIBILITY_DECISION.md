# ADR: Cross-client E2EE protocol and library compatibility

**Status:** Assessment complete; production library selection is blocked pending a defensible cross-client implementation and legal review.
**Date:** 2026-12-12
**Scope:** Native Android (Kotlin/Compose), web (Next.js/React), desktop (Tauri), server (Node/Express).

## Decision summary

Do not add a cryptographic dependency to production or remove the existing E2EE endpoints as a one-step change. No candidate assessed here currently provides a single independently audited, maintained, production-supported implementation that fits all three existing Flopram client runtimes and their current native architectures.

The existing server-side E2EE implementation is not end-to-end encryption. The server generates and stores user private identity/prekey material, computes shared secrets, persists session/root/chain keys, and exposes server encrypt/decrypt endpoints. The existing browser helper also stores a shared chat key in localStorage and session secrets in sessionStorage. Those paths must be retired through a versioned client/server migration, not merely renamed or hidden behind a lock icon.

## Existing Flopram runtime topology

| Surface | Current implementation | Consequence |
|---|---|---|
| Web | Next.js 14 / React / TypeScript; browser Web Crypto | Browser-compatible protocol code is required. The server that serves the application remains in the browser threat model. |
| Desktop | Tauri v1 shell with the shared web frontend and Rust host (client/src-tauri) | A Node native add-on is not a drop-in Tauri WebView dependency. A Rust bridge or browser-compatible client is required. |
| Android | Native Kotlin / Jetpack Compose (android-native) | A TypeScript-only SDK does not plug into the current Kotlin client without introducing and maintaining a JS runtime/bridge or a native port. |
| Server | Node / Express / Prisma | May distribute public identity/prekey bundles and opaque envelopes; must not own private identity keys, ratchet state, or plaintext. |

## Candidate assessment

### 1. Official Signal libsignal

**Strengths**
- The implementation used by Signal clients; includes the Signal Protocol and Double Ratchet.
- Official Java/Android artifacts are published for Android ABIs.
- Rust is the underlying implementation, with Java, Swift, and TypeScript bindings.

**Blockers**
- The official repository says use outside Signal is unsupported and bridge/API implementations may change without notice.
- License is AGPL-3.0; Flopram's distribution and service model requires legal review before adoption.
- The published Node package is a native add-on for selected Windows, macOS, and Debian Linux targets, not a browser package.
- Android Java bindings fit Kotlin, but the current Tauri WebView and browser clients do not have a supported official binding.
- A custom WASM bridge would be a substantial cryptographic integration/maintenance project and is not an official supported browser distribution.

**Disposition:** Strong protocol implementation candidate for Android, but not a safe one-package solution for the current three-client product. Do not copy or independently port its cryptographic internals.

### 2. OpenE2EE @open-e2ee/signal-protocol-sdk

**Strengths claimed in its public documentation**
- Pure TypeScript package with browser, Node, Expo/React Native targets.
- Includes device-side identity/prekey/session handling, Double Ratchet, multi-device, group and encrypted attachment interfaces.
- MIT OR Apache-2.0 licensing is more permissive for Flopram distribution.
- Explicit local-store and relay/object-store adapter boundaries.

**Blockers**
- Its own security documentation explicitly says it has not been audited by an independent security firm.
- Its JavaScript security model acknowledges no machine-level constant-time guarantee and no reliable guarantee of wiping managed-memory copies.
- It is an independent protocol profile and is explicitly not wire-compatible with Signal Messenger or libsignal.
- It documents Expo/React Native, browser and Node; that does not make it a native Kotlin library for Flopram's Compose app.
- A Tauri app may use its browser-compatible client through the shared WebView frontend, but that alone does not solve native Kotlin interoperability or provide independent assurance.

**Disposition:** A viable prototype/evaluation candidate for the TypeScript web + Tauri frontend, not approved for production E2EE or as the common protocol for native Kotlin Android.

### 3. Archived JavaScript Signal ports

The old libsignal-protocol-javascript is archived; @privacyresearch/libsignal-protocol-typescript is not a current maintained baseline. Do not select either for new production messaging.

### 4. MLS (ts-mls) and other protocol families

MLS is a different protocol family from Signal. Adopting it would require a separate protocol decision, interoperable clients on all platforms, group/device lifecycle work and a full migration. It is not a shortcut for the current E2EE implementation.

## Required architecture regardless of library

1. **Device identity:** each installation generates its own identity key and signed/one-time prekeys locally. Private key material never enters the API, database, logs, analytics, crash reports, push payloads or object store.
2. **Public key directory:** server stores only public identity/prekey material, device identifiers, counters/consumption metadata, and key transparency/audit metadata. Bundle fetch and one-time-prekey consumption must be atomic and authenticated.
3. **Protocol state:** ratchet/session state is stored locally in a platform-protected store. It is not sent to /sessions or any server endpoint.
4. **Message envelope:** clients encrypt before REST/socket send. Server stores/routes only versioned authenticated ciphertext envelopes. The envelope must bind sender device, recipient device, conversation, message ID, protocol version and relevant counters as authenticated data.
5. **All delivery paths:** REST, Socket.IO, offline queues, retries, sync, message edits/reactions/replies, search, exports and moderation must not introduce plaintext paths for E2EE conversations.
6. **Notifications:** message pushes are generic by default. They must not contain body text, previews, decrypted content, ratchet state or keys. Call signalling must remain a separately reviewed path.
7. **Attachments:** client encrypts file bytes before upload with a fresh random content key; server/object storage receives opaque bytes only. The content key and integrity metadata travel inside the encrypted message envelope. Thumbnail, preview, transcoding, scanning and CDN paths must not decrypt E2EE media.
8. **Groups:** use the selected protocol's reviewed group mechanism and membership-change rekeying; do not reuse the existing server-stored sender key as a group secret.
9. **Trust and recovery:** device linking, identity-change warnings, safety-number/fingerprint verification, lost-device revocation, backup and recovery policy must be explicit. No silent server escrow.
10. **Legacy history:** old plaintext messages remain labelled as legacy/not end-to-end encrypted. Do not claim retroactive encryption.

## Migration and release gates

- Introduce a versioned device/key-bundle API and versioned encrypted-message envelope.
- Ship device key management and cross-platform protocol interoperability before enabling encrypted conversations.
- Keep legacy chat delivery available for legacy conversations; never silently downgrade an E2EE conversation to plaintext.
- After all clients support the same envelope and protocol, reject plaintext for conversations explicitly upgraded to E2EE.
- Remove old server-side private-key, session-secret, shared-secret, encrypt and decrypt code only after client migration, compatibility tests and data-retention review.
- Verify with database dumps, server logs, push-provider payload captures, object-store inspection, tamper/replay tests, cross-device tests and independent cryptographic review.
- Do not market or display an E2EE status until those gates pass.

## Immediate security hardening completed in this branch

Message notification payloads are now content-free by default for the existing FCM and Web Push paths: title becomes “Flopram”, body becomes “New message”, and sender/chat names are omitted from message notification data. Call/transaction notification text is preserved. Regression tests cover both behaviours.

This is a privacy improvement only. It does **not** make message bodies, media or existing server-side E2EE endpoints end-to-end encrypted.
## Recommended next engineering route

The most defensible next proof of concept is to investigate one shared Rust protocol core rather than ship different protocol families in different clients:

- Android: official Java/JNI binding or a thin, reviewed JNI wrapper over the same Rust core.
- Desktop: Tauri Rust host binding to that same core.
- Web: a narrowly scoped WebAssembly build of the same Rust core with an explicit browser storage boundary.

This is a **proof-of-concept direction, not an approved production design**. The official libsignal repository does not publish a supported browser/WASM distribution, says external use is unsupported, and is AGPL-3.0. Before implementation, prove that the protocol crate can compile for the browser target without replacing cryptographic primitives, preserve identical serialized protocol state across bindings, and pass interoperability tests. Obtain a licensing review and an independent cryptographic review. If any of those gates fail, do not ship a forked or hand-rolled substitute; reassess the product protocol choice as a whole.

OpenE2EE can be used as a comparative prototype for the web/Tauri adapter surface, but must not be mixed with libsignal clients because its own documentation states there is no wire compatibility. Its no-independent-audit status makes it unsuitable as the production default under the current security objective.