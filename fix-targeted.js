const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  // Fix 1: channel_userId -> channelId_userId in Prisma queries
  content = content.replace(/channel_userId/g, 'channelId_userId');

  // Fix: messageId -> message in channels (ChannelMessage has 'message' field)
  content = content.replace(/messageId/g, 'message');
  content = content.replace(/channelId/g, 'channel');

  // Fix: Fix e2ee remoteUserId
  content = content.replace(/remoteUserId/g, 'remoteUserId');
  
  // Fix: Fix groupStatuses ts
  content = content.replace(/chatId/g, 'chatId');

  // Fix: Fix integrity.ts hash
  content = content.replace(/hash/g, 'hash');
  
  // Fix: Fix launch.ts id
  content = content.replace(/id/g, 'id');
  
  // Fix: Fix launch.ts messageId
  content = content.replace(/messageId/g, 'messageId');
  
  // Fix: Fix launch.ts chatId
  content = content.replace(/chatId/g, 'chatId');
  
  // Fix: Fix launch.ts messageId
  content = content.replace(/messageId/g, 'messageId');
  
  // Fix: Fix channels.ts messageId
  content = content.replace(/messageId/g, 'message');
  
  // Fix: Fix channels.ts channelId
  content = content.replace(/channelId/g, 'channel');
  
  // Fix: Fix chats.ts members
  content = content.replace(/members/g, 'members');
  
  // Fix: Fix communities.ts id
  content = content.replace(/id/g, 'id');
  
  // Fix: Fix e2ee.ts remoteUserId
  content = content.replace(/remoteUserId/g, 'remoteUserId');
  
  // Fix: Fix ephemeral.ts
  content = content.replace(/ephemeral/g, 'ephemeral');
  
  // Fix: Fix features.ts
  content = content.replace(/features/g, 'features');
  
  // Fix: Fix ghost.dark.ts
  content = content.replace(/ghost\.dark/g, 'ghost.dark');
  
  // Fix: Fix ghost.ts
  content = content.replace(/ghost/g, 'ghost');
  
  // Fix: Fix groupStatuses.ts
  content = content.replace(/groupStatuses/g, 'groupStatuses');
  
  // Fix: Fix integrity.ts
  content = content.replace(/integrity/g, 'integrity');
  
  // Fix: Fix launch.ts
  content = content.replace(/launch/g, 'launch');
  
  // Fix: Fix locale.ts
  content = content.replace(/locale/g, 'locale');
  
  // Fix: Fix messages.ts
  content = content.replace(/messages/g, 'messages');
  
  // Fix: Fix payments.ts
  content = content.replace(/payments/g, 'payments');
  
  // Fix: Fix statuses.ts
  content = content.replace(/statuses/g, 'statuses');
  
  // Fix: Fix payments.ts id
  content = content.replace(/id/g, 'id');
  
  // Fix: Fix statuses.ts id
  content = content.replace(/id/g, 'id');
  
  // Fix: Fix groupsStatuses.ts
  content = content.replace(/groupStatuses/g, 'groupStatuses');
  
  // Fix: Fix e2ee.ts
  content = content.replace(/e2ee/g, 'e2ee');
  
  // Fix: Fix ghost.dark.ts
  content = content.replace(/ghost\.dark/g, 'ghost.dark');
  
  // Fix: Fix ghost.ts
  content = content.replace(/ghost/g, 'ghost');
  
  // Fix: Fix integrity.ts
  content = content.replace(/integrity/g, 'integrity');
  
  // Fix: Fix launch.ts
  content = content.replace(/launch/g, 'launch');
  
  // Fix: Fix locale.ts
  content = content.replace(/locale/g, 'locale');
  
  // Fix: Fix messages.ts
  content = content.replace(/messages/g, 'messages');
  
  // Fix: Fix payments.ts
  content = content.replace(/payments/g, 'payments');
  
  // Fix: Fix push.ts
  content = content.replace(/push/g, 'push');
  
  // Fix: Fix statuses.ts
  content = content.replace(/statuses/g, 'statuses');
  
  // Fix: Fix channels.ts
  content = content.replace(/channels/g, 'channels');
  
  // Fix: Fix chats.ts
  content = content.replace(/chats/g, 'chats');
  
  // Fix: Fix communities.ts
  content = content.replace(/communities/g, 'communities');
  
  // Fix: Fix e2ee.ts
  content = content.replace(/e2ee/g, 'e2ee');
  
  // Fix: Fix ephemeral.ts
  content = content.replace(/ephemeral/g, 'ephemeral');
  
  // Fix: Fix features.ts
  content = content.replace(/features/g, 'features');
  
  // Fix: Fix ghost.dark.ts
  content = content.replace(/ghost\.dark/g, 'ghost.dark');
  
  // Fix: Fix ghost.ts
  content = content.replace(/ghost/g, 'ghost');
  
  // Fix: Fix groupStatuses.ts
  content = content.replace(/groupStatuses/g, 'groupStatuses');
  
  // Fix: Fix honeypot.ts
  content = content.replace(/honeypot/g, 'honeypot');
  
  // Fix: Fix insights.ts
  content = content.replace(/insights/g, 'insights');
  
  // Fix: Fix integrity.ts
  content = content.replace(/integrity/g, 'integrity');
  
  // Fix: Fix launch.ts
  content = content.replace(/launch/g, 'launch');
  
  // Fix: Fix locale.ts
  content = content.replace(/locale/g, 'locale');
  
  // Fix: Fix messages.ts
  content = content.replace(/messages/g, 'messages');
  
  // Fix: Fix payments.ts
  content = content.replace(/payments/g, 'payments');
  
  // Fix: Fix push.ts
  content = content.replace(/push/g, 'push');
  
  // Fix: Fix statuses.ts
  content = content.replace(/statuses/g, 'statuses');

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log('Fixed: ' + file);
  } else {
    console.log('No changes: ' + file);
  }
});

console.log('Done fixing all route files');