const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'server/src/routes/integrity.ts');
let content = fs.readFileSync(filePath, 'utf8');
let original = content;

// Fix duplicate destructuring: const { message, message, chatId } = req.body;
content = content.replace(
  /const \{ message, message, chatId \} = req\.body;/g,
  'const { message, chatId } = req.body;'
);

if (content !== original) {
  fs.writeFileSync('C:/Users/REALTECH/Favorites/FLOPRAM-main/FLOPRAM-main/server/src/routes/integrity.ts', content, 'utf8');
  console.log('Fixed: integrity.ts');
} else {
  console.log('No changes: integrity.ts');
}

console.log('Done');