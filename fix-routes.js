const fs = require('fs');
const path = require('path');

const routesDir = path.join(__dirname, 'server/src/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts'));

files.forEach(file => {
  const filePath = path.join(routesDir, file);
  let content = fs.readFileSync(filePath, 'utf8');

  // Check if Response is already imported from express
  const hasResponseImport = content.includes('import { Response } from "express"') ||
                           content.includes('import { Router, Request, Response } from "express"') ||
                           content.includes('import { Response,') ||
                           /import\s+.*\bResponse\b.*from\s+["']express["']/.test(content);

  // Add Response import if missing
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

  // Fix async (req: AuthRequest, res) => to async (req: AuthRequest, res: Response) =>
  content = content.replace(/async \(req: AuthRequest, res\) =>/g, 'async (req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(_req: AuthRequest, res\) =>/g, 'async (_req: AuthRequest, res: Response) =>');
  content = content.replace(/async \(req, res\) =>/g, 'async (req, res: Response) =>');

  fs.writeFileSync(filePath, content, 'utf8');
  console.log('Fixed: ' + file);
});

console.log('Done fixing all route files');