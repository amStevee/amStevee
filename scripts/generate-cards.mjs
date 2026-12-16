// Draws one polished SVG card per project in projects.json and rewrites the
// project grid in README.md.   Run from the repo root:
//
//     node scripts/generate-cards.mjs            (needs Node 18+, no installs)
//
// For every project it
//   1. reads the live URL ("url" in projects.json, else the repo's Website field on GitHub),
//   2. screenshots that page for the cover (via Microlink) and saves it in covers/,
//   3. reads the star count from GitHub,
//   4. writes assets/cards/<repo>.svg and updates the README between the PROJECTS markers.
//
// Flags:  --refresh  re-take the screenshots (otherwise covers/ is reused)
//         --offline  skip GitHub and Microlink (gradient covers, no stars)
// To use your own cover instead, save covers/<repo-name>.jpg (or .png) yourself.

import fs from "node:fs";
import path from "node:path";

const args = new Set(process.argv.slice(2));
const OFFLINE = args.has("--offline"),
  REFRESH = args.has("--refresh");
const projects = JSON.parse(fs.readFileSync("projects.json", "utf8"));
const OUT = "assets/cards",
  COVERS = "covers",
  FONTS = "scripts/fonts";
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(COVERS, { recursive: true });

const W = 640,
  H = 440,
  COVER_H = 300,
  R = 28;
const BG = "#0b0c0f",
  TEXT = "#f4f5f7",
  MUTED = "#8d9097";
const font = (f) => fs.readFileSync(path.join(FONTS, f)).toString("base64");
const FONT_CSS = `
  @font-face{font-family:'SG';font-weight:700;src:url(data:font/woff2;base64,${font("space-grotesk-latin-700-normal.woff2")}) format('woff2');}
  @font-face{font-family:'IN';font-weight:400;src:url(data:font/woff2;base64,${font("inter-latin-400-normal.woff2")}) format('woff2');}
  .t{font-family:'SG','Segoe UI',-apple-system,Helvetica,Arial,sans-serif;font-weight:700}
  .b{font-family:'IN','Segoe UI',-apple-system,Helvetica,Arial,sans-serif;font-weight:400}`;

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c],
  );
const compact = (n) =>
  n >= 1000
    ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k"
    : String(n);

function wrap(text, max, lines) {
  const out = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    if ((line + " " + w).trim().length > max) {
      out.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  }
  if (line) out.push(line);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, "") + "…";
  }
  return out;
}

function hex(h, s, l) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(
      255 * (l / 100 - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)),
    )
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

const star = (cx, cy, r) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      rr = i % 2 ? r * 0.42 : r;
    return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

async function gh(repo) {
  if (OFFLINE) return {};
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: { "User-Agent": "profile-cards" },
    });
    return r.ok ? await r.json() : {};
  } catch {
    return {};
  }
}

const coverPath = (name) =>
  ["jpg", "jpeg", "png", "webp"]
    .map((e) => path.join(COVERS, `${name}.${e}`))
    .find(fs.existsSync);

async function takeScreenshot(url, name) {
  try {
    const api = `https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&meta=false&viewport.width=1280&viewport.height=720&viewport.deviceScaleFactor=0.5&colorScheme=dark&waitForTimeout=5000`;
    const j = await (await fetch(api)).json();
    const src = j?.data?.screenshot?.url;
    if (!src) throw new Error(j?.message || "no screenshot returned");
    const img = await fetch(src);
    const type = img.headers.get("content-type") || "image/png";
    const file = path.join(
      COVERS,
      `${name}.${type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png"}`,
    );
    fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()));
    return file;
  } catch (e) {
    console.warn(`  screenshot failed (${e.message}); using gradient cover`);
    return null;
  }
}

function card({ title, tagline, domain, stars, cover, seed }) {
  const hue = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const mime = cover?.endsWith(".png")
    ? "image/png"
    : cover?.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";
  const art = cover
    ? `<image href="data:${mime};base64,${fs.readFileSync(cover).toString("base64")}" width="${W}" height="${COVER_H}" preserveAspectRatio="xMidYMin slice"/>`
    : `<rect width="${W}" height="${COVER_H}" fill="url(#g)"/>
       <text class="t" x="${W / 2}" y="${COVER_H / 2 + 30}" text-anchor="middle" font-size="92" fill="#fff" fill-opacity="0.09">${esc(title)}</text>`;
  const tag = wrap(tagline, 44, 2)
    .map(
      (l, i) =>
        `<text class="b" x="36" y="${396 + i * 26}" font-size="20" fill="${MUTED}">${esc(l)}</text>`,
    )
    .join("");
  let pill = "";
  if (stars) {
    const t = compact(stars),
      w = 62 + t.length * 13;
    pill = `<rect x="${W - 24 - w}" y="22" width="${w}" height="42" rx="21" fill="#0b0c0f" fill-opacity="0.8"/>
    <polygon points="${star(W - 24 - w + 28, 43, 10)}" fill="${TEXT}"/>
    <text class="t" x="${W - 24 - w + 46}" y="50" font-size="21" fill="${TEXT}">${esc(t)}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(title)}">
  <defs>
    <style>${FONT_CSS}</style>
    <clipPath id="c"><rect width="${W}" height="${H}" rx="${R}"/></clipPath>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hex(hue, 45, 24)}"/><stop offset="1" stop-color="${hex((hue + 50) % 360, 50, 10)}"/></linearGradient>
  </defs>
  <g clip-path="url(#c)">
    <rect width="${W}" height="${H}" fill="${BG}"/>
    ${art}
    ${pill}
    <text class="t" x="36" y="358" font-size="34" fill="${TEXT}">${esc(title)}</text>
    <text class="b" x="${W - 36}" y="356" font-size="19" fill="${MUTED}" text-anchor="end">${esc(domain)}</text>
    ${tag}
  </g>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${R - 0.5}" fill="none" stroke="#ffffff" stroke-opacity="0.09"/>
</svg>
`;
}

const blocks = [];
for (const p of projects) {
  const name = p.repo.split("/")[1];
  console.log(name);
  const meta = await gh(p.repo);
  const url =
    p.url || meta.homepage || meta.html_url || `https://github.com/${p.repo}`;
  const domain = new URL(url).hostname.replace(/^www\./, "");
  let cover = coverPath(name);
  if ((!cover || REFRESH) && !OFFLINE && domain !== "github.com")
    cover = (await takeScreenshot(url, name)) || cover;
  fs.writeFileSync(
    path.join(OUT, `${name}.svg`),
    card({
      title: p.title || name,
      tagline: p.tagline || meta.description || "",
      domain,
      stars: meta.stargazers_count ?? p.stars ?? 0,
      cover,
      seed: name,
    }),
  );
  blocks.push(
    `<a href="${url}"><img src="${OUT}/${name}.svg" alt="${esc(p.title || name)}" width="49%" /></a>`,
  );
}

const START = "<!-- PROJECTS:START -->",
  END = "<!-- PROJECTS:END -->";
const readme = fs.readFileSync("README.md", "utf8");
const i = readme.indexOf(START),
  j = readme.indexOf(END);
if (i < 0 || j < 0)
  throw new Error("README.md needs the PROJECTS:START / PROJECTS:END markers");
fs.writeFileSync(
  "README.md",
  readme.slice(0, i + START.length) +
    `\n<p align="center">\n${blocks.join("\n")}\n</p>\n` +
    readme.slice(j),
);
console.log("Done: cards in", OUT, "and README.md updated");
