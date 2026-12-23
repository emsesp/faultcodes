# Plan: more manufacturers and devices

How we get the fault codes and texts of the other manufacturers, and bring them into the source files in `brands/`.
This is a working document: it says what to do, in which order, and what we will not do.

## 1. Where we are

- Four brands have lists: **Buderus** (German, 1237 entries, with English and Dutch drafts), **Junkers**, **Nefit** and
  **Worcester** (see 9a). The Web UI part is a pull request to EMS-ESP (emsesp/EMS-ESP32#3493).
- The repository is prepared for more: one folder per brand, **scopes** for product series, **aliases** for brands that
  share a table (`applies.brands`), one text file per language with fallback to the original language, an
  [editor](https://docs.emsesp.org/faultcode-editor) in the browser (part of the EMS-ESP documentation), and `tools/translate.mjs` for translations without a service.
- The Web UI uses a pack only for devices of its brand (and aliases). Nothing is shown for a brand without a pack.

## 2. Which devices matter

EMS-ESP recognizes about 140 devices by their **product id** (`src/core/device_library.h`): 31 boilers, 3 heat pump
modules, 42 thermostats, 23 controllers, solar, mixer, water and others. The names in that list show that the same
bus device is sold under several brand names:

| Family in the names | Seen in the device names (examples) |
| --- | --- |
| Buderus | Logamax Plus GB022/GB122/GB162/GB192, Logano GB125/GB212/KB195i, Logamatic MC10/MC110/MC400/TC100/BC400, GB*72, Hybrid Manager |
| Buderus (heat pumps) | AW semi monobloc service manual 6721872875 (German translation of 13.04.2026), chapter 6.1 alarm list, https://bosch-ch-de.boschhc-documents.com/download/file/file/6721872875.pdf | 233 (218 codes) | de | `hp-aw-semi-monobloc`: product 8 (CS5800i, CS6800i, WLW176i, WLW186i) |
| Buderus (heat pumps) | CS 7800i LW / WSW 196i.2 service manual (German translation of 15.02.2023), chapter 3.1 alarm list, https://www.buderus.de/resource/blob/43038/e8bd293964d56cfcb105333032d98bf2/Servicehandbuch_CS_7800i_LW_LWM-DE-20230622.pdf | 199 (196 codes) | de | `hp-cs7800i-lw`: product 172 (… WLW196i/WSW196i) |
| Buderus and Bosch (heat pumps) | Servicehandbuch Luft-Wasser-Wärmepumpe 6721823170 (2020/05, German) and Service Manual A/W semi monoblock 6721823168 (2020/03, English), chapter 5.1 alarm list, https://bosch-ch-de.boschhc-documents.com/download/pdf/file/6721823170 | 25 (only the codes that are not in `hp-cs7800i-lw`) | de, en | `hp-cs7000i-aw`: product 172 (CS7000i AW, WLW196i, SupraEco) |
| Buderus and Bosch (heat pumps) | Service Manual CS 7800i LW / WSW 196i.2 6721857065 (2025/04, English), chapter 3.1 alarm list, https://bosch-ch-de.boschhc-documents.com/download/pdf/file/6721857065 | 9 (only the codes that are not in the German edition) | en | `hp-cs7800i-lw`: product 172 |
| Buderus and Bosch (heat pumps) | Service Manual Compress 8800i AW / WLW MBE+ 6721118489 (2026/04, English), chapter 6.1 alarm list, https://bosch-ch-de.boschhc-documents.com/download/pdf/file/6721118489 | 10 (only the codes that are not in 6721872875) | en | `hp-aw-semi-monobloc`: product 8 |
| Bosch (heat pumps) | the same two service manuals as the Buderus heat pump entries (they cover both brands) | 432 | de | `hp-aw-semi-monobloc` (product 8), `hp-cs7800i-lw` (product 172) |
| Junkers | Cerapur (Top, Aero, GC2200W), Suprapur-o, Smartline, Condens GC9000, thermostats FW100-FW500, FR10-FR120, FB10/FB100 |
| Nefit | Trendline, Proline, Topline, Ecomline Excellent, Enviline, Moduline 100-400, EasyControl |
| Bosch, Worcester (Greenstar) | Greenstar 2000/8000/Si/ErP/HIU/30Ri, Condens 5000i/GC9000, Compress, CS5800i/CS6800i, C1200W, GC7000F, EasyControl CT200, CR/CW thermostats |
| Sieger | ES72, ES73, ES79 |

Consequences:

1. A code can mean something else on another **series** of the same brand (Junkers Cerapur, Suprapur and Heatronic 3 have
   their own tables). That is what scopes are for: `brand.json` lists series by product id or by words in the device name,
   an entry in `codes.json` can name its scope.
2. Different brands sometimes use **one** table. Buderus and Nefit do (see 9a); for the others it is not known. Until a
   manufacturer document says so, every brand gets its own pack, with its own source.
3. The first step for every brand is to list **which series have a table** and which product ids belong to them.

## 3. What a pack for a brand needs

| Part | What | Notes |
| --- | --- | --- |
| Code | what the display shows (`H08`, `EA`, `A11`) | text |
| Additional code | the number after the code, if the brand has one | Buderus has it, Heatronic probably does not: `null` |
| Class | fault class with severity (`info`, `service`, `warn`, `error`) | defined per brand in `brand.json`; if the document has none, derive from the type of the message |
| Title, cause, remedy | the texts in the original language | as in the manufacturer's document, not shortened |
| Scope | the series the entry is for | only when the document differs between series |
| Source | document title, edition, page | in `brand.json` (`source`) and per scope (`source`) |

## 4. Where the data comes from

In order of preference:

1. **Manufacturer documents**: service and maintenance manuals, installer manuals, the tables "Betriebs- und
   Störungsanzeigen". Examples that exist (not yet read in full): Bosch Homecomfort documents (for example document ids
   124424, 14311, 14929, 130050 on bosch-homecomfort.com), the Junkers Cerapur maintenance instructions, Buderus service
   manuals. Official, versioned, and they name the series.
2. **Documents of the same manufacturer in other languages**: Dutch (Nefit), English (Worcester), French and others. They
   are the original text for those brands, and they give translations for free.
3. **Reports from users** (section 7): a user who sees an unknown code reports it with the text from the display or the
   manual.
4. **Not as a source**: retailer, forum and "guide" pages. They differ between each other (for example for E9), are partly
   machine written, and are not ours to copy. They can point to a document, nothing more.

## 5. Rights

The texts belong to the manufacturers (see NOTICE.md). Our rule:

- Take only what a device owner needs to read their own display: code, meaning, cause, remedy. No pictures, no
  descriptions of products, no commercial texts.
- Always name the document in `source`. A text we cannot source does not go in.
- Do not copy from third-party collections (they have their own rights and errors).
- A rights holder can ask for a text to be changed or removed; that is dealt with at once (NOTICE.md).
- It is worth asking a manufacturer for permission or for a structured list. That is a letter, not a program.

## 6. Steps for a new brand

1. **List the series** that have a table in the manufacturer's documents, and their product ids (device list of
   EMS-ESP). Create `brands/<brand>/brand.json` with `default` language, `source`, `license`, scopes and classes.
