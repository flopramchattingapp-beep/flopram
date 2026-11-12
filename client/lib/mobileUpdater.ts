export interface AndroidUpdateManifest {
  channel: "staging";
  version: string;
  versionCode: number;
  apkUrl: string;
  sha256: string;
  notes?: string;
  publishedAt?: string;
}

export const ANDROID_UPDATE_MANIFEST_URL =
  process.env.NEXT_PUBLIC_ANDROID_UPDATE_MANIFEST_URL ||
  "https://flopram.vercel.app/mobile-updates/staging.json";

export function parseAndroidUpdateManifest(
  value: unknown,
  manifestUrl = ANDROID_UPDATE_MANIFEST_URL,
): AndroidUpdateManifest {
  if (!value || typeof value !== "object") {
    throw new Error("The update manifest is invalid.");
  }

  const candidate = value as Record<string, unknown>;
  const baseUrl = new URL(manifestUrl);
  if (baseUrl.protocol !== "https:" || !baseUrl.hostname.endsWith(".vercel.app")) {
    throw new Error("The staging update feed must use a trusted HTTPS host.");
  }
  if (
    candidate.channel !== "staging" ||
    typeof candidate.version !== "string" ||
    !/^\d+\.\d+\.\d+$/.test(candidate.version) ||
    !Number.isSafeInteger(candidate.versionCode) ||
    (candidate.versionCode as number) < 1 ||
    typeof candidate.apkUrl !== "string" ||
    typeof candidate.sha256 !== "string" ||
    !/^[a-f\d]{64}$/i.test(candidate.sha256)
  ) {
    throw new Error("The staging update manifest is incomplete.");
  }

  const apkUrl = new URL(candidate.apkUrl, baseUrl);
  if (
    apkUrl.protocol !== "https:" ||
    apkUrl.origin !== baseUrl.origin ||
    !new RegExp(`^/downloads/Flopram-${candidate.version.replace(/\./g, "\\.")}-android\\.apk$`).test(
      apkUrl.pathname,
    )
  ) {
    throw new Error("The update APK URL is not trusted.");
  }

  return {
    channel: "staging",
    version: candidate.version,
    versionCode: candidate.versionCode as number,
    apkUrl: apkUrl.toString(),
    sha256: candidate.sha256.toLowerCase(),
    notes: typeof candidate.notes === "string" ? candidate.notes.slice(0, 1000) : undefined,
    publishedAt:
      typeof candidate.publishedAt === "string" ? candidate.publishedAt : undefined,
  };
}

export async function checkForAndroidUpdate(
  currentBuild: string,
  manifestUrl = ANDROID_UPDATE_MANIFEST_URL,
): Promise<AndroidUpdateManifest | null> {
  const installedBuild = Number.parseInt(currentBuild, 10);
  if (!Number.isSafeInteger(installedBuild) || installedBuild < 1) {
    throw new Error("Could not read the installed app build number.");
  }

  const manifestLocation = new URL(manifestUrl);
  const response = await fetch(manifestLocation.toString(), { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Staging update check failed (${response.status}).`);
  }
  if (response.url && new URL(response.url).origin !== manifestLocation.origin) {
    throw new Error("The staging update feed redirected to an untrusted host.");
  }

  const update = parseAndroidUpdateManifest(await response.json(), manifestLocation.toString());
  return update.versionCode > installedBuild ? update : null;
}

export async function verifyApkSha256(data: string, expectedSha256: string): Promise<boolean> {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return actual === expectedSha256.toLowerCase();
}
