(() => {
  "use strict";
  const { SUPABASE_URL, SUPABASE_KEY } = window.PORTFOLIO_CONFIG;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");

  /* ---------- tiny REST client (read = public, insert = messages only) ---------- */
  async function api(path, opts = {}) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...opts,
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  /* ---------- load data (falls back to last good copy if the DB is asleep) ---------- */
  const CACHE_KEY = "portfolio_cache_v1";
  async function loadAll() {
    try {
      const [settings, skills, achievements, projects] = await Promise.all([
        api("site_settings?select=*&id=eq.1"),
        api("skills?select=*&order=sort_order.asc,created_at.asc"),
        api("achievements?select=*&order=sort_order.asc,created_at.asc"),
        api("projects?select=*&order=featured.desc,sort_order.asc,created_at.desc"),
      ]);
      const data = { settings: settings[0] || {}, skills, achievements, projects };
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
      return data;
    } catch (err) {
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) return JSON.parse(cached);
      } catch (e) { /* ignore */ }
      return null;
    }
  }

  /* ---------- helpers ---------- */
  const setText = (id, v) => { const el = $(id); if (el && v) el.textContent = v; };
  function setLink(id, url, fallbackHide = true) {
    const el = $(id); if (!el) return;
    const u = safeUrl(url);
    if (u) el.href = u; else if (fallbackHide) el.style.display = "none";
  }
  const linkBtn = (url, label, icon) => {
    const u = safeUrl(url);
    return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="section-link-btn certificate-btn">${esc(label)} <i class="${icon}"></i></a>` : "";
  };
  const fill = (id, items, render) => {
    const el = $(id); if (!el) return;
    el.innerHTML = items && items.length ? items.map(render).join("") : '<p class="empty-note">Coming soon.</p>';
  };

  /* ---------- renderers ---------- */
  function renderSettings(s) {
    if (!s || !Object.keys(s).length) return;
    setText("heroName", s.name); setText("logoName", s.name); setText("footName", s.name);
    setText("heroTitle", s.tagline); setText("heroDesc", s.hero_description);
    if (s.location || s.education) {
      setText("heroLocation", [s.location && `📍 ${s.location}`, s.education && `🎓 ${s.education}`].filter(Boolean).join(" | "));
    }
    setText("footAbout", s.about);
    if (s.location) setText("footLocation", `📍 ${s.location}`);
    if (safeUrl(s.photo_url)) $("heroPhoto").src = s.photo_url;

    setLink("linkGithub", s.github_url); setLink("footGithub", s.github_url);
    setLink("linkLinkedin", s.linkedin_url); setLink("footLinkedin", s.linkedin_url);
    setLink("linkResume", s.resume_url);
    const digits = String(s.phone || "").replace(/\D/g, "");
    if (digits) {
      $("linkWhatsapp").href = `https://wa.me/${digits.length === 10 ? "91" + digits : digits}`;
      $("footPhone").href = `tel:${digits}`; setText("footPhoneText", s.phone);
    } else { $("linkWhatsapp").style.display = "none"; $("footPhone").style.display = "none"; }
    if (s.email) { $("footEmail").href = `mailto:${s.email}`; setText("footEmailText", s.email); }
    else $("footEmail").style.display = "none";
  }

  const skillCard = (s) =>
    `<div class="skill-card"><div class="skill-icon">${esc(s.icon || "💡")}</div><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p></div>`;

  const achievementCard = (a) =>
    `<div class="achievement-card"><div class="achievement-icon">${esc(a.icon || "🏆")}</div><h4>${esc(a.title)}</h4><p>${esc(a.description)}</p>${linkBtn(a.link_url, "View Certificate", "fa-solid fa-certificate")}</div>`;

  const projectCard = (p) => {
    const img = safeUrl(p.image_url);
    const top = img
      ? `<img class="project-thumb" src="${esc(img)}" alt="${esc(p.title)} screenshot" loading="lazy">`
      : `<div class="project-icon">🚀</div>`;
    const tags = (p.tech || []).length ? `<div class="tech-tags">${p.tech.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : "";
    const links = linkBtn(p.github_url, "Code", "fa-brands fa-github") + linkBtn(p.live_url, "Live Demo", "fa-solid fa-arrow-up-right-from-square");
    return `<div class="project-card">${top}<h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>${tags}<div class="project-links">${links}</div></div>`;
  };

  /* ---------- theme toggle (unchanged behaviour) ---------- */
  function initTheme() {
    const toggle = $("themeSwitch");
    let saved = null;
    try { saved = localStorage.getItem("theme"); } catch (e) { /* ignore */ }
    if (saved === "dark") { document.body.classList.add("dark"); toggle.checked = true; }
    toggle.addEventListener("change", () => {
      document.body.classList.toggle("dark", toggle.checked);
      try { localStorage.setItem("theme", toggle.checked ? "dark" : "light"); } catch (e) { /* ignore */ }
    });
  }

  /* ---------- contact form -> messages table ---------- */
  function initForm() {
    const form = $("contactForm"), box = $("formStatus");
    const show = (text, ok) => {
      box.textContent = text;
      box.className = ok ? "form-success" : "form-error";
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      if (f.get("_gotcha")) { show("✅ Message sent successfully!", true); return; } // bot: pretend success
      const name = String(f.get("name") || "").trim();
      const email = String(f.get("email") || "").trim();
      const subject = String(f.get("subject") || "").trim();
      const msg = String(f.get("message") || "").trim();
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || !subject || !msg) { show("Please fill all fields with a valid email.", false); return; }
      let last = 0;
      try { last = Number(localStorage.getItem("lastSent") || 0); } catch (e) { /* ignore */ }
      if (Date.now() - last < 30000) { show("Please wait a few seconds before sending another message.", false); return; }

      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      try {
        await api("messages", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ name, email, message: `Subject: ${subject}\n\n${msg}`.slice(0, 3000) }),
        });
        try { localStorage.setItem("lastSent", String(Date.now())); } catch (e) { /* ignore */ }
        form.reset();
        show("✅ Message sent successfully!", true);
      } catch (err) {
        show("Sorry, the message could not be sent. Please try again or email me directly.", false);
      } finally { btn.disabled = false; }
    });
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", async () => {
    $("year").textContent = new Date().getFullYear();
    initTheme();
    initForm();
    const data = await loadAll();
    if (!data) {
      ["skillsGrid", "achievementsGrid", "projectsGrid"].forEach((id) => {
        $(id).innerHTML = '<p class="empty-note">Content could not be loaded right now. Please refresh in a moment.</p>';
      });
      return;
    }
    renderSettings(data.settings);
    fill("skillsGrid", data.skills, skillCard);
    fill("achievementsGrid", data.achievements, achievementCard);
    fill("projectsGrid", data.projects, projectCard);
  });
})();
