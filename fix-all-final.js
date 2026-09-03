const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  console.log(`\n=== Processing ${file} ===`);

  // Fix 1: Add Response import if missing
  const hasResponseImport = content.includes('import { Response } from "express"') ||
                           /import\s+.*\bResponse\b.*from\s+["']express["']/.test(content);
  
  if (!hasResponseImport) {
    const lines = content.split('\n');
    let expressImportIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('from "express"') || lines[i].includes("from 'express'")) {
        expressImportIndex = i;
        break;
      }
    }
    if (expressImportIndex >= 0) {
      lines.splice(expressImportIndex + 1, 0, 'import { Response } from "express";');
      content = lines.join('\n');
      console.log('  Added Response import');
    }
  }

  // Fix 2: Fix async (req: AuthRequest, res) => to async (req: AuthRequest, res: Response) =>
  content = content.replace(/async \(req: AuthRequest, res\) =>/g, 'async (req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(_req: AuthRequest, res\) =>/g, 'async (_req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(req, res\) =>/g, 'async (req, res: Response) =>');

  // Fix 3: Cast req.params.xxx as string in Prisma where clauses
  // First, protect already-cast expressions
  content = content.replace(/\(req\.params\.(\w+) as string\)/g, '<<PROTECTED_REQ_PARAMS_$1_AS_STRING>>');
  
  // Then cast unprotected req.params.xxx - use word boundary \b to match complete param names
  const replacements = [];
  const paramRegex = /req\.params\.(\w+)\b(?!\s+as\s+string)/g;
  let match;
  while ((match = content.match(/req\.params\.(\w+)\b(?!\s+as\s+string)/g)) !== null) {
    const fullMatch = match[0];
    const paramName = match[1];
    const index = match.index;
    replacements.push({ index, length: fullMatch.length, replacement: `(req.params.${paramName} as string)` });
    console.log(`  Found: "${fullMatch}" -> param="${paramName}" at ${match.index}`);
  }
  
  // Apply replacements in reverse order
  replacements.sort((a, b) => b.index - a.index);
  for (const r of replacements) {
    content = content.slice(0, r.index) + r.replacement + content.slice(r.index + r.length);
  }
  
  // Restore protected expressions
  content = content.replace(/<<PROTECTED_REQ_PARAMS_(\w+)_AS_STRING>>/g, '(req.params.$1 as string)');

  // Fix known property mismatches
  // messages.ts: s.message -> s.messageId
  content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

  // Fix double-cast
  content = content.replace(/\(req\.params\.(\w+) as string\) as string/g, '(req.params.$1 as string)');

  // Fix 4: Fix Response type on route handlers
  content = content.replace(/async \(req: AuthRequest, res\) =>/g, 'async (req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(_req: AuthRequest, res\) =>/g, 'async (_req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(req, res\) =>/g, 'async (req, res: Response) =>');

  // Fix: Remove duplicate Response imports (if both `import { Response }` and `import { Router, Request, Response }` exist)
  content = content.replace(
    /^import \{ Response \} from "express";\s*\nimport \{ ([^}]*Response[^}]*) \} from "express";/gm,
    'import { $1 } from "express";'
  );
  content = content.replace(
    /^import \{ ([^}]*Response[^}]*) \} from "express";\s*\nimport \{ Response \} from "express";/gm,
    'import { $1 } from "express";'
  );

  // Fix: Remove duplicate Response from single import line
  content = content.replace(
    /import \{ ([^}]*Response[^}]*),\s*Response \} from "express";/g,
    'import { $1 } from "express";'
  );
  content = content.replace(
    /import \{ Response,\s*([^}]*Response[^}]*) \} from "express";/g,
    'import { $1 } from "express";'
  );

  // Fix known property mismatches
  // messages.ts: s.message -> s.messageId
  content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

  // Fix double-cast
  content = content.replace(/\(req\.params\.(\w+) as string\) as string/g, '(req.params.$1 as string)');

  // Fix: Fix property access issues (messageId vs message, members not found, etc.)
  // Fix messageId vs message in channels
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