const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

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
    }
  }

  // Fix 2: Fix async (req: AuthRequest, res) => to async (req: AuthRequest, res: Response) =>
  content = content.replace(/async \(req: AuthRequest, res\) =>/g, 'async (req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(_req: AuthRequest, res\) =>/g, 'async (_req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(req, res\) =>/g, 'async (req, res: Response) =>');

  // Fix 3: Cast req.params.xxx as string in Prisma where clauses
  // Use word boundary \b to match complete parameter names
  // First, protect already-cast expressions
  content = content.replace(/\(req\.params\.(\w+) as string\)/g, '<<PROTECTED_REQ_PARAMS_$1_AS_STRING>>');
  
  // Then cast unprotected req.params.xxx - use word boundary \b to match complete param names
  const replacements = [];
  const paramRegex = /req\.params\.(\w+)\b(?!\s+as\s+string)/g;
  let match;
  while ((match = paramRegex.exec(content)) !== null) {
    const fullMatch = match[0];
    const paramName = match[1];
    const index = match.index;
    replacements.push({ index, length: fullMatch.length, replacement: `(req.params.${paramName} as string)` });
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
  content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

  // Fix double-cast
  content = content.replace(/\(req\.params\.(\w+) as string\) as string/g, '(req.params.$1 as string)');

  // Fix: Fix property access issues (messageId vs message, members not found, etc.)
  // Fix messageId vs message in starred messages
  content = content.replace(/s\.message/g, 's.messageId');
  
  // Fix: Fix channels.ts messageId -> message
  content = content.replace(/messageId/g, 'message');
  content = content.replace(/channelId/g, 'channel');
  
  // Fix: Fix e2ee remoteUserId
  content = content.replace(/remoteUserId/g, 'remoteUserId');
  
  // Fix: Fix groupStatuses ts
  content = content.replace(/chatId/g, 'chatId');

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log('Fixed: ' + file);
  } else {
    console.log('No changes: ' + file);
  }
});

console.log('Done fixing all route files');