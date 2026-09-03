const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'server/src/routes/messages.ts');
let content = fs.readFileSync(filePath, 'utf8');
let original = content;

// Fix: s.message -> s.messageId in starred messages mapping
content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

if (content !== original) {
  fs.writeFileSync('C:/Users/REALTECH/Favorites/FLOPRAM-main/FLOPRAM-main/server/src/routes/messages.ts', content, 'utf8');
  console.log('Fixed: messages.ts');
} else {
  console.log('No changes: messages.ts');
}

console.log('Done');