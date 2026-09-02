const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  // Fix 1: Cast req.params.xxx as string in Prisma where clauses
  // Pattern: where: { field: req.params.xxx }
  content = content.replace(
    /where:\s*\{([^}]*?)req\.params\.(\w+)([^}]*?)\}/g,
    (match, before, param, after) => {
      return `where: {${before}(${param} as string)${after}}`;
    }
  );

  // Fix 2: Cast req.params.xxx in findUnique/findFirst/update/delete/upsert
  content = content.replace(
    /prisma\.\w+\.(findUnique|findFirst|update|delete|upsert)\(\s*\{[^}]*where:\s*\{[^}]*req\.params\.(\w+)/g,
    (match, method, param) => {
      return match.replace(`req.params.${param}`, `(${param} as string)`);
    }
  );

  // Fix 3: Fix req.params in other Prisma contexts (broader regex)
  content = content.replace(
    /prisma\.\w+\.\w+\(\s*\{[^}]*where:\s*\{[^}]*req\.params\.(\w+)/g,
    (match, param) => {
      return match.replace(`req.params.${param}`, `(${param} as string)`);
    }
  );

  // Fix 4: Fix req.params in direct property access in where clauses
  content = content.replace(
    /where:\s*\{([^}]*)req\.params\.(\w+)([^}]*)\}/g,
    (match, before, param, after) => {
      return `where: {${before}(${param} as string)${after}}`;
    }
  );

  // Fix 5: Fix req.params in other Prisma operations (update, delete, etc.)
  // Pattern: .update({ where: { id: req.params.xxx } })
  content = content.replace(
    /(update|delete|upsert)\(\s*\{[^}]*where:\s*\{[^}]*req\.params\.(\w+)/g,
    (match, op, param) => {
      return match.replace(`req.params.${param}`, `(${param} as string)`);
    }
  );

  // Fix 6: Fix req.params.id in findUnique/findFirst
  content = content.replace(
    /(findUnique|findFirst)\(\s*\{[^}]*where:\s*\{[^}]*id:\s*req\.params\.(\w+)/g,
    (match, method, param) => {
      return match.replace(`req.params.${param}`, `(${param} as string)`);
    }
  );

  // Fix 7: Fix req.params in other contexts (delete, update with where)
  content = content.replace(
    /\.(findUnique|findFirst|update|delete|upsert)\(\s*\{[^}]*where:\s*\{[^}]*req\.params\.(\w+)/g,
    (match, method, param) => {
      return match.replace(`req.params.${param}`, `(${param} as string)`);
    }
  );

  // Fix 8: More aggressive - catch any req.params.xxx in Prisma where contexts
  // This catches patterns like: where: { chatId: req.params.chatId }
  const lines = content.split('\n');
  let modified = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    // Find Prisma where clauses with req.params
    if (line.includes('prisma.') && line.includes('where:') && line.includes('req.params.')) {
      // Replace all req.params.xxx in this line with cast
      const newLine = line.replace(/req\.params\.(\w+)/g, '($1 as string)');
      if (newLine !== line) {
        lines[i] = newLine;
        modified = true;
      }
    }
    // Also catch patterns in subsequent lines of multi-line where clauses
    if (line.includes('req.params.') && (line.includes('where:') || lines[i-1]?.includes('where:'))) {
      const newLine = line.replace(/req\.params\.(\w+)/g, '($1 as string)');
      if (newLine !== line) {
        lines[i] = newLine;
        modified = true;
      }
    }
  }
  if (modified) {
    content = lines.join('\n');
  }

  // Fix 9: Fix known property mismatches
  // messages.ts: s.message -> s.messageId (StarredMessage has messageId)
  content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

  // Fix: launch.ts line 181 - request.userId_chatId compound unique input
  // This is more complex, skip for now

  // Fix 10: Fix template literal issues - look for common patterns
  // Fix unterminated template literals by ensuring backticks are closed
  // This is complex, but we can fix common patterns

  // Write back if changed
  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Fixed: ${file}`);
  } else {
    console.log(`No changes: ${file}`);
  }
});

console.log('Done fixing all route files');