#!/usr/bin/env node
/**
 * Replace Capacitor's default launcher icons with the Flopram logo.
 * Runs in CI after `cap add android` (android/ is gitignored and
 * regenerated every build, so checked-in icons would never survive).
 * Never fails the build: worst case the default icon ships (warn only).
 */
const fs = require("fs");
const path = require("path");

async function main() {
  let sharp;
  try {
    sharp = require("sharp");
  } catch {
    console.warn("[android-icons] sharp not installed, skipping icon replacement");
    return;
  }
  const root = path.join(__dirname, "..");
  const src = path.join(root, "public", "logo.png");
  if (!fs.existsSync(src)) {
    console.warn("[android-icons] public/logo.png missing, skipping");
    return;
  }
  const resDir = path.join(root, "android", "app", "src", "main", "res");
  if (!fs.existsSync(resDir)) {
    console.warn("[android-icons] android res/ missing (cap add not run?), skipping");
    return;
  }

  const densities = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
  };
  const written = [];
  for (const [dir, size] of Object.entries(densities)) {
    const target = path.join(resDir, dir);
    if (!fs.existsSync(target)) continue;
    const buf = await sharp(src)
      .resize(size, size, { fit: "cover" })
      .png()
      .toBuffer();
    for (const name of ["ic_launcher.png", "ic_launcher_round.png"]) {
      fs.writeFileSync(path.join(target, name), buf);
      written.push(`${dir}/${name}`);
    }
  }

  // Status-bar small icon (ic_stat_icon): Android requires a flat
  // WHITE-on-transparent silhouette — a colored logo renders as a blank or
  // grey square in the shade. Greyscale + white tint keeps the alpha mask.
  for (const [dir, size] of Object.entries(densities)) {
    const target = path.join(resDir, dir);
    if (!fs.existsSync(target)) continue;
    const buf = await sharp(src)
      .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .greyscale()
      .tint({ r: 255, g: 255, b: 255 })
      .png()
      .toBuffer();
    fs.writeFileSync(path.join(target, "ic_stat_icon.png"), buf);
    written.push(`${dir}/ic_stat_icon.png`);
  }

  // Adaptive-icon foreground (Android 8+): logo on transparent, background
  // color resource. Overwrites only if the file already exists.
  for (const dir of Object.keys(densities)) {
    const fg = path.join(resDir, dir, "ic_launcher_foreground.png");
    if (!fs.existsSync(fg)) continue;
    const size = densities[dir];
    const buf = await sharp(src)
      .resize(Math.floor(size * 0.72), Math.floor(size * 0.72), { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .extend({
        top: Math.floor(size * 0.14),
        bottom: Math.floor(size * 0.14),
        left: Math.floor(size * 0.14),
        right: Math.floor(size * 0.14),
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
    fs.writeFileSync(fg, buf);
    written.push(`${dir}/ic_launcher_foreground.png`);
  }

  const valuesDir = path.join(resDir, "values");
  const bgFile = path.join(valuesDir, "ic_launcher_background.xml");
  if (fs.existsSync(valuesDir) && fs.existsSync(bgFile)) {
    fs.writeFileSync(
      bgFile,
      '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#050508</color>\n</resources>\n'
    );
    written.push("values/ic_launcher_background.xml");
  }

  if (written.length === 0) {
    console.warn("[android-icons] no icon targets found, defaults kept");
  } else {
    console.log(`[android-icons] replaced ${written.length} icons:\n  ${written.join("\n  ")}`);
  }
}

main().catch((e) => {
  console.warn("[android-icons] failed (defaults kept):", e && e.message);
});
