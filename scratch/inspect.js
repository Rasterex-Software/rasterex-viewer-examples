import fs from 'fs';

const filePath = 'C:\\Users\\techn\\.gemini\\antigravity-cli\\brain\\e2680340-e9db-4712-9e0b-3669322485c0\\.system_generated\\steps\\1051\\content.md';
const content = fs.readFileSync(filePath, 'utf8');

// Find all matches for "select" case insensitive
const regex = /.{0,150}select.{0,150}/gi;
let match;
console.log("--- Matches for 'select' ---");
while ((match = regex.exec(content)) !== null) {
  console.log(match[0].replace(/<[^>]*>/g, ' '));
  console.log("-------------------");
}