2. **Get the documents** and note their editions. One scope per document if they differ.
3. **Extract the table.** A table in a PDF is copied with a PDF tool or typed in. Typing is slow but reliable; for
   large tables write a small import script per document (`tools/import-<brand>.mjs`) that produces `codes.json` and
   `texts/<lang>.json`. Check the result by spot checks against the PDF, not only by the script.
4. **Fix the classes.** Map what the document says (blocking, locking, info, service) to the four severities, and
   write the mapping into the class texts so it is visible.
5. **Check**: `node tools/validate.mjs`, `node tools/build.mjs`. Fix every message. Compare a sample of at least 30
   entries with the document: the code, the additional code, the class, and the text.
6. **Review by a second person** who has the document. Unreviewed entries are not published.
7. **Publish**: bump `version`, build, commit the source files and the packs. Add the brand to the table in README.
8. **Verify on a device** if somebody has one: does the code that the device shows appear, with the right text? Note the
   result in the pull request.

Effort (rough, one person): a brand with a few hundred entries is one to three days; most of it is extracting and
checking the table. The tools do not shorten that, the review does.

## 7. Help from users (needs no program)

- `.github/ISSUE_TEMPLATE/missing-code.yml`: a form for "my device shows a code that has no explanation" with brand,
  product id (EMS-ESP shows it), code, additional code, and the text from the manual or the display.
- The editor (in the EMS-ESP documentation) is made for people who do not program: choose devices from a list (and add a missing
  one), plain words instead of codes and ids, a draft that is kept in the browser, and one button that sends the
  changes as a GitHub issue. A maintainer applies it with `tools/apply-suggestion.mjs` after reading it.
- Later (needs the Web UI): a link on the fault card of an unknown code that opens this form with brand, product id and
  code filled in. Never with names or addresses.

## 8. Translations without a service

There is no DeepL key, so everything works without one:

- **Original language first.** Every brand has one original language (`default`), the language of the manufacturer's
  document. Entries need the text in that language only.
- **Fallback.** Packs of other languages contain every entry; a missing translation is the original text marked `"f"`.
  A new entry is therefore in every language at once.
- **By people.** The editor shows "Missing in this language" and the text of the original next to the field.
- **With any tool, by hand.** `node tools/translate.mjs export <brand> <lang>` writes the missing texts into files of
  100 entries. Give a file to a person, a translation website or an AI chat, with the instructions that are in the file.
  `node tools/translate.mjs import <file>` puts the answer into `texts/<lang>.json`. Texts imported like that are marked
  `"machine": true` (the pack marks them `"m"`) until somebody reviews them (`--reviewed`).
- **Rules.** A machine translation of a fault text is never shown as reviewed. Existing human texts are never replaced
  by the import. Numbers, units, part and product names stay as they are.
