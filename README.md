# Khmer Helper

A Chrome / Edge extension that helps Khmer speakers learn English and IT vocabulary while taking online courses (Cisco Networking Academy, Coursera, YouTube, or any website).

Select an English word or short sentence on any page and a side panel shows the **Khmer translation**, the **meaning** (in Khmer, English, or both), **pronunciation**, an **example sentence**, and the sentence you selected it from. A built-in **tech glossary** of 500+ terms gives accurate Khmer for IT words, where general translators are often wrong.

| | |
|---|---|
| **Version** | 1.12.0 |
| **Platform** | Chrome / Edge 114 or newer (Manifest V3, Side Panel API) |
| **Accounts / API keys** | None needed |
| **Price** | Free, no ads, no tracking |

---

## Contents
1. [Features](#features)
2. [Install](#install)
3. [How to use](#how-to-use)
4. [How it works](#how-it-works)
5. [Glossary](#glossary)
6. [Settings](#settings)
7. [Privacy](#privacy)
8. [Data storage](#data-storage)
9. [Permissions](#permissions)
10. [Project structure](#project-structure)
11. [Development guide](#development-guide)
12. [Limitations](#limitations)
13. [Troubleshooting](#troubleshooting)

---

## Features

- **Instant lookup**: select text on any page; the side panel opens by itself.
- **Khmer translation** for words and sentences (up to 300 characters).
- **Tech glossary** with 2,724 terms in 20 categories, shown instead of machine translation.
- **Abbreviations**: look up `DNS` or `Domain Name System` and see both forms. 608 terms have a full and/or short form.
- **Dictionary data**: pronunciation text, part of speech, English meanings, and an example, each with a Khmer version of the meaning.
- **Richer results (1.9.0)**: an example sentence in English and Khmer; a human-checked Khmer meaning (`kmDef`) used instead of machine translation; abbreviations show how to say the letters (DNS = D N S) with a Khmer reading and a button to hear it; words that are also in the glossary show an "Everyday English" meaning next to the tech one; selecting a sentence shows each word as a tap-to-look-up chip (the sentence becomes the context); context is now captured for phrases of up to 8 words. The meaning that fits the sentence you are reading moves first and is marked "Fits this page" (for example *a loaded truck* = adjective, *to load* = verb); when the sentence gives no clear signal, the dictionary order is kept.
- **Listen**: text-to-speech with adjustable speed.
- **Glossary manager**: search, filter by category, add, edit, delete with undo, restore, select many, import / export as JSON, and **Save to glossary.js** to write your changes into the project file.
- **Right-click translation** as a backup when the selection button does not appear.
- **Works inside iframes** and open shadow roots, where many course platforms place their content.
- **Soft Glass design, two styles**: **Ember** (warm paper under frosted glass) and **Stitch** (cool grey canvas, pill shapes, flat ink buttons), each in light, dark or auto mode with four accent colours. Stitch adds a background pattern (8 choices, size and strength) and a cursor spotlight. The side panel, the full page and the on-page card all follow your choice.

## Install

Khmer Helper is installed as an unpacked extension.

1. Unzip the `khmer-helper` folder.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `khmer-helper` folder (the one that contains `manifest.json`).
4. Reload any course page that was already open.

To update, replace the folder contents and click the reload icon on the extension card.

## How to use

1. **Select** an English word or short sentence on any page.
2. The **side panel opens automatically** (you can turn this off in Settings). It shows the result right away, and the full details fill in a moment later.
3. Click the speaker icon to hear it.
4. Click **Add to glossary** (or **Edit in glossary** if the term already exists) to open the term dialog.
5. Click the **toolbar icon** to open the panel at any time. You can also type a word into the panel, or pick one from **Recent**.
6. Open the **Glossary** or **Settings** page from the panel header.

**Backup method:** select text, right-click, then choose **Translate "…" with Khmer Helper**.

**Shortcuts in the Glossary page:** `/` jumps to search, `Esc` clears search or closes a dialog, `Enter` saves the term dialog.

## How it works

```mermaid
flowchart LR
    A[Web page<br/>content script] -- selected text --> B[Background<br/>service worker]
    B -- selection --> C[(session storage)]
    C --> D[Side panel]
    D -- lookup request --> B
    B --> E{In glossary?}
    E -- yes --> F[Built-in or your Khmer]
    E -- no --> G[Google Translate endpoint<br/>then MyMemory]
    B --> H[dictionaryapi.dev<br/>single words only]
    F --> D
    G --> D
    H --> D
```

1. **Content script** (`src/content/`) runs on every page and frame. When you select text (1 to 300 characters, containing a letter) it sends the text, the surrounding sentence, the page title and the URL to the background worker.
2. **Background service worker** (`src/background/`) stores that selection in `chrome.storage.session` and opens the side panel.
3. **Side panel** (`src/pages/panel/`) reads the selection and asks the background worker for a lookup. It first shows a fast Khmer translation, then the full result.
4. **Lookup order**
   - Glossary first (matches the term, its full form, its short form, and simple word forms such as `breaches` to `breach`).
   - If not in the glossary, the text is translated to Khmer by Google's public web endpoint. If Google has not answered after 0.7 s, **MyMemory** is started too and the first good answer wins.
   - Single words also get dictionary data from **dictionaryapi.dev**. English meanings are then translated to Khmer.
5. **Speed**
   - The background worker starts fetching the moment text is selected, while the side panel is still opening.
   - The side panel shows results in stages: glossary (instant), Khmer translation, dictionary meanings, then the Khmer of those meanings.
   - Identical requests are shared (never fetched twice), and the dictionary answer is returned as soon as the best word form is known.
   - Translations and dictionary entries are cached in `chrome.storage.local` (`khCache`, up to 3000 each), so repeat lookups are instant, even after the browser restarts. Changing the glossary does not clear this cache.

## Glossary

The glossary covers Cybersecurity, SOC, Networking, Computer, Certification, Compliance, Cloud, DevOps, Programming, Web, Database, Linux, Windows, AI & Data, Hardware, Cryptography, Mobile, IT Support, Blockchain and Forensics.

- **Built-in terms** live in `src/data/glossary.js`. The app only changes this file when you click **Save to glossary.js** (see below).
- **Your changes** (added terms, edited terms, deleted terms) are first saved in the browser, on top of the built-in list. Anything you do can be undone, and **Reset** restores the original list.
- **Save to glossary.js:** click it in the Glossary page. The first time, pick `src/data/glossary.js` in your project folder and allow editing (the choice is remembered; Chrome may ask again after a restart). The app then changes only the terms you added, edited or deleted. Comments, `NEED KHMER REVIEW` notes and all other terms stay as they are. Before writing it checks the result and writes nothing if something looks wrong. Afterwards, click reload on `chrome://extensions`; your changes are then part of the built-in list and the "Mine" list empties by itself. The small folder button chooses a different file. Needs a Chromium browser (Chrome, Edge).
- **Full form / Short form:** `dns` has the full form *Domain Name System*; `operating system` has the short form *OS*. Selecting either one finds the term.
- **Filters:** category, Built-in, Mine, Deleted, Abbreviations.
- **Import / Export:** your changes are exported as `khmer-helper-glossary.json`. Use it as a backup or to move to another browser.

> The Khmer wording was written for learners and should be reviewed by a native speaker. You can correct any term in the app.

## Settings

All settings save automatically.

| Setting | Options |
|---|---|
| Open panel automatically | On / Off |
| Where translations appear | Side panel / On-page card |
| When I select a word or phrase (On-page card only) | Show icon (default), Pop-up (opens immediately), Do nothing |
| Meaning language | Khmer + English, Khmer only, English only |
| Show example sentence | On / Off |
| Show the sentence you selected | On / Off |
| Text size *(Result content)* | Normal, Large, Larger: scales the Khmer and English text in results, in the side panel and on the page card |
| Style | Ember (default), Stitch |
| Accent colour | Terracotta, Blue, Lavender, Teal (Terracotta is called **Ink** in Stitch) |
| Mode | Auto (follows system), Light, Dark |
| Background pattern *(Stitch only)* | Dots, Grid, Rectangles, Cubes, Hexagons, Crosses, Diagonal, None |
| Pattern size *(Stitch only)* | 12 to 64 px |
| Pattern strength *(Stitch only)* | Soft, Normal, Bold |
| Cursor spotlight *(Stitch only)* | On / Off |

The side panel header also has a **quick mode button** (half-circle, sun or moon icon) with a small menu: Auto, Light, Dark. It changes the same Mode setting as Settings, so the two always agree.

**Reset appearance** (Settings → Appearance) restores only the look; **Reset to defaults** restores every setting.
| Speech speed | Slow 0.7×, Normal 0.85×, Fast 1× |

## Privacy

Khmer Helper has **no server, no account, no analytics and no ads**. Everything it saves stays in your browser.

**What is sent over the internet**

| Data | Sent to | When |
|---|---|---|
| The **text you select** | `translate.googleapis.com` (Google), and `api.mymemory.translated.net` if Google fails | Only when the text is **not** found in the glossary |
| A **single selected word** | `api.dictionaryapi.dev` | Only for single English words |
| English dictionary definitions | Google / MyMemory (to produce the Khmer meaning) | After a dictionary lookup |

**What is not sent:** the surrounding sentence, page title, page URL, your glossary and your settings. These stay on your device.

Fonts and icons are bundled inside the extension, so loading them makes **no network request** and no font provider sees which pages you visit.

**Please do not select private or confidential text** (passwords, personal data, internal documents). Terms found in the built-in glossary are answered locally without any network request, but anything else is sent to the services above.

The extension reads page text only when you **select it**. It does not read, record or upload your browsing history or page contents.

Each service has its own privacy policy. Google's translate endpoint used here is unofficial and free.

## Data storage

Data is stored with the Chrome storage API, only on your device. Removing the extension deletes it.

**`chrome.storage.local`** (persists)

| Key | Contents |
|---|---|
| `glossaryUser` | Terms you added or edited |
| `glossaryHidden` | Built-in terms you deleted |
| `glossarySavedSig` | Fingerprint of the changes last saved to glossary.js (to show what is still unsaved) |
| `khCache` | Cached translations and dictionary entries (makes repeat lookups instant) |
| `mode`, `onPage`, `autoOpen`, `lang`, `showExample`, `showCtx` | Behaviour settings |
| `skin`, `accent`, `theme`, `bg`, `bgSize`, `bgStrength`, `bgSpot`, `rate` | Appearance and speech settings |

**`chrome.storage.session`** (cleared when the browser closes)

| Key | Contents |
|---|---|
| `selection` | The latest selected text, its sentence, page title and URL |
| `recent` | The last 12 lookups shown in the panel |
| `glossaryDraft` | A term being prepared for the glossary dialog |

To back up your glossary, use **Export** in the Glossary page.

## Permissions

| Permission | Why it is needed |
|---|---|
| `storage` | Save your glossary, settings and the current selection |
| `sidePanel` | Show results in the browser side panel |
| `contextMenus` | Right-click **Translate "…"** menu |
| Host: `translate.googleapis.com` | Khmer translation |
| Host: `api.mymemory.translated.net` | Fallback translation |
| Host: `api.dictionaryapi.dev` | English dictionary data |
| Content script on `<all_urls>` | Detect text you select on any page and in any frame |
| Web accessible resources (`src/fonts/`) | Lets the on-page card load the bundled fonts and icons. Uses `use_dynamic_url`, so a website cannot easily detect that the extension is installed |

## Project structure

```
khmer-helper/
├── manifest.json              Extension config (entry points)
├── README.md
├── icons/                     Toolbar / store icons (16, 48, 128)
├── docs/
│   └── glossary-review.csv    generated by tools/audit-glossary.js: what a Khmer speaker should check
├── tools/
│   ├── build-shadow.js        rebuilds ember-glass-shadow.js (add --check to verify)
│   └── audit-glossary.js      checks src/data/glossary.js and writes docs/glossary-review.csv
└── src/
    ├── background/            Service worker
    │   └── background.js        lookup, translation, side panel, context menu
    ├── content/               Runs inside web pages
    │   └── content.js           selection detection and on-page card
    ├── core/                  Logic shared by every part (no UI)
    │   ├── shared.js            storage, glossary save / delete, helpers
    │   ├── glossary-file.js     writes your changes into data/glossary.js (file picker)
    │   └── settings.js          settings helpers
    ├── data/
    │   └── glossary.js          built-in tech glossary (changed only by "Save to glossary.js")
    ├── ui/                    Shared UI code and styles
    │   ├── kh-ui.js / .css      rows, badges, toast, dialogs
    │   ├── glossary-ui.js       Glossary page (add / edit / delete / import)
    │   ├── render.js            result rendering (panel + on-page card)
    │   └── khmer.css            Khmer font fallback
    ├── fonts/                 Bundled fonts + icon font (fonts.css, fa.css, .woff2)
    ├── design-system/         Soft Glass (Ember + Stitch skins)
    │   ├── ember-glass.css / .js   base: tokens, Ember skin, components, motion
    │   ├── skin-stitch.css         the Stitch skin (load after ember-glass.css)
    │   ├── appearance.js           saved settings -> <html> attributes (pages and on-page card)
    │   ├── early.js                applies the saved look before first paint (pages only)
    │   ├── spotlight.js            cursor spotlight for the Stitch pattern
    │   └── ember-glass-shadow.js   GENERATED for the on-page card: run tools/build-shadow.js
    └── pages/
        ├── app/                 full-page app (Glossary, Settings)
        └── panel/               side panel
```

**Where to change things:** glossary words in `src/data/`, shared logic in `src/core/`, shared look in `src/ui/`, page-specific code in `src/pages/<page>/`.

## Development guide

No build step or dependencies. Edit the files, then click reload on `chrome://extensions`.

- **Add or fix built-in terms:** edit `src/data/glossary.js`. Format:
  `"term": { km: "Khmer", en: "Simple English meaning", cat: "Category", full: "Full form", short: "Short form", kmDef: "Khmer of the meaning", ex: "Example sentence", exKm: "Khmer of the example", say: "Khmer reading" }`
  (`full`, `short`, `kmDef`, `ex`, `exKm`, `say` are optional; anything left empty is machine-translated or generated, except `say`). Abbreviations get a letter reading made automatically (D-N-S); acronyms said as words (NAT, RAM, LAN...) are listed in `LH.SAID_AS_WORD` in `src/core/shared.js`. Please have a Khmer speaker check the generated letter names.
- **Change the translation services:** edit the `TRANSLATORS` list in `src/background/background.js`. They are tried in order.
- **Change the look:** the look is a set of attributes on `<html>`: `data-skin` (omit = Ember, or `stitch`), `data-accent` (`terracotta|blue|lavender|teal`), `data-theme` (omit = follow the system, or `light|dark`), plus `data-bg`, `data-bg-strength`, `data-bg-spot` and `--dot-size` for the Stitch pattern. `src/core/settings.js` reads them from `chrome.storage.local` and applies them with `SGAppearance.apply()`. Ember tokens and accents are in `ember-glass.css`; Stitch tokens and accents are in `skin-stitch.css`.
- **Add an accent or a pattern:** an accent needs one block per skin (copy the blue one). A pattern needs one `[data-bg="x"]` rule in `skin-stitch.css`, its value in `SGAppearance.OK.bg`, and one `sg-tile` in `app.html`. Keep all colours as tokens; a new fixed colour gets its own token.
- **After editing `ember-glass.css` or `skin-stitch.css`:** run `node tools/build-shadow.js` (Node 16+, no dependencies). It writes `ember-glass-shadow.js`, the copy the on-page card uses, and leaves out the page-only rules between the `@page-only` markers. `node tools/build-shadow.js --check` exits with an error if the file is stale.
- **Debugging:** inspect the service worker from the extension card on `chrome://extensions`. Right-click inside the side panel and choose **Inspect** for the panel.
- **Fonts:** bundled in `src/fonts/`, so the extension works offline and makes no font requests. Plus Jakarta Sans (English, Ember), DM Sans (English, Stitch), Kantumruy Pro (Khmer), JetBrains Mono (numbers) and Noto Sans Khmer (Khmer fallback) come from the `@fontsource` packages (SIL Open Font License). Icons are a subset of Font Awesome Free 7.3.1 (icons CC BY 4.0, font SIL OFL) containing only the icons the code uses. `fonts.css` declares the fonts for every page; `fa.css` declares the icon classes for the side panel and app page (the on-page card defines its own few glyphs in `content.js`). **If you use a new icon**, add its class to `fa.css` and its glyph to the font subset (regenerate `fa-solid-subset.woff2` with fontTools' `subset` from `fa-solid-900.woff2`, keeping the codepoints already in the current subset plus the new one; look the codepoint up in the Font Awesome `css/all.css`).

## What's new in 1.12.0

- **Quick mode switch in the side panel.** An icon in the panel header shows the current mode and opens a three-option menu (Auto, Light, Dark). It works from the keyboard (Enter or Down arrow opens it, arrows and Home/End move, Escape closes and returns focus). It is the same `theme` setting as Settings → Appearance → Mode.
- The Settings page now repaints its controls when the look is changed somewhere else, such as that menu, instead of showing stale choices.

## What's new in 1.11.0

- **A much faster Glossary.** Rows are drawn as you scroll instead of all 2,724 at once: about 80 rows (1,800 page elements) at the start instead of 47,000, and a search keystroke takes about 30 ms instead of 0.2 to 1 s. Results, order and counts are identical to 1.10.0. Selecting terms no longer redraws the list, and after deleting or editing a term you stay where you were.
- **Text size** setting (Normal, Large, Larger) for results.
- **Clearer "Show more meanings"** button with a chevron, and Khmer text is now marked `lang="km"` everywhere (screen readers, font choice). Caption words like "Meaning · អត្ថន័យ" no longer apply capital letters and letter-spacing to the Khmer.
- **The "new term" highlight** in the Glossary now survives the second redraw that saving causes.
- **`tools/audit-glossary.js`** checks the glossary for broken Khmer text (empty fields, invalid character order, stray spaces), mismatched example pairs, duplicate Khmer for different terms and letter readings that may be wrong. It finds problems of form only; it cannot judge whether a translation is correct. Current glossary: 0 problems of form, 97 items listed in `docs/glossary-review.csv` for a Khmer speaker.

## What's new in 1.10.0

- Soft Glass design system: the new **Stitch** style next to **Ember**, with a full Appearance section in Settings (style, accent, mode, background pattern, size, strength, spotlight, Reset appearance).
- The on-page card now follows dark mode. Before, it stayed light even when the system or the Mode setting was dark.
- Accent borders and highlights stay visible in dark mode under every accent, including Stitch's Ink.
- Colour literals replaced by tokens; `tools/build-shadow.js` replaces the hand-edited generated stylesheet.
- New bundled font (DM Sans) and six new icons.

## Reviewing the glossary

Run `node tools/audit-glossary.js` (Node 16+) after editing `src/data/glossary.js`. It prints a summary and writes `docs/glossary-review.csv` (opens in Excel or Google Sheets). Add `--fail` to make it exit with an error if there is a "bug" finding.

| Severity | Meaning |
|---|---|
| bug | Wrong in form: fix it (empty field, invalid Khmer character order, stray spaces, example without a pair) |
| review | A Khmer speaker should look: the same Khmer for two different terms, an example with no Khmer, a term that may be said as a word (CISA, SATA, regex) but is read letter by letter |
| info | For awareness |

To fix a letter reading, add the term to `SAID_AS_WORD` in `src/core/shared.js`, or give the term its own `say`.

## Limitations

- Machine-translated Khmer (translations outside the glossary and the Khmer version of dictionary meanings) can sound unnatural. Always double-check important terms.
- Google's translate endpoint is unofficial and may stop working; MyMemory is the fallback and limits text to 450 characters.
- Needs an internet connection for translations outside the glossary. Glossary terms, fonts and icons work offline.
- Selections longer than 300 characters are ignored.
- Cannot read text inside closed shadow roots, PDFs shown in the browser viewer, or images.
- Chromium browsers only (requires the Side Panel API, Chrome 114+).

## Troubleshooting

| Problem | Fix |
|---|---|
| Nothing happens when I select text | Reload the page once after installing. Check Settings → *Open panel automatically*. |
| Panel does not open by itself | Click the toolbar icon once, or use right-click → **Translate "…"**. |
| No Khmer translation appears | Check your connection. The free translation services may be busy; try again. |
| Icons look like empty boxes | Reload the extension. If you added a new icon, add it to `src/fonts/fa.css` and the font subset (see Development guide). |
| Khmer text looks broken | Reload the extension and the page. If the on-page card still shows system fonts, the website may block extension fonts; the side panel is not affected. |
| Cannot see the Save button in a dialog | Update to this version; dialogs now scroll and keep their buttons visible. |
| My edits disappeared | Edits are stored per browser profile. Use **Export** regularly as a backup. |
