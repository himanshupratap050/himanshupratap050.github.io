(() => {
    "use strict";
    const { SUPABASE_URL: BASE, SUPABASE_KEY: KEY } = window.PORTFOLIO_CONFIG;
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
    const fmt = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
    const initials = (t) => String(t || "?").trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
    async function api(path) {
        const r = await fetch(`${BASE}/rest/v1/${path}`, { headers: { apikey: KEY } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
    }

    /* ---------- tiny, safe Markdown -> HTML (everything is escaped first) ---------- */
    function inline(raw) {
        const codes = [];
        let s = esc(raw).replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
        s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, '<img src="$2" alt="$1" loading="lazy">')
            .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
            .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
            .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
        return s.replace(/\u0000(\d+)\u0000/g, (m, i) => `<code>${codes[i]}</code>`);
    }
    function md(src) {
        const L = String(src || "").replace(/\r/g, "").split("\n"); let html = "", i = 0; const para = [];
        const flush = () => { if (para.length) { html += `<p>${inline(para.join(" "))}</p>`; para.length = 0; } };
        const li = /^\s*([-*]|\d+\.)\s+/;
        while (i < L.length) {
            const l = L[i]; let m;
            if (/^```/.test(l)) { flush(); const c = []; i++; while (i < L.length && !/^```/.test(L[i])) c.push(L[i++]); i++; html += `<pre><code>${esc(c.join("\n"))}</code></pre>`; continue; }
            if ((m = l.match(/^(#{1,3})\s+(.*)$/))) { flush(); const n = m[1].length + 1; html += `<h${n}>${inline(m[2])}</h${n}>`; i++; continue; }
            if (/^(-{3,}|\*{3,})\s*$/.test(l)) { flush(); html += "<hr>"; i++; continue; }
            if (/^>\s?/.test(l)) { flush(); const q = []; while (i < L.length && /^>\s?/.test(L[i])) q.push(L[i++].replace(/^>\s?/, "")); html += `<blockquote>${inline(q.join(" "))}</blockquote>`; continue; }
            if (li.test(l)) { flush(); const ord = /^\s*\d+\./.test(l), items = []; while (i < L.length && li.test(L[i])) items.push(L[i++].replace(li, "")); const t = ord ? "ol" : "ul"; html += `<${t}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${t}>`; continue; }
            if (!l.trim()) { flush(); i++; continue; }
            para.push(l.trim()); i++;
        }
        flush(); return html;
    }

    const card = (p) => {
        const img = safeUrl(p.cover_url);
        const tags = (p.tags || []).map((t) => `<span>${esc(t)}</span>`).join("");
        return `<a class="card post" href="blog.html?p=${encodeURIComponent(p.slug)}"><div class="thumb">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<b>${esc(initials(p.title))}</b>`}</div>
      <div class="body"><div class="label">${esc(fmt(p.published_at))}</div><h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p>${tags ? `<div class="chips">${tags}</div>` : ""}</div></a>`;
    };

    async function showList(main) {
        main.classList.add("wide");
        main.innerHTML = '<div class="head"><span class="tag">Blog</span><h2>Articles &amp; <span class="grad">notes</span></h2></div><div class="grid g3" id="plist"><p class="empty">Loading…</p></div>';
        try {
            const posts = await api("posts?select=id,title,slug,excerpt,cover_url,tags,published_at&order=published_at.desc.nullslast");
            $("plist").innerHTML = posts.length ? posts.map(card).join("") : '<p class="empty">No posts yet. Please check back soon.</p>';
        } catch (e) { $("plist").innerHTML = '<p class="empty">Posts could not be loaded right now. Please refresh in a moment.</p>'; }
    }

    async function showPost(main, slug) {
        main.classList.remove("wide");
        try {
            const [p] = await api(`posts?select=*&slug=eq.${encodeURIComponent(slug)}&limit=1`);
            if (!p) throw new Error("none");
            const words = String(p.content_md || "").split(/\s+/).filter(Boolean).length, mins = Math.max(1, Math.round(words / 200));
            document.title = `${p.title} | Himanshu Pratap`;
            const desc = document.querySelector('meta[name="description"]'); if (desc && p.excerpt) desc.content = p.excerpt;
            const og = document.querySelector('meta[property="og:title"]'); if (og) og.content = p.title;
            const url = encodeURIComponent(location.href), txt = encodeURIComponent(`${p.title} ${location.href}`);
            const img = safeUrl(p.cover_url);
            main.innerHTML = `<a class="back" href="blog.html">← All posts</a>
        <article class="post-full"><div class="label">${esc(fmt(p.published_at))} · ${mins} min read</div><h1>${esc(p.title)}</h1>
        ${(p.tags || []).length ? `<div class="chips">${p.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
        ${img ? `<img class="cover" src="${esc(img)}" alt="">` : ""}
        <div class="prose">${md(p.content_md)}</div>
        <div class="share"><span>Share:</span><a href="https://wa.me/?text=${txt}" target="_blank" rel="noopener noreferrer">WhatsApp</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${url}" target="_blank" rel="noopener noreferrer">LinkedIn</a><button type="button" id="copyLink">Copy link</button></div></article>`;
            $("copyLink").addEventListener("click", async (e) => { try { await navigator.clipboard.writeText(location.href); e.target.textContent = "Copied ✓"; } catch (er) { e.target.textContent = location.href; } });
        } catch (e) { main.innerHTML = '<a class="back" href="blog.html">← All posts</a><p class="empty">This post was not found.</p>'; }
    }

    document.addEventListener("DOMContentLoaded", () => {
        $("year").textContent = new Date().getFullYear();
        $("themeBtn").addEventListener("click", () => {
            const r = document.documentElement, t = r.getAttribute("data-theme") === "light" ? "dark" : "light";
            r.setAttribute("data-theme", t); try { localStorage.setItem("theme", t); } catch (e) { /* ignore */ }
        });
        const slug = new URLSearchParams(location.search).get("p"), main = $("blogMain");
        slug ? showPost(main, slug) : showList(main);
    });
})();