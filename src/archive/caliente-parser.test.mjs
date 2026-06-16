import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseLigaMxOutrightFromText } from './caliente-parser.mjs';

const fixture = await readFile('fixtures/caliente-ligamx-sample.txt', 'utf8');
const outcomes = parseLigaMxOutrightFromText(fixture);

assert.equal(outcomes.length, 5);
assert.deepEqual(outcomes[0], {
  selection: 'Cruz Azul',
  fractionalOdds: '4/1',
  decimalOdds: 5,
  americanOdds: 400,
});
assert.equal(outcomes[2].selection, 'América');

console.log('Caliente parser test passed.');
