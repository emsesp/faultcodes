// Creates brands/junkers from the table of the manufacturer's document (transcribed from the printed table, so
// check a page against the PDF when something looks wrong):
//   Junkers Cerapur ZSB 14-4C / ZSB 24-4C / ZWB 30-4C, "Installations- und Wartungsanleitung für den Fachmann",
//   6720830597 (2015/01) DE/AT/CH, chapter 15.2 "Tabelle der Betriebs- und Störungsanzeigen", pages 44-47.
//   Operating displays (class O), non-blocking (R), blocking (B) and locking (V) faults.
// Usage: node tools/import/junkers-cerapur.mjs      (writes brands/junkers; run node tools/build.mjs afterwards)
// Not included: table 15.3 (faults without a code on the display).
import { join } from 'node:path';

import { BRANDS_DIR, formatBrand, formatCodes, formatTexts, writeText } from '../lib.mjs';

const SCOPE = 'cerapur-4c';
const SOURCE = 'Junkers Cerapur ZSB 14-4C, ZSB 24-4C, ZWB 30-4C: Installations- und Wartungsanleitung für den Fachmann, 6720830597 (2015/01) DE/AT/CH, Tabelle 37 (Seiten 44-47)';

const brand = {
  brand: 'junkers',
  version: new Date().toISOString().slice(0, 10),
  default: 'de',
  source: SOURCE,
  license: 'not specified; the texts remain the property of the manufacturer',
  applies: { unbranded_with_boiler: true },
  scopes: {
    [SCOPE]: { name: 'Cerapur ZSB 14-4C, ZSB 24-4C, ZWB 30-4C', names: ['Cerapur'], source: SOURCE }
  },
  classes: { O: { severity: 'info' }, R: { severity: 'warn' }, B: { severity: 'error' }, V: { severity: 'error' } }
};

const classTexts = {
  O: ['Betriebsanzeige', 'Betriebsanzeigen signalisieren Betriebszustände im normalen Betrieb. Sie können mit der Servicefunktion i1 ausgelesen werden.'],
  R: ['Nichtblockierende Störung', 'Bei nicht blockierenden Störungen bleibt die Heizungsanlage in Betrieb. Im Display wird das Symbol Störung angezeigt.'],
  B: ['Blockierende Störung', 'Blockierende Störungen führen zu einer zeitlich begrenzten Abschaltung der Heizungsanlage. Die Heizungsanlage läuft selbstständig wieder an, sobald die blockierende Störung nicht mehr vorhanden ist. Störungs-Code und Zusatz-Code können mit der Servicefunktion i1 ausgelesen werden.'],
  V: ['Verriegelnde Störung', 'Verriegelnde Störungen führen zu einer Abschaltung der Heizungsanlage, die erst nach einem Reset wieder anläuft. Störungs-Code und Zusatz-Code einer verriegelnden Störung werden blinkend angezeigt. Gerät ausschalten und wieder einschalten, oder die reset-Taste drücken, bis Reset angezeigt wird.']
};

// remedies that several rows share
const FAN = ['Gebläsekabel mit Stecker prüfen, ggf. tauschen.', 'Gebläse auf Verschmutzung und Blockierung prüfen, ggf. tauschen (→ Bild 43, Seite 35).'];
const PUMP = ['Betriebsdruck der Heizungsanlage prüfen.', 'Wartungshähne öffnen.', 'Heizungspumpe mit Servicefunktion t3 prüfen (→ Seite 30).', 'Anschlusskabel zur Heizungspumpe prüfen.', 'Heizungspumpe andrehen, ggf. tauschen.', 'Pumpenleistung oder Pumpenkennfeld korrekt einstellen und auf maximale Leistung anpassen.'];
const SENSOR_SHORT = ['Temperaturfühler und Anschlusskabel auf Kurzschluss prüfen, ggf. tauschen.'];
const SENSOR_OPEN = ['Temperaturfühler und Anschlusskabel auf Unterbrechung prüfen, ggf. tauschen.'];
const LOCKS = 'Wenn die blockierende Störung längere Zeit bestehen bleibt, wird aus der blockierenden Störung eine verriegelnde Störung.';
const CONTROL = ['Elektrische Steckkontakte und Verkabelung zum Steuergerät prüfen, ggf. tauschen.', 'Steuergerät tauschen.'];

