(() => {
    "use strict";
    const { SUPABASE_URL: BASE, SUPABASE_KEY: KEY } = window.PORTFOLIO_CONFIG;
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    /* ---------- what each tab edits: [column, label, type, required] ---------- */
    const TABLES = {
        projects: {
            label: "Projects", note: "Featured projects always show first on the website. Use ↑ ↓ to change the order.", titleCol: "title", order: "sort_order.asc,created_at.desc",
            fields: [
                ["title", "Title", "text", true], ["description", "Description", "textarea"],
                ["tech", "Tech stack (comma separated)", "tags"], ["github_url", "GitHub URL", "url"],
                ["live_url", "Live demo URL", "url"], ["video_url", "Demo video link (YouTube, optional)", "url"],
                ["image_url", "Cover image URL (a screenshot of the project)", "url"],
                ["featured", "Featured (shown first on the site)", "bool"], ["published", "Published (visible on the site)", "bool"],
            ],
        },
        skills: {
            label: "Skills", titleCol: "title", order: "sort_order.asc,created_at.asc",
            fields: [
                ["title", "Technology name (its logo appears automatically)", "text", true],
                ["category", "Category", "select", false, ["Languages", "Frontend", "Backend", "Database", "Tools & Platforms", "Other"]],
                ["logo_url", "Custom logo URL (only if the automatic logo is wrong or missing)", "url"], ["published", "Published", "bool"],
            ],
        },
        timeline: {
            label: "Journey", note: "The entry at the top shows first, so keep your current role on top. New entries are added at the top. Use ↑ ↓ to reorder.", titleCol: "title", order: "sort_order.asc,created_at.asc",
            fields: [
                ["when_label", "When (e.g. Nov 2026 or 2022 – 2023)", "text", true], ["title", "Title", "text", true],
                ["org", "Place / organisation", "text"], ["description", "Description", "textarea"], ["published", "Published", "bool"],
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
                ["icon", "Icon (one emoji)", "text"], ["link_url", "Certificate / proof link", "url"], ["published", "Published", "bool"],
            ],
        },
    };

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

    // a write that returns the changed rows, so a blocked change never looks like a success
    async function dbw(path, method, body) {
        const rows = await db(path, { method, body, prefer: "return=representation" });
        if (!rows || !rows.length) throw new Error("Nothing was changed. Check that you are logged in as the admin.");
        return rows;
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
                ta.value = `${ta.value.slice(0, pos)}\n\n![](${url})\n\n${ta.value.slice(pos)}`; dirty = true; toast("Image inserted ✓");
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
                const target = $(`f_${inp.dataset.up}`); target.value = url; target.dispatchEvent(new Event("input", { bubbles: true }));
                toast("Uploaded ✓ (now press Save)");
            } catch (e) { toast(e.message, true); }
            label.firstChild.textContent = "⬆ Upload"; inp.value = "";
        }));
        panel().querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { const t = $(`f_${b.dataset.rm}`); t.value = ""; t.dispatchEvent(new Event("input", { bubbles: true })); }));
        panel().querySelectorAll(".up-prev").forEach((img) => {
            const t = $(`f_${img.id.slice(3)}`);
            const paint = () => { const ok = /^https?:\/\//i.test(t.value.trim()); img.hidden = !ok; if (ok) img.src = t.value.trim(); };
            t.addEventListener("input", paint); paint();
        });
    }

    function fieldHtml([col, label, type, , opts], val) {
        const id = `f_${col}`;
        if (type === "select") return `<div class="form-group"><label for="${id}">${esc(label)}</label><select id="${id}">${opts.map((o) => `<option ${o === val ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></div>`;
        if (type === "bool") return `<div class="form-group"><label class="check-row"><input type="checkbox" id="${id}" ${val ? "checked" : ""}> ${esc(label)}</label></div>`;
        if (type === "markdown") return `<div class="form-group"><label for="${id}">${esc(label)}</label><textarea id="${id}" rows="18" class="mono">${esc(val)}</textarea>
      <div class="md-tools"><label class="admin-btn ghost upl">⬆ Insert image<input type="file" hidden data-md accept="image/jpeg,image/png,image/webp"></label>
      <span class="hint"># Heading · **bold** · *italic* · - list · [text](link) · \`code\` · > quote</span></div></div>`;
        if (type === "textarea") return `<div class="form-group"><label for="${id}">${esc(label)}</label><textarea id="${id}" rows="4">${esc(val)}</textarea></div>`;
        if (type === "lines") return `<div class="form-group"><label for="${id}">${esc(label)}</label><textarea id="${id}" rows="4">${esc(String(val || "").split("|").map((x) => x.trim()).filter(Boolean).join("\n"))}</textarea></div>`;
        const v = type === "tags" ? (val || []).join(", ") : val;
        const input = `<input id="${id}" type="${type === "number" ? "number" : "text"}" value="${esc(v)}">`;
        if (UPLOADS[col]) return `<div class="form-group"><label for="${id}">${esc(label)}</label><div class="up-row">${input}<label class="admin-btn ghost upl">⬆ Upload<input type="file" hidden data-up="${col}" accept="${UPLOADS[col].accept}"></label><button class="admin-btn ghost sm" type="button" data-rm="${col}">Remove</button></div>${/pdf/.test(UPLOADS[col].accept) ? "" : `<img class="up-prev" id="pv_${col}" alt="" hidden>`}</div>`;
        return `<div class="form-group"><label for="${id}">${esc(label)}</label>${input}</div>`;
    }
    function readField([col, label, type, req]) {
        const el = $(`f_${col}`);
        if (type === "bool") return el.checked;
        if (type === "select") return el.value;
        if (type === "number") return Number(el.value) || 0;
        if (type === "tags") return el.value.split(",").map((x) => x.trim()).filter(Boolean);
        if (type === "lines") return el.value.split("\n").map((x) => x.trim()).filter(Boolean).join(" | ");
        let v = el.value.trim();
        if (type === "url" && v) {
            if (!/^https?:\/\//i.test(v)) v = "https://" + v.replace(/^\/+/, "");
            try { new URL(v); } catch (e) { throw new Error(`"${label}" needs a full link, for example https://example.com`); }
        }
        if (req && !v) throw new Error(`${label} is required`);
        return v;
    }
    async function guarded(btn, fn) {
        btn.disabled = true;
        try { await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; }
    }

    /* ---------- views ---------- */
    const panel = () => $("panel");
    let current = "profile";
    let dirty = false;
    const leaveOk = () => !dirty || confirm("You have changes that are not saved. Leave without saving?");
    const watchDirty = (f) => f.addEventListener("input", () => { dirty = true; });
    addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

    /* ---------- website text & settings pages (stored in site_settings + site_config) ---------- */
    const S = (k, l, t = "text") => [k, l, t, false, null, "s"];
    const C = (k, l, t = "text", o = null) => [k, l, t, false, o, "c"];
    const SEC = [["about", "About"], ["skills", "Skills"], ["projects", "Projects"], ["achievements", "Achievements"], ["journey", "Journey"], ["blog", "Blog"], ["contact", "Contact"]];
    const PAGES = {
        profile: {
            label: "Profile", note: "The top part of your website.", groups: [["", [
                S("name", "Your name"), C("greeting", "Greeting above your name (example: Hello, I’m)"),
                S("tagline", "Your roles, one per line (with two or more lines they type out one after another)", "lines"),
                S("hero_description", "Short introduction", "textarea"), S("photo_url", "Your photo (a portrait looks best)", "url"),
                S("resume_url", "Resume (PDF)", "url"), S("location", "Floating label 1 on the photo (your city)"), S("education", "Floating label 2 on the photo (your course or job)"),
            ]]]
        },
        about: { label: "About", groups: [["", [S("about", "About you", "textarea"), C("show_stats", "Show the counters (projects, skills, achievements)", "bool")]]] },
        sections: {
            label: "Sections", note: "Hide a section or change its heading. Leave a heading empty to use the default one.",
            groups: SEC.map(([k, n]) => [n, [C(`show_${k}`, `Show the ${n} section`, "bool"), C(`title_${k}`, "Heading"), C(`label_${k}`, "Small label above the heading (optional)")]])
        },
        contact: {
            label: "Contact & links", note: "Only the links you fill in appear on the website.", groups: [
                ["Contact section", [C("contact_text", "Text under the heading", "textarea"), S("email", "Email shown on the website"), S("phone", "Phone / WhatsApp number (shown publicly)"), C("show_form", "Show the message form", "bool")]],
                ["Social links", [S("github_url", "GitHub", "url"), S("linkedin_url", "LinkedIn", "url"), C("instagram_url", "Instagram", "url"), C("twitter_url", "X (Twitter)", "url"), C("youtube_url", "YouTube", "url")]],
            ]
        },
        site: {
            label: "General", groups: [["", [
                C("default_theme", "Theme for first-time visitors", "select", ["dark", "light"]), C("show_particles", "Moving dots in the background", "bool"),
                C("site_title", "Browser tab title (example: Your Name | Portfolio)"), C("site_description", "Search description (shown in Google)", "textarea"),
                C("footer_title", "Footer heading (optional)"), C("footer_note", "Footer line (optional)"),
            ]]]
        },
    };
    const GROUPS = [
        { id: "website", label: "Website", tabs: ["profile", "about", "contact"] },
        { id: "content", label: "Content", tabs: ["projects", "skills", "timeline", "achievements", "posts"] },
        { id: "messages", label: "Messages", tabs: ["messages"] },
        { id: "settings", label: "Settings", tabs: ["sections", "site"] },
    ];
    const groupOf = (k) => GROUPS.find((g) => g.tabs.includes(k)), lastTab = {};
    const tabLabel = (k) => (PAGES[k] || TABLES[k] || { label: "Messages" }).label;

    function renderTabs() {
        const g = groupOf(current); lastTab[g.id] = current;
        $("tabs").innerHTML = GROUPS.map((x) => `<button type="button" data-group="${x.id}" class="${x === g ? "active" : ""}">${x.label}${x.id === "messages" && unread ? ` (${unread})` : ""}</button>`).join("");
        $("tabs").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
            if (!leaveOk()) return; const t = GROUPS.find((x) => x.id === b.dataset.group); current = lastTab[t.id] || t.tabs[0]; show();
        }));
        const sub = $("subtabs");
        sub.innerHTML = g.tabs.length > 1 ? g.tabs.map((k) => `<button type="button" data-tab="${k}" class="${k === current ? "active" : ""}">${tabLabel(k)}</button>`).join("") : "";
        sub.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { if (!leaveOk()) return; current = b.dataset.tab; show(); }));
    }
    function show() { dirty = false; renderTabs(); PAGES[current] ? showPage(current) : TABLES[current] ? showList() : showMessages(); }

    const toolsHtml = () => `<hr class="divider"><h3>Backup</h3><p class="hint">Download all your content and messages as one file.</p>
    <div class="form-actions"><button class="admin-btn ghost" id="backupBtn" type="button">⬇ Download backup (JSON)</button></div>
    <hr class="divider"><h3>Change password</h3><form id="passForm">
    <div class="form-group"><label for="newPass">New password (at least 8 characters)</label><input id="newPass" type="password" autocomplete="new-password"></div>
    <div class="form-group"><label for="newPass2">Type it again</label><input id="newPass2" type="password" autocomplete="new-password"></div>
    <div class="form-actions"><button class="admin-btn ghost" type="submit">Change password</button></div></form>`;

    async function showPage(key) {
        const pg = PAGES[key], fields = pg.groups.flatMap((g) => g[1]);
        panel().innerHTML = "<p>Loading…</p>";
        try {
            const [[s], [c]] = await Promise.all([db("site_settings?select=*&id=eq.1"), db("site_config?select=*&id=eq.1")]);
            const S0 = s || {}; let C0 = (c && c.data) || {};
            const val = (f) => (f[5] === "s" ? S0[f[0]] : C0[f[0]] === undefined ? (f[0].startsWith("show_") ? true : "") : C0[f[0]]);
            panel().innerHTML = `<h2>${pg.label}</h2>${pg.note ? `<p class="hint" style="margin-bottom:1rem">${pg.note}</p>` : ""}<form id="pgForm">${pg.groups.map(([t, list]) => {
                const inner = list.map((f) => fieldHtml(f, val(f))).join(""); return t ? `<fieldset><legend>${esc(t)}</legend>${inner}</fieldset>` : inner;
            }).join("")}<div class="form-actions"><button class="admin-btn" type="submit">Save changes</button></div></form>${key === "site" ? toolsHtml() : ""}`;
            bindUploads(); watchDirty($("pgForm"));
            $("pgForm").addEventListener("submit", (e) => {
                e.preventDefault();
                guarded(e.target.querySelector("button[type=submit]"), async () => {
                    const sp = {}, cp = {}; fields.forEach((f) => { (f[5] === "s" ? sp : cp)[f[0]] = readField(f); });
                    if (Object.keys(sp).length) await dbw("site_settings?id=eq.1", "PATCH", sp);
                    if (Object.keys(cp).length) { C0 = { ...C0, ...cp }; await dbw("site_config?id=eq.1", "PATCH", { data: C0 }); }
                    dirty = false; toast("Saved ✓");
                });
            });
            if (key === "site") {
                $("backupBtn").addEventListener("click", (e) => guarded(e.currentTarget, () => backup()));
                $("passForm").addEventListener("submit", (e) => {
                    e.preventDefault();
                    guarded(e.target.querySelector("button[type=submit]"), async () => {
                        const p1 = $("newPass").value; if (p1.length < 8) throw new Error("Use at least 8 characters."); if (p1 !== $("newPass2").value) throw new Error("The two passwords do not match.");
                        const r = await fetch(`${BASE}/auth/v1/user`, { method: "PUT", headers: { apikey: KEY, Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" }, body: JSON.stringify({ password: p1 }) });
                        if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.msg || j.message || "Could not change the password."); }
                        e.target.reset(); toast("Password changed ✓");
                    });
                });
            }
        } catch (e) { panel().innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
    }

    async function showList() {
        const cfg = TABLES[current];
        panel().innerHTML = "<p>Loading…</p>";
        try {
            const rows = await db(`${current}?select=*&order=${cfg.order}`), reorder = current !== "posts", isPost = current === "posts";
            panel().innerHTML = `<div class="panel-top"><div><h2>${cfg.label} (${rows.length})</h2>${cfg.note ? `<p class="hint">${cfg.note}</p>` : ""}</div><button class="admin-btn" id="addBtn" type="button">+ Add new</button></div>` +
                (rows.length ? rows.map((r, i) => `<div class="row-item" data-id="${r.id}"><div class="grow">${esc(r[cfg.titleCol])}${r.published === false ? `<span class="badge">${isPost ? "draft" : "hidden"}</span>` : ""}${r.featured ? '<span class="badge">featured</span>' : ""}</div>
          <div class="btns">${reorder ? `<button class="admin-btn ghost sm" data-act="up" type="button" aria-label="Move up" ${i === 0 ? "disabled" : ""}>↑</button><button class="admin-btn ghost sm" data-act="down" type="button" aria-label="Move down" ${i === rows.length - 1 ? "disabled" : ""}>↓</button>` : ""}
          <button class="admin-btn ghost sm" data-act="toggle" type="button">${r.published === false ? (isPost ? "Publish" : "Show") : (isPost ? "Unpublish" : "Hide")}</button>
          <button class="admin-btn ghost sm" data-act="edit" type="button">Edit</button><button class="admin-btn danger sm" data-act="delete" type="button">Delete</button></div></div>`).join("")
                    : '<p class="hint">Nothing here yet. Click “+ Add new”.</p>');
            $("addBtn").addEventListener("click", () => showForm(null));
            panel().querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => {
                const row = rows.find((r) => r.id === b.closest(".row-item").dataset.id), i = rows.indexOf(row), act = b.dataset.act;
                if (act === "edit") { showForm(row); return; }
                if (act === "delete" && !confirm(`Delete “${row[cfg.titleCol]}”? This cannot be undone.`)) return;
                panel().querySelectorAll("[data-act]").forEach((x) => { x.disabled = true; });
                guarded(b, async () => {
                    try {
                        if (act === "delete") { await dbw(`${current}?id=eq.${row.id}`, "DELETE"); toast("Deleted"); }
                        else if (act === "toggle") {
                            const patch = { published: row.published === false };
                            if (isPost && patch.published && !row.published_at) patch.published_at = new Date().toISOString();
                            await dbw(`${current}?id=eq.${row.id}`, "PATCH", patch); toast(patch.published ? "Visible on the website" : "Hidden from the website");
                        } else {
                            const order = [...rows], j = act === "up" ? i - 1 : i + 1;[order[i], order[j]] = [order[j], order[i]];
                            for (let n = 0; n < order.length; n++) if (order[n].sort_order !== n) await dbw(`${current}?id=eq.${order[n].id}`, "PATCH", { sort_order: n });
                        }
                    } finally { showList(); }
                });
            }));
        } catch (e) { panel().innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
    }

    function showForm(row) {
        const cfg = TABLES[current];
        const defaults = { published: current !== "posts", sort_order: 0, category: "Other" };
        panel().innerHTML = `<h2>${row ? "Edit" : "Add"} ${esc(cfg.label.replace(/s$/, ""))}</h2><form id="itemForm">${cfg.fields.map((f) => fieldHtml(f, row ? row[f[0]] : defaults[f[0]])).join("")}
      <div class="form-actions"><button class="admin-btn" type="submit">Save</button><button class="admin-btn ghost" type="button" id="cancelBtn">Cancel</button></div></form>`;
        $("cancelBtn").addEventListener("click", () => { if (leaveOk()) { dirty = false; showList(); } });
        watchDirty($("itemForm"));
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
                else {
                    const top = current === "timeline", edge = await db(`${current}?select=sort_order&order=sort_order.${top ? "asc" : "desc"}&limit=1`);
                    body.sort_order = edge.length ? edge[0].sort_order + (top ? -1 : 1) : 0;
                    await db(current, { method: "POST", body, prefer: "return=minimal" });
                }
                dirty = false; toast("Saved ✓"); showList();
            });
        });
    }

    let unread = 0;
    const msgBody = (t) => { const m = /^Subject:[ \t]*(.*?)\n+([\s\S]*)$/.exec(t || ""); return m ? `<div class="msgsub">${esc(m[1])}</div><div class="msgtext">${esc(m[2].trim())}</div>` : `<div class="msgtext">${esc(t)}</div>`; };
    async function showMessages() {
        panel().innerHTML = "<p>Loading…</p>";
        try {
            const rows = await db("messages?select=*&order=created_at.desc&limit=200");
            unread = rows.filter((r) => !r.is_read).length; renderTabs();
            panel().innerHTML = `<div class="panel-top"><h2>Messages (${rows.length})</h2></div>` + (rows.length ? rows.map((r) =>
                `<div class="row-item msg ${r.is_read ? "" : "unread"}"><div class="grow"><b>${esc(r.name)}</b> · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a><span class="badge">${esc(new Date(r.created_at).toLocaleString())}</span>${r.is_read ? "" : '<span class="badge">new</span>'}${msgBody(r.message)}</div>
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
        const names = ["site_settings", "site_config", "posts", "projects", "skills", "achievements", "timeline", "messages"], out = { exported_at: new Date().toISOString() };
        for (const n of names) out[n] = await db(`${n}?select=*`);
        const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
        const link = Object.assign(document.createElement("a"), { href: url, download: `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); toast("Backup downloaded ✓");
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