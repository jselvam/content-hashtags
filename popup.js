(() => {
  const STOP = new Set(
    `a an the and or but in on at to for of as is was were be been being
    it its this that these those with from by not no so if then than into
    are was were been being have has had do does did will would could should
    may might must can about when where which who whom whose what why how
    all any each every both few more most other some such only own same so
    than too very just also now here there once upon out off over under again
    further then once i you he she we they me him her us them my your his our
    their mine yours hers ours theirs am is are was were been being
    www http https com org net io`
      .split(/\s+/)
      .filter(Boolean)
  );

  const statusEl = document.getElementById("status");
  const previewSection = document.getElementById("preview-section");
  const previewEl = document.getElementById("preview");
  const tagsEl = document.getElementById("tags");
  const copyBtn = document.getElementById("copy");
  const refreshBtn = document.getElementById("refresh");

  function setStatus(text, isError = false) {
    statusEl.textContent = text || "";
    statusEl.classList.toggle("error", !!isError);
  }

  /** Runs in the **page** context; must be self-contained (no outer closures). */
  function extractMainContentInPage() {
    function stripBoilerplate(el) {
      el.querySelectorAll("script, style, noscript, iframe, nav, footer, header, aside, form, [role=navigation], [aria-hidden=true]").forEach((n) => n.remove());
    }

    function textLength(el) {
      return (el.innerText || "").trim().length;
    }

    const candidates = [
      'article',
      '[role="main"]',
      'main',
      '[itemprop="articleBody"]',
      ".post-content",
      ".entry-content",
      ".article-body",
      ".article-content",
      "#article-body",
      "#content",
      ".content",
    ];

    let best = null;
    let bestLen = 0;

    for (const sel of candidates) {
      document.querySelectorAll(sel).forEach((el) => {
        const clone = el.cloneNode(true);
        stripBoilerplate(clone);
        const len = textLength(clone);
        if (len > bestLen && len > 80) {
          bestLen = len;
          best = clone;
        }
      });
    }

    if (!best || bestLen < 120) {
      const article = document.querySelector("article");
      if (article) {
        const clone = article.cloneNode(true);
        stripBoilerplate(clone);
        const len = textLength(clone);
        if (len > bestLen) {
          best = clone;
          bestLen = len;
        }
      }
    }

    if (!best || bestLen < 80) {
      const body = document.body.cloneNode(true);
      stripBoilerplate(body);
      const paragraphs = [...body.querySelectorAll("p")]
        .map((p) => (p.innerText || "").trim())
        .filter((t) => t.length > 40);
      const joined = paragraphs.join("\n\n");
      if (joined.length > 100) {
        return joined;
      }
      return (body.innerText || "").trim();
    }

    return (best.innerText || "").trim();
  }

  function tokenize(text) {
    const lower = text.toLowerCase();
    const words = lower.match(/[a-z0-9]+(?:'[a-z]+)?/g) || [];
    return words.filter((w) => w.length >= 3 && !STOP.has(w.replace(/'[^]+$/, "")));
  }

  function toHashtagWord(word) {
    return word
      .split(/[^a-z0-9]+/i)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join("");
  }

  function buildHashtags(text, maxTags = 22) {
    const tokens = tokenize(text);
    if (!tokens.length) return [];

    const counts = new Map();
    for (const t of tokens) {
      counts.set(t, (counts.get(t) || 0) + 1);
    }

    const scored = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);

    const seen = new Set();
    const tags = [];
    for (const [word] of scored) {
      const ht = toHashtagWord(word);
      if (!ht || ht.length < 3) continue;
      const key = ht.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push("#" + ht);
      if (tags.length >= maxTags) break;
    }
    return tags;
  }

  async function getActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  async function extractFromTab() {
    const tab = await getActiveTab();
    if (!tab?.id) {
      throw new Error("No active tab.");
    }
    const u = tab.url || "";
    if (!u.startsWith("http://") && !u.startsWith("https://")) {
      throw new Error("Use this on a normal web page (http/https). Chrome pages and the store are not supported.");
    }

    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractMainContentInPage,
    });

    const raw = result?.result;
    if (typeof raw !== "string" || !raw.trim()) {
      throw new Error("Could not find enough text on this page.");
    }

    return raw.trim();
  }

  async function run() {
    setStatus("Reading page…");
    tagsEl.value = "";
    previewSection.classList.add("hidden");
    copyBtn.disabled = true;

    try {
      const text = await extractFromTab();
      const shortPreview = text.slice(0, 380).trim() + (text.length > 380 ? "…" : "");
      previewEl.textContent = shortPreview;
      previewSection.classList.remove("hidden");

      const tags = buildHashtags(text);
      if (!tags.length) {
        setStatus("No usable keywords found.", true);
        return;
      }

      tagsEl.value = tags.join(" ");
      copyBtn.disabled = false;
      setStatus(`${tags.length} hashtags · ${text.split(/\s+/).length.toLocaleString()} words read`);
    } catch (e) {
      setStatus(e.message || String(e), true);
    }
  }

  copyBtn.addEventListener("click", async () => {
    const text = tagsEl.value.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied to clipboard.");
    } catch {
      tagsEl.select();
      document.execCommand("copy");
      setStatus("Copied (fallback).");
    }
  });

  refreshBtn.addEventListener("click", run);

  run();
})();
