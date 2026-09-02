const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  // Fix 1: Add Response import if missing
  if (!content.includes('import { Response } from "express"')) {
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

  // Fix 3: Cast req.params.xxx as string in Prisma where clauses - use manual iteration to avoid regex state issues
  // Find all req.params.xxx in Prisma where clauses and cast them
  
  // First, protect already-cast expressions
  content = content.replace(/\(req\.params\.(\w+) as string\)/g, '<<PROTECTED_REQ_PARAMS_$1_AS_STRING>>');
  
  // Then cast unprotected req.params.xxx - use a while loop with exec to avoid global regex state issues
  const paramRegex = /req\.params\.(\w+)(?!\s+as\s+string)/g;
  let match;
  const replacements = [];
  while ((match = paramRegex.exec(content)) !== null) {
    const fullMatch = match[0];
    const paramName = match[1];
    const index = match.index;
    replacements.push({ index, length: fullMatch.length, replacement: `(req.params.${paramName} as string)` });
  }
  
  // Apply replacements in reverse order to maintain correct indices
  replacements.sort((a, b) => b.index - a.index);
  for (const r of replacements) {
    content = content.slice(0, r.index) + r.replacement + content.slice(r.index + r.length);
  }
  
  // Restore protected expressions
  content = content.replace(/<<PROTECTED_REQ_PARAMS_(\w+)_AS_STRING>>/g, '(req.params.$1 as string)');

  // Fix known property mismatches
  content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

  // Fix double-cast
  content = content.replace(/\(req\.params\.(\w+) as string\) as string/g, '(req.params.$1 as string)');

  // Fix 4: Fix Response type on route handlers
  content = content.replace(
    /async \(req: AuthRequest, res\) =>/g,
    'async (req: AuthRequest, res: Response) =>'
  );
  content = content.replace(
    /async \(_req: AuthRequest, res\) =>/g,
    'async (_req: AuthRequest, res: Response) =>'
  );
  content = content.replace(
    /async \(req, res\) =>/g,
    'async (req, res: Response) =>'
  );

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log('Fixed: ' + file);
  } else {
    console.log('No changes: ' + file);
  }
});

console.log('Done fixing all route files');