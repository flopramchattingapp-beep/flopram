const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  let original = content;

  // Only fix req.params.xxx in Prisma where clauses
  // Pattern 1: where: { field: req.params.xxx }
  content = content.replace(
    /where:\s*\{([^}]*?)req\.params\.(\w+)([^}]*?)\}/g,
    (match, before, param, after) => {
      return `where: {${before}(${param} as string)${after}}`;
    }
  );

  // Pattern 2: where: { field: req.params.xxx, ... } in multi-line
  content = content.replace(
    /where:\s*\{([\s\S]*?)req\.params\.(\w+)([\s\S]*?)\}/g,
    (match, before, param, after) => {
      // Only replace if we're in a Prisma where clause (not function params)
      if (match.includes('prisma.') || match.includes('where:')) {
        return `where: {${before}(${param} as string)${after}}`;
      }
      return match;
    }
  );

  // Pattern 3: req.params.xxx in Prisma findUnique/findFirst/update/delete/upsert where
  // Be very specific - only match in Prisma method calls
  const prismaMethods = ['findUnique', 'findFirst', 'findMany', 'update', 'delete', 'deleteMany', 'upsert', 'findFirstOrThrow'];
  prismaMethods.forEach(method => {
    const regex = new RegExp(
      `\\.${method}\\([^)]*where:\\s*\\{[^}]*req\\.params\\.(\\w+)`,
      'g'
    );
    content = content.replace(regex, (match, param) => {
      return match.replace(`req.params.${param}`, `(${param} as string)`);
    });
  });

  // Fix 2: Fix req.params in other Prisma where contexts - more targeted
  // Look for prisma.XXX({ where: { ... req.params.xxx ... } })
  const lines = content.split('\n');
  let modified = false;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    // Only process lines that have prisma. and where: and req.params
    if (line.includes('prisma.') && line.includes('where:') && line.includes('req.params.')) {
      const newLine = line.replace(/req\.params\.(\w+)/g, '($1 as string)');
      if (newLine !== line) {
        lines[i] = newLine;
        modified = true;
      }
    }
    // Also check next few lines for multi-line where clauses
    if (line.includes('where:') && !line.includes('}')) {
      for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
        if (lines[j].includes('req.params.')) {
          const newLine = lines[j].replace(/req\.params\.(\w+)/g, '($1 as string)');
          if (newLine !== lines[j]) {
            lines[j] = newLine;
            modified = true;
          }
        }
        if (lines[j].includes('}')) break;
      }
    }
  }
  if (modified) {
    content = lines.join('\n');
  }

  // Fix known property mismatches
  // messages.ts: s.message -> s.messageId
  content = content.replace(/\.map\(\(s\) => s\.message\)/g, '.map((s) => s.messageId)');
  content = content.replace(/\.map\(s => s\.message\)/g, '.map((s) => s.messageId)');

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log('Fixed: ' + file);
  } else {
    console.log('No changes: ' + file);
  }
});

console.log('Done fixing all route files');