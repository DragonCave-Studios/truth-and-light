let cachedData = FALLBACK_DATA;
let currentView = "feed";

function computeScore(art, userRegion) {
  let score = art.public_impact || 50;
  if (art.scope === "UK Regional") {
    if (userRegion === "All") score = Math.round(score * 0.65);
    else if (art.region === userRegion) score = Math.min(99, score + 15);
    else score = Math.max(5, Math.round(score * 0.25));
  }
  return Math.min(99, Math.max(0, score));
}

function applyScoreStyle(badge, score) {
  badge.style.color = "#ffffff";
  badge.style.border = "none";
  if (score >= 80) badge.style.backgroundColor = "#1e7e34";
  else if (score < 20) badge.style.backgroundColor = "#c82333";
  else badge.style.backgroundColor = "#d97706";
}

function saveRegion() {
  localStorage.setItem("tl_region", document.getElementById("regionSelect").value);
  renderView();
}

function toggleTheme() {
  const isDark = document.body.classList.toggle("dark");
  localStorage.setItem("tl_theme", isDark ? "dark" : "light");
  document.getElementById("themeBtn").textContent = isDark ? "Light Mode" : "Dark Mode";
}

function switchView(view) {
  currentView = view;
  document.getElementById("tab-feed").classList.toggle("active", view === "feed");
  document.getElementById("tab-citations").classList.toggle("active", view === "citations");
  document.getElementById("tab-charter").classList.toggle("active", view === "charter");
  document.getElementById("feedFilters").style.display = view === "feed" ? "flex" : "none";
  renderView();
}

function makeSourceList(sources) {
  const ul = document.createElement("ul");
  if (!sources || sources.length === 0) {
    const li = document.createElement("li");
    li.textContent = "None in this synthesis.";
    ul.appendChild(li);
    return ul;
  }
  sources.forEach(s => {
    const li = document.createElement("li");
    li.append(document.createTextNode("[" + s.id + "] "));
    const a = document.createElement("a");
    a.href = s.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = s.label;
    li.appendChild(a);
    ul.appendChild(li);
  });
  return ul;
}

function getDisputes(headline) {
  const all = JSON.parse(localStorage.getItem("tl_disputes") || "{}");
  return all[headline] || new Array();
}

function addDispute(headline, citeId, reason) {
  const all = JSON.parse(localStorage.getItem("tl_disputes") || "{}");
  if (!all[headline]) all[headline] = new Array();
  const ts = new Date().toUTCString().slice(5, 22) + " GMT";
  all[headline].push("[" + ts + "] Citation [" + citeId + "] flagged: " + reason);
  localStorage.setItem("tl_disputes", JSON.stringify(all));
  renderView();
}

function renderFeed(container) {
  const userRegion = document.getElementById("regionSelect").value;
  const selectedTopic = document.getElementById("topicSelect").value;
  const strictRegion = document.getElementById("strictRegion").checked;

  const filtered = cachedData.articles.filter(art => {
    if (selectedTopic !== "All" && art.topic !== selectedTopic) return false;
    if (strictRegion && userRegion !== "All" && art.region !== userRegion) return false;
    return true;
  });

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "panel";
    empty.textContent = "No stories match the current Topic and Region filters.";
    container.appendChild(empty);
    return;
  }

  filtered.map(a => ({ ...a, relevance: computeScore(a, userRegion) }))
    .sort((a, b) => b.relevance - a.relevance)
    .forEach(art => {
      const el = document.createElement("article");
      const top = document.createElement("div");
      top.className = "article-top";
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = (art.topic || "General") + " • " + art.scope + (art.region !== "All" ? " (" + art.region + ")" : "") + " • " + (art.published_gmt || cachedData.updated_gmt);
      const badge = document.createElement("div");
      badge.className = "relevance-badge";
      badge.textContent = "Relevance: " + art.relevance + " / 99";
      applyScoreStyle(badge, art.relevance);
      top.append(meta, badge);

      const h2 = document.createElement("h2");
      h2.textContent = art.headline;
      el.append(top, h2);

      (art.paragraphs || new Array()).forEach(pObj => {
        const p = document.createElement("p");
        p.append(document.createTextNode(pObj.text));
        (pObj.cites || new Array()).forEach(c => {
          const a = document.createElement("a");
          a.className = c.type === "fact" ? "cite-fact" : "cite-claim";
          a.href = c.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "[" + c.id + "]";
          p.append(" ", a);
        });
        el.appendChild(p);
      });

      const srcBox = document.createElement("div");
      srcBox.className = "sources-section";
      const h3v = document.createElement("h3"); h3v.textContent = "Verified Fact Sources";
      const h3c = document.createElement("h3"); h3c.textContent = "Unverified Claims & Opinion Sources";
      srcBox.append(h3v, makeSourceList(art.verified_sources), h3c, makeSourceList(art.claim_sources));

      const logBox = document.createElement("div");
      logBox.className = "accountability-box";
      const disputes = getDisputes(art.headline);
      logBox.textContent = "Corrections & Revision Log: " + art.changelog + (disputes.length ? " | " + disputes.join(" | ") : "");

      const flagBtn = document.createElement("button");
      flagBtn.className = "action-btn";
      flagBtn.style.marginLeft = "0.75rem";
      flagBtn.textContent = "Flag an Error";

      const form = document.createElement("div");
      form.className = "dispute-form";
      const citeInput = document.createElement("input");
      citeInput.type = "text"; citeInput.placeholder = "Citation ID (e.g. 1 or a)";
      const reasonInput = document.createElement("textarea");
      reasonInput.rows = 2; reasonInput.placeholder = "Describe the error or counter-evidence link...";
      const submitBtn = document.createElement("button");
      submitBtn.className = "action-btn"; submitBtn.textContent = "Submit Flag";
      submitBtn.onclick = function () {
        if (!reasonInput.value.trim()) return;
        addDispute(art.headline, citeInput.value.trim() || "General", reasonInput.value.trim());
      };
      form.append(citeInput, reasonInput, submitBtn);
      flagBtn.onclick = function () { form.style.display = form.style.display === "flex" ? "none" : "flex"; };

      logBox.append(flagBtn, form);
      el.append(srcBox, logBox);
      container.appendChild(el);
    });
}

