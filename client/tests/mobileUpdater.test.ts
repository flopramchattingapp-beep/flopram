import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkForAndroidUpdate,
  parseAndroidUpdateManifest,
  verifyApkSha256,
} from "../lib/mobileUpdater";

const manifestUrl = "https://flopram.vercel.app/mobile-updates/staging.json";
const manifest = {
  channel: "staging",
  version: "3.5.1",
  versionCode: 30501,
  apkUrl: "https://flopram.vercel.app/downloads/Flopram-3.5.1-android.apk",
  sha256: "a".repeat(64),
};

describe("staged Android updates", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("accepts a versioned APK on the same trusted HTTPS host", () => {
    expect(parseAndroidUpdateManifest(manifest, manifestUrl)).toMatchObject({
      channel: "staging",
      version: "3.5.1",
      versionCode: 30501,
      sha256: "a".repeat(64),
    });
  });

  it("rejects APKs from a different host", () => {
    expect(() =>
      parseAndroidUpdateManifest(
        { ...manifest, apkUrl: "https://attacker.example/Flopram-3.5.1-android.apk" },
        manifestUrl,
      ),
    ).toThrow("not trusted");
  });

  it("rejects a manifest from a non-HTTPS host", () => {
    expect(() =>
      parseAndroidUpdateManifest(manifest, "http://flopram.vercel.app/mobile-updates/staging.json"),
    ).toThrow("trusted HTTPS");
  });

  it("offers only builds newer than the installed version code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        url: manifestUrl,
        json: async () => manifest,
      }),
    );

    await expect(checkForAndroidUpdate("30500", manifestUrl)).resolves.toMatchObject({
      version: "3.5.1",
    });
    await expect(checkForAndroidUpdate("30501", manifestUrl)).resolves.toBeNull();
  });

  it("rejects an update feed redirect to another origin", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        url: "https://attacker.example/staging.json",
        json: async () => manifest,
      }),
    );

    await expect(checkForAndroidUpdate("30500", manifestUrl)).rejects.toThrow(
      "redirected to an untrusted host",
    );
  });

  it("verifies the APK bytes against the manifest SHA-256", async () => {
    const bytes = btoa("hello");
    await expect(
      verifyApkSha256(bytes, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"),
    ).resolves.toBe(true);
    await expect(verifyApkSha256(bytes, "0".repeat(64))).resolves.toBe(false);
  });
});
