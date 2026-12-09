# HealthDeck

A **local-first personal health and chronic condition journal** for [Obsidian](https://obsidian.md). Track medications, lab results with automatic trend sparklines, doctor visits, discharge summaries, referrals, PDF attachments, and flare/symptom logs ? all stored as plain, portable Markdown files with YAML frontmatter inside your vault.

![HealthDeck Overview](https://raw.githubusercontent.com/fjordor-dev/healthdeck/main/assets/overview.png)

## Features

- **Plain Markdown & YAML Storage:** Every medication, lab entry, visit, referral, and symptom check is stored as a standard `.md` file in your vault ? zero proprietary databases and full data ownership.
- **Customizable Multi-Track Condition Filtering:** Create custom condition tracks (e.g., *Crohn's Disease*, *Pancreatitis*, *Joint Pain*, *General*) and assign records to one or multiple tracks simultaneously via YAML lists.
- **Medications & Treatment History:** Track active, paused, and stopped medications with dose, frequency, start/stop dates, next infusion/dose reminders, indication, and stop reasons.
- **Lab Results & Biomarker Trends:** Built-in clinical presets (F-Calprotectin, CRP, P-Amylase, P-Lipase, F-Elastase-1, Hb, Ferritin, Vitamin B12, Albumin, HbA1c, and more) with automatic High/Normal/Low status badges and SVG trend sparklines.
- **Visits, Discharge Summaries & Referrals:** Organize doctor consultations, discharge summaries (*epikris*), imaging/endoscopy exams, and track referral status (*Sent ? Booked ? Completed*).
- **Flare & Symptom Log:** Record daily symptom checks with Bristol Stool Scale (1?7), stool frequency, pain scores, enzyme dosing (e.g., Creon), and automatic **Harvey-Bradshaw Index (HBI)** scoring.
- **Local PDF & Document Attachments:** Attach lab PDFs, discharge letters, or imaging reports directly to any record and open them in a tab with one click.
- **Doctor Summary Export:** Generate a clean, printable Markdown summary filtered by date range (*Last 30 days*, *3 months*, *6 months*, *12 months*, or custom dates) and condition track, complete with a *Questions for the Doctor* checklist.
- **Mobile-Friendly Layout:** Responsive design with a collapsible mobile header (`Hide Menu` / `Show Menu`) for quick logging on phones.

## Screenshots

### Lab Results & Biomarker Trends
![HealthDeck Lab Trends](https://raw.githubusercontent.com/fjordor-dev/healthdeck/main/assets/labs-trend.png)

### Flare & Symptom Log
![HealthDeck Flare Log](https://raw.githubusercontent.com/fjordor-dev/healthdeck/main/assets/flares.png)

### Doctor Summary Export
![HealthDeck Doctor Summary](https://raw.githubusercontent.com/fjordor-dev/healthdeck/main/assets/doctor-summary.png)

## Privacy & Network Usage

HealthDeck is designed strictly for sensitive personal health data:
- **100% Local & Offline:** HealthDeck makes **zero** external network requests and uses **no** third-party APIs or telemetry.
- **Vault-Only File Access:** Reads and writes only within your configured journal and attachment folders inside your Obsidian vault.

## Installation

### From Obsidian Community Plugins
1. Open **Settings ? Community plugins** in Obsidian.
2. Disable Restricted Mode if needed and click **Browse**.
3. Search for **HealthDeck**, click **Install**, and enable the plugin.

### Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/fjordor-dev/healthdeck/releases).
2. Create a folder named `healthdeck` inside `<YourVault>/.obsidian/plugins/`.
3. Copy the three files into that folder and reload Obsidian.

## License

[MIT](LICENSE)

---

## Part of the Deck Suite

A collection of local-first visual library and workflow plugins for Obsidian — vibe-coded with AI assistance.

- **[ReadDeck](https://github.com/fjordor-dev/readdeck)** — Visual book library & built-in EPUB reader
- **[WatchDeck](https://github.com/fjordor-dev/watchdeck)** — Visual movie & TV series library
- **[SpinDeck](https://github.com/fjordor-dev/spindeck)** — Visual music library & listening log
- **[RecipeDeck](https://github.com/fjordor-dev/recipedeck)** — Visual recipe library & kitchen companion
- **[PlantDeck](https://github.com/fjordor-dev/plantdeck)** — Visual indoor plant library & care tracker
- **[GameDeck](https://github.com/fjordor-dev/gamedeck)** — Visual video game library & play log
- **[CollectDeck](https://github.com/fjordor-dev/collectdeck)** — Local-first collection catalog & custom database
- **[HealthDeck](https://github.com/fjordor-dev/healthdeck)** — Local-first personal health journal & medical log
- **[ConfigDeck](https://github.com/fjordor-dev/configdeck)** — Plugin notes, profiles, secret scrubber, diffs & portable vault snapshots