// [code, additional code, class, description, [intro text], [remedy steps]]
const T = [
  // operating displays (class O): no code, only the additional code
  ['', 200, 'O', 'Das Gerät befindet sich im Heizbetrieb.'],
  ['', 201, 'O', 'Das Gerät befindet sich im Warmwasserbetrieb.'],
  ['', 202, 'O', 'Taktsperre aktiv: Das Zeitintervall für das Wiedereinschalten des Brenners ist noch nicht erreicht (→ Servicefunktion 2.3b, Seite 27).'],
  ['', 203, 'O', 'Das Gerät befindet sich in Betriebsbereitschaft, kein Wärmebedarf vorhanden.'],
  ['', 204, 'O', 'Die aktuelle Vorlauftemperatur ist höher als die Vorlaufsolltemperatur. Das Gerät wurde abgeschaltet.'],
  ['', 208, 'O', 'Das Gerät befindet sich im Schornsteinfegerbetrieb. Nach 15 Minuten wird der Schornsteinfegerbetrieb automatisch deaktiviert.'],
  ['', 265, 'O', 'Der Wärmebedarf ist geringer als die minimale Wärmeleistung des Geräts. Das Gerät arbeitet im Ein-/Aus-Betrieb.'],
  ['', 268, 'O', 'Das Gerät befindet sich im Testmodus (→ Test: Einstellungen für Funktionstests, Seite 30).'],
  ['', 270, 'O', 'Das Gerät wird hochgefahren.'],
  ['', 275, 'O', 'Das Gerät befindet sich im Testmodus.'],
  ['', 282, 'O', 'Keine Drehzahlrückmeldung der Heizungspumpe.'],
  ['', 283, 'O', 'Der Brenner wird gestartet.'],
  ['', 284, 'O', 'Die Gasarmatur wird geöffnet, erste Sicherheitszeit.'],
  ['', 305, 'O', 'Dauer Warmhaltung: Das Zeitintervall für die Wasser-Warmhaltung ist noch nicht erreicht (→ Servicefunktion 2.3F, Seite 27).'],
  ['', 341, 'O', 'Gradientenbegrenzung: Zu schneller Temperaturanstieg im Heizbetrieb.'],
  ['', 342, 'O', 'Gradientenbegrenzung: Zu schneller Temperaturanstieg im Warmwasserbetrieb.'],
  ['', 357, 'O', 'Entlüftungsfunktion aktiv.'],
  ['', 358, 'O', 'Blockierschutz für 3-Wege-Ventil aktiv.'],
  // faults
  ['0Y', 276, 'B', 'Die Temperatur am Vorlauftemperaturfühler ist > 95 °C.', 'Diese Störungsanzeige kann auftreten, ohne dass eine Störung vorliegt, wenn plötzlich alle Heizkörperventile geschlossen werden.', PUMP],
  ['9A', 235, 'V', 'Falscher Kodierstecker.', '', ['Kodierstecker prüfen.']],
  ['9A', 360, 'V', 'Falscher Kodierstecker.', '', ['Kodierstecker prüfen.']],
  ['9A', 361, 'V', 'Falscher Kodierstecker.', '', ['Kodierstecker prüfen.']],
  ['9A', 362, 'V', 'Falscher Kodierstecker.', '', ['Kodierstecker prüfen.']],
  ['9U', 233, 'V', 'Kodierstecker nicht erkannt.', '', ['Kodierstecker richtig aufstecken, ggf. tauschen.']],
  ['A1', 281, 'B', 'Die Heizungspumpe erzeugt keinen Druck.', '', ['Betriebsdruck der Heizungsanlage prüfen.', 'Wartungshähne öffnen.', 'Gerät mit Servicefunktion 2.2C entlüften (→ Seite 27).', 'Heizungspumpe andrehen, ggf. tauschen.']],
  ['A8', 323, 'B', 'BUS-Kommunikation unterbrochen.', '', ['Anschlusskabel BUS-Teilnehmer prüfen, ggf. tauschen.']],
  ['C1', 264, 'B', 'Gebläse ausgefallen.', '', FAN],
  ['C4', 273, 'B', 'Der Brenner und das Gebläse waren 24 Std. ununterbrochen in Betrieb und werden zur Sicherheitskontrolle für kurze Zeit außer Betrieb genommen.'],
  ['C6', 215, 'V', 'Gebläse zu schnell', '', ['Abgasanlage prüfen, ggf. reinigen oder instandsetzen.']],
  ['C6', 216, 'V', 'Gebläse zu langsam', '', FAN],
  ['C7', 214, 'V', 'Das Gebläse wird während der Sicherheitszeit abgeschaltet.', '', FAN],
  ['C7', 217, 'V', 'Gebläse läuft nicht.', '', FAN],
  ['D3', 232, 'B', 'Temperaturwächter TB 1 hat ausgelöst.', '', ['Einstellung des Temperaturwächters TB 1 prüfen.', 'Einstellung der Heizungsregelung prüfen.']],
  ['D3', 232, 'B', 'Temperaturwächter TB 1 defekt.', '', ['Temperaturfühler und Anschlusskabel auf Unterbrechung oder Kurzschluss prüfen, ggf. tauschen.']],
  ['D3', 232, 'B', 'Brücke an den Anschlussklemmen für externen Temperaturwächter TB 1 fehlt.', '', ['Brücke am Anschluss für externen Schaltkontakt einbauen (→ Seite 22).']],
  ['D3', 232, 'B', 'Temperaturwächter verriegelt.', '', ['Temperaturwächter entriegeln.']],
  ['D3', 232, 'B', 'Kondensatpumpe ausgefallen.', '', ['Kondensatableitung prüfen.', 'Kondensatpumpe tauschen.']],
  ['D4', 341, 'B', 'Gradientenbegrenzung: zu schneller Temperaturanstieg im Heizbetrieb.', '', PUMP],
  ['D5', 330, 'B', 'Externer Vorlauftemperaturfühler defekt (hydraulische Weiche).', '', SENSOR_SHORT],
  ['D5', 331, 'B', 'Externer Vorlauftemperaturfühler defekt (hydraulische Weiche)', '', SENSOR_OPEN],
  ['E2', 350, 'B', 'Vorlauftemperaturfühler defekt (Kurzschluss).', LOCKS, SENSOR_SHORT],
  ['E2', 222, 'V', 'Vorlauftemperaturfühler defekt (Kurzschluss).', LOCKS, SENSOR_SHORT],
  ['E2', 351, 'B', 'Vorlauftemperaturfühler defekt (Unterbrechung).', LOCKS, SENSOR_OPEN],
  ['E2', 223, 'V', 'Vorlauftemperaturfühler defekt (Unterbrechung).', LOCKS, SENSOR_OPEN],
  ['E9', 224, 'B', 'Wärmeblock-Temperaturbegrenzer oder Abgastemperaturbegrenzer hat ausgelöst.', LOCKS, ['Wärmeblock-Temperaturbegrenzer und Anschlusskabel auf Unterbrechung prüfen, ggf. tauschen.', 'Abgastemperaturbegrenzer und Anschlusskabel auf Unterbrechung prüfen, ggf. tauschen.', 'Betriebsdruck der Heizungsanlage prüfen.', 'Gerät mit Servicefunktion 2.2C entlüften (→ Seite 27).', 'Pumpenleistung oder Pumpenkennfeld korrekt einstellen und auf maximale Leistung anpassen.', 'Heizungspumpe mit Servicefunktion t3 prüfen (→ Seite 30).', 'Heizungspumpe andrehen, ggf. tauschen.', 'Prüfen, ob Verdrängungskörper im Wärmeblock eingebaut sind (→ Bilder 45 und 46, Seite 35).', 'Wärmeblock wasserseitig prüfen, ggf. tauschen.']],
  ['E9', 224, 'V', 'Wärmeblock-Temperaturbegrenzer oder Abgastemperaturbegrenzer hat ausgelöst.', LOCKS, ['Wärmeblock-Temperaturbegrenzer und Anschlusskabel auf Unterbrechung prüfen, ggf. tauschen.', 'Abgastemperaturbegrenzer und Anschlusskabel auf Unterbrechung prüfen, ggf. tauschen.', 'Betriebsdruck der Heizungsanlage prüfen.', 'Gerät mit Servicefunktion 2.2C entlüften (→ Seite 27).', 'Pumpenleistung oder Pumpenkennfeld korrekt einstellen und auf maximale Leistung anpassen.', 'Heizungspumpe mit Servicefunktion t3 prüfen (→ Seite 30).', 'Heizungspumpe andrehen, ggf. tauschen.', 'Prüfen, ob Verdrängungskörper im Wärmeblock eingebaut sind (→ Bilder 45 und 46, Seite 35).', 'Wärmeblock wasserseitig prüfen, ggf. tauschen.']],
  ['EA', 227, 'B', 'Flamme wird nicht erkannt.', 'Nach dem 4. Zündversuch wird aus der blockierenden Störung eine verriegelnde Störung.', ['Prüfen, ob Gashahn geöffnet.', 'Gas-Anschlussdruck prüfen (→ Seite 32).', 'Netzanschluss prüfen.', 'Elektroden mit Kabel prüfen, ggf. tauschen.', 'Abgasanlage prüfen, ggf. reinigen oder instandsetzen.', 'Gas-Luft-Verhältnis prüfen, ggf. korrigieren (→ Seite 31).', 'Bei Erdgas: Externen Gas-Strömungswächter prüfen, ggf. tauschen.', 'Abfluss des Kondensatsiphons reinigen (→ Seite 37).', 'Membran in der Mischeinrichtung des Gebläses ausbauen und auf Risse oder Verschmutzung prüfen (→ Seite 37).', 'Wärmeblock reinigen (→ Seite 35).', 'Gasarmatur prüfen, ggf. tauschen (→ Seite 39).', 'Bei raumluftabhängiger Betriebsweise den Verbrennungsluftverbund oder die Lüftungsöffnungen überprüfen.']],
  ['EA', 227, 'V', 'Flamme wird nicht erkannt.', 'Nach dem 4. Zündversuch wird aus der blockierenden Störung eine verriegelnde Störung.', ['Prüfen, ob Gashahn geöffnet.', 'Gas-Anschlussdruck prüfen (→ Seite 32).', 'Netzanschluss prüfen.', 'Elektroden mit Kabel prüfen, ggf. tauschen.', 'Abgasanlage prüfen, ggf. reinigen oder instandsetzen.', 'Gas-Luft-Verhältnis prüfen, ggf. korrigieren (→ Seite 31).', 'Bei Erdgas: Externen Gas-Strömungswächter prüfen, ggf. tauschen.', 'Abfluss des Kondensatsiphons reinigen (→ Seite 37).', 'Membran in der Mischeinrichtung des Gebläses ausbauen und auf Risse oder Verschmutzung prüfen (→ Seite 37).', 'Wärmeblock reinigen (→ Seite 35).', 'Gasarmatur prüfen, ggf. tauschen (→ Seite 39).', 'Bei raumluftabhängiger Betriebsweise den Verbrennungsluftverbund oder die Lüftungsöffnungen überprüfen.']],
  ['EA', 229, 'B', 'Kein Ionisationssignal während des Brennerbetriebs.', 'Der Brenner startet neu. Misslingt der Zündversuch, wird die blockierende Störung EA 227 angezeigt.'],
  ['EA', 261, 'V', 'Zeitfehler bei erster Sicherheitszeit', '', CONTROL],
  ['F0', 238, 'V', 'Anschlusskabel der Gasarmatur, Gasarmatur oder Steuergerät defekt.', '', ['Verkabelung prüfen, ggf. tauschen.', 'Gasarmatur prüfen, ggf. tauschen (→ Seite 39).', 'Steuergerät tauschen.']],
  ['F0', 239, 'V', 'Interne Störung.', '', ['Kodierstecker tauschen.', 'Steuergerät tauschen.']],
  ['F0', 259, 'V', 'Interne Störung.', '', ['Kodierstecker tauschen.', 'Steuergerät tauschen.']],
  ['F0', 280, 'V', 'Zeitfehler bei Wiederanlaufversuch', '', CONTROL],
  ['F0', 290, 'B', 'Interne Störung.', '', ['reset-Taste so lange drücken, bis die Textzeile Reset anzeigt. Das Gerät geht wieder in Betrieb und die Vorlauftemperatur wird angezeigt.', 'Elektrische Steckkontakte, Verkabelung und Zündleitungen prüfen.', 'Gas-Luft-Verhältnis prüfen, ggf. korrigieren (→ Seite 31).', 'Steuergerät tauschen.']],
  ['F0', 356, 'B', 'Netzspannung unterbrochen.'],
  ['F7', 328, 'B', 'Netzspannung unterbrochen.'],
  ['Fd', 231, 'B', 'Netzspannung unterbrochen.'],
  ['F7', 228, 'V', 'Obwohl Brenner abgeschaltet ist, wird Flamme erkannt.', '', ['Elektroden auf Verschmutzung prüfen, ggf. tauschen.', 'Abgasanlage prüfen, ggf. reinigen oder instandsetzen.', 'Leiterplatte auf Feuchtigkeit prüfen, ggf. trocknen.']],
  ['FA', 306, 'V', 'Nach Gasabschaltung: Flamme wird erkannt.', '', ['Gasarmatur prüfen, ggf. tauschen (→ Seite 39).', 'Abfluss des Kondensatsiphons reinigen (→ Seite 37).', 'Elektroden und Anschlusskabel prüfen, ggf. tauschen.', 'Abgasanlage prüfen, ggf. reinigen oder instandsetzen.']],
  ['FA', 364, 'V', 'Nach Gasabschaltung: Flamme wird erkannt.', '', ['Gasarmatur prüfen, ggf. tauschen (→ Seite 39).', 'Abfluss des Kondensatsiphons reinigen (→ Seite 37).', 'Elektroden auf Verschmutzung prüfen, ggf. tauschen.', 'Anschlusskabel der Elektroden prüfen, ggf. tauschen.', 'Abgasanlage prüfen, ggf. reinigen oder instandsetzen.']],
  ['Fb', 365, 'V', 'Nach Gasabschaltung: Flamme wird erkannt.', '', ['Gasarmatur prüfen, ggf. tauschen (→ Seite 39).', 'Abfluss des Kondensatsiphons reinigen (→ Seite 37).', 'Elektroden auf Verschmutzung prüfen, ggf. tauschen.', 'Anschlusskabel der Elektroden prüfen, ggf. tauschen.', 'Abgasanlage prüfen, ggf. reinigen oder instandsetzen.']],
  ['H11', null, 'R', 'Warmwasser-Temperaturfühler defekt.', '', ['Kabel am Temperaturfühler abziehen.', 'Temperaturfühler prüfen, ggf. tauschen (→ Tab. 48, Seite 55).', 'Anschlusskabel auf Unterbrechung oder Kurzschluss prüfen, ggf. tauschen.']],
  ['H12', null, 'R', 'Speichertemperaturfühler defekt.', '', ['Kabel am Temperaturfühler abziehen.', 'Temperaturfühler prüfen, ggf. tauschen (→ Tab. 47, Seite 55).', 'Anschlusskabel auf Unterbrechung oder Kurzschluss prüfen, ggf. tauschen.']],
  ['H13', null, 'R', 'Inspektionsintervall erreicht.', '', ['Inspektion durchführen.', 'Nicht blockierende Störung zurücksetzen (erforderlich).']]
];

