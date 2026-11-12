import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(path.join(clientDir, "package.json"), "utf8")).version;
const parts = version.split(".").map(Number);
if (parts.length !== 3 || parts.some((part) => !Number.isSafeInteger(part) || part < 0)) {
  throw new Error(`Invalid app version: ${version}`);
}

const gradleFile = path.join(clientDir, "android", "app", "build.gradle");
let gradle = readFileSync(gradleFile, "utf8");
if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+"[^"]+"/.test(gradle)) {
  throw new Error(`Could not find Android version fields in ${gradleFile}`);
}
gradle = gradle.replace(
  /versionCode\s+\d+/,
  `versionCode ${parts[0] * 10000 + parts[1] * 100 + parts[2]}`,
);
gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${version}"`);
writeFileSync(gradleFile, gradle);
console.log(`[android-version] stamped ${version}`);
