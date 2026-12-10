# Study Notes Authoring Guide

This directory stores optional Markdown study notes for each CompTIA Security+ V8 (`SY0-801`) exam objective.

## Adding Study Notes

1. **Create the Markdown file** at `content/domain-<n>/<objective-id>.md` (for example, `content/domain-1/1.1.md` or `content/domain-2/2.6.md`).
2. **Start from the template** by copying [`content/_template.md`](_template.md).
3. **Enable rendering in the UI** by opening the corresponding `data/domains/domain-<n>.json` file and updating that objective's entry:
   - Set `"hasNotes": true`
   - Ensure `"notesFile": "content/domain-<n>/<objective-id>.md"` matches the path to your Markdown file.

## Supported Markdown Syntax

The built-in client-side Markdown renderer supports the following safe subset of Markdown:

- **Headings**: `#` (H1), `##` (H2), `###` (H3)
- **Paragraphs**: Standard text blocks separated by blank lines
- **Emphasis**: `**bold**` and `*italic*`
- **Code**: Inline `` `code` `` and fenced code blocks (```` ``` ````)
- **Lists**: Ordered (`1.`, `2.`, ...) and unordered (`-`, `*`) lists
- **Blockquotes**: Lines prefixed with `>`
- **Links**: External HTTPS links using `[link text](https://...)`