const codes = [];
const textsDe = {};
T.forEach(([code, add, cls, title, intro = '', steps = []], i) => {
  const id = `j-${String(i + 1).padStart(4, '0')}`;
  // operating displays have no fault code: the display shows only the additional code
  codes.push([id, code || '–', add, cls, SCOPE]);
  const fix = [intro, ...steps.map((s) => `• ${s}`)].filter(Boolean).join('\n');
  textsDe[id] = { title, cause: '', fix };
});

const texts = {
  de: {
    lang: 'de',
    notice: 'Keine Gewähr für die Richtigkeit und Vollständigkeit: Störungscodes und Maßnahmen können sich zwischen Gerätegenerationen und Softwareständen unterscheiden. Nutzung auf eigene Verantwortung; die Dokumentation des Geräts und ein qualifizierter Installateur gehen vor.',
    classes: Object.fromEntries(Object.entries(classTexts).map(([k, v]) => [k, { title: v[0], meaning: v[1] }])),
    codes: textsDe
  }
};

const dir = join(BRANDS_DIR, 'junkers');
writeText(join(dir, 'brand.json'), formatBrand(brand));
writeText(join(dir, 'codes.json'), formatCodes(codes));
writeText(join(dir, 'texts', 'de.json'), formatTexts(texts.de, codes.map((r) => r[0])));
console.log(`junkers: ${codes.length} entries -> ${dir}`);
