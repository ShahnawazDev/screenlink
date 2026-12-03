// verify-isolation.js
// Verifies apps/couch-arena and apps/stage-pulse have zero cross-imports

const fs = require('fs');
const path = require('path');

const APPS_DIR = path.join(__dirname, '../../apps');
const COUCH_ARENA_DIR = path.join(APPS_DIR, 'couch-arena');
const STAGE_PULSE_DIR = path.join(APPS_DIR, 'stage-pulse');

const COUCH_ARENA_IMPORTS = new Set();
const STAGE_PULSE_IMPORTS = new Set();

function getImports(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const imports = new Set();
  
  // Match import statements
  const importRegex = /import\s+(?:[\w*,\s{}]+\s+from\s+)?['"]([^'"]+)['"]/g;
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    imports.add(match[1]);
  }
  
  return imports;
}

function scanAppDirectory(dir, importsSet) {
  const items = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const item of items) {
    if (item.isDirectory() && item.name !== 'node_modules') {
      scanAppDirectory(path.join(dir, item.name), importsSet);
    } else if (item.isFile() && /\.(tsx|ts|jsx|js)$/.test(item.name)) {
      const imports = getImports(path.join(dir, item.name));
      imports.forEach(imp => importsSet.add(imp));
    }
  }
}

// Scan imports from each app
scanAppDirectory(COUCH_ARENA_DIR, COUCH_ARENA_IMPORTS);
scanAppDirectory(STAGE_PULSE_DIR, STAGE_PULSE_IMPORTS);

// Check for cross-imports
const couchImportsFromStagePulse = Array.from(COUCH_ARENA_IMPORTS).some(imp => 
  imp.includes('@screenlink/stage-pulse') || imp.includes('stage-pulse')
);

const stageImportsFromCouchArena = Array.from(STAGE_PULSE_IMPORTS).some(imp => 
  imp.includes('@screenlink/couch-arena') || imp.includes('couch-arena')
);

if (couchImportsFromStagePulse) {
  console.error('❌ PROTOCOL VIOLATION: apps/couch-arena imports from apps/stage-pulse');
  process.exit(2);
}

if (stageImportsFromCouchArena) {
  console.error('❌ PROTOCOL VIOLATION: apps/stage-pulse imports from apps/couch-arena');
  process.exit(2);
}

console.log('✅ Architectural isolation verified: no cross-imports between apps');

// Run TypeScript typecheck
const { execSync } = require('child_process');
console.log('Running TypeScript typecheck...');
try {
  execSync('npm run typecheck', { 
    cwd: path.join(__dirname, '../..'),
    stdio: 'inherit' 
  });
  console.log('✅ TypeScript typecheck passed');
} catch (err) {
  console.error('❌ TypeScript typecheck failed');
  process.exit(2);
}

console.log('✅ All isolation checks passed');
process.exit(0);