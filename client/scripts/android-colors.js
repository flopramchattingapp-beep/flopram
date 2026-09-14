// Generates android/app/src/main/res/values/colors.xml for the Capacitor
// template, whose styles.xml references @color/colorPrimary(+Dark/Accent)
// that no library defines (aapt2 link fails without them).
// Run after `cap add android` / `cap sync android`, before any build.
// Uses Flopram brand colors so even native surfaces match the identity.
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "android", "app", "src", "main", "res", "values");
const file = path.join(dir, "colors.xml");
const xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#2f7bff</color>
    <color name="colorPrimaryDark">#1a4fb4</color>
    <color name="colorAccent">#22d3ee</color>
</resources>
`;

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, xml);
console.log("[android-colors] wrote", file);
