#!/usr/bin/env node
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PROMPT_DIR = path.join(ROOT, "ai-image-prompts");
const DEFAULT_BASE_URL = "https://apihub.agnes-ai.com/v1";
const DEFAULT_MODEL = "agnes-image-2.1-flash";
const DEFAULT_SIZE = "1024x1536";

function parseArgs(argv) {
  const args = {
    book: null,
    pages: [],
    limit: 0,
    all: false,
    dryRun: false,
    probe: false,
    overwrite: false,
    concurrency: Number(process.env.AGNES_IMAGE_CONCURRENCY || 1),
    timeoutMs: Number(process.env.AGNES_IMAGE_TIMEOUT_MS || 180000),
    model: process.env.AGNES_IMAGE_MODEL || DEFAULT_MODEL,
    baseUrl: process.env.AGNES_BASE_URL || DEFAULT_BASE_URL,
    endpoint: process.env.AGNES_IMAGE_ENDPOINT || "/images/generations",
    size: process.env.AGNES_IMAGE_SIZE || DEFAULT_SIZE,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--book") args.book = argv[++i];
    else if (arg === "--pages") args.pages = parsePages(argv[++i]);
    else if (arg === "--limit") args.limit = Number(argv[++i]);
    else if (arg === "--model") args.model = argv[++i];
    else if (arg === "--base-url") args.baseUrl = argv[++i];
    else if (arg === "--endpoint") args.endpoint = argv[++i];
    else if (arg === "--size") args.size = argv[++i];
    else if (arg === "--concurrency") args.concurrency = Number(argv[++i]);
    else if (arg === "--timeout-ms") args.timeoutMs = Number(argv[++i]);
    else if (arg === "--overwrite") args.overwrite = true;
    else if (arg === "--all") args.all = true;
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--probe") args.probe = true;
    else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function parsePages(value) {
  if (!value) return [];
  const pages = new Set();
  for (const part of value.split(",")) {
    if (part.includes("-")) {
      const [start, end] = part.split("-").map(Number);
      for (let page = start; page <= end; page += 1) pages.add(page);
    } else {
      pages.add(Number(part));
    }
  }
  return [...pages].filter(Number.isFinite).sort((a, b) => a - b);
}

function printHelp() {
  console.log(`Usage:
  AGNES_API_KEY=... node scripts/generate_agnes_images.js --book 01_soraneko_eki --pages 1
  AGNES_API_KEY=... node scripts/generate_agnes_images.js --book all --pages 1
  AGNES_API_KEY=... node scripts/generate_agnes_images.js --book 01_soraneko_eki --all

Options:
  --book <slug|all>       Prompt book slug, or all books.
  --pages <1,2,5-8>       Page numbers to generate.
  --limit <n>             Stop after n images.
  --all                   Generate every page in selected book(s).
  --dry-run               Print planned jobs only.
  --probe                 List models from /models.
  --model <name>          Default: ${DEFAULT_MODEL}
  --base-url <url>        Default: ${DEFAULT_BASE_URL}
  --endpoint <path>       Default: /images/generations
  --size <WxH>            Default: ${DEFAULT_SIZE}
  --concurrency <n>       Parallel image requests. Default: 1
  --timeout-ms <n>        Per-request timeout. Default: 180000
  --overwrite             Regenerate existing image files`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = process.env.AGNES_API_KEY;
  if (!apiKey) {
    throw new Error("AGNES_API_KEY is required. Export it in your shell or pass it only for this command.");
  }

  if (args.probe) {
    await probeModels(args, apiKey);
    return;
  }

  let jobs = loadJobs(args).filter((job) => args.overwrite || !existingOutput(job.outputBase));
  if (args.limit) jobs = jobs.slice(0, args.limit);
  if (!jobs.length) {
    console.log("No generation jobs selected, or all selected images already exist.");
    return;
  }

  if (args.dryRun) {
    for (const job of jobs) console.log(`[dry-run] ${job.outputBase}`);
    return;
  }

  const failures = [];
  let next = 0;
  const workerCount = Math.max(1, Math.min(args.concurrency || 1, jobs.length));
  await Promise.all(Array.from({ length: workerCount }, async (_, workerIndex) => {
    while (next < jobs.length) {
      const current = next++;
      const job = jobs[current];
      try {
        console.log(`[${current + 1}/${jobs.length}] worker ${workerIndex + 1} generating ${job.outputBase}`);
        const image = await generateImage(args, apiKey, job.prompt);
        const outputPath = `${job.outputBase}.${image.ext}`;
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, image.buffer);
        console.log(`saved ${path.relative(ROOT, outputPath)}`);
      } catch (error) {
        failures.push({ job, error });
        console.error(`failed ${path.relative(ROOT, job.outputBase)}: ${error.message}`);
      }
    }
  }));
  if (failures.length) {
    console.error(`Failed ${failures.length} of ${jobs.length} jobs. Re-run the same command to retry missing images.`);
    process.exitCode = 1;
  }
}

async function probeModels(args, apiKey) {
  const url = joinUrl(args.baseUrl, "/models");
  const response = await fetchWithRetry(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
  }, 3, args.timeoutMs);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Model probe failed: HTTP ${response.status} ${text.slice(0, 500)}`);
  }
  console.log(text);
}

function loadJobs(args) {
  const files = fs.readdirSync(PROMPT_DIR).filter((file) => file.endsWith(".json")).sort();
  const selectedFiles = args.book === "all"
    ? files
    : files.filter((file) => file === `${args.book}.json`);
  if (!selectedFiles.length) {
    throw new Error(`Prompt book not found: ${args.book}`);
  }

  const jobs = [];
  for (const file of selectedFiles) {
    const book = JSON.parse(fs.readFileSync(path.join(PROMPT_DIR, file), "utf8"));
    const pages = args.all
      ? book.pages
      : book.pages.filter((page) => args.pages.includes(page.page));
    for (const page of pages) {
      const parsed = path.parse(path.join(ROOT, page.output));
      jobs.push({
        outputBase: path.join(parsed.dir, parsed.name),
        prompt: page.prompt,
      });
    }
  }
  return jobs;
}

async function generateImage(args, apiKey, prompt) {
  const url = joinUrl(args.baseUrl, args.endpoint);
  const payloads = [
    {
      model: args.model,
      prompt,
      n: 1,
      size: args.size,
      response_format: "b64_json",
    },
    {
      model: args.model,
      prompt,
      n: 1,
      size: args.size,
    },
    {
      model: args.model,
      prompt,
      size: args.size,
    },
    {
      model: args.model,
      prompt,
    },
  ];

  let lastError = "";
  for (const payload of payloads) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const response = await fetchWithRetry(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }, 3, args.timeoutMs);
      const text = await response.text();
      if (response.ok) {
        const json = parseJson(text);
        return extractImage(json, apiKey, args.timeoutMs);
      }
      lastError = `HTTP ${response.status} ${text.slice(0, 1000)}`;
      if (!isRetryableHttpError(response.status, text)) break;
      await delay(1500 * attempt);
    }
    if (!isRetryableParamError(lastError)) break;
  }
  throw new Error(`Image generation failed: ${lastError}`);
}

function isRetryableParamError(text) {
  return /UnsupportedParamsError|unsupported|not supported|drop_params/i.test(text);
}

function isRetryableHttpError(status, text) {
  return status === 429 || status >= 500 || /upstream|do_request_failed|timeout|temporarily/i.test(text);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Expected JSON response, got: ${text.slice(0, 500)}`);
  }
}

