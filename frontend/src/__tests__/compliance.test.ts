import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FRONTEND_ROOT = path.resolve(__dirname, "../..");
const SRC_ROOT = path.join(FRONTEND_ROOT, "src");
const DIST_ROOT = path.join(FRONTEND_ROOT, "dist");
const INDEX_HTML = path.join(FRONTEND_ROOT, "index.html");

const ALLOWED_NON_FETCH_URL_PREFIXES = [
  "http://www.w3.org/2000/svg",
  "http://www.w3.org/1999/xlink",
  "http://www.w3.org/1998/Math/MathML",
  "http://www.w3.org/XML/1998/namespace",
];

// Vendor comment/error metadata inside third-party React & Tailwind bundles (never loaded at runtime)
const ALLOWED_VENDOR_DIST_URL_PREFIXES = [
  ...ALLOWED_NON_FETCH_URL_PREFIXES,
  "https://react.dev/errors/",
  "https://tailwindcss.com",
];

const URL_REGEX = /https?:\/\/[^\s"'`<>)]+/g;
const EMOJI_REGEX = /\p{Extended_Pictographic}/u;
const FORBIDDEN_ARROW_REGEX = /\u2194/;

function walkFiles(
  dir: string,
  extensions: string[],
  excludeTests = false
): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeTests && entry.name === "__tests__") continue;
      out.push(...walkFiles(fullPath, extensions, excludeTests));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      if (excludeTests && /\.test\.(ts|tsx)$/.test(entry.name)) continue;
      out.push(fullPath);
    }
  }
  return out;
}

describe("Mainland No-VPN & Clean Financial Compliance Audit", () => {
  it("contains ZERO external URLs in index.html and all src/ files", () => {
    const files = [INDEX_HTML, ...walkFiles(SRC_ROOT, [".ts", ".tsx", ".css"], true)];
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const matches = content.match(URL_REGEX) ?? [];
      for (const url of matches) {
        const allowed = ALLOWED_NON_FETCH_URL_PREFIXES.some((prefix) =>
          url.startsWith(prefix)
        );
        if (!allowed) {
          violations.push(`${path.relative(FRONTEND_ROOT, file)}: ${url}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("contains ZERO emojis and ZERO horizontal-arrow symbol in index.html and src/", () => {
    const files = [INDEX_HTML, ...walkFiles(SRC_ROOT, [".ts", ".tsx", ".css"], true)];
    const emojiViolations: string[] = [];
    const arrowViolations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (EMOJI_REGEX.test(content)) {
        emojiViolations.push(path.relative(FRONTEND_ROOT, file));
      }
      if (FORBIDDEN_ARROW_REGEX.test(content)) {
        arrowViolations.push(path.relative(FRONTEND_ROOT, file));
      }
    }

    expect(emojiViolations).toEqual([]);
    expect(arrowViolations).toEqual([]);
  });

  it("contains ZERO external CDN/font/script/link URLs in built dist/ assets", () => {
    if (!fs.existsSync(DIST_ROOT)) {
      return;
    }

    const distFiles = walkFiles(DIST_ROOT, [".html", ".js", ".css"], false);
    expect(distFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of distFiles) {
      const content = fs.readFileSync(file, "utf8");

      // Check HTML tags directly
      if (file.endsWith(".html")) {
        expect(content).not.toMatch(/<script[^>]+src=["']https?:\/\//i);
        expect(content).not.toMatch(/<link[^>]+href=["']https?:\/\//i);
      }

      // Check CSS @import / url(http...)
      if (file.endsWith(".css")) {
        expect(content).not.toMatch(/@import\s+["']?https?:\/\//i);
        expect(content).not.toMatch(/url\(\s*["']?https?:\/\//i);
      }

      const matches = content.match(URL_REGEX) ?? [];
      for (const url of matches) {
        const allowed = ALLOWED_VENDOR_DIST_URL_PREFIXES.some((prefix) =>
          url.startsWith(prefix)
        );
        if (!allowed) {
          violations.push(`${path.relative(FRONTEND_ROOT, file)}: ${url}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
