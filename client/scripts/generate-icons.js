#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

async function main() {
  const publicDir = path.join(__dirname, '..', 'public');
  const input = path.join(publicDir, 'logo.png');

  if (!fs.existsSync(input)) {
    console.error('Error: input file not found:', input);
    process.exit(2);
  }

  const sizes = [48, 72, 96, 128, 144, 152, 180, 192, 256, 384, 512];

  try {
    await Promise.all(
      sizes.map(size => {
        const out = path.join(publicDir, `logo-${size}.png`);
        return sharp(input)
          .resize(size, size, { fit: 'cover' })
          .png({ quality: 90 })
          .toFile(out)
          .then(() => console.log('Written', out));
      })
    );

    // Also write a copy for apple-touch-icon
    const appleOut = path.join(publicDir, 'apple-touch-icon.png');
    await sharp(input).resize(180, 180).png({ quality: 90 }).toFile(appleOut);
    console.log('Written', appleOut);

    console.log('\nDone. Add these files to your build or manifest as needed.');
  } catch (err) {
    console.error('Error generating icons:', err);
    process.exit(1);
  }
}

main();
