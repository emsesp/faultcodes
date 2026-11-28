// Creates brands/nefit from the table of the manufacturer's document (transcribed from the printed table; the
// codes were checked against the text layer of the PDF, the numbers of the merged rows against the page image):
//   Nefit ProLine HRC 24/CW3, HRC 24/CW4, HRC 30/CW5, "Installatie-instructie Hoog Rendement Gaswandketel",
//   6 720 646 227 (04/2013) NL, chapter 10 "Displaycodes", Tabel 25 "Storingscodes", pages 31-34.
// Usage: node tools/import/nefit-proline.mjs      (writes brands/nefit; run node tools/build.mjs afterwards)
// The original language is Dutch. The kinds of codes: N normal code, B blocking fault, V locking fault, BV a blocking
// fault that becomes a locking one.
import { join } from 'node:path';

import { BRANDS_DIR, formatBrand, formatCodes, formatTexts, writeText } from '../lib.mjs';

const SCOPE = 'proline-hrc';
const SOURCE = 'Nefit ProLine HRC 24/CW3, HRC 24/CW4, HRC 30/CW5: Installatie-instructie Hoog Rendement Gaswandketel, 6 720 646 227 (04/2013) NL, Tabel 25 Storingscodes (pagina 31-34)';

const brand = {
  brand: 'nefit',
  version: new Date().toISOString().slice(0, 10),
  default: 'nl',
  // the Nefit pack also has the entries of the Buderus list (73 of the 95 codes are the same); an entry of this list wins
  extends: ['buderus'],
  source: SOURCE,
  license: 'not specified; the texts remain the property of the manufacturer',
  applies: { unbranded_with_boiler: true },
  scopes: { [SCOPE]: { name: 'ProLine HRC 24/CW3, HRC 24/CW4, HRC 30/CW5', names: ['Proline'], source: SOURCE } },
  classes: { N: { severity: 'info' }, B: { severity: 'error' }, V: { severity: 'error' }, BV: { severity: 'error' } }
};

const classTexts = {
  N: ['Normale bedrijfscode', 'Een displaycode zegt iets over de status van het cv-toestel. Dit is een normale bedrijfscode.'],
  B: ['Blokkerende storingscode', 'Het cv-toestel wordt tijdelijk uitgeschakeld en start zelf weer op als de oorzaak is verholpen.'],
  V: ['Vergrendelende storingscode', 'Zodra een ernstige storing is opgetreden, wordt het cv-toestel om veiligheidsredenen uitgeschakeld en vergrendeld. Dit is herkenbaar aan het knipperen van de storingscode. Om het cv-toestel te ontgrendelen moet het cv-toestel gereset worden: druk de resettoets in, totdat "rE" in de display wordt weergegeven. In veel gevallen zal het cv-toestel na het resetten weer normaal functioneren, maar in sommige gevallen is de storing hardnekkig en zal deze eerst moeten worden verholpen.'],
  BV: ['Blokkerende storingscode, daarna vergrendelend', 'De storing is eerst blokkerend en wordt vergrendelend als de oorzaak niet wordt verholpen. Zie de uitleg bij blokkerende en vergrendelende storingscodes.']
};

const W = 'Controleer de cv-waterdruk en ontlucht de cv-installatie en het cv-toestel.';
const S = 'Controleer of er voldoende stroming over de cv-installatie mogelijk is.';
const BA = ['Controleer de bekabeling en de connectors van de branderautomaat.', 'Controleer de werking van het cv-toestel door de branderautomaat te vervangen.'];
const IGN = 'Controleer de ontstekingsunit op beschadiging en slijtage. Vervang het onderdeel indien nodig.';
const PUMP_SENS = (s) => `Controleer de bekabeling en de werking van de pomp en de ${s}. Vervang het onderdeel indien nodig.`;
const DIRT = 'Controleer het cv-toestel op vervuiling. Voer zo nodig onderhoud uit.';
const FAN = ['Controleer de bekabeling en de connectors van de ventilator.', 'Controleer de werking van het cv-toestel door de ventilator te vervangen.'];
const BURNER2 = ['Controleer de connectors van de branderautomaat.', 'Controleer de werking van het cv-toestel door de branderautomaat te vervangen.'];
const FACT = ['Het cv-toestel kan niet worden herstart en moet door de fabrikant worden ontgrendeld. Neem hiervoor contact op met de fabrikant.'];

