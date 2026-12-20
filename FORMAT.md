# Fault code pack format

The explanations of a manufacturer's fault codes (what a code means, the possible cause, what to do)
are **not** part of the firmware or the Web UI. They are **packs**: small JSON files that are installed
on the EMS-ESP gateway when needed. Anyone can write a pack for another manufacturer or language and
host it anywhere.

Status: implemented in the Web UI and the firmware API (see `src/web/WebFaultPackService.cpp`).

## 1. Terms

| Term | Meaning |
| --- | --- |
| Pack | One file with the explanations for **one brand in one language**, e.g. `buderus.de.json` |
| Installed pack | A pack stored on the gateway's file system, available to every browser, also without internet |

Not to be confused with the firmware *Modules* page (licensed code modules); packs only contain data.

## 2. How it works

1. The user downloads the pack of the manufacturer and language from a page that lists packs, for example
   the README of this repository.
2. In the Web UI the user drops the file on the *Download/Upload* page (*Settings*). A file with the type `faultpack` is
   installed **without a restart**; the Dashboard only shows the installed packs and links to that page. A pack is only accepted when the system has a
   device of its brand (or of a brand named in `applies.brands`): a pack of another brand is never used and would only take
   space on the gateway.
3. The Web UI validates the file, compresses it and uploads it to the gateway, which stores it. The gateway
   needs no internet connection and no HTTPS client.
4. From then on every browser reads the pack from the gateway.
5. A fault card of a device uses the installed pack of the device's brand, in the Web UI language.

The pack is used for a device only when the brand matches, because the same code can mean something
completely different for another manufacturer. Without a matching pack the raw code is shown.

The Web UI does not download packs itself: its content security policy only lets the browser talk to the
gateway and GitHub's API, so a pack comes from a file the user picked.

## 3. Publishing packs

A pack is a plain file, so a list of packs can be any web page, a folder in a repository (the folder `packs/` of this
repository is such a list) or a download area. Name the files `<brand>.<lang>.json`.

## 4. Pack file

```json
{
  "type": "faultpack",
  "format": 1,
  "brand": "buderus",
  "lang": "de",
  "version": "2026-11-22",
  "source": "where the explanations come from",
  "license": "license of the text",
  "notice": "optional text for the reader, e.g. a disclaimer",
  "applies": { "unbranded_with_boiler": true },
  "classes": {
    "14": { "title": "Class title", "meaning": "What the class means", "severity": "warn" }
  },
  "codes": [
    ["H08", 1018, "14", "Title", "Possible cause", "Remedy"]
  ]
}
```

- `type`: always `"faultpack"`. Like the other files EMS-ESP creates (`systembackup`, `heatingbackup`), a pack starts with its
  type, so the *Download/Upload* page knows what to do with the file. `version` is the version of the list.
- `brand`: lower case, exactly as the devices report their brand (e.g. `buderus`).
- `lang`: the language code of the Web UI (`en`, `de`, `fr`, `nl`, ...).
- `version`: any string that sorts by date, shown to the user, so that a newer file can be recognized (the Web UI does not check for updates itself).
- `source` and `license` are required, so the origin of the texts is always visible. `notice` is optional.
- `applies.unbranded_with_boiler`: also use the pack for devices without a brand (e.g. a controller) in a
  system whose boiler has this brand.
- `classes`: fault classes with a **severity**: `info`, `service`, `warn`, `error` or `unknown`.
  The severity is part of the pack, so every manufacturer can define its own classes.
- `codes`: `[code, additional code or null, class id, title, cause, remedy]`. The additional code is optional
  because not every manufacturer has one. Entries can be left empty (`""`).
  EMS-ESP always shows the additional code of a fault. An entry with `null` is used when no entry matches the additional
  code of the device, so a document that lists codes without an additional code needs one entry per code, not one per number.
  A row can have a 7th value: `"f"` means the text is the one of the original language because a translation is
  missing, `"m"` means the text is machine translated and not reviewed (`""` when there is only a scope). The Web UI
  can show a hint for these. An 8th value is the id of a **scope** (below).
- `scopes` (optional): the product series or devices some entries are for, because a code can mean something else on
  another series of the same brand: `{ "cerapur": { "name": "Cerapur, Suprapur", "products": [123, 203], "names": ["Cerapur"], "source": "document and edition" } }`.
  `products` are the product ids of EMS-ESP (`p` of the device), `names` are words in the device name (case does not
  matter). An entry with a scope is only used for a device that matches; an entry without a scope is used for every
  device of the brand; when entries of both kinds exist for a code, the entries that match a scope are shown.
- `applies.brands` (optional): more brand names, as the devices report them, for which the pack is used, when
  brands share a table: `"applies": { "brands": ["nefit"] }`.
- Texts are plain text only (line breaks as `\n`), never HTML. The Web UI shows them as text.
- Unknown extra fields are ignored, so the format can grow.

## 5. Languages

- One file per brand and language: `buderus.de.json`, `buderus.en.json`, ...; a translator works on one file.
- The Web UI uses the pack in its own language; if there is none, it falls back to `en`, then to any pack
  of that brand.
- A translation has the same `codes` (code and additional code) as the original; only the texts change.
- New languages are added as files; neither the firmware nor the Web UI changes.
- Translations can be made without a translation service (section 10, `tools/translate.mjs`).
- In the repository the packs are **built** from source files (section 10), so an entry that is added or changed in
  one language is in the packs of all languages at once: where a translation is missing, the pack has the text
  of the original language, marked with `"f"`.

## 6. Gateway storage and API (firmware)

Stored in the gateway's file system as `/faults/<brand>.<lang>.json` (the content is gzip compressed) with a
small `.meta` file next to it that holds the version and the number of entries. The browser compresses the
file before the upload, so a pack of 350 KB needs about 45 KB.

| Endpoint | Who | What |
| --- | --- | --- |
| `GET /rest/faultPacks` | signed-in users | list of installed packs (brand, lang, version, entries, size) and the free space |
| `GET /rest/faultPack?brand=..&lang=..` | signed-in users | the pack file |
| `POST /rest/uploadFaultPack?brand=..&lang=..&version=..&entries=..` | admin | upload a pack (multipart form, the compressed file) |
| `POST /rest/deleteFaultPack` `{"brand":..,"lang":..}` | admin | remove a pack |

Rules in the firmware:

- `brand` and `lang` only `a-z`, `0-9`, `-`; the file name is built from them, never taken from the upload.
- Upload size limited to 256 KB compressed, at most 16 packs; refused when less than 32 KB of free space would stay.
  `node tools/validate.mjs` warns from 180 KB and fails from 240 KB compressed, so a list does not reach the limit by surprise.
- Written to a temporary file and renamed, so a failed upload leaves the old pack intact.
- Nothing is parsed or kept in RAM on the gateway; the file is stored and streamed as is.
- Not part of the settings backup (a pack can be installed again).

Boards: the file system is 2 MB on 16 MB boards and 4 MB on 32 MB boards. On 4 MB boards it is only 64 KB,
so the Web UI does not offer installing packs there.

## 7. Web UI

- *System menu > Maintenance & faults*: cards for the last fault, the last controller fault and the service code with
  title, severity, cause and remedy; a lookup for a code shown on a display; the list of the installed packs (admins can
  remove them), a link to the *Download/Upload* page (where a pack is installed), and a link to a list of packs. When a device with a known brand reports a
  fault code and no pack is installed, the fault card says so.
- The Web UI validates every file before uploading it: `type`, `format`, `brand`, `lang`, `version`, size, the
  structure of `classes` and `codes`.

## 8. Security

- Packs are data only, shown as text; nothing from a pack is executed or inserted as HTML.
- Installing and removing needs admin rights; the gateway checks size and names itself.
- The brand, language, version and number of entries of an installed pack are shown to the user.

## 9. Open points

- Origin and license of the explanations: every pack names its `source`; the license is "not specified" and the texts
  remain the property of the manufacturers (NOTICE.md). Whether EMS-ESP wants to link to a list that hosts them is open.
- Which page the Web UI links to as the list of packs (`FAULT_PACK_LIST_URL` in `faultPacks.ts`): currently the folder
  `packs` of this repository.
- Downloading a pack from a web address (needs the content security policy to allow it, or the gateway to
  download it itself).
- Checking for a newer pack from the Web UI (it would read `index.json`); not part of the first version.
- Per-device settings, such as hiding fault cards, are not part of this.

## 10. Source files in the repository

The packs in `packs/` are generated. What people edit are the **source files**: the entries in `entries/` and the data of
a brand in `brands/<brand>/`:

```
entries/
  codes.json        one row per entry: [id, code, additional code or null, class, applies]
  texts/de.json     the texts of the entries in one language: { "lang", "codes": { id: {title, cause, fix} } }
  texts/en.json     (one file per language: de, en, nl, ...)
brands/buderus/
  brand.json        brand, version, default language, source, license, applies, devices, scopes, the severity of every class
  texts/de.json     per language: notice and the titles and meanings of the classes
data/devices.json   the devices EMS-ESP recognizes (generated from its device list, used by the editor)
index.json          the brands and languages (generated, read by the editor); per brand also "products" (product ids) and "names" (device names) of its groups of devices, so a program can suggest the pack that fits a device
packs/<brand>/      the packs for the Web UI, one folder per manufacturer (generated)
```

- **Every entry exists once.** `applies` says where an entry is used: `"buderus"` is the main list of the brand, `"buderus:hp-cs7800i-lw"`
  a group of devices (scope) of the brand. The same text for another brand or device is **not** a second entry: the
  token of that brand or group is added to `applies` ("also valid for"). `node tools/validate.mjs` fails when two entries
  have the same code, additional code, class and text, and when a brand uses an entry in two of its lists. The same code
  with a *different* meaning (another series) stays a separate entry (a variant). A class used by an entry must exist in
  every brand that uses the entry. The pack of a brand is made of the entries whose `applies` names the brand.
- **Class alias**: a class in `brand.json` can list the older classes it replaces (`"V": {"severity": "error", "alias": ["0", "2", "4", "6"]}`). `tools/review.mjs` treats a manual's class and its alias as the same class when it compares a new manual with the entries. Groups of devices that several brands share (same id) must be defined the same in every brand; `validate.mjs` checks that.
- **Keys**: every entry has a key that never changes and is never used twice: the code and the number, in lower case
  (`a11-1039`; `0a` for a message without number; characters other than a-z and 0-9 in the code become `_`). A second
  entry with the same code and number (another fault under the same message) gets `-v` and six characters of a hash of
  its first title and class (`h06-1016-v3fa9c2`). The key is chosen when the entry is created and is not changed when
  the code, the class or the text are corrected, because the texts of all languages refer to it. Because the key comes
  from the content, two people who add different entries at the same time cannot get the same key (the older numbered ids
  such as `b-0285` caused conflicts).
- **Texts**: `entries/texts/<lang>.json` has the texts of the entries, `brands/<brand>/texts/<lang>.json` is `{ "lang", "notice", "classes": { id: {title, meaning} } }`.
  `"machine": true` on an entry marks a machine translation that nobody has reviewed. Editing the text removes
  the mark.
  `"from"` on a machine translation is six characters of a hash of the original text it was translated from. When the
  original text is corrected later, the hash no longer fits: the pack then shows the original text instead of the old
  translation (flag `f`), `validate.mjs` lists these as OUTDATED, and `translate.mjs export` offers them again.
- **Default language**: the language of `default` in `brand.json` has every text; the other languages may have
  fewer.
- **Build**: `node tools/build.mjs` writes the packs and `index.json`; `node tools/build.mjs --check` fails when
  A group of devices in a pack gets `"manual"` (the link of the manual from `sources.json`) when that is known; programs may show it as a link to the original.
  the files in the repository are out of date. `node tools/validate.mjs` checks the source files and the packs.
- **Editor**: the Fault Code Editor of the EMS-ESP documentation shows and edits the source files in a browser: https://docs.emsesp.org/faultcode-editor
  (guide: https://docs.emsesp.org/Adding-Faultcodes; its source is `src/components/FaultCodeEditor` in emsesp/docs). One entry per line
  in the files makes a changed text one changed line in a pull request.
- **Translations by sentence**: `node tools/lines.mjs export <brand>` writes every different sentence of a list once, in
  files of 100; a translator (a person, a website or an AI chat) fills the matching `.tr.json` files, and
  `node tools/lines.mjs compose <brand>` puts the entries together again as machine translated texts. Long lists repeat
  a lot, so this is faster and consistent. Line breaks inside a text are not kept in the translations.
- **Translations**: `node tools/translate.mjs status` shows how much of every language is translated.
  `export <brand> <lang>` writes the missing texts into files for a translator (a person, a website or an AI
  chat), `import <file>` adds the answers to `texts/<lang>.json`, marked as machine translated unless
  `--reviewed` is given. It never replaces a text that a person wrote. No key and no internet access is needed.
- **More brands and devices**: see [docs/PLAN.md](docs/PLAN.md).
- **One list that includes others** (`"extends": ["buderus"]` in `brand.json`): a user installs one pack per brand, so a brand
  that shares its table with another can include the other list. The pack of the brand (`nefit.nl.json`) then has its own
  entries first and the entries of the base list after them; an entry of the brand replaces the entry of the base list
  with the same code and number. The classes and groups of devices of a base list are named `<base>:<id>` in the pack,
  and a base entry keeps the language of its own list (marked `"f"` when the pack has another language). The `version`
  of the pack is the newest of all lists, so a change in the base list is an update of the pack.
- **Devices in `brand.json`** (optional): `"devices": [{ "p": 999, "name": "...", "type": "Boiler" }]` are devices that
  people added in the editor because they are not in `data/devices.json` (yet). They can be chosen for a group of
  devices like the others.
- **Suggestions**: the editor sends changes as an issue with a block of JSON (`format` 1: `brand`, `source`,
  `changes` with `op` `add`/`edit`/`remove`, `code`, `add`, `type`, `devices` (product ids), `group`, `texts`, and
  `newDevices`). `node tools/apply-suggestion.mjs <file>` applies it after checking every value; it never accepts a new
  manufacturer, unknown types, or text longer than 20000 characters.
