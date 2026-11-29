// Pure checks for src/lib/club-slug.ts (club name -> web address).
//   node scripts/test-club-slug.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync(path.join(root, 'src/lib/club-slug.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = path.join(os.tmpdir(), `club-slug-${process.pid}.mjs`);
fs.writeFileSync(tmp, js);
const { slugify, cleanSlugInput, slugProblem, slugAlternatives, clubHost } = await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);

let failed = 0;
const eq = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
};

// Names real owners type
eq('plain name', slugify('Ironmonger BJJ'), 'ironmonger-bjj');
eq('trailing space (used to fail validation)', slugify("Sam's Karate & Fitness "), 'sams-karate-and-fitness');
eq('apostrophes do not split words', slugify('Lee’s Dojo'), 'lees-dojo');
eq('accents', slugify('Dōjō São Paulo'), 'dojo-sao-paulo');
eq('punctuation and brackets', slugify('  Elite MMA (Leeds) Ltd.  '), 'elite-mma-leeds-ltd');
eq('only symbols gives nothing', slugify('!!! ***'), '');
eq('long names are cut without a trailing hyphen', slugify('a'.repeat(49) + ' bcd').endsWith('-'), false);
eq('long names stay within 50', slugify('The Very Long Name Of A Martial Arts Academy In Greater Manchester').length <= 50, true);

// Every generated address must pass its own validation
for (const name of ["Sam's Karate & Fitness ", 'Ironmonger BJJ', 'Dōjō São Paulo', 'A1 Boxing', 'x'.repeat(80)]) {
    eq(`generated address is valid: ${name.slice(0, 24)}`, slugProblem(slugify(name)), null);
}

// Typing in the address box
eq('typing keeps a trailing hyphen', cleanSlugInput('Sams-'), 'sams-');
eq('typing drops spaces and symbols', cleanSlugInput('Sams Karate!'), 'samskarate');
eq('typing collapses double hyphens', cleanSlugInput('sams--karate'), 'sams-karate');

// Problems
eq('too short', slugProblem('ab'), 'too_short');
eq('empty', slugProblem(''), 'too_short');
eq('trailing hyphen is invalid', slugProblem('sams-karate-'), 'invalid');
eq('leading hyphen is invalid', slugProblem('-sams'), 'invalid');
eq('reserved', slugProblem('admin'), 'reserved');
eq('fine', slugProblem('sams-karate'), null);

// Alternatives when taken
const alts = slugAlternatives('sams-karate', 'Leeds');
eq('town comes first', alts[0], 'sams-karate-leeds');
eq('alternatives are all valid', alts.every(a => slugProblem(a) === null), true);
eq('alternatives never repeat the taken one', alts.includes('sams-karate'), false);
eq('no town still gives options', slugAlternatives('sams-karate').length >= 3, true);
eq('town already in the name is not repeated', slugAlternatives('leeds-karate', 'Leeds')[0], 'leeds-karate-club');
eq('host', clubHost('sams-karate'), 'sams-karate.clubforgehq.com');

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
