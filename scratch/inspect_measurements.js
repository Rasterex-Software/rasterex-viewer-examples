import fs from 'fs';

const content = fs.readFileSync('N:\\Aridian Technology\\Viewsoft\\NPM\\canvas-npm\\src\\domains\\MeasurementsApi.ts', 'utf8');
const lines = content.split('\n');

console.log("--- Lines containing 'select' in MeasurementsApi.ts ---");
lines.forEach((line, index) => {
  if (line.toLowerCase().includes('select')) {
    console.log(`${index + 1}: ${line.trim()}`);
  }
});
