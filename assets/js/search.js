const WEIGHTS = { title: 10, tags: 6, author: 6, summary: 3, body: 1 };
const EXCERPT_BEFORE = 60;
const EXCERPT_LENGTH = 200;

const indexUrl = document.currentScript.dataset.index;
const form = document.getElementById("search-form");
const input = document.getElementById("search-input");
const status = document.getElementById("search-status");
const list = document.getElementById("search-results");

// Strips accents so "maori" finds "Māori". Keeps a map back to the original
// string so highlights land on the right characters even when lengths differ.
function fold(text) {
  let folded = "";
  const map = [];
  let i = 0;
  for (const char of text) {
    const plain = char.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    for (let k = 0; k < plain.length; k++) map.push(i);
    folded += plain;
    i += char.length;
  }
  map.push(text.length);
  return { folded, map };
}

function tokenize(query) {
  return [...new Set(fold(query).folded.split(/\s+/).filter(Boolean))];
}

let docs = null;
const loading = fetch(indexUrl)
  .then((res) => res.json())
  .then((entries) => {
    docs = entries.map((entry) => {
      const folded = {};
      for (const field of Object.keys(WEIGHTS)) folded[field] = fold(entry[field] || "").folded;
      return { entry, folded };
    });
  })
  .catch(() => {
    status.textContent = "Search couldn't load. Try refreshing the page.";
  });

function score(doc, tokens, phrase) {
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const [field, weight] of Object.entries(WEIGHTS)) {
      const at = doc.folded[field].indexOf(token);
      if (at === -1) continue;
      const wordStart = at === 0 || /\W/.test(doc.folded[field][at - 1]);
      best = Math.max(best, weight * (wordStart ? 1.5 : 1));
    }
    if (best === 0) return 0;
    total += best;
  }
  if (tokens.length > 1 && doc.folded.title.includes(phrase)) total += 20;
  return total;
}

function ranges(folded, tokens) {
  const found = [];
  for (const token of tokens) {
    let at = folded.indexOf(token);
    while (at !== -1) {
      found.push([at, at + token.length]);
      at = folded.indexOf(token, at + token.length);
    }
  }
  found.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const range of found) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
  }
  return merged;
}

function highlight(text, tokens) {
  const { folded, map } = fold(text);
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const [start, end] of ranges(folded, tokens)) {
    const from = map[start];
    const to = map[end];
    fragment.append(text.slice(cursor, from));
    const mark = document.createElement("mark");
    mark.className = "rounded-sm bg-accent/15 text-heading px-0.5 -mx-0.5";
    mark.textContent = text.slice(from, to);
    fragment.append(mark);
    cursor = to;
  }
  fragment.append(text.slice(cursor));
  return fragment;
}

// Prefer the description when it matches, then the passage around the first
// match in the body, then whatever introduces the page.
function excerpt(doc, tokens) {
  const { summary = "", body = "" } = doc.entry;
  if (tokens.some((t) => doc.folded.summary.includes(t))) return summary;
  const hits = tokens.map((t) => doc.folded.body.indexOf(t)).filter((at) => at !== -1);
  if (!hits.length) return summary || clip(body, 0);
  const { map } = fold(body);
  return clip(body, map[Math.min(...hits)]);
}

function clip(body, hit) {
  let start = Math.max(0, hit - EXCERPT_BEFORE);
  if (start > 0) start = body.indexOf(" ", start) + 1;
  let end = Math.min(body.length, start + EXCERPT_LENGTH);
  const space = body.lastIndexOf(" ", end);
  if (end < body.length && space > start) end = space;
  return (start > 0 ? "… " : "") + body.slice(start, end) + (end < body.length ? " …" : "");
}

function renderResult(doc, tokens) {
  const { entry } = doc;
  const li = document.createElement("li");
  li.className = "py-4 border-b border-line last:border-b-0";

  const link = document.createElement("a");
  link.href = entry.url;
  link.className = "link-sweep text-heading font-medium";
  link.append(highlight(entry.title, tokens));

  const meta = document.createElement("p");
  meta.className = "flex flex-wrap items-baseline gap-x-2 mt-1 mb-0 font-display text-xs uppercase tracking-wider tabular-nums text-muted";
  const parts = [entry.kind];
  if (entry.author) parts.push("by " + entry.author);
  else if (entry.dateLabel) parts.push(entry.dateLabel);
  meta.textContent = parts.join(" · ");

  li.append(link, meta);

  const text = excerpt(doc, tokens);
  if (text) {
    const p = document.createElement("p");
    p.className = "mt-1 mb-0 text-sm text-muted leading-relaxed line-clamp-3";
    p.append(highlight(text, tokens));
    li.append(p);
  }
  return li;
}

let announce;
function search() {
  const query = input.value.trim();
  const url = query ? "?q=" + encodeURIComponent(query) : location.pathname;
  history.replaceState(null, "", url);

  clearTimeout(announce);
  list.replaceChildren();
  if (!query) {
    status.textContent = "";
    return;
  }
  if (!docs) {
    status.textContent = "Searching…";
    loading.then(search);
    return;
  }

  const tokens = tokenize(query);
  const phrase = tokens.join(" ");
  const results = docs
    .map((doc) => ({ doc, score: score(doc, tokens, phrase) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (b.doc.entry.date || "").localeCompare(a.doc.entry.date || ""));

  list.replaceChildren(...results.map((r) => renderResult(r.doc, tokens)));

  // Wait for a pause in typing so screen readers aren't read every keystroke.
  const count = results.length;
  announce = setTimeout(() => {
    status.textContent = count === 0 ? "No results" : count === 1 ? "1 result" : count + " results";
  }, 400);
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  search();
});
input.addEventListener("input", search);

const initial = new URLSearchParams(location.search).get("q");
if (initial) {
  input.value = initial;
  search();
}
