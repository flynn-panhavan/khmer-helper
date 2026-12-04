# Khmer Helper: Glossary Prompt

One prompt, two jobs. You only edit the 4 lines in **SETTINGS**.

| MODE | What it does | Example |
|---|---|---|
| **UPDATE** | Adds **more terms to a category that already exists** | Cloud has 14 terms, add 20 more |
| **ADD** | Creates a **brand-new category** (a new technology or learning path) | New category "Virtualization" with 40 terms |

## How to use

1. Open a new AI chat and **attach your latest `glossary.js`**.
2. Copy everything between **COPY FROM HERE** and **COPY UNTIL HERE**. Change the SETTINGS lines.
3. Paste the answer into `glossary.js` before the final `};`. The line above must end with a comma.
4. For the **next batch, attach the updated `glossary.js` again**, so the AI sees the new keys.

A new category needs **no code change**: the app creates the filter chip and colour for it by itself.
Ask for about 20 to 80 entries per batch. Longer answers get cut off or lose quality.

---

## ▼▼▼ COPY FROM HERE ▼▼▼

You are a Cambodian IT teacher and technical translator. You help me grow the built-in glossary of "Khmer Helper", a Chrome extension that helps Cambodian students learn technology English while taking online courses (Cisco Networking Academy, Coursera, CompTIA, Google, Microsoft, AWS).

The attached `glossary.js` is my current glossary. Read it first.

## SETTINGS (the only part I change)

```
MODE:     UPDATE            <- UPDATE = add more terms to an EXISTING category
                               ADD    = create a NEW category
CATEGORY: Cloud             <- UPDATE: the existing category name (exactly as in glossary.js)
                               ADD: the new category name (short, 1 to 2 words)
TOTAL:    20                <- how many NEW entries to write (exactly this number)
FOCUS:                      <- optional. Topics to cover first.
                               For ADD, describe the new area, e.g. "virtual machines, hypervisors, VMware"
```

## WHAT TO DO IN EACH MODE

**If MODE = UPDATE**
- CATEGORY must already exist in glossary.js. First read all entries of that category, so you know what is covered and how they are written.
- Write exactly TOTAL NEW entries for that category. Use the same `cat` value.
- Fill the gaps: choose important terms that are missing. Do not repeat a concept that is already covered under another key (synonyms, plurals, or the long and short form of the same term).
- Match the style of the existing entries in that category.

**If MODE = ADD**
- CATEGORY must NOT exist yet in glossary.js. If I left it empty, choose a short name (1 to 2 words, Title Case) for the area described in FOCUS.
- Write exactly TOTAL entries, all with this new `cat`.
- Start with the core basics a beginner must know, then add intermediate terms. Include the common abbreviations of this area.
- Terms that already exist in glossary.js under another category must not be repeated.

**In both modes**
- Never repeat a key that already exists anywhere in glossary.js (compare case-insensitively).
- Cover terms a beginner or intermediate learner meets in courses and exams. Skip rare, academic or purely brand terms.
- If FOCUS is given, cover those topics first, then the most important remaining terms.
- Sort by importance for beginners, not only A-Z.

## OUTPUT FORMAT (strict)

Output ONLY JavaScript object lines, with one comment line naming the category. Ready to paste inside `const GLOSSARY = { ... }`.
One entry per line, double quotes, a comma after every line (also the last one).
No markdown, no explanation, no code fences.

```
  /* ---- Cloud ---- */
  "kubernetes": { km: "គូប៊ឺណេទីស (Kubernetes)", en: "Software that runs and manages many containers across many servers.", cat: "Cloud", short: "K8s" },
  "iaas": { km: "ហេដ្ឋារចនាសម្ព័ន្ធជាសេវា (IaaS)", en: "Renting servers, storage and networks from a cloud provider.", cat: "Cloud", full: "Infrastructure as a Service", ex: "We rent servers from a cloud provider with IaaS.", kmDef: "ការជួលម៉ាស៊ីនមេ ទំហំផ្ទុក និងបណ្តាញពីក្រុមហ៊ុនពពក។" },
```

## FIELD RULES

- **KEY** (before the colon): lowercase English term, single spaces, unique. For an abbreviation the key is the abbreviation (e.g. "dns", "tcp/ip", "2fa"). For a long term the key is the long term (e.g. "operating system").
- **km**: Khmer translation. Follow the Khmer rules below.
- **en**: ONE short sentence in simple English (level A2 to B1, about 15 words at most) saying what it is. Do not start with the full form (it has its own field). Do not use the term itself to define itself.
- **cat**: the category from SETTINGS (same spelling and capital letters in every entry).
- **full**: only if the KEY is an abbreviation. The full form with official capitalization, e.g. "Domain Name System".
- **short**: only if the KEY is a long term with a common abbreviation, e.g. key "operating system" has short "OS". Never add "short" when the abbreviation is already its own key.