// [code, additional code, kind, description, [remedy steps]]
const T = [
  ['-A', 208, 'N', 'Het cv-toestel bevindt zich in schoorsteenvegerbedrijf of in servicebedrijf.'],
  ['-H', 200, 'N', 'Het cv-toestel bevindt zich in cv-bedrijf.'],
  ['=H', 201, 'N', 'Het cv-toestel bevindt zich in warmwater-bedrijf.'],
  ['0A', 202, 'N', 'Het cv-toestel wacht. Er is vaker dan 1x per 10 minuten een warmtevraag van een aan/uit- of een ModuLine-regeling is geweest.'],
  ['0A', 305, 'N', 'Het cv-toestel wacht na einde warmwaterbedrijf.'],
  ['0A', 353, 'N', 'Het cv-toestel wacht. Het cv-toestel is binnen 24 uur nooit langer dan 20 minuten uit geweest.'],
  ['0C', 283, 'N', 'Het cv-toestel bereidt zich voor op een branderstart. De ventilator en de pomp worden aangestuurd.'],
  ['0E', 265, 'N', 'Het cv-toestel wacht. Het cv-toestel schakelt geregeld in op laaglast om aan de warmtevraag te voldoen.'],
  ['0H', 203, 'N', 'Het cv-toestel staat stand-by.'],
  ['0L', 284, 'N', 'Het gasregelblok wordt aangestuurd.'],
  ['0U', 270, 'N', 'Het cv-toestel wordt opgestart.'],
  ['0Y', 204, 'N', 'Het cv-toestel wacht. De gemeten aanvoertemperatuur is hoger dan de berekende of ingestelde cv-watertemperatuur.', ['Controleer de ingestelde cv-watertemperatuur op het cv-toestel. Verhoog deze indien nodig.', 'Controleer, bij een ingestelde weersafhankelijke regeling, op de kamerthermostaat de ingestelde stooklijn. Verhoog deze indien nodig.', 'Controleer de bekabeling en de werking van de boilersensor. Vervang het onderdeel indien nodig.']],
  ['0Y', 276, 'B', 'De aanvoersensor heeft een temperatuur gemeten die hoger is dan 95 °C.', [W, S, PUMP_SENS('aanvoersensor')]],
  ['0Y', 285, 'B', 'De retoursensor heeft een temperatuur gemeten die hoger is dan 95 °C.', [W, S, PUMP_SENS('retoursensor')]],
  ['1A', 316, 'BV', 'De rookgassensor heeft een te hoge temperatuur gemeten.', [W, S, PUMP_SENS('rookgassensor'), DIRT]],
  ['1C', 210, 'V', 'De rookgassensor heeft een te hoge temperatuur gemeten en staat geopend.', ['Controleer de werking van de rookgassensor, Vervang deze indien nodig.', DIRT]],
  ['1P', 346, 'B', 'De temperatuur van de rookgassensor stijgt te snel.', [W, S, PUMP_SENS('rookgassensor'), DIRT]],
  ['1U', 317, 'BV', 'De contacten van de rookgassensor zijn kortgesloten.', ['Controleer de werking van de rookgassensor. Vervang deze indien nodig.']],
  ['1Y', 318, 'BV', 'De contacten van de rookgassensor zijn onderbroken.', ['Controleer de werking van de rookgassensor. Vervang deze indien nodig.']],
  ['2A', 343, 'B', 'Tijdens cv-bedrijf: de temperatuur van de rookgassensor stijgt, maar de temperatuur van de aanvoersensor niet.', [W, S, 'Controleer de werking en de bekabeling van de pomp en de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['2A', 344, 'B', 'Tijdens warmwaterbedrijf: de temperatuur van de rookgassensor stijgt, maar de temperatuur van de aanvoersensor niet.', [W, 'Controleer de werking en de bekabeling van de pomp en de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['2C', 348, 'B', 'Tijdens warmwaterbedrijf: de aanvoertemperatuur is hoger dan 85 °C.'],
  ['2E', 207, 'B', 'De cv-waterdruk is te laag, lager dan 0,2 bar.', ['Vul de cv-installatie bij tot 2 bar.', 'Test het expansievat op juiste werking.', 'Controleer de cv-installatie op lekkage.', 'Controleer de bekabeling en de werking van de druksensor. Vervang het onderdeel indien nodig.']],
  ['2F', 345, 'BV', 'De aanvoersensor meet geen temperatuurstijging na een branderstart.', [W, S, 'Controleer de bekabeling naar de pomp en de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['2L', 266, 'V', 'De druksensor heeft na vier pogingen onvoldoende cv-zijdige drukverhoging (waterstroming) kunnen meten. Deze controle wordt ca. elke 5 min. herhaald, totdat wel voldoende cv-zijdige drukverhoging wordt gemeten.', [W, S, 'Controleer de werking van de pomp en de druksensor. Vervang het onderdeel indien nodig.']],
  ['2L', 329, 'B', 'De druksensor meet onvoldoende drukverhoging (waterstroming).', [W, S, 'Controleer de bekabeling naar de pomp en de druksensor. Vervang het onderdeel indien nodig.']],
  ['2P', 341, 'B', 'De gemeten temperatuur door de aanvoersensor stijgt te snel.', [W, S, 'Controleer de werking en de bekabeling van de pomp en de betreffende sensoren. Vervang het onderdeel indien nodig.']],
  ['2P', 342, 'B', 'De gemeten temperatuur door de aanvoersensor stijgt te snel.', [W, S, 'Controleer de bekabeling naar de pomp en de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['2U', 213, 'B', 'De gemeten temperatuur door de aanvoersensor of de retoursensor stijgt te snel.', [W, S, 'Stel het vermogen af op de grootte van de cv-installatie.', 'Controleer de bekabeling naar de pomp en de betreffende sensoren. Vervang het onderdeel indien nodig.']],
  ['2U', 349, 'B', 'Het op laaglast gemeten temperatuurverschil tussen de aanvoersensor en de retoursensor is te groot.', [W, S, 'Stel het vermogen af op de grootte van de cv-installatie.', 'Controleer de bekabeling naar de pomp en de betreffende sensoren. Vervang het onderdeel indien nodig.']],
  ['3A', 264, 'B', 'Het stuursignaal of de spanning van de ventilator is tijdens bedrijf weggevallen.', ['Controleer de bekabeling en de connectors van de ventilator.', 'Controleer de werking van de ventilator. Vervang het onderdeel indien nodig.']],
  ['3C', 217, 'V', 'De ventilator draait onregelmatig tijdens het opstarten.', [...FAN, ...BURNER2]],
  ['3F', 273, 'B', 'Het cv-toestel is maximaal 2 minuten uitgeschakeld geweest, omdat het cv-toestel gedurende 24 uur continu in bedrijf is geweest. Dit is een veiligheidscontrole.'],
  ['3L', 214, 'V', 'Ventilator draait niet tijdens de opstartfase 0C.', FAN],
  ['3P', 216, 'V', 'De ventilator draait te langzaam.', FAN],
  ['3Y', 215, 'V', 'De ventilator draait te snel.', BURNER2],
  ['4C', 224, 'V', 'De maximaal- of branderthermostaat heeft een te hoge temperatuur gemeten en staat geopend.', [S, 'Controleer de branderpakkingen op lekkage van rookgassen. Vervang indien nodig de branderpakkingen.', 'Controleer de gas-luchtverhouding.', 'Controleer de werking van de maximaal- of branderthermostaat. Vervang het onderdeel indien nodig.']],
  ['4E', 347, 'B', 'De retoursensor heeft een hogere cv-watertemperatuur gemeten dan de aanvoersensor. Na 10 minuten volgt een herstart.', ['Controleer of de bekabeling van de retour- en aanvoersensor niet zijn omgedraaid.', 'Controleer de bekabeling en de connectors van de betreffende sensoren.', 'Controleer de werking van de betreffende sensoren. Vervang het onderdeel indien nodig.']],
  ['4U', 222, 'V', 'De contacten van de aanvoersensor zijn kortgesloten.', ['Controleer de connector van de aanvoersensor.', 'Controleer de werking van de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['4U', 350, 'B', 'De contacten van de aanvoersensor zijn kortgesloten.', ['Controleer de connector van de aanvoersensor.', 'Controleer de werking van de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['4Y', 223, 'V', 'De contacten van de aanvoersensor zijn onderbroken.', ['Controleer de connector van de aanvoersensor.', 'Controleer de werking van de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['4Y', 351, 'B', 'De contacten van de aanvoersensor zijn onderbroken.', ['Controleer de connector van de aanvoersensor.', 'Controleer de werking van de aanvoersensor. Vervang het onderdeel indien nodig.']],
  ['5C', 226, 'N', 'Nefit Service Tool is aangesloten geweest.'],
  ['5F', null, 'N', 'Nefit Service Tool: Servicetest duurt te lang.', ['Reset het cv-toestel.']],
  ['5H', 268, 'N', 'Nefit Service Tool: Componententestfase.'],
  ['5Y', null, 'N', 'Nefit Service Tool: Servicetest duurt te lang of een cv-toestelparameter is gewijzigd.', ['Reset het cv-toestel.']],
  ['6A', 227, 'BV', 'Er is onvoldoende ionisatiestroom gemeten na het ontsteken van de brander.', ['Controleer het cv-toestel op vervuiling.', 'Controleer de dynamische gasvoordruk.', 'Controleer de gas-luchtverhouding.', 'Controleer de bekabeling en de connectors van de ontstekingunit.', 'Controleer de ontsteking en de ionisatiestroom.', IGN]],
  ['6C', 228, 'V', 'Er is een ionisatiestroom gemeten, voordat de brander is gestart.', ['Controleer de bekabeling en de connector van de ionisatiepen.', IGN]],
  ['6C', 306, 'V', 'Er is een ionisatiestroom gemeten, nadat de brander is gedoofd.', ['Controleer de bekabeling en de connector van de ionisatiepen.', IGN, 'Controleer of er na einde branderfase de gas-luchtverhouding gehandhaafd blijft.', 'Controleer of er na einde branderfase spanning op het gasregelblok blijft staan. Ja: Controleer de werking van het cv-toestel door de branderautomaat te vervangen. Nee: Controleer de werking van het cv-toestel door het gasregelblok te vervangen.']],
  ['6L', 229, 'BV', 'Er is onvoldoende ionisatiestroom gemeten tijdens het branden.', ['Controleer de dynamische gasvoordruk.', 'Controleer de bekabeling en de connector van de ionisatiepen.', IGN]],
  ['7C', 231, 'V', 'De netspanning is tijdens een vergrendelende storing onderbroken geweest.', ['Reset het cv-toestel.']],
  ['7H', 328, 'B', 'Er is een kortstondige onderbreking van de netspanning geweest.', ['Controleer of de storing het gevolg kan zijn geweest door de aanwezigheid van een aggregaat, windmolen of andere apparatuur die een onderbreking kan veroorzaken.', 'Controleer de elektrische installatie.']],
  ['7L', 261, 'V', 'De branderautomaat is defect.', BA],
  ['7L', 280, 'V', 'De branderautomaat is defect.', BA],
  ['8C', 373, 'N', 'De branderthermostaat heeft, vaker dan is toegestaan, een te hoge temperatuur gemeten.', FACT],
  ['8C', 374, 'N', 'Er is, vaker dan toegestaan, onvoldoende ionisatiestroom gemeten tijdens het branden.', FACT],
  ['8Y', 232, 'N', 'Het externe schakelcontact is geopend.', ['Controleer de draadbrug op de aansluiting van het externe schakelcontact.', 'Controleer het externe schakelcontact.']],
  ['9A', 235, 'V', 'De KIM is te nieuw voor de branderautomaat.', ['Vervang de branderautomaat door één met de meest recente software. Op de barcode van de branderautomaat staat de softwareversie vermeld.']],
  ['9H', 237, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['9H', 272, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['9L', 234, 'V', 'De contacten van het gasregelblok zijn onderbroken.', ['Controleer de bekabeling en de connector van het gasregelblok.', 'Controleer de werking van het cv-toestel door het gasregelblok te vervangen.']],
  ['9L', 238, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['9P', 239, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['9U', 233, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['9Y', null, 'V', 'Communicatiefout tussen bedieningspaneel BC10 en branderautomaat.'],
  ['C0', 288, 'V', 'De waterdruk is te hoog (> 5,7 bar) of de contacten van de druksensor zijn onderbroken.', ['Controleer de cv-waterdruk (< 3 bar).', 'Controleer de bekabeling en de connector van de druksensor.', 'Controleer de werking van de druksensor. Vervang het onderdeel indien nodig.']],
  ['C0', 289, 'V', 'De contacten van de druksensor zijn kortgesloten.', ['Controleer de cv-waterdruk (< 3 bar).', 'Controleer de connector van de druksensor.', 'Controleer de werking van de druksensor. Vervang het onderdeel indien nodig.']],
  ['CA', 286, 'V', 'De retoursensor heeft een cv-retourtemperatuur gemeten die hoger is dan 105 °C.', [W, S]],
  ['CU', 240, 'BV', 'De contacten van de retoursensor zijn kortgesloten.', ['Controleer de bekabeling en de connector van de retoursensor.', 'Controleer de werking van de retoursensor. Vervang het onderdeel indien nodig.']],
  ['CY', 241, 'V', 'De contacten van de retoursensor zijn onderbroken.', ['Controleer de bekabeling en de connector van de retoursensor.', 'Controleer de werking van de retoursensor. Vervang het onderdeel indien nodig.']],
  // the control unit or the KIM is defective: one cell of the table for all of these numbers
  ...[242, 243, 244, 245, 247, 248, 249, 255, 257].map((n) => ['E1', n, 'V', 'De branderautomaat of de KIM is defect.', BA]),
  ...[[ 'EA', 246], ['EA', 252], ['EA', 253], ['EC', 251], ['EC', 256], ['EF', 254], ['EH', 250], ['EH', 258], ['EH', 262], ['EL', 259], ['EL', 279]].map(([c, n]) => [c, n, 'V', 'De branderautomaat of de KIM is defect.', BA]),
  ['EL', 290, 'B', 'De branderautomaat of de KIM is defect.', BA],
  ['EP', 287, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['EY', 263, 'V', 'De branderautomaat of de KIM is defect.', BA],
  ['H07', null, 'N', 'De gemeten cv-waterdruk is te laag. Het vermogen voor zowel cv-bedrijf als voor warmwaterbedrijf wordt beperkt.', [W, 'Vul de cv-installatie zo nodig bij.']],
  ['rE', null, 'N', 'Een reset van het cv-toestel wordt uitgevoerd.']
];

const codes = [];
const textsNl = {};
T.forEach(([code, add, kind, title, steps = []], i) => {
  const id = `n-${String(i + 1).padStart(4, '0')}`;
  codes.push([id, code, add, kind, SCOPE]);
  textsNl[id] = { title, cause: '', fix: steps.map((s) => `• ${s}`).join('\n') };
});

const texts = {
  nl: {
    lang: 'nl',
    notice: 'Geen garantie dat de uitleg juist of volledig is: storingscodes en oplossingen kunnen verschillen tussen toestelgeneraties en softwareversies. Gebruik op eigen risico; volg de documentatie van uw toestel en een erkend installateur.',
    classes: Object.fromEntries(Object.entries(classTexts).map(([k, v]) => [k, { title: v[0], meaning: v[1] }])),
    codes: textsNl
  }
};

const dir = join(BRANDS_DIR, 'nefit');
writeText(join(dir, 'brand.json'), formatBrand(brand));
writeText(join(dir, 'codes.json'), formatCodes(codes));
writeText(join(dir, 'texts', 'nl.json'), formatTexts(texts.nl, codes.map((r) => r[0])));
console.log(`nefit: ${codes.length} entries -> ${dir}`);
