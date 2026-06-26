# Agnes AI Image Workflow

The comic library is generated in two stages:

1. Generate all book text, HTML, vocabulary annotations, per-page word lists, and image prompts.
2. Generate panel images with Agnes after the text books are verified.

Do not commit or store the Agnes API key in this repository.

## Generate Books

```bash
node scripts/generate_comics.js
```

This currently generates:

- `index.html`
- `books/*.html`
- `ai-image-prompts/*.json`
- `assets/comics/<book-slug>/`

Current set: 9 books, 30 pages per book, 6 panels per page, 1620 total image prompts.

## Validate Image Jobs

Preview planned jobs without calling Agnes:

```bash
AGNES_API_KEY="your-key" node scripts/generate_agnes_images.js --book all --all --dry-run
```

Preview a small batch:

```bash
AGNES_API_KEY="your-key" node scripts/generate_agnes_images.js --book all --pages 1 --limit 9 --dry-run
```

## Generate Images

Generate one page for one book:

```bash
AGNES_API_KEY="your-key" node scripts/generate_agnes_images.js --book blue_ticket --pages 1 --size 768x512
```

Generate page 1 for every book:

```bash
AGNES_API_KEY="your-key" node scripts/generate_agnes_images.js --book all --pages 1 --size 768x512
```

Generate all images for one book:

```bash
AGNES_API_KEY="your-key" node scripts/generate_agnes_images.js --book blue_ticket --all --size 768x512
```

Generate the full library only after a small batch succeeds:

```bash
AGNES_API_KEY="your-key" node scripts/generate_agnes_images.js --book all --all --size 768x512
```

The HTML checks for image files at `assets/comics/<book-slug>/page-XX-panel-YY.*`. Missing images are shown as styled text placeholders, so books remain readable before Agnes generation finishes.