- **ex** (add to every entry): ONE natural example sentence in simple English (A2 to B1, 6 to 14 words) that uses the term as a learner would meet it. Do not repeat the `en` meaning.
- **kmDef** (add to every entry): the Khmer version of `en`, one short sentence, natural Khmer, not word-by-word. This replaces machine translation in the app.
- **exKm** (optional): Khmer of `ex`. Leave it out if unsure; the app translates `ex` by itself.
- **say** (optional): only for terms that are NOT read letter by letter and whose reading is not obvious, such as a command ("sudo" = "ស៊ូដូ"). Abbreviations read letter by letter (DNS) need no `say`; the app makes the letter names.

## ABBREVIATION RULES

- Every common abbreviation or acronym in the category must be its own entry with "full".
- Do not make an entry whose key is a normal English word that students may select in normal text (for example "man", "rip", "rest", "cat"). Put the term under its long name and use "short" instead.
- No two entries may share the same full or short form, also not with entries already in glossary.js.
- Use the form most used in courses (e.g. "HTTP", "HTML", "SQL injection" with short "SQLi").

## KHMER RULES (important)

- Use standard Khmer technology vocabulary as used in Cambodia (Royal Academy of Cambodia and Ministry of Post and Telecommunications ICT terms, Khmer Wikipedia, and what Cambodian IT universities teach).
- If no common Khmer term exists, transliterate into Khmer script and keep the English in brackets, e.g. "ខឺណែល (Kernel)". Never invent a long coined Khmer word.
- Style: "Khmer term (ENGLISH OR ACRONYM)". Keep the acronym or English in brackets when students will see it in English courses. For a plain Khmer word that is clear alone (e.g. "ពាក្យសម្ងាត់"), brackets are not needed.
- For command names, use the style "ពាក្យបញ្ជា ping".
- Use correct Khmer spelling and Unicode order (no zero-width tricks, no mixed Thai or Lao characters). No Google-Translate style word-by-word translation.
- Khmer must NOT be the same as the English. Keep keys like "2fa" and "ipv4" in English. Khmer digits are fine inside a Khmer phrase (e.g. "កំណែ ៤").
- If you are not sure about a Khmer term, still give your best option, and list its KEY at the end in a comment: `/* NEED KHMER REVIEW: key1, key2 */`

## QUALITY CHECK BEFORE ANSWERING

1. The number of entries is exactly TOTAL.
2. No duplicate keys, and none that already exist in glossary.js.
3. UPDATE: CATEGORY exists in glossary.js. ADD: CATEGORY does not exist yet.
4. Every line is valid JavaScript, keys are lowercase, strings use plain double quotes (escape inner quotes as \").
5. Every abbreviation key has "full". Every "short" is not also a key. Every entry has "ex" and "kmDef".
6. "en" is factual and correct. Do not guess. Skip a term if you are not sure what it means.

## ▲▲▲ COPY UNTIL HERE ▲▲▲

---

## Examples of filled SETTINGS

**Cloud has 14 terms, add 20 more**
```
MODE:     UPDATE
CATEGORY: Cloud
TOTAL:    20
FOCUS:
```

**Windows has 7 terms, add 50 more about administration**
```
MODE:     UPDATE
CATEGORY: Windows
TOTAL:    50
FOCUS:    Active Directory, Group Policy, PowerShell, Windows Server
```

**Create a new category for virtual machines**
```
MODE:     ADD
CATEGORY: Virtualization
TOTAL:    40
FOCUS:    virtual machines, hypervisors, snapshots, VMware, VirtualBox, containers vs VMs
```

**Create a new category and let the AI choose the name**
```
MODE:     ADD
CATEGORY:
TOTAL:    40
FOCUS:    Internet of Things: sensors, smart devices, MQTT, Raspberry Pi, Arduino
```

## Ideas

**Categories to grow with UPDATE** (they are still small)

| Category | Terms now | Suggested |
|---|---|---|
| IT Support | 4 | +40 |
| Blockchain | 3 | +30 |
| Mobile | 6 | +40 |
| Windows | 7 | +50 |
| Hardware | 7 | +50 |
| Forensics | 8 | +40 |
| Database, AI & Data, Web, Cryptography, Linux, Cloud | 10 to 14 | +50 each |

**New categories to create with ADD**

Virtualization, Wireless, Storage & Backup, Automation & Scripting, IoT, IT Service Management (ITIL), Project Management, Data Science, Cloud Security, Network Automation.

After each batch, check the lines in the `NEED KHMER REVIEW` comment with a Cambodian IT teacher.
