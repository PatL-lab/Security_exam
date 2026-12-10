# CompTIA Security+ V8 (SY0-801) Study Guide

An interactive study guide for the **CompTIA Security+ V8 (`SY0-801`, Exam Objectives v2.0)** certification, built with zero-build Vanilla HTML, CSS, and ES Module JavaScript.

## Features

- **Welcome & Overview Page**: Highlights all 5 official exam domains and their exam weightings.
- **Dedicated Per-Domain Pages**: Collapsible sections displaying verbatim official exam objectives and sub-topics.
- **Local Progress Tracking**: Persists objective study completion state in browser `localStorage`.
- **Dark / Light Theme Toggle**: Switch cleanly between dark and light reading themes.
- **Professor Messer Video Course**: Integrated `SY0-701` video links mapped by topic under each matching `SY0-801` objective.
- **Markdown-Ready Notes Architecture**: Drop-in `content/` directory prepared for rich per-objective study notes.

## Directory Layout

```text
security-plus-study/
├── index.html                  # Welcome / overview page
├── sections/                   # Per-domain study pages
├── assets/                     # Stylesheets (CSS) and ES module scripts (JS)
├── data/                       # JSON exam objective definitions by domain
├── content/                    # Markdown study notes & authoring guide
│   ├── README.md
│   └── _template.md
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Pages deployment workflow
├── .gitignore
├── .nojekyll
└── README.md
```

## Preview Locally

Because this site uses ES Modules and `fetch()` to load domain data and Markdown notes, it must be served over HTTP rather than opened directly via `file://`.

From the repository root, run:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Adding Learning Content

Study notes can be added incrementally per exam objective in Markdown without modifying application code. See [`content/README.md`](content/README.md) for file naming conventions, JSON configuration (`hasNotes` and `notesFile`), and supported Markdown syntax.

## Deploying to GitHub Pages

- **GitHub Repository**: [`PatL-lab/Security_exam`](https://github.com/PatL-lab/Security_exam)
- **Live Site (GitHub Pages)**: `https://patl-lab.github.io/Security_exam/`

### 1. Connect and Push to GitHub

Link and push your local `main` branch to the repository:

```bash
git remote add origin https://github.com/PatL-lab/Security_exam.git
git push -u origin main
```

### 2. Enable GitHub Pages

1. Open [`PatL-lab/Security_exam`](https://github.com/PatL-lab/Security_exam) on GitHub and navigate to **Settings -> Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions** to deploy automatically using [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) on every push to `main` (or via manual `workflow_dispatch`).
   - Alternatively, you can choose **Deploy from a branch** and select `main` with `/ (root)` as the folder.
