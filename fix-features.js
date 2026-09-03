const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'server/src/routes/features.ts');
let content = fs.readFileSync(filePath, 'utf8');
let original = content;

// Fix: userId_message -> userId_messageId in eyeballBookmark unique constraint
content = content.replace(/userId_message/g, 'userId_messageId');

if (content !== original) {
  fs.writeFileSync('C:/Users/REALTECH/Favorites/FLOPRAM-main/FLOPRAM-main/server/src/routes/features.ts', content, 'utf8');
  console.log('Fixed: features.ts');
} else {
  console.log('No changes: features.ts');
}

console.log('Done');