// block-secrets.js
// Scans staged or written content for secrets and exits with code 2 to block leaks

const fs = require('fs');
const path = require('path');

const BLOCKLIST_PATTERNS = [
  /AWS_SECRET_ACCESS_KEY/i,
  /AKIA[0-9A-Z]{16}/,
  /ghp_[a-zA-Z0-9]{36}/,
  /gho_[a-zA-Z0-9]{36}/,
  /github_pat_[a-zA-Z0-9]{22}_[a-zA-Z0-9]{59}/,
  /sk-[a-zA-Z0-9]{48}/,
  /eyJ[a-zA-Z0-9_-]*\.eyJ[a-zA-Z0-9_-]*/,
  /-----BEGIN (RSA |DSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

const HIGH_ENTROPY_THRESHOLD = 4.5;
const MIN_LENGTH = 20;

function checkFileForSecrets(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    
    // Check patterns
    for (const pattern of BLOCKLIST_PATTERNS) {
      if (pattern.test(content)) {
        console.error(`❌ POTENTIAL SECRET FOUND in ${filePath} matching pattern: ${pattern}`);
        process.exit(2);
      }
    }
    
    // Check for high entropy strings (potential secrets)
    // Check single tokens (secrets have no whitespace); whole lines of prose give false positives
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const tokens = lines[i].match(/[A-Za-z0-9+/=_-]{20,}/g) || [];
      for (const token of tokens) {
        if (token.length < MIN_LENGTH || token.includes('/')) continue; // skip paths
        const entropy = calculateEntropy(token);
        if (entropy > HIGH_ENTROPY_THRESHOLD) {
          console.error(`⚠️ HIGH ENTROPY token in ${filePath}:${i + 1} (entropy: ${entropy.toFixed(2)})`);
        }
      }
    }
  } catch (err) {
    // File read error, skip
  }
}

function calculateEntropy(str) {
  const freq = {};
  for (const char of str) {
    freq[char] = (freq[char] || 0) + 1;
  }
  
  let entropy = 0;
  const len = str.length;
  for (const key in freq) {
    const p = freq[key] / len;
    entropy -= p * Math.log2(p);
  }
  
  return entropy;
}

function scanDirectory(dir) {
  const items = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const item of items) {
    const fullPath = path.join(dir, item.name);
    
    if (item.isDirectory()) {
      if (['node_modules', 'dist', '.git'].includes(item.name)) continue;
      scanDirectory(fullPath);
    } else if (item.isFile()) {
      if (item.name.endsWith('.env') || item.name.includes('.env')) {
        console.error(`❌ .env FILE FOUND: ${fullPath}`);
        process.exit(2);
      }
      
      if (item.name === 'package-lock.json') continue; // integrity hashes are high-entropy by design
      const ext = path.extname(item.name).toLowerCase();
      if (['.js', '.ts', '.jsx', '.tsx', '.json', '.md'].includes(ext)) {
        checkFileForSecrets(fullPath);
      }
    }
  }
}

// Scan current directory and subdirectories
const scanDir = process.argv[2] || process.cwd();
scanDirectory(scanDir);

console.log('✅ No secrets detected in scanned files');
process.exit(0);