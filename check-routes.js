const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');

  // Check for Response import
  const hasResponseImport = content.includes('import { Response } from "express"') ||
                           /import\s+.*\bResponse\b.*from\s+["']express["']/.test(content);

  // Check for req.params without cast
  const paramRegex = /req\.params\.(\w+)(?!\s+as\s+string)/g;
  const hasUncastParams = paramRegex.test(content);

  // Check for s.message mapping
  const messageMap = content.match(/\.map\(\(s\) => s\.message\)/);
  const messageMap2 = content.match(/\.map\(s => s\.message\)/);

  // Check for messageId in channels
  const messageIdInChannels = content.match(/messageId/g);

  // Check for duplicate Response imports
  const duplicateImport = content.match(/import \{ Response \} from "express";[\s\S]*import \{ [^}]*Response[^}]* \} from "express";/);

  if (!hasResponseImport || content.match(/req\.params\.\w+(?!\s+as\s+string)/) || content.match(/\.map\(\(s\) => s\.message\)/) || content.match(/messageId/g)) {
    console.log(`=== ${file} ===`);
    if (!hasResponseImport) console.log('  Missing Response import');
    if (content.match(/req\.params\.\w+(?!\s+as\s+string)/)) console.log('  Has req.params without cast');
    if (content.match(/\.map\(\(s\) => s\.message\)/) || content.match(/\.map\(s => s\.message\)/)) console.log('  Has s.message mapping');
    if (content.match(/messageId/g)) console.log('  Has messageId');
  }
});