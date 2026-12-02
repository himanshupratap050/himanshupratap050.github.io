(() => {
    "use strict";
    const { SUPABASE_URL: BASE, SUPABASE_KEY: KEY } = window.PORTFOLIO_CONFIG;
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    /* ---------- what each tab edits: [column, label, type, required] ---------- */
    const TABLES = {
        projects: {
            label: "Projects", titleCol: "title", order: "sort_order.asc,created_at.desc",
            fields: [
                ["title", "Title", "text", true], ["description", "Description", "textarea"],
                ["tech", "Tech stack (comma separated)", "tags"], ["github_url", "GitHub URL", "url"],
                ["live_url", "Live demo URL", "url"], ["video_url", "Demo video link (YouTube, optional)", "url"],
                ["image_url", "Cover image URL (a screenshot of the project)", "url"],
                ["sort_order", "Order (smaller number shows first)", "number"],
                ["featured", "Featured (shown first on the site)", "bool"], ["published", "Published (visible on the site)", "bool"],
            ],
        },
        skills: {
            label: "Skills", titleCol: "title", order: "sort_order.asc,created_at.asc",
            fields: [
                ["title", "Technology name (its logo appears automatically)", "text", true],
                ["category", "Category", "select", false, ["Languages", "Frontend", "Backend", "Database", "Tools & Platforms", "Other"]],
                ["logo_url", "Custom logo URL (only if the automatic logo is wrong or missing)", "url"],
                ["sort_order", "Order", "number"], ["published", "Published", "bool"],
            ],
        },
        timeline: {
            label: "Timeline", titleCol: "title", order: "sort_order.asc,created_at.asc",
            fields: [
                ["when_label", "When (e.g. Nov 2026 or 2022 – 2023)", "text", true], ["title", "Title", "text", true],
                ["org", "Place / organisation", "text"], ["description", "Description", "textarea"],
                ["sort_order", "Order (1 = top = your latest / current, then 2, 3 ...)", "number"], ["published", "Published", "bool"],
            ],
        },
        posts: {
            label: "Blog", titleCol: "title", order: "created_at.desc",
            fields: [
                ["title", "Title", "text", true],
                ["slug", "Link name (auto-made from the title if left empty, e.g. my-first-post)", "text"],
                ["excerpt", "Short summary (shown on cards and in Google)", "textarea"],
                ["cover_url", "Cover image (optional)", "url"],
                ["tags", "Tags (comma separated)", "tags"],
                ["content_md", "Article (Markdown)", "markdown"],
                ["published", "Published (untick to keep it as a draft)", "bool"],
            ],
        },
        achievements: {
            label: "Achievements", titleCol: "title", order: "sort_order.asc,created_at.asc",
            fields: [
                ["title", "Title", "text", true], ["description", "Description", "textarea"],
                ["icon", "Icon (one emoji)", "text"], ["link_url", "Certificate / proof link", "url"],
                ["sort_order", "Order", "number"], ["published", "Published", "bool"],
            ],
        },
    };
    const SETTINGS = [
        ["name", "Name", "text"], ["tagline", "Headline (under your name)", "text"],
        ["hero_description", "Hero description", "textarea"], ["about", "About me (footer)", "textarea"],
        ["education", "Education line (e.g. HNBGU (2028))", "text"], ["location", "Location", "text"],
        ["email", "Email", "text"], ["phone", "Phone (10 digits)", "text"],
        ["github_url", "GitHub URL", "url"], ["linkedin_url", "LinkedIn URL", "url"],
        ["resume_url", "Resume link", "url"], ["photo_url", "Photo URL (blank = default photo)", "url"],
    ];

    /* ---------- auth + REST (no library needed) ---------- */
    const SKEY = "portfolio_admin_session";
    let session = null;
    const saveSession = (s) => {
        session = s ? {
            access_token: s.access_token, refresh_token: s.refresh_token,
            expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
        } : null;
        try { s ? sessionStorage.setItem(SKEY, JSON.stringify(session)) : sessionStorage.removeItem(SKEY); } catch (e) { /* ignore */ }
    };
    async function auth(path, body) {
        const r = await fetch(`${BASE}/auth/v1/${path}`, {
            method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error_description || j.msg || j.message || "Login failed");
        return j;
    }
    async function token() {
        if (!session) throw new Error("Not logged in");
        if (session.expires_at - 60 < Date.now() / 1000) saveSession(await auth("token?grant_type=refresh_token", { refresh_token: session.refresh_token }));
        return session.access_token;
    }
    async function db(path, { method = "GET", body, prefer } = {}) {
        const t = await token();
        const res = await fetch(`${BASE}/rest/v1/${path}`, {
            method, body: body === undefined ? undefined : JSON.stringify(body),
            headers: { apikey: KEY, Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
        });
        const text = await res.text();
        if (!res.ok) { let m = text; try { m = JSON.parse(text).message || text; } catch (e) { /* ignore */ } throw new Error(m); }
        return text ? JSON.parse(text) : null;
    }

    /* ---------- ui helpers ---------- */
    let toastTimer;
    function toast(msg, isErr) {
        const t = $("toast"); t.textContent = msg; t.className = "admin-toast" + (isErr ? " err" : "");
        clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add("is-hidden"), 3500);
    }
    /* ---------- file upload to the public "media" bucket ---------- */
    const UPLOADS = {
        image_url: { folder: "projects", accept: "image/jpeg,image/png,image/webp" },
        cover_url: { folder: "blog", accept: "image/jpeg,image/png,image/webp" },
        photo_url: { folder: "profile", accept: "image/jpeg,image/png,image/webp" },
        logo_url: { folder: "logos", accept: "image/svg+xml,image/png,image/webp,image/jpeg" },
        resume_url: { folder: "resume", accept: "application/pdf" },
    };
    async function shrink(file) { // big photos -> max 1600px WebP (saves free storage and bandwidth)
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
        const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.86));
        return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".webp", { type: "image/webp" }) : file;
    }
    async function upload(file, folder) {
        if (file.size > 12 * 1024 * 1024) throw new Error("File is too big (max 5 MB after compression).");
        file = await shrink(file);
        if (file.size > 5 * 1024 * 1024) throw new Error("File is bigger than 5 MB. Please use a smaller file.");
        const path = `${folder}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const res = await fetch(`${BASE}/storage/v1/object/media/${path}`, {
            method: "POST", body: file,
            headers: { apikey: KEY, Authorization: `Bearer ${await token()}`, "Content-Type": file.type, "x-upsert": "true" },
        });
        if (!res.ok) { let m = await res.text(); try { m = JSON.parse(m).message || m; } catch (e) { /* ignore */ } throw new Error(m); }
        return `${BASE}/storage/v1/object/public/media/${path}`;
    }
    function bindMdImage() {
        panel().querySelectorAll("input[data-md]").forEach((inp) => inp.addEventListener("change", async () => {
            const f = inp.files[0]; if (!f) return;
            const label = inp.closest("label"); label.firstChild.textContent = "Uploading…";
            try {
                const url = await upload(f, "blog"), ta = $("f_content_md"), pos = ta.selectionStart ?? ta.value.length;
                ta.value = `${ta.value.slice(0, pos)}\n\n![](${url})\n\n${ta.value.slice(pos)}`; toast("Image inserted ✓");
            } catch (e) { toast(e.message, true); }
            label.firstChild.textContent = "⬆ Insert image"; inp.value = "";
        }));
    }
    function bindUploads() {
        bindMdImage();
        panel().querySelectorAll("input[data-up]").forEach((inp) => inp.addEventListener("change", async () => {
            const f = inp.files[0]; if (!f) return;
            const label = inp.closest("label"); label.firstChild.textContent = "Uploading…";
            try {
                const url = await upload(f, UPLOADS[inp.dataset.up].folder);
                const target = $(`f_${inp.dataset.up}`); target.value = url; target.dispatchEvent(new Event("input"));
                toast("Uploaded ✓ (now press Save)");
            } catch (e) { toast(e.message, true); }
            label.firstChild.textContent = "⬆ Upload"; inp.value = "";
        }));
    }

    function fieldHtml([col, label, type, , opts], val) {
        const id = `f_${col}`;
        if (type === "select") return `<div class="form-group"><label for="${id}">${esc(label)}</label><select id="${id}">${opts.map((o) => `<option ${o === val ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></div>`;
        if (type === "bool") return `<div class="form-group"><label class="check-row"><input type="checkbox" id="${id}" ${val ? "checked" : ""}> ${esc(label)}</label></div>`;
        if (type === "markdown") return `<div class="form-group"><label for="${id}">${esc(label)}</label><textarea id="${id}" rows="18" class="mono">${esc(val)}</textarea>
      <div class="md-tools"><label class="admin-btn ghost upl">⬆ Insert image<input type="file" hidden data-md accept="image/jpeg,image/png,image/webp"></label>
      <span class="hint"># Heading · **bold** · *italic* · - list · [text](link) · \`code\` · > quote</span></div></div>`;
        if (type === "textarea") return `<div class="form-group"><label for="${id}">${esc(label)}</label><textarea id="${id}" rows="4">${esc(val)}</textarea></div>`;
        const v = type === "tags" ? (val || []).join(", ") : val;
        const input = `<input id="${id}" type="${type === "number" ? "number" : "text"}" value="${esc(v)}">`;
        if (UPLOADS[col]) return `<div class="form-group"><label for="${id}">${esc(label)}</label><div class="up-row">${input}<label class="admin-btn ghost upl">⬆ Upload<input type="file" hidden data-up="${col}" accept="${UPLOADS[col].accept}"></label></div></div>`;
        return `<div class="form-group"><label for="${id}">${esc(label)}</label>${input}</div>`;
    }
    function readField([col, label, type, req]) {
        const el = $(`f_${col}`);
        if (type === "bool") return el.checked;
        if (type === "select") return el.value;
        if (type === "number") return Number(el.value) || 0;
        if (type === "tags") return el.value.split(",").map((x) => x.trim()).filter(Boolean);
        const v = el.value.trim();
        if (req && !v) throw new Error(`${label} is required`);
        return v;
    }
    async function guarded(btn, fn) {
        btn.disabled = true;
        try { await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
    }

    /* ---------- views ---------- */
    const panel = () => $("panel");
    let current = "projects";

    function renderTabs() {
        $("tabs").innerHTML = [...Object.keys(TABLES), "messages", "settings"].map((k) =>
            `<button type="button" data-tab="${k}" class="${k === current ? "active" : ""}">${k === "settings" ? "Site settings" : k === "messages" ? `Messages${unread ? ` (${unread})` : ""}` : TABLES[k].label}</button>`).join("");
        $("tabs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { current = b.dataset.tab; show(); }));
    }
    function show() { renderTabs(); current === "settings" ? showSettings() : current === "messages" ? showMessages() : showList(); }

    async function showList() {
        const cfg = TABLES[current];
        panel().innerHTML = "<p>Loading…</p>";
        try {
            const rows = await db(`${current}?select=*&order=${cfg.order}`);
            panel().innerHTML = `<div class="panel-top"><h2>${cfg.label} (${rows.length})</h2><button class="admin-btn" id="addBtn" type="button">+ Add new</button></div>` +
                (rows.length ? rows.map((r) => `<div class="row-item"><div class="grow">${esc(r[cfg.titleCol])}${r.published === false ? `<span class="badge">${current === "posts" ? "draft" : "hidden"}</span>` : ""}${r.featured ? '<span class="badge">featured</span>' : ""}</div>
          <div class="btns"><button class="admin-btn ghost" data-edit="${r.id}" type="button">Edit</button><button class="admin-btn danger" data-del="${r.id}" type="button">Delete</button></div></div>`).join("")
                    : '<p class="hint">Nothing here yet. Click “Add new”.</p>');
            $("addBtn").addEventListener("click", () => showForm(null));
            panel().querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => showForm(rows.find((r) => r.id === b.dataset.edit))));
            panel().querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
                const row = rows.find((r) => r.id === b.dataset.del);
                if (!confirm(`Delete “${row[cfg.titleCol]}”? This cannot be undone.`)) return;
                guarded(b, async () => { await db(`${current}?id=eq.${row.id}`, { method: "DELETE" }); toast("Deleted"); showList(); });
            }));
        } catch (e) { panel().innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
    }

    function showForm(row) {
        const cfg = TABLES[current];
        const defaults = { published: current !== "posts", sort_order: 0, category: "Other" };
        panel().innerHTML = `<h2>${row ? "Edit" : "Add"} ${esc(cfg.label.replace(/s$/, ""))}</h2><form id="itemForm">${cfg.fields.map((f) => fieldHtml(f, row ? row[f[0]] : defaults[f[0]])).join("")}
      <div class="form-actions"><button class="admin-btn" type="submit">Save</button><button class="admin-btn ghost" type="button" id="cancelBtn">Cancel</button></div></form>`;
        $("cancelBtn").addEventListener("click", showList);
        bindUploads();
        if (current === "skills" && window.TechLogo) {
            const inp = $("f_title"), custom = $("f_logo_url"), box = document.createElement("div"); box.className = "logo-prev"; inp.parentElement.appendChild(box);
            let t; const show = () => {
                clearTimeout(t); t = setTimeout(() => {
                    box.textContent = ""; const v = inp.value.trim(); if (!v) return;
                    const img = document.createElement("img"); img.alt = ""; box.appendChild(img);
                    TechLogo.attach(img, v, custom.value.trim(), () => { box.textContent = "No logo found. The first letter will be shown. You can paste a custom logo URL below."; });
                }, 250);
            };
            inp.addEventListener("input", show); custom.addEventListener("input", show); show();
        }
        $("itemForm").addEventListener("submit", (e) => {
            e.preventDefault();
            guarded(e.submitter || e.target.querySelector("button[type=submit]"), async () => {
                const body = {}; cfg.fields.forEach((f) => { body[f[0]] = readField(f); });
                if (current === "posts") {
                    body.slug = (body.slug || body.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `post-${Date.now().toString(36)}`;
                    if (body.published && !(row && row.published_at)) body.published_at = new Date().toISOString();
                }
                if (row) await db(`${current}?id=eq.${row.id}`, { method: "PATCH", body, prefer: "return=minimal" });
                else await db(current, { method: "POST", body, prefer: "return=minimal" });
                toast("Saved ✓"); showList();
            });
        });
    }

    let unread = 0;
    async function showMessages() {
        panel().innerHTML = "<p>Loading…</p>";
        try {
            const rows = await db("messages?select=*&order=created_at.desc&limit=200");
            unread = rows.filter((r) => !r.is_read).length; renderTabs();
            panel().innerHTML = `<div class="panel-top"><h2>Messages (${rows.length})</h2></div>` + (rows.length ? rows.map((r) =>
                `<div class="row-item msg ${r.is_read ? "" : "unread"}"><div class="grow"><b>${esc(r.name)}</b> · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a><span class="badge">${esc(new Date(r.created_at).toLocaleString())}</span>${r.is_read ? "" : '<span class="badge">new</span>'}<div class="msgtext">${esc(r.message)}</div></div>
        <div class="btns"><button class="admin-btn ghost" data-read="${r.id}" type="button">${r.is_read ? "Mark unread" : "Mark read"}</button><button class="admin-btn danger" data-del="${r.id}" type="button">Delete</button></div></div>`).join("")
                : '<p class="hint">No messages yet.</p>');
            panel().querySelectorAll("[data-read]").forEach((b) => b.addEventListener("click", () => guarded(b, async () => {
                const row = rows.find((r) => r.id === b.dataset.read);
                await db(`messages?id=eq.${row.id}`, { method: "PATCH", body: { is_read: !row.is_read }, prefer: "return=minimal" }); showMessages();
            })));
            panel().querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
                if (!confirm("Delete this message?")) return;
                guarded(b, async () => { await db(`messages?id=eq.${b.dataset.del}`, { method: "DELETE" }); toast("Deleted"); showMessages(); });
            }));
        } catch (e) { panel().innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
    }
    async function backup(btn) {
        const names = ["site_settings", "projects", "skills", "achievements", "timeline", "messages"], out = { exported_at: new Date().toISOString() };
        for (const n of names) out[n] = await db(`${n}?select=*`);
        const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
        const link = Object.assign(document.createElement("a"), { href: url, download: `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); toast("Backup downloaded ✓");
    }
    async function showSettings() {
        panel().innerHTML = "<p>Loading…</p>";
        try {
            const [s] = await db("site_settings?select=*&id=eq.1");
            panel().innerHTML = `<h2>Site settings</h2><form id="setForm">${SETTINGS.map((f) => fieldHtml(f, s ? s[f[0]] : "")).join("")}
        <div class="form-actions"><button class="admin-btn" type="submit">Save settings</button><button class="admin-btn ghost" type="button" id="backupBtn">⬇ Download backup (JSON)</button></div></form>`;
            bindUploads(); $("backupBtn").addEventListener("click", (e) => guarded(e.currentTarget, () => backup()));
            $("setForm").addEventListener("submit", (e) => {
                e.preventDefault();
                guarded(e.target.querySelector("button[type=submit]"), async () => {
                    const body = {}; SETTINGS.forEach((f) => { body[f[0]] = readField(f); });
                    await db("site_settings?id=eq.1", { method: "PATCH", body, prefer: "return=minimal" });
                    toast("Settings saved ✓");
                });
            });
        } catch (e) { panel().innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
    }

    /* ---------- login / logout ---------- */
    async function enter() {
        // Only users listed in the admins table pass this check (same rule the database enforces).
        const isAdmin = await db("rpc/is_admin", { method: "POST", body: {} });
        if (isAdmin !== true) { await logout(); throw new Error("This account is not an admin."); }
        $("loginView").classList.add("is-hidden"); $("appView").classList.remove("is-hidden"); $("logoutBtn").classList.remove("is-hidden");
        try { unread = (await db("messages?select=id&is_read=eq.false")).length; } catch (e) { /* ignore */ }
        show();
    }
    let lastActive = Date.now();
    ["click", "keydown", "pointermove"].forEach((ev) => addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
    setInterval(() => { if (session && Date.now() - lastActive > 30 * 60 * 1000) { logout().then(() => toast("Logged out after 30 minutes of inactivity", true)); } }, 60000);
    async function logout() {
        try { if (session) await fetch(`${BASE}/auth/v1/logout`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}` } }); } catch (e) { /* ignore */ }
        saveSession(null);
        $("appView").classList.add("is-hidden"); $("logoutBtn").classList.add("is-hidden"); $("loginView").classList.remove("is-hidden");
    }

    document.addEventListener("DOMContentLoaded", async () => {
        $("themeBtn").addEventListener("click", () => {
            const r = document.documentElement, t = r.getAttribute("data-theme") === "light" ? "dark" : "light";
            r.setAttribute("data-theme", t);
            try { localStorage.setItem("theme", t); } catch (e) { /* ignore */ }
        });
        $("logoutBtn").addEventListener("click", logout);
        $("loginForm").addEventListener("submit", (e) => {
            e.preventDefault();
            const err = $("loginErr"); err.classList.add("is-hidden");
            guarded($("loginBtn"), async () => {
                try {
                    saveSession(await auth("token?grant_type=password", { email: $("aEmail").value.trim(), password: $("aPass").value }));
                    $("aPass").value = "";
                    await enter();
                } catch (ex) { err.textContent = ex.message; err.classList.remove("is-hidden"); }
            });
        });
        try {
            try { localStorage.removeItem(SKEY); } catch (e) { /* old persistent login */ }
            try { const s = JSON.parse(sessionStorage.getItem(SKEY) || "null"); if (s) { session = s; await enter(); } } catch (e) { saveSession(null); }
        } catch (e) { saveSession(null); }
    });
})();