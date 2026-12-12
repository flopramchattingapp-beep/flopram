# Flopram end-to-end encryption migration

Status: implementation branch opened; protocol migration is in progress. This document is a security contract, not a claim that Flopram is currently end-to-end encrypted.

## Security goals

- Private-message plaintext and private protocol state exist only on authorized client devices.
- The server stores and relays public device bundles, encrypted message envelopes, ciphertext attachments, and minimum routing metadata.
- Every device has its own cryptographic identity and ratchet sessions.
- New devices require explicit verification or a clearly disclosed trust decision.
- Push providers receive no private message text, attachment names, or decryption material.
- Clients never silently fall back from E2EE to plaintext.
- Unsupported clients must not be presented as protected.

## Current blockers confirmed in the repository

1. `server/src/routes/e2ee.ts` generates identity/prekey private material on the server and persists it in `UserIdentityKey.privateKey`, `UserSignedPreKey.privateKey`, and `UserPreKey.privateKey`.
2. The same route computes shared secrets and exposes server-side `/shared-secret`, `/encrypt`, and `/decrypt` operations. This is not end-to-end encryption.
3. `client/lib/e2ee.ts` stores extractable private-key bytes in browser localStorage, requests server session establishment, and calls the server to encrypt and decrypt.
4. `client/lib/crypto.ts` creates a random chat AES key in localStorage. A locally generated key is not a secure device-to-device key distribution protocol.
5. The message schema and REST/socket flows persist ordinary message text and attachment URLs. The migration must make ciphertext an explicit message envelope and preserve delivery/read metadata without requiring plaintext.
6. Android `OfflineStore` encrypts its local database cache with Android Keystore, but its outbox decrypts text for sending; it is local at-rest protection, not E2EE.
7. Tauri shares the web client and therefore needs a separately reviewed native key-storage and cryptographic runtime strategy.

## Target architecture

### Client cryptography

Use Signal libsignal for supported native clients. Generate identity keys, signed prekeys, one-time prekeys, and ratchet state on the device. Private material must be persisted only in a platform-protected local store. The server must never receive private keys, root keys, chain keys, or plaintext.

The server-side Node package is not to be used to encrypt or decrypt user conversations. Its presence on the server would not make server-side cryptography acceptable.

### Cross-platform compatibility gate

- Android: integrate the official Java/Android API and verify the actual Gradle/JDK/Kotlin/NDK requirements against Flopram's existing toolchain before selecting a pinned version.
- Web: the official published Node binding is not a browser runtime. Do not substitute the Node package into Next.js browser bundles. A browser-compatible implementation must be proven interoperable with libsignal and reviewed for key isolation, persistence, XSS exposure, and upgrade compatibility.
- Tauri: determine whether the desktop shell can use a native Rust bridge with protected OS key storage; do not assume the shared web client is equivalent to native desktop protection.
- Cross-platform test vectors must prove that devices establish sessions and exchange messages in both directions.

### Server responsibilities

The server is an untrusted ciphertext relay:
- Publish and atomically consume public one-time prekeys per device.
- Store public identity and signed-prekey material with signatures and versioning.
- Store encrypted message envelopes and opaque encrypted attachment objects.
- Enforce chat membership, quotas, rate limits, delivery acknowledgements, and device revocation.
- Never generate or retain client private keys or ratchet secrets.
- Never decrypt message or attachment content.

### Attachments and notifications

Encrypt attachment bytes on the sender device before upload. Put the decryption key and integrity metadata inside the recipient-encrypted message envelope; never place them in a public URL or server metadata.

Message pushes must contain only generic text such as "You have a new message" by default. Call signalling must be separately reviewed and must not be mistaken for encrypted call media.

### Privacy and network layer

Minimize retained metadata and redact tokens, message bodies, keys, attachment secrets, and sensitive identifiers from logs. Optional Tor or privacy-relay support is a separate network-privacy feature; it does not replace E2EE and must not be described as anonymity protection without a threat-model review.

## Migration and release gates

1. Finish dependency/toolchain compatibility and pin reviewed library versions.
2. Build an isolated Android libsignal proof of concept; test session creation, encryption, decryption, restart persistence, and native ABI packaging.
3. Design and test a browser-compatible interoperable client before claiming cross-platform support.
4. Add per-device public bundle and one-time-prekey APIs with authorization, validation, atomic consumption, and replay protection.
5. Migrate message persistence and socket delivery to opaque encrypted envelopes; maintain old-client compatibility only as explicitly labelled legacy, never as E2EE.
6. Encrypt attachments client-side and remove plaintext push previews.
7. Add device verification, device revocation, key-change warnings, and secure local key storage.
8. Remove legacy server-side key generation, shared-secret, encryption, decryption, and private-key database fields only after migration and data-retention handling are tested.
9. Run unit, integration, cross-platform interoperability, migration, security, and regression tests.
10. Release only after the server-side plaintext/key audit passes and all supported clients pass the same interoperability suite.

## Non-goals and honest limitations

E2EE cannot protect a message after an authorized endpoint is compromised, prevent recipients from copying content, or conceal all traffic metadata. Tor cannot guarantee anonymity by itself. Disappearing messages cannot prevent screenshots or external recording. Security claims must state these limits.
