const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'server/src/routes/channels.ts');
let content = fs.readFileSync(filePath, 'utf8');
let original = content;

// Fix channel_userId -> channelId_userId in Prisma queries
content = content.replace(/channel_userId/g, 'channelId_userId');

// Fix messageId -> message (ChannelMessage has 'message' field, not 'messageId')
content = content.replace(/messageId/g, 'message');

// Fix channelId -> channel (in some contexts)
// Be careful - only replace in Prisma where clauses, not in variable names
// content = content.replace(/channelId/g, 'channel'); // Skip this, too broad

fs.writeFileSync('C:/Users/REALTECH/Favorites/FLOPRAM-main/FLOPRAM-main/server/src/routes/channels.ts', content, 'utf8');
console.log('Fixed channels.ts');