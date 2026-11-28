// Creates brands/worcester from the manufacturer's service booklet:
//   Worcester Greenstar CDi Classic (combination, system and regular), "Engineer's Service Booklet",
//   6 720 830 033 (2014/08) UK/IE, chapter 4 "Rectifying faults": table 6 (category and page of every fault code) and the
//   headline of each fault code table (tables 9 to 24).
// The booklet explains every fault with a step by step fault-finding table (questions and actions). Those tables are not
// copied here: a short step by step text would change their meaning. The entries have the headline, the category,
// and the reference to the table; the few faults with a one-line action have it.
// Usage: node tools/import/worcester-greenstar-cdi.mjs      (writes brands/worcester; run node tools/build.mjs afterwards)
import { join } from 'node:path';

import { BRANDS_DIR, formatBrand, formatCodes, formatTexts, writeText } from '../lib.mjs';

const SCOPE = 'greenstar-cdi';
const SOURCE = "Worcester Greenstar CDi Classic: Engineer's Service Booklet, 6 720 830 033 (2014/08) UK/IE, chapter 4 Rectifying faults (tables 6 and 9 to 24)";

const brand = {
  brand: 'worcester',
  version: new Date().toISOString().slice(0, 10),
  default: 'en',
  source: SOURCE,
  license: 'not specified; the texts remain the property of the manufacturer',
  applies: { unbranded_with_boiler: true },
  scopes: { [SCOPE]: { name: 'Greenstar CDi Classic (combination, system, regular)', names: ['Greenstar'], source: SOURCE } },
  classes: { 1: { severity: 'error' }, 2: { severity: 'error' }, 3: { severity: 'warn' }, 4: { severity: 'error' }, '2-4': { severity: 'error' } }
};

const classTexts = {
  1: ['Category 1', 'The appliance is disabled until it has been switched off and then on again.'],
  2: ['Category 2', 'The appliance is disabled until the cause of the fault has been eliminated.'],
  3: ['Category 3', 'The appliance continues to operate with limited function.'],
  4: ['Category 4', 'The appliance is disabled and locked (button reset and fault indicator LED are flashing) until the cause of the fault has been eliminated and the appliance unlocked. Unlocking the appliance: press the reset button for 3 seconds and release it. After releasing it the appliance re-starts.'],
  '2-4': ['Category 2 or 4', 'Depending on the cause the appliance is disabled until the cause of the fault has been eliminated (category 2), or it is disabled and locked until the cause has been eliminated and the appliance unlocked (category 4).']
};

const UNLOCK = 'Press the reset button for 3 seconds and release it. After releasing the button the appliance re-starts.';
const refer = (table, page) => `Follow the fault-finding table step by step (Table ${table}, page ${page} of the service booklet).`;

// [code, category, headline, table, page, [steps]]
const T = [
  ['A1', '1', 'Controlled characteristic pump has run dry.', 9, 11],
  ['A5', '3', 'Tank (Heat Bank) NTC sensor defective. Appliance still available for heating demands.', 10, 12],
  ['A6', '2', 'External under floor heating thermostat defective. Appliance NOT available for demands.', 11, 12],
  ['A7', '3', 'Water NTC sensor defective. (Boiler still produces hot water but at a lesser degree of accuracy over the temperature.)', 12, 13],
  ['A8', '2', 'BUS communication to the programmer interrupted (set value not received).', 13, 14],
  ['b1', '2', 'Code plug not detected.', 14, 15],
  ['C6', '2', 'Fan speed too low.', 15, 15],
  ['CC', '2', 'Outside temperature sensor fault (open or short circuit).', 16, 16],
  ['E2', '2', 'Flow temperature NTC sensor defective.', 17, 16],
  ['E9', '4', 'Safety temperature circuit has tripped.', 18, 18],
  ['EA', '4', 'During operation: flame not detected.', 19, 21],
  ['F0', '2-4', 'Internal failure.', 20, 21],
  ['F7', '4', 'Although appliance switches off, flame still detected.', 21, 22],
  ['FA', '4', 'After appliance switches off flame is detected.', 22, 23],
  ['Fd', '4', 'Reset button pressed inadvertently.', 23, 24, [UNLOCK]],
  ['SE', '3', 'The burner has run for 2324 hours since the boiler has been checked last. The display shows SE flashing alternately with the flow temperature.', 24, 24, ['Do the annual combustion and safety check for the boiler.', 'After the service inspection store 0 in service function 5.A (Reset service reminder) to reset the service interval.']]
];

const codes = [];
const textsEn = {};
T.forEach(([code, cat, title, table, page, steps], i) => {
  const id = `w-${String(i + 1).padStart(4, '0')}`;
  codes.push([id, code, null, cat, SCOPE]);
  const lines = steps ? steps.map((s) => `• ${s}`) : [refer(table, page)];
  textsEn[id] = { title, cause: '', fix: lines.join('\n') };
});

const texts = {
  en: {
    lang: 'en',
    notice: 'No guarantee that the explanations are correct or complete: fault codes and remedies can change between product generations and software versions. Use at your own risk and follow the documentation of your product and a qualified installer.',
    classes: Object.fromEntries(Object.entries(classTexts).map(([k, v]) => [k, { title: v[0], meaning: v[1] }])),
    codes: textsEn
  }
};

const dir = join(BRANDS_DIR, 'worcester');
writeText(join(dir, 'brand.json'), formatBrand(brand));
writeText(join(dir, 'codes.json'), formatCodes(codes));
writeText(join(dir, 'texts', 'en.json'), formatTexts(texts.en, codes.map((r) => r[0])));
console.log(`worcester: ${codes.length} entries -> ${dir}`);