async function extractImage(json, apiKey, timeoutMs) {
  const item = Array.isArray(json.data) ? json.data[0] : json;
  const b64 =
    item?.b64_json ||
    item?.image_base64 ||
    item?.base64 ||
    item?.image?.b64_json ||
    item?.image?.base64;
  if (b64) {
    const buffer = Buffer.from(stripDataUrl(b64), "base64");
    return { buffer, ext: detectExt(buffer) };
  }

  const url = item?.url || item?.image_url || item?.image?.url;
  if (url) {
    const response = await fetchWithRetry(url, {}, 3, timeoutMs);
    if (!response.ok) {
      const authed = await fetchWithRetry(url, { headers: { Authorization: `Bearer ${apiKey}` } }, 3, timeoutMs);
      if (!authed.ok) throw new Error(`Image URL download failed: HTTP ${response.status}`);
      const buffer = Buffer.from(await authed.arrayBuffer());
      return { buffer, ext: detectExt(buffer, authed.headers.get("content-type")) };
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    return { buffer, ext: detectExt(buffer, response.headers.get("content-type")) };
  }

  throw new Error(`Could not find image data in response: ${JSON.stringify(json).slice(0, 1000)}`);
}

function stripDataUrl(value) {
  return value.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
}

function detectExt(buffer, contentType = "") {
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("png")) return "png";
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return "jpg";
  if (buffer.subarray(0, 4).equals(Buffer.from([0x52, 0x49, 0x46, 0x46])) && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return "jpg";
  return "png";
}

function joinUrl(baseUrl, endpoint) {
  return `${baseUrl.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;
}

async function fetchWithRetry(url, options = {}, attempts = 3, timeoutMs = 180000) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      await delay(1000 * attempt);
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError;
}

function existingOutput(outputBase) {
  return ["png", "webp", "jpg", "jpeg"].some((ext) => fs.existsSync(`${outputBase}.${ext}`));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
