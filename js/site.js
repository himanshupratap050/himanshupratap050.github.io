(() => {
  "use strict";
  const { SUPABASE_URL: BASE, SUPABASE_KEY: KEY } = window.PORTFOLIO_CONFIG;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(pointer: fine)").matches;

  /* ---------- data (public read-only REST) ---------- */
  async function api(path, opts = {}) {
    const res = await fetch(`${BASE}/rest/v1/${path}`, {
      ...opts, headers: { apikey: KEY, "Content-Type": "application/json", ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const CACHE = "portfolio_cache_v1";
  async function loadAll() {
    try {
      const [s, skills, achievements, projects, timeline, posts, cfg] = await Promise.all([
        api("site_settings?select=*&id=eq.1"),
        api("skills?select=*&order=sort_order.asc,created_at.asc"),
        api("achievements?select=*&order=sort_order.asc,created_at.asc"),
        api("projects?select=*&order=featured.desc,sort_order.asc,created_at.desc"),
        api("timeline?select=*&order=sort_order.asc,created_at.asc").catch(() => []), // site keeps working even before the table exists
        api("posts?select=id,title,slug,excerpt,cover_url,tags,published_at&order=published_at.desc.nullslast&limit=3").catch(() => []),
        api("site_config?select=data&id=eq.1").catch(() => []),
      ]);
      const data = { settings: s[0] || {}, skills, achievements, projects, timeline, posts, config: (cfg[0] && cfg[0].data) || {} };
      try { localStorage.setItem(CACHE, JSON.stringify(data)); } catch (e) { /* ignore */ }
      return data;
    } catch (err) {
      try { const c = localStorage.getItem(CACHE); if (c) return JSON.parse(c); } catch (e) { /* ignore */ }
      return null;
    }
  }

  /* ---------- helpers ---------- */
  const setText = (id, v) => { const el = $(id); if (el && v) el.textContent = v; };
  const setHref = (id, url) => { const el = $(id); if (!el) return; const u = safeUrl(url); u ? (el.href = u) : (el.style.display = "none"); };
  const link = (url, label) => (safeUrl(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : "");
  const fill = (id, items, render) => {
    $(id).innerHTML = items && items.length ? items.map(render).join("") : '<p class="empty">Coming soon.</p>';
  };

  /* ---------- renderers ---------- */
  /* logos: devicon -> simple-icons -> first letter (see logos.js) */
  const logoImg = (name, manual) => `<img data-logo="${esc(name)}" data-manual="${esc(manual || "")}" alt="" loading="lazy">`;
  function hydrate(root) {
    root.querySelectorAll("img[data-logo]").forEach((img) => {
      const name = img.dataset.logo, manual = img.dataset.manual;
      img.removeAttribute("data-logo");
      if (!window.TechLogo) { img.remove(); return; }
      TechLogo.attach(img, name, manual, () => {
        if (img.closest(".plate")) { const b = document.createElement("b"); b.textContent = name.charAt(0).toUpperCase(); img.replaceWith(b); }
        else (img.closest(".cp") || img).remove();
      });
    });
  }
  const CATS = ["Languages", "Frontend", "Backend", "Database", "Tools & Platforms", "Other"];
  function renderSkills(items) {
    const box = $("skillsGrid");
    if (!items || !items.length) { box.innerHTML = '<p class="empty">Coming soon.</p>'; return; }
    const groups = {}; items.forEach((s) => { const c = CATS.includes(s.category) ? s.category : "Other"; (groups[c] = groups[c] || []).push(s); });
    box.innerHTML = CATS.filter((c) => groups[c]).map((c) =>
      `<div class="cat rv"><h3>${esc(c)}</h3><div class="tiles">${groups[c].map((s) =>
        `<div class="card tile"><span class="plate">${logoImg(s.title, s.logo_url)}</span><span>${esc(s.title)}</span></div>`).join("")}</div></div>`).join("");
    hydrate(box);
  }
  function embedUrl(u) {
    try {
      const x = new URL(u), h = x.hostname.replace(/^www\./, ""); let id = "";
      if (h === "youtu.be") id = x.pathname.slice(1);
      else if (h.endsWith("youtube.com")) id = x.searchParams.get("v") || ((x.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{6,15})/) || [])[1] || "");
      if (/^[\w-]{6,15}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
      if (h === "vimeo.com") { const m = x.pathname.match(/\/(\d+)/); if (m) return `https://player.vimeo.com/video/${m[1]}?autoplay=1`; }
    } catch (e) { /* ignore */ }
    return "";
  }
  const initials = (t) => String(t || "?").trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
  const projectCard = (p) => {
    const img = safeUrl(p.image_url);
    const thumb = img ? `<img src="${esc(img)}" alt="${esc(p.title)} screenshot" loading="lazy">` : `<b>${esc(initials(p.title))}</b>`;
    const chips = (p.tech || []).map((t) => `<span><i class="cp">${logoImg(t)}</i>${esc(t)}</span>`).join("");
    const vid = safeUrl(p.video_url);
    const video = vid ? (embedUrl(vid) ? `<button class="vbtn" type="button" data-video="${esc(vid)}">▶ Demo video</button>` : link(vid, "▶ Demo video ↗")) : "";
    return `<article class="card project rv tilt"><div class="thumb">${thumb}</div><div class="body">
      <div class="label">Project${p.featured ? " · Featured" : ""}</div><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      <div class="plinks">${link(p.github_url, "View code ↗")}${link(p.live_url, "Live site ↗")}${video}</div></div></article>`;
  };
  function videoModal() {
    const dlg = $("vModal"), frame = $("vFrame");
    const close = () => { frame.src = "about:blank"; if (dlg.open) dlg.close(); };
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-video]"); if (!b) return;
      const u = embedUrl(b.dataset.video); if (!u) return;
      frame.src = u; dlg.showModal();
    });
    $("vClose").addEventListener("click", close);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener("close", () => { frame.src = "about:blank"; });
  }
  const achCard = (a) =>
    `<div class="card ach rv"><div class="ico">${esc(a.icon || "🏆")}</div><div><h3>${esc(a.title)}</h3><p>${esc(a.description)}</p>${link(a.link_url, "View proof ↗")}</div></div>`;

  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
  const postCard = (p) => {
    const img = safeUrl(p.cover_url), tags = (p.tags || []).map((t) => `<span>${esc(t)}</span>`).join("");
    return `<a class="card post rv" href="blog.html?p=${encodeURIComponent(p.slug)}"><div class="thumb">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<b>${esc(initials(p.title))}</b>`}</div>
      <div class="body"><div class="label">${esc(fmtDate(p.published_at))}</div><h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p>${tags ? `<div class="chips">${tags}</div>` : ""}</div></a>`;
  };
  function renderBlog(items) {
    if (!items || !items.length) {
      $("blog").style.display = "none";
      const a = document.querySelector('.links a[href="#blog"]'); if (a) a.style.display = "none";
      return;
    }
    $("blogGrid").innerHTML = items.map(postCard).join("");
  }

  /* ---------- admin-controlled settings (site_config) ---------- */
  function applyConfig(c) {
    if (!c) return;
    ["about", "skills", "projects", "achievements", "journey", "blog", "contact"].forEach((k) => {
      const sec = $(k); if (!sec) return;
      if (c[`show_${k}`] === false) { sec.style.display = "none"; const a = document.querySelector(`.links a[href="#${k}"]`); if (a) a.style.display = "none"; return; }
      const tag = sec.querySelector(".tag"), h2 = sec.querySelector("h2"), lab = (c[`label_${k}`] || "").trim(), ttl = (c[`title_${k}`] || "").trim();
      if (lab && tag) tag.textContent = lab;
      if (ttl && h2) { const w = ttl.split(/\s+/), last = w.pop(); h2.innerHTML = `${esc(w.join(" "))} <span class="grad">${esc(last)}</span>`; }
    });
    const eye = document.querySelector(".eyebrow"); if (c.greeting && eye) eye.textContent = `👋 ${c.greeting}`;
    if (c.show_stats === false) { const st = document.querySelector(".stats"); if (st) st.style.display = "none"; }
    if (c.contact_text) { const l = document.querySelector("#contact .lead"); if (l) l.textContent = c.contact_text; }
    if (c.show_form === false) { const f = $("contactForm"); if (f) f.style.display = "none"; const g = document.querySelector("#contact .contact"); if (g) g.style.gridTemplateColumns = "1fr"; }
    [["instagram_url", "fa-brands fa-instagram", "Instagram"], ["twitter_url", "fa-brands fa-x-twitter", "X"], ["youtube_url", "fa-brands fa-youtube", "YouTube"]].forEach(([k, ic, label]) => {
      const u = safeUrl(c[k]); if (!u) return;
      const a = document.createElement("a"); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("aria-label", label);
      a.innerHTML = `<i class="${ic}"></i>`; document.querySelector(".socials").appendChild(a);
    });
    if (c.site_title) document.title = c.site_title;
    if (c.site_description) { const m = document.querySelector('meta[name="description"]'); if (m) m.content = c.site_description; }
    if (c.footer_title) { const f = $("footTitle"); f.textContent = c.footer_title; f.hidden = false; }
    if (c.footer_note) { const f = $("footNote"); f.textContent = c.footer_note; f.hidden = false; }
    if (c.show_particles === false) { particlesOn = false; const b = $("bg"); if (b) b.style.display = "none"; }
    let saved = null; try { saved = localStorage.getItem("theme"); } catch (e) { /* ignore */ }
    try { localStorage.setItem("default_theme", c.default_theme === "light" ? "light" : "dark"); } catch (e) { /* ignore */ }
    if (!saved && c.default_theme === "light") { document.documentElement.setAttribute("data-theme", "light"); readAccent(); }
  }

  const TL_LIMIT = 3;
  const tlItem = (t, i) =>
    `<li class="tl-item rv${i >= TL_LIMIT ? " extra" : ""}"><span class="tl-dot"></span><div class="card tl-card"><div class="when">${esc(t.when_label)}</div><h3>${esc(t.title)}</h3>${t.org ? `<div class="org">${esc(t.org)}</div>` : ""}${t.description ? `<p>${esc(t.description)}</p>` : ""}</div></li>`;
  function renderTimeline(items) {
    if (!items || !items.length) {
      $("journey").style.display = "none";
      const a = document.querySelector('.links a[href="#journey"]'); if (a) a.style.display = "none";
      return;
    }
    $("timelineList").innerHTML = items.map((t, i) => tlItem(t, i)).join("");
    const wrap = $("tlWrap"); let busy = false;
    const update = () => {
      busy = false; const line = innerHeight * 0.55, r = wrap.getBoundingClientRect();
      wrap.style.setProperty("--p", Math.min(Math.max((line - r.top) / r.height, 0), 1));
      wrap.querySelectorAll(".tl-item").forEach((li) => li.classList.toggle("on", li.getBoundingClientRect().top < line));
    };
    if (items.length > TL_LIMIT) {
      const more = $("tlMore"), tbtn = $("tlToggle");
      const label = () => { tbtn.textContent = wrap.classList.contains("open") ? "Show less" : `Show more (${items.length - TL_LIMIT})`; };
      more.hidden = false; label();
      tbtn.addEventListener("click", () => {
        const open = wrap.classList.toggle("open"); label();
        if (!open) $("journey").scrollIntoView({ behavior: "smooth" });
        update();
      });
    }
    addEventListener("scroll", () => { if (!busy) { busy = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener("resize", update); update();
  }

  function splitName(name) {
    const h = $("heroName"); h.setAttribute("aria-label", name); h.textContent = "";
    let i = 0;
    name.split(/\s+/).filter(Boolean).forEach((word, wi) => {
      if (wi) h.appendChild(document.createTextNode(" "));
      const w = document.createElement("span"); w.className = "w"; w.setAttribute("aria-hidden", "true");
      [...word].forEach((ch) => { const s = document.createElement("span"); s.style.setProperty("--i", i++); s.textContent = ch; w.appendChild(s); });
      h.appendChild(w);
    });
  }

  let roles = [$("typed").textContent];
  function renderSettings(s) {
    if (!s || !Object.keys(s).length) return;
    if (s.name) { setText("brandName", s.name.split(" ")[0]); setText("footName", s.name); setText("footBig", s.name); splitName(s.name); document.title = `${s.name} | Portfolio`; }
    if (s.tagline) { const r = s.tagline.split("|").map((x) => x.trim()).filter(Boolean); if (r.length) roles = r; }
    setText("heroDesc", s.hero_description); setText("aboutText", s.about || s.hero_description);
    if (s.location) { setText("chipLoc", `📍 ${s.location}`); setText("footLocation", s.location); }
    if (s.education) setText("chipEdu", `🎓 ${s.education}`);
    if (safeUrl(s.photo_url)) $("heroPhoto").src = s.photo_url;
    ["linkGithub"].forEach((id) => setHref(id, s.github_url));
    setHref("linkLinkedin", s.linkedin_url);
    setHref("navResume", s.resume_url); setHref("heroResume", s.resume_url);
    const d = String(s.phone || "").replace(/\D/g, "");
    if (d) { $("linkWhatsapp").href = `https://wa.me/${d.length === 10 ? "91" + d : d}`; $("footPhone").href = `tel:${d}`; setText("footPhoneText", s.phone); }
    else { $("linkWhatsapp").style.display = "none"; $("footPhone").closest("li").style.display = "none"; }
    if (s.email) { $("footEmail").href = `mailto:${s.email}`; setText("footEmailText", s.email); } else $("footEmail").closest("li").style.display = "none";
  }

  /* ---------- effects ---------- */
  function typewriter() {
    const el = $("typed"); if (reduced) { el.textContent = roles[0]; return; }
    let ri = 0, ci = 0, del = false;
    (function tick() {
      const word = roles[ri % roles.length];
      el.textContent = word.slice(0, ci);
      let wait = del ? 35 : 70;
      if (!del && ci === word.length) { del = true; wait = 1600; }
      else if (del && ci === 0) { del = false; ri++; wait = 350; }
      else ci += del ? -1 : 1;
      setTimeout(tick, wait);
    })();
  }
  function reveal() {
    const els = document.querySelectorAll(".rv:not(.in)");
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
  }
  function counters(data) {
    const vals = { stProjects: data.projects.length, stSkills: data.skills.length, stAch: data.achievements.length };
    Object.entries(vals).forEach(([id, n]) => {
      const el = $(id); if (reduced || !("IntersectionObserver" in window)) { el.textContent = n; return; }
      const io = new IntersectionObserver((ents) => {
        if (!ents[0].isIntersecting) return; io.disconnect();
        const t0 = performance.now(); (function step(t) { const p = Math.min((t - t0) / 900, 1); el.textContent = Math.round(n * p); if (p < 1) requestAnimationFrame(step); })(t0);
      });
      io.observe(el);
    });
  }
  function tilt() {
    if (!finePointer || reduced) return;
    document.querySelectorAll(".tilt").forEach((c) => {
      c.addEventListener("pointermove", (e) => {
        const r = c.getBoundingClientRect();
        c.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 7}deg`);
        c.style.setProperty("--rx", `${(0.5 - (e.clientY - r.top) / r.height) * 7}deg`);
      });
      c.addEventListener("pointerleave", () => { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
    });
  }
  function nav() {
    const n = $("nav"), btn = $("menuBtn");
    btn.addEventListener("click", () => { const o = n.classList.toggle("open"); btn.setAttribute("aria-expanded", o); });
    $("links").addEventListener("click", () => { n.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); });
    const links = [...document.querySelectorAll(".links a")];
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${e.target.id}`)); }), { rootMargin: "-45% 0px -50% 0px" });
      document.querySelectorAll("main section[id]").forEach((s) => io.observe(s));
    }
    const bar = $("progress");
    addEventListener("scroll", () => { const h = document.documentElement; bar.style.width = `${(h.scrollTop / Math.max(h.scrollHeight - h.clientHeight, 1)) * 100}%`; }, { passive: true });
    if (finePointer && !reduced) { let raf; addEventListener("pointermove", (e) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const g = $("glow"); g.style.setProperty("--mx", `${e.clientX}px`); g.style.setProperty("--my", `${e.clientY}px`); }); }); }
  }
  let accent = "#34d399", particlesOn = true;
  const readAccent = () => { accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || accent; };
  function theme() {
    const root = document.documentElement, read = () => { accent = getComputedStyle(root).getPropertyValue("--accent").trim() || accent; };
    read();
    $("themeBtn").addEventListener("click", () => {
      const t = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", t); try { localStorage.setItem("theme", t); } catch (e) { /* ignore */ }
      read();
    });
  }
  function particles() {
    if (reduced) return;
    const c = $("bg"), x = c.getContext("2d"); let w, h, pts = [];
    const resize = () => {
      w = c.width = innerWidth; h = c.height = innerHeight;
      pts = Array.from({ length: innerWidth < 700 ? 26 : 56 }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35 }));
    };
    resize(); addEventListener("resize", resize);
    (function frame() {
      if (!particlesOn) return;
      if (!document.hidden) {
        x.clearRect(0, 0, w, h); x.fillStyle = x.strokeStyle = accent;
        pts.forEach((p, i) => {
          p.x += p.vx; p.y += p.vy; if (p.x < 0 || p.x > w) p.vx *= -1; if (p.y < 0 || p.y > h) p.vy *= -1;
          x.globalAlpha = 0.5; x.beginPath(); x.arc(p.x, p.y, 1.6, 0, 6.283); x.fill();
          for (let j = i + 1; j < pts.length; j++) {
            const q = pts[j], d = Math.hypot(p.x - q.x, p.y - q.y);
            if (d < 130) { x.globalAlpha = (1 - d / 130) * 0.28; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); x.stroke(); }
          }
        });
      }
      requestAnimationFrame(frame);
    })();
  }

  /* ---------- contact form -> messages table ---------- */
  function form() {
    const f = $("contactForm"), box = $("formStatus");
    const say = (t, ok) => { box.hidden = false; box.textContent = t; box.className = "note " + (ok ? "ok" : "err"); };
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = new FormData(f);
      if (d.get("_gotcha")) { say("✅ Message sent. Thank you!", true); return; }
      const name = String(d.get("name") || "").trim(), email = String(d.get("email") || "").trim();
      const subject = String(d.get("subject") || "").trim(), msg = String(d.get("message") || "").trim();
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || !subject || !msg) { say("Please fill all fields with a valid email.", false); return; }
      let last = 0; try { last = Number(localStorage.getItem("lastSent") || 0); } catch (er) { /* ignore */ }
      if (Date.now() - last < 30000) { say("Please wait a few seconds before sending another message.", false); return; }
      const btn = $("sendBtn"); btn.disabled = true;
      try {
        await api("messages", {
          method: "POST", headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ name, email, message: `Subject: ${subject}\n\n${msg}`.slice(0, 3000) })
        });
        try { localStorage.setItem("lastSent", String(Date.now())); } catch (er) { /* ignore */ }
        f.reset(); say("✅ Message sent. Thank you!", true);
      } catch (er) { say("Sorry, the message could not be sent. Please try again or email me directly.", false); }
      finally { btn.disabled = false; }
    });
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", async () => {
    $("year").textContent = new Date().getFullYear();
    theme(); nav(); form(); particles(); videoModal();
    splitName($("heroName").textContent.trim());
    const data = await loadAll();
    if (!data) {
      ["projectsGrid", "skillsGrid", "achievementsGrid"].forEach((id) => { $(id).innerHTML = '<p class="empty">Content could not be loaded right now. Please refresh in a moment.</p>'; });
    } else {
      renderSettings(data.settings);
      applyConfig(data.config);
      fill("projectsGrid", data.projects, projectCard); hydrate($("projectsGrid"));
      renderSkills(data.skills);
      fill("achievementsGrid", data.achievements, achCard);
      renderTimeline(data.timeline || []);
      renderBlog(data.posts || []);
      counters(data);
    }
    typewriter(); reveal(); tilt();
  });
})();