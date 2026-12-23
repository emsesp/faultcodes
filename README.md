# EMS-ESP fault code packs

Explanations of fault codes (what a code means, the possible cause and what to do) for the
[EMS-ESP](https://github.com/emsesp/EMS-ESP32) Web UI. They are not part of the firmware: you download the
pack of your manufacturer and language and drop the file on the *Download/Upload* page of the Web UI
(*Settings*). The gateway stores it without a restart; after that every browser shows the explanations, also without
internet. The installed packs are listed in the System menu under *Maintenance & faults*.

**A code has no explanation, or the explanation is wrong? [Open the form "A code has no explanation"](https://github.com/emsesp/faultcodes/issues/new?template=missing-code.yml).** It is the quickest way for a single code: fill in the fields and send it, you only need a free GitHub account.

**Look a code up first: [Fault code lookup](https://docs.emsesp.org/faultcode-lookup).** It shows which codes the lists explain, and where each text comes from. Every entry has a button to report a problem with it, and a button "Applies to my device too" for when the explanation of another brand is also right for your device. Both open the form with the fields filled in.

Several codes, a new language or a whole manual: [the editor](https://docs.emsesp.org/faultcode-editor) works in your browser, without programming. How it works: [Adding Fault Codes](https://docs.emsesp.org/Adding-Faultcodes).

## No warranty

**The explanations are provided as they are, without any guarantee that they are correct or complete.**
Fault codes and remedies change between product generations and software versions, and mistakes are possible,
because the data was taken from the manufacturers' documents by hand and with scripts, and mistakes can remain. Use them at your own risk and always follow the documentation of
your product and a qualified installer. The texts remain the property of their manufacturers; see [NOTICE.md](NOTICE.md). The manuals the lists are made from, with links, are in [MANUALS.md](MANUALS.md).

## Packs

| Manufacturer | Entries | Version | Languages (download) |
| --- | --- | --- | --- |
| Buderus (incl. heat pumps CS5800i/6800i/8800i AW, WLW176i/186i, WLW MBE+, CS7000i AW, WLW196i, CS7800i LW, WSW196i.2; boiler GB172i.2) | 1768 | 2026-12-23.2 | [de (original)](packs/buderus/buderus.de.json), [en](packs/buderus/buderus.en.json), [nl](packs/buderus/buderus.nl.json) |
| Bosch (heat pumps Compress 5800i/6800i/8800i AW, Compress 7000i AW, Compress 7800i LW; boilers Condens 5000 W ZSB 30-2 A, ZWB 37-2 A, Condens 8000iF) | 588 | 2026-12-23.2 | [de (original)](packs/bosch/bosch.de.json), [en](packs/bosch/bosch.en.json), [nl](packs/bosch/bosch.nl.json) |
| Junkers (Cerapur ZSB/ZWB ..-4C) | 65 | 2026-11-28 | [de (original)](packs/junkers/junkers.de.json), [en](packs/junkers/junkers.en.json), [fr](packs/junkers/junkers.fr.json), [hu](packs/junkers/junkers.hu.json), [nl](packs/junkers/junkers.nl.json), [pl](packs/junkers/junkers.pl.json), [sk](packs/junkers/junkers.sk.json) |
| Nefit (ProLine HRC, and the Buderus list) | 1787 | 2026-12-23.2 | [nl (original)](packs/nefit/nefit.nl.json), [de](packs/nefit/nefit.de.json), [en](packs/nefit/nefit.en.json) |
| Worcester (Greenstar CDi Classic) | 16 | 2026-11-28 | [en (original)](packs/worcester/worcester.en.json), [de](packs/worcester/worcester.de.json), [fr](packs/worcester/worcester.fr.json), [hu](packs/worcester/worcester.hu.json), [nl](packs/worcester/worcester.nl.json), [pl](packs/worcester/worcester.pl.json), [sk](packs/worcester/worcester.sk.json) |

The language marked *original* is the one of the manufacturer's document. The other languages are **machine translated
drafts** (the Web UI shows a hint) until somebody who speaks the language has reviewed them; the editor is the way to correct them.
The Nefit pack contains the Buderus list after its own entries, because both brands share one table (see [FORMAT.md](FORMAT.md)).
The version is the date of the list; compare it with the version shown in the Web UI (*Fault code packs*) to see whether a newer file is here.

Download the file from the [latest release](https://github.com/emsesp/faultcodes/releases/latest) (every pack is attached to it), or use the download button of GitHub ("Download raw file") on the file here, to save it, then drop it on the *Download/Upload* page of the Web UI.
A pack is only used for devices of its manufacturer, because the same code can mean something else for
another one. For a brand whose series have different tables, entries can be limited to a series (scope), and a pack
can name more brands that share its table.

Some devices send no brand (EMS-ESP shows an empty brand): set it on the *Customizations* page of the Web UI (select the
device, *Rename*), otherwise the pack of the manufacturer is not used for that device.

More manufacturers are planned; how we get their codes and texts is in [docs/PLAN.md](docs/PLAN.md).

## Contributing

Everybody can help: add a missing code, fix a text, translate, or start the list of another manufacturer. You do
not need to program anything.

**One code (the easy way): [the form "A code has no explanation"](https://github.com/emsesp/faultcodes/issues/new?template=missing-code.yml)**

Fill in the brand, the device and its product id (as the Devices page of the Web UI shows them), the code and additional code
from the Dashboard, what the display or the manual says, and where the text comes from. Say whether the code has no
explanation, the explanation is wrong, it is missing in your language, or the explanation of another brand also applies to your device (then name that brand, code and additional code). You need a free GitHub account. The maintainers
check every suggestion before it is used. Please do not send complete PDFs: only texts from the display or the manual of your
own device, or from a public manual (a link is enough), see NOTICE.md.

**Several codes, translations or a new manufacturer: [the editor](https://docs.emsesp.org/faultcode-editor)** (a page of the EMS-ESP documentation, see [Adding Fault Codes](https://docs.emsesp.org/Adding-Faultcodes))

1. Press *Open the lists*. Search your code, or press *Add a code*.
2. Write what the display shows, how serious it is, and what it means. Choose the **devices** the code is for from
   a list (and add a device that is missing: it stays in the list for the next person).
3. On the tab *Send* say where the texts come from and press *Send my changes on GitHub*. GitHub opens with your
   suggestion filled in; you press one more button. You need a free GitHub account.

Your work stays in your browser until you send it, also if you close the page. A suggestion is checked by the
maintainers before it is used. The texts must be ones you may share: from the display or the manual of your own
device (see NOTICE.md).

**For maintainers**

- A suggestion from the editor is an issue with a data block. Copy the text of the issue into a file and run
  `node tools/apply-suggestion.mjs <file> --dry-run`, then without `--dry-run`. It refuses what is wrong, adds the
  codes, texts, groups of devices and new devices, and asks for nothing else. Look at `git diff`, then
  `node tools/validate.mjs` and `node tools/build.mjs`, and commit. (A new manufacturer comes as files: the editor can
  save them into a clone of the repository.)
- A suggestion gets a comment from the workflow `compare-suggestions.yml`: which of its codes exist already (in any brand),
  which differ, which are new. For a whole manual (a suggestion file with many codes) `node tools/review.mjs <file>`
  opens a page with old and new text side by side and a clear choice for each case; `--apply` then takes the decisions
  into the lists without copying anything that exists already (see the head of the tool).
- Every entry has a key made of its code and number (`a11-1039`), see FORMAT.md. A machine translation notes the text it was
  made from, so a translation of a text that was corrected later is not shown any more (and is offered for translation again).
- `MANUALS.md` (written by `node tools/manuals.mjs`) lists the manuals the lists are made from; `sources.json` has the data.
- You can also work with the files by hand: they are in `entries/` and `brands/<brand>/` (see [FORMAT.md](FORMAT.md), section 10).
  You do not need to change `packs/`: they are built with `node tools/build.mjs`.
- Translations: the missing texts of a language can be exported, translated with any tool or by a person, and
  imported (`node tools/translate.mjs`, or sentence by sentence with `node tools/lines.mjs` for long lists; see
  FORMAT.md). Imported machine translations are marked until someone reviews them.
- The list of devices in the editor (`data/devices.json`) comes from EMS-ESP:
  `node tools/devices.mjs` (downloads the current device_library.h of EMS-ESP32). The workflow `devices.yml` checks it
  every week and opens a pull request when EMS-ESP knows new devices; `validate.mjs` fails when a group of devices uses
  a product id that is not in the list.
- Check before you commit:

  ```
  node tools/validate.mjs
  node tools/build.mjs --check
  ```

  `validate.mjs` also checks the size of the packs: the gateway accepts 256 KB compressed, so a pack above 180 KB is a
  warning and above 240 KB an error. It refuses entries that are the same twice (same code, additional code, scope,
  class and text).

## Using the packs elsewhere

Packs are plain JSON and can be hosted on any web page or repository. The Web UI of EMS-ESP links to a list
of packs; the packs of other lists work the same way as long as they follow [FORMAT.md](FORMAT.md).