function renderCitationsIndex(container) {
  const panel = document.createElement("div");
  panel.className = "panel";
  const h2 = document.createElement("h2"); h2.textContent = "Master Citation Ledger";
  const search = document.createElement("input");
  search.type = "text"; search.placeholder = "Search citations by outlet or headline...";
  search.style.width = "100%"; search.style.marginBottom = "1rem";
  const listWrap = document.createElement("div");

  function drawLists(query) {
    listWrap.innerHTML = "";
    const q = (query || "").toLowerCase();
    const h3v = document.createElement("h3"); h3v.textContent = "Verified Primary Records [1, 2, 3...]";
    const ulv = document.createElement("ul");
    const h3c = document.createElement("h3"); h3c.textContent = "Unverified Claims & Commentary [a, b, c...]";
    const ulc = document.createElement("ul");

    cachedData.articles.forEach(art => {
      (art.verified_sources || new Array()).forEach(s => {
        if (q && !(s.label + " " + art.headline).toLowerCase().includes(q)) return;
        const li = document.createElement("li");
        const a = document.createElement("a"); a.href = s.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = s.label;
        li.append(a, document.createTextNode(" — cited in \"" + art.headline + "\""));
        ulv.appendChild(li);
      });
      (art.claim_sources || new Array()).forEach(s => {
        if (q && !(s.label + " " + art.headline).toLowerCase().includes(q)) return;
        const li = document.createElement("li");
        const a = document.createElement("a"); a.href = s.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = s.label;
        li.append(a, document.createTextNode(" — cited in \"" + art.headline + "\""));
        ulc.appendChild(li);
      });
    });
    listWrap.append(h3v, ulv, h3c, ulc);
  }
  search.oninput = function () { drawLists(search.value); };
  drawLists("");
  panel.append(h2, search, listWrap);
  container.appendChild(panel);
}

function renderCharter(container) {
  const panel = document.createElement("div");
  panel.className = "panel";
  const sections = [
    ["How We Work & Corrections Charter", "Truth & Light (Veritas et Lux) operates on a single principle: verifiable facts are more valuable than tribal narratives. We do not take political sides, publish clickbait headlines, or use deceptive subscriptions."],
    ["1. Separation of Fact [1] and Claim [a]", "Solid numbered badges mark concrete dates, legislation, and official events confirmed across independent sources. Dashed lettered badges [a] mark single-source statements, projections, or opinions."],
    ["2. Original Source Respect", "We synthesize factual timelines in neutral language and link directly to the original reporting or public record so readers can verify every detail."],
    ["3. Rapid Takedown & Public Apologies", "When an error is flagged, the disputed badge is immediately marked for review, downgraded to [a], or removed. All corrections and apologies are permanently logged on the entry."],
    ["4. Zero-Tracking Relevance Scoring (0–99)", "The 0–99 Relevance Score combines objective public impact with your chosen UK region. Preferences and local review flags are stored inside your browser only."]
  ];
  sections.forEach((sec, idx) => {
    const h = document.createElement(idx === 0 ? "h2" : "h3");
    h.textContent = sec[0];
    const p = document.createElement("p");
    p.textContent = sec[1];
    panel.append(h, p);
  });
  container.appendChild(panel);
}
function renderView() {
  const container = document.getElementById("appContainer");
  container.innerHTML = "";
  if (currentView === "feed") renderFeed(container);
  else if (currentView === "citations") renderCitationsIndex(container);
  else if (currentView === "charter") renderCharter(container);
}
window.onload = function () {
  const savedRegion = localStorage.getItem("tl_region");
  if (savedRegion) document.getElementById("regionSelect").value = savedRegion;
  if (localStorage.getItem("tl_theme") === "dark") {
    document.body.classList.add("dark");
    document.getElementById("themeBtn").textContent = "Light Mode";
  }
  renderView();
};
