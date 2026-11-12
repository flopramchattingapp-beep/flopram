import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(path.join(clientDir, "package.json"), "utf8")).version;
const [channel = "staging"] = process.argv.slice(2);
if (channel !== "staging") {
  throw new Error(`Unsupported mobile update channel: ${channel}`);
}

const versionParts = version.split(".").map(Number);
if (versionParts.length !== 3 || versionParts.some((part) => !Number.isSafeInteger(part) || part < 0)) {
  throw new Error(`Invalid app version: ${version}`);
}

const apkName = `Flopram-${version}-android.apk`;
const apkPath = path.join(clientDir, "public", "downloads", apkName);
if (!existsSync(apkPath)) throw new Error(`Release APK not found: ${apkPath}`);

const baseUrl = new URL(process.env.FLOPRAM_DOWNLOAD_BASE_URL || "https://flopram.vercel.app");
if (baseUrl.protocol !== "https:" || !baseUrl.hostname.endsWith(".vercel.app")) {
  throw new Error("Mobile update downloads must use the trusted HTTPS Vercel host.");
}

const versionCode = versionParts[0] * 10000 + versionParts[1] * 100 + versionParts[2];
const manifest = {
  channel,
  version,
  versionCode,
  apkUrl: new URL(`/downloads/${apkName}`, baseUrl).toString(),
  sha256: createHash("sha256").update(readFileSync(apkPath)).digest("hex"),
  notes: "Staging mobile release. Android will ask you to confirm installation.",
  publishedAt: new Date().toISOString(),
};

const manifestPath = path.join(clientDir, "public", "mobile-updates", `${channel}.json`);
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Published ${channel} update feed: ${manifestPath}`);