- **Priority.** Translate the codes that occur most often first: the file can be filled in parts, and `export --chunk`
  makes small files.
- **If a key becomes available** later, a script can call the service for the same files; nothing else changes.

## 9. Web UI

The Web UI part is done in the pull request emsesp/EMS-ESP32#3493 (open). It:

- use `scopes`: an entry with a scope applies to a device whose product id is in `products`, or whose name contains one of
  `names`; an entry without scope applies to every device of the brand; when entries of both kinds exist for a code,
  show the ones that match the scope;
- use `applies.brands` (a pack for several brand names);
- show a hint for `"f"` (original text, translation missing) and `"m"` (machine translated, not reviewed);
- show a message when a brand has no pack.

## 9a. What the first documents showed

Lists made so far (all from official documents of the manufacturers, with the source in `brand.json`):

| Brand | Document | Entries | Language | Scope |
| --- | --- | --- | --- | --- |
| Buderus | service document (PDF), by the maintainer; compared with the Logamatic EMS and EMS plus Servicehandbuch 08/2017, whose text is used where it has the code | 1237 | de | the whole brand |
| Junkers | Cerapur ZSB 14-4C / ZSB 24-4C / ZWB 30-4C, installation and maintenance manual 6720830597 (2015/01), table 37 | 65 | de | devices named "Cerapur" |
| Nefit | ProLine HRC 24/CW3, HRC 24/CW4, HRC 30/CW5, installation instruction 6 720 646 227 (2013/04), table 25 | 95 | nl | devices named "Proline" |
| Worcester | Greenstar CDi Classic, service booklet 6 720 830 033 (2014/08), chapter 4 | 16 | en | devices named "Greenstar" |

What we learned:

1. **The additional code is the stable part.** The Junkers manual says it: "Zusatz-Code: Diese Zahl identifiziert die Meldung eindeutig."
   The letters on the display change with the product generation: the message "flame not detected" is `EA 227` on the
   Cerapur and `6A 227` on the Nefit ProLine and the Buderus list; "fan too fast" is `C6 215` and `3Y 215`. The same
   number means the same message. So a pack for a brand family should be looked up by code and number, and when the
   code is not found, by the number alone.
2. **Buderus and Nefit share a table.** 73 of the 95 codes of the Nefit ProLine (code and number) are in the Buderus list
   with the same meaning (`0Y 276`, `1C 210`, `6A 227`, `9A 235`, ...). The Junkers Cerapur table is of an older
   generation: only 4 of its 47 codes (code and number) are in the Buderus list, but many numbers are the same.
   These are facts from three documents, not yet a rule; they are the reason for `applies.brands` and for looking up by number.
3. **The tables have different shapes.** Junkers and Nefit have code, additional code, class, description and remedy
   (Junkers also has the letters O/R/B/V for operating, non-blocking, blocking and locking; Nefit marks blocking and
   locking with icons). Worcester (UK) has only the code and a category, with a step by step flow chart for each fault:
   the list has the headline, and points to the flow chart. Nothing in the format had to change; `scope` and the
   classes carry the differences.
4. **Not every row is a fault code.** Operating displays (Junkers `– 200`, Nefit `-H 200`) have a number but sometimes
   no letters, and tables of faults without a code on the display (Junkers table 38) exist. The operating rows are
   in the lists; the faults without a code are not.
5. **Checks that worked.** The text of every entry was compared with the text layer of the PDF by a script, the codes and
   numbers with the text layer and with the page image. That found a dozen small differences in the first pass
   (missing words, a full stop). Keep the check (`pdftotext` and a short script) for every new document.

6. **Several lists for one user.** A device reports one brand, and a user installs one pack per brand and language. So a
   brand that shares its table with another **includes** it: `"extends": ["buderus"]` in the brand.json of Nefit. The build
   puts the Buderus entries into `nefit.nl.json` after the Nefit entries (a Nefit entry replaces a Buderus entry with the
   same code and number), so a Nefit user gets everything from one file: the Dutch Nefit texts first, the rest in German
   until someone translates it. The same list is built as German (`nefit.de.json`) for a user who reads German. A brand
   whose table is different (Junkers Cerapur) does not extend another list.

Open points: the Cerapur and ProLine entries apply to "devices named Cerapur / Proline", which is wider than the models
in the document; a device with another generation of the same name may show other meanings. A person with such a device
should check a few codes and, if needed, add a more exact group of devices.

## 10. Order of work

Status: steps 2 to 5 are done for four brands; step 1 and the Web UI pull request wait for the answer of the EMS-ESP maintainer.

1. Ask proddy (Discord): do brands share fault tables? Are the formats of `lastcode` / `errorcode` the same?
2. Read the documents of one other brand completely and check that the format needs no change (probably **Junkers**
   with the Cerapur document, or **Nefit** with a Dutch original, because the names in EMS-ESP point there first).
3. Write the pack for that brand with the steps of section 6; improve the editor where it hurts.
4. Adapt the Web UI (section 9) in the fault code pull request, after the Dashboard pull request is through.
5. Repeat for the next brand; open the issue form to the public.
