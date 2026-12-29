import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import markdownIt from "markdown-it";
import markdownItAnchor from "markdown-it-anchor";
import products from "./src/_data/products.js";
import banners from "./src/_data/banners.js";
import site from "./src/_data/site.js";

function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function productAlt(product) {
  const name = String(product.name || "").trim();
  const detail = String(product.alt || "").trim();
  if (!detail) return name;
  if (detail.toLowerCase().includes(name.toLowerCase())) return detail;
  return `${name}. ${detail}`;
}

function affiliateImageLink(product, imgHtml) {
  return `<a class="product-photo-link affiliate-link" data-product="${esc(product.name)}" href="${esc(product.href)}" rel="sponsored nofollow noopener" target="_blank">${imgHtml}</a>`;
}

const productByImage = new Map(Object.values(products).filter((product) => product.image).map((product) => [product.image, product]));

function toIsoDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function toRfc822Date(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toUTCString();
}

function assetPath(urlPath) {
  const rel = String(urlPath || "").replace(/^\//, "");
  if (!rel) return "";
  const path = join(import.meta.dirname, "src", rel);
  return existsSync(path) ? path : "";
}


const AFFILIATE_NOTE_TEXT = "We may earn a commission if you buy through our links, at no extra cost to you.";
const AFFILIATE_NOTE_HTML = `<p class="affiliate-note">${AFFILIATE_NOTE_TEXT}</p>\n`;
const AFFILIATE_LINK_RE = /<a\b[^>]*?(?:class="[^"]*\baffiliate-link\b[^"]*"|href="https?:\/\/(?:www\.)?(?:clickrtrckr|clickomundo|treejammer|tricklyn|flatmountains|pixlbonk)\.com[^"]*")[^>]*>/i;

function findAffiliateNoteInsertionPoint(before) {
  const blocks = [
    { open: /<aside\b[^>]*\bclass="[^"]*\b(?:product|affiliate-banner)\b[^"]*"[^>]*>/gi, close: "</aside>" },
    { open: /<ul\b[^>]*>/gi, close: "</ul>" },
    { open: /<ol\b[^>]*>/gi, close: "</ol>" },
    { open: /<blockquote\b[^>]*>/gi, close: "</blockquote>" },
    { open: /<p\b[^>]*>/gi, close: "</p>" },
  ];
  for (const { open, close } of blocks) {
    let match;
    let lastUnclosed = -1;
    open.lastIndex = 0;
    while ((match = open.exec(before))) {
      if (!before.slice(match.index).toLowerCase().includes(close)) {
        lastUnclosed = match.index;
      }
    }
    if (lastUnclosed !== -1) return lastUnclosed;
  }
  return before.length;
}

function withAffiliateNote(content) {
  const html = String(content ?? "");
  if (!html || html.includes('class="affiliate-note"') || html.includes("class='affiliate-note'")) return html;
  const match = html.match(AFFILIATE_LINK_RE);
  if (!match || match.index == null) return html;
  const insertAt = findAffiliateNoteInsertionPoint(html.slice(0, match.index));
  return html.slice(0, insertAt) + AFFILIATE_NOTE_HTML + html.slice(insertAt);
}


// VideoObject schema (João, 2026-12-16): when an article embeds a YouTube
// video (the light yt-play facade with data-yt, a youtube watch/embed URL, or
// frontmatter videoId/youtubeId/video), emit a valid VideoObject JSON-LD so
// Search Console / Google can index the video on the article page. The ID is
// only ever read from the existing embed/frontmatter — never invented.
// uploadDate: frontmatter videoUploadDate/videoDate when known; otherwise the
// article date is used as a documented approximation (the video is produced
// for the article and uploaded after it). Duration comes from frontmatter
// videoDuration (seconds or ISO 8601) or the facade aria-label/figcaption.
function youtubeIdFrom(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^[A-Za-z0-9_-]{6,20}$/.test(text)) return text;
  const match = text.match(/(?:youtube\.com\/(?:watch\?[^"'\s]*\bv=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/i);
  return match ? match[1] : "";
}

function videoDurationIso(value, html) {
  const raw = String(value || "").trim();
  if (/^PT(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?$/.test(raw) && raw !== "PT") return raw;
  let seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    const label = String(html || "").match(/\bin\s+(\d+(?:\.\d+)?)\s+seconds?\b/i)
      || String(html || "").match(/\b(\d+(?:\.\d+)?)\s*(?:seconds?|segundos?)\b/i);
    seconds = label ? Number(label[1]) : 0;
  }
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `PT${minutes ? `${minutes}M` : ""}${rest || !minutes ? `${rest}S` : ""}`;
}

function videoObjectJsonLd(content, title, description, date, videoId, youtubeId, video) {
  const html = String(content || "");
  const videoData = video && typeof video === "object" ? video : {};
  const id = youtubeIdFrom(videoId) || youtubeIdFrom(youtubeId)
    || youtubeIdFrom(videoData.id) || youtubeIdFrom(videoData.youtubeId) || youtubeIdFrom(videoData.url)
    || (html.match(/\bdata-yt="([A-Za-z0-9_-]{6,20})"/) || [])[1]
    || youtubeIdFrom(html);
  if (!id) return "";
  const iframeTitle = (html.match(/iframe\.title\s*=\s*"([^"]+)"/) || [])[1];
  const uploadDate = toIsoDate(videoData.uploadDate || videoData.date) || toIsoDate(date);
  const duration = videoDurationIso(videoData.duration, html);
  const node = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: String(videoData.title || iframeTitle || title || "").trim(),
    description: String(videoData.description || description || title || "").trim(),
    thumbnailUrl: [`https://i.ytimg.com/vi/${id}/hqdefault.jpg`],
    ...(uploadDate ? { uploadDate } : {}),
    ...(duration ? { duration } : {}),
    contentUrl: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  };
  if (!node.name || !node.description) return "";
  return JSON.stringify(node).replace(/</g, "\\u003c");
}

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });
  eleventyConfig.addPassthroughCopy({ public: "." });
  eleventyConfig.addPassthroughCopy({ "src/push-optin.js": "push-optin.js" });
  eleventyConfig.addPassthroughCopy({ "sw.js": "sw.js" });

  const markdown = markdownIt({
    html: true,
    linkify: false,
    typographer: true,
  });
  markdown.use(markdownItAnchor, {
    slugify,
    // H3s also get ids so in-article jumps to subsections do not fail the site check.
    level: [2, 3],
    permalink: false,
  });

  const defaultLinkOpen = markdown.renderer.rules.link_open
    || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  markdown.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = token.attrGet("href") || "";
    if (/^https?:\/\//i.test(href)) {
      let host = "";
      try {
        host = new URL(href).hostname.toLowerCase().replace(/^www\./, "");
      } catch {
        host = "";
      }
      const ownTracking = ["clickrtrckr.com", "clickomundo.com", "treejammer.com", "tricklyn.com", "flatmountains.com", "pixlbonk.com"].includes(host);
      const ownSite = host === "dailyinsightdesk.com";
      const authority = host.endsWith(".gov") || host.endsWith(".edu") || host.endsWith(".gov.uk") || host.endsWith(".ac.uk");
      token.attrSet("target", "_blank");
      if (ownTracking) {
        token.attrSet("rel", "sponsored nofollow noopener");
        const existing = token.attrGet("class") || "";
        if (!/(^|\s)affiliate-link(\s|$)/.test(existing)) {
          token.attrSet("class", `${existing} affiliate-link`.trim());
        }
      } else if (ownSite || authority) token.attrSet("rel", "noopener");
      else token.attrSet("rel", "nofollow noopener");
    }
    return defaultLinkOpen(tokens, idx, options, env, self);
  };
  const defaultImage = markdown.renderer.rules.image
    || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  markdown.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const src = token.attrGet("src") || "";
    const product = productByImage.get(src);
    if (!product) return defaultImage(tokens, idx, options, env, self);
    const img = `<img class="product-photo" src="${esc(src)}" alt="${esc(productAlt(product))}" loading="lazy" decoding="async">`;
    return affiliateImageLink(product, img);
  };
  eleventyConfig.setLibrary("md", markdown);

  eleventyConfig.addCollection("storyGuides", (api) =>
    api.getFilteredByTag("guide")
      .filter((item) => item.data.story && item.data.story.slug && item.data.story.pages)
      .sort((a, b) => String(a.data.title || "").localeCompare(String(b.data.title || "")))
  );
  eleventyConfig.addFilter("inSilo", (guides, slug) =>
    (guides || []).filter((post) => post.data.silo === slug)
  );
  eleventyConfig.addFilter("byAuthor", (guides, authorId) => {
    const list = (guides || []).filter((post) => post.data.authorId === authorId);
    const byRecent = (a, b) => {
      const ta = new Date(a.data.updated || a.data.date || 0).getTime();
      const tb = new Date(b.data.updated || b.data.date || 0).getTime();
      if (tb !== ta) return tb - ta;
      return String(a.data.title || "").localeCompare(String(b.data.title || ""));
    };
    return list.sort(byRecent);
  });
  eleventyConfig.addFilter("recommend", (guides, currentUrl, silo) => {
    const list = (guides || []).filter((post) => post.url !== currentUrl && post.data.hero);
    const byRecent = (a, b) => {
      const ta = new Date(a.data.updated || a.data.date || 0).getTime();
      const tb = new Date(b.data.updated || b.data.date || 0).getTime();
      if (tb !== ta) return tb - ta;
      return String(a.data.title || "").localeCompare(String(b.data.title || ""));
    };
    const same = list.filter((post) => post.data.silo === silo).sort(byRecent);
    const other = list.filter((post) => post.data.silo !== silo).sort(byRecent);
    return [...same, ...other].slice(0, 3);
  });
  // Topic-cluster hub: the cluster pillar first, then the other published articles of the same cluster.
  eleventyConfig.addFilter("clusterMates", (guides, cluster, currentUrl) => {
    if (!cluster) return [];
    const list = (guides || []).filter((post) => post.data.cluster === cluster && post.url !== currentUrl);
    const rank = (post) => (post.data.clusterRole === "pillar" ? 0 : 1);
    return list.sort((a, b) => rank(a) - rank(b) || String(a.data.title || "").localeCompare(String(b.data.title || ""))).slice(0, 12);
  });
  eleventyConfig.addFilter("withAffiliateNote", withAffiliateNote);
  eleventyConfig.addFilter("videoObjectJsonLd", videoObjectJsonLd);
  eleventyConfig.addFilter("isoDate", toIsoDate);
  eleventyConfig.addFilter("sitemapLastmod", (item, collections) => {
    let latest = toIsoDate(item.data.updated || item.data.date || "2026-11-18");
    const guides = collections.guide || [];
    let listed = [];
    if (item.url === "/") listed = guides;
    else if (item.url === "/stories/") listed = collections.storyGuides || [];
    else if (String(item.inputPath || "").endsWith("/silo.njk")) {
      listed = guides.filter((post) => "/" + post.data.silo + "/" === item.url && post.url !== item.url);
    }
    for (const post of listed) {
      const published = toIsoDate(post.data.date || post.date);
      if (published > latest) latest = published;
    }
    return latest;
  });
  // Google image sitemap extension: absolute URLs of the page's hero/main image,
  // only for files that exist in src/. Returns ready-to-print <image:image> XML.
  eleventyConfig.addFilter("sitemapImages", (item) => {
    const data = item.data || {};
    const candidates = [];
    if (data.guide && data.guide.data && data.guide.data.story && data.guide.data.story.slug) {
      candidates.push(`/assets/images/stories/${data.guide.data.story.slug}.webp`);
    }
    if (data.hero) candidates.push(`${data.hero}-1600.webp`, `${data.hero}-800.webp`);
    if (data.ogImage) candidates.push(data.ogImage);
    if (data.lcp) candidates.push(`${data.lcp}-1600.webp`);
    const image = candidates.find((urlPath) => String(urlPath).startsWith("/") && assetPath(urlPath));
    if (!image) return "";
    return `\n    <image:image>\n      <image:loc>${esc(site.url + image)}</image:loc>\n    </image:image>`;
  });
  eleventyConfig.addFilter("rfc822Date", toRfc822Date);
  eleventyConfig.addFilter("assetMime", (urlPath) => {
    const ext = String(urlPath || "").split(".").pop().toLowerCase();
    return { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif" }[ext] || "image/jpeg";
  });
  eleventyConfig.addFilter("assetLength", (urlPath) => {
    const path = assetPath(urlPath);
    return path ? statSync(path).size : 0;
  });
  eleventyConfig.addCollection("feedPosts", (api) =>
    api.getFilteredByTag("guide")
      .filter((item) => item.url && item.data.title)
      .toSorted((a, b) => {
        const ta = new Date(a.date || a.data.date || 0).getTime();
        const tb = new Date(b.date || b.data.date || 0).getTime();
        if (tb !== ta) return tb - ta;
        return String(a.data.title || "").localeCompare(String(b.data.title || ""));
      })
      .slice(0, 20)
  );
  eleventyConfig.addFilter("prettyDate", (value) => {
    const iso = toIsoDate(value);
    if (!iso) return "";
    const [year, month, day] = iso.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, day)));
  });


  const productBanners = banners;

  eleventyConfig.addShortcode("affiliateBanner", (productId, variant) => {
    const product = products[productId];
    const banner = productBanners[productId] && productBanners[productId][variant];
    if (!product || !banner) {
      throw new Error(`Unknown affiliate banner "${productId}" "${variant}"`);
    }
    return `<aside class="affiliate-banner" aria-label="${esc(product.name)} offer">
      <a class="affiliate-banner-link affiliate-link" data-product="${esc(product.name)}" href="${esc(product.href)}" rel="sponsored nofollow noopener" target="_blank">
        <img src="${esc(banner.src)}" width="${banner.width}" height="${banner.height}" alt="${esc(banner.alt)}" loading="lazy" decoding="async">
        <span class="affiliate-banner-cta">${esc(product.cta)}</span>
      </a>
    </aside>`;
  });

  eleventyConfig.addShortcode("product", (id) => {
    const product = products[id];
    if (!product) {
      throw new Error(`Unknown product "${id}"`);
    }
    const points = product.points
      .map((point) => `<li>${esc(point)}</li>`)
      .join("");
    let media = "";
    if (product.image) {
      const photo = `<img class="product-photo" src="${esc(product.image)}" width="${product.width}" height="${product.height}" alt="${esc(productAlt(product))}" loading="lazy" decoding="async">`;
      media = affiliateImageLink(product, photo);
    }
    const caption = product.caption ? `<p class="product-caption">${esc(product.caption)}</p>` : "";
    return `<aside class="product" aria-label="${esc(product.name)} offer">
      <p class="product-kicker">Seller offer · Affiliate link</p>
      <div class="product-layout">
        ${media}
        <div>
          <h3>${esc(product.name)}</h3>
          <p>${esc(product.summary)}</p>
          <ul>${points}</ul>
          <a class="btn affiliate-link" data-product="${esc(product.name)}" href="${esc(product.href)}" rel="sponsored nofollow noopener" target="_blank">${esc(product.cta)}</a>
          ${caption}
        </div>
      </div>
    </aside>`;
  });

  return {
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk",
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes",
      data: "_data",
    },
  };
}
