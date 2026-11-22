# EMS-ESP fault code packs

Explanations of fault codes (what a code means, the possible cause and what to do) for the
[EMS-ESP](https://github.com/emsesp/EMS-ESP32) Web UI. They are not part of the firmware: you download the
pack of your manufacturer and language and install it on the gateway from a file (*System menu >
Maintenance & faults > Fault code packs > Install from a file*). After that every browser shows the
explanations, also without internet.

## No warranty

**The explanations are provided as they are, without any guarantee that they are correct or complete.**
Fault codes and remedies change between product generations and software versions, and mistakes are possible,
because the data was transcribed by hand. Use them at your own risk and always follow the documentation of
your product and a qualified installer. The texts remain the property of their manufacturers; see [NOTICE.md](NOTICE.md).

## Packs

| Manufacturer | Language | Entries | Version | Download |
| --- | --- | --- | --- | --- |
| Buderus | Deutsch (`de`) | 1160 | 2026-11-22 | [buderus.de.json](packs/buderus.de.json) |

Use the download button of GitHub ("Download raw file") to save the file, then install it in the Web UI.
A pack is only used for devices of its manufacturer, because the same code can mean something else for
another one.

## Contributing

New manufacturers, new languages and corrections are welcome as pull requests.

- The file format is described in [FORMAT.md](FORMAT.md). Name the file `<brand>.<lang>.json`, with the
  brand in lower case as the devices report it.
- A translation has the same codes as the original and only the texts change.
- Say in `source` where the texts come from, and make sure you may share them.
- Check your file before you send it:

  ```
  node tools/validate.mjs
  ```

## Using the packs elsewhere

Packs are plain JSON and can be hosted on any web page or repository. The Web UI of EMS-ESP links to a list
of packs; the packs of other lists work the same way as long as they follow [FORMAT.md](FORMAT.md).
