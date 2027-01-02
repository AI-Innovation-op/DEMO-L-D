// Validates translations.json: parses, detects duplicate keys in "phrases", and verifies es/en for every key.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'src', 'domain', 'i18n', 'translations.json');
const src = fs.readFileSync(file, 'utf8');
const data = JSON.parse(src);

const lines = src.split(/\r?\n/);
let section = '';
const seen = new Map();
let dups = 0;
lines.forEach((line, i) => {
  const sec = line.match(/^  "(\w+)": [{\[]/);
  if (sec) section = sec[1];
  const m = line.match(/^    ("(?:[^"\\]|\\.)*")\s*:/);
  if (m && section === 'phrases') {
    const k = JSON.parse(m[1]);
    if (seen.has(k)) {
      dups++;
      console.log(`DUP line ${i + 1} (first at ${seen.get(k)}): ${k}`);
    }
    seen.set(k, i + 1);
  }
});

let missing = 0;
for (const [k, v] of Object.entries(data.keys)) {
  if (!v.es || !v.en) {
    missing++;
    console.log('MISSING LOCALE', k);
  }
}
console.log(`keys=${Object.keys(data.keys).length} phrases=${Object.keys(data.phrases).length} patterns=${data.patterns.length} dups=${dups} missing=${missing}`);
process.exit(dups || missing ? 1 : 0);
