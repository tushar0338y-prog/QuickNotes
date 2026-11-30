const STORAGE_KEY = "quicknotes_notes";

let notes = loadNotes();
let currentId = null;
let filter = "all";
let searchTerm = "";
let sortBy = "updated";
let saveTimer = null;

const notesListEl = document.getElementById("notesList");
const editorArea = document.getElementById("editorArea");
const emptyState = document.getElementById("emptyState");
const titleInput = document.getElementById("noteTitle");
const bodyInput = document.getElementById("noteBody");
const previewEl = document.getElementById("preview");
const searchInput = document.getElementById("searchInput");
const tagInput = document.getElementById("tagInput");

function loadNotes() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) {
        console.warn("Could not read notes", e);
    }
    return [
        {
            id: "welcome",
            title: "Welcome to QuickNotes",
            body: [
                "# Welcome",
                "",
                "This note supports **Markdown**. Try the toolbar above.",
                "",
                "## Features",
                "- [x] Auto-save to localStorage",
                "- [x] Live preview panel",
                "- [x] Tags and pinning",
                "- [ ] Your next great idea",
                "",
                "> Tip: click *Preview* in the toolbar to focus the preview pane.",
                "",
                "| Feature | Status |",
                "| --- | --- |",
                "| Search | Active |",
                "| Snippets | Active |",
                "",
                "```js",
                "function greet(name) {",
                "    return `Hello, ${name}!`;",
                "}",
                "```",
                "",
                "---",
                "",
                "Created with plain HTML, CSS and JavaScript."
            ].join("\n"),
            tags: ["guide", "markdown"],
            pinned: true,
            created: Date.now(),
            updated: Date.now()
        }
    ];
}

function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    updateStorageInfo();
}

function currentNote() {
    return notes.find(n => n.id === currentId) || null;
}

function escapeHtml(t) {
    return String(t)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function safeUrl(url) {
    const trimmed = url.trim();
    if (/^(https?:|mailto:|tel:)/i.test(trimmed)) return trimmed;
    if (/^[\w.-]+\.[a-z]{2,}/i.test(trimmed)) return "https://" + trimmed;
    return "#";
}

function inline(text) {
    let out = escapeHtml(text);

    out = out.replace(/`([^`\n]+)`/g, "<code>$1</code>");

    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (m, alt, url) {
        return '<img src="' + escapeHtml(safeUrl(url)) + '" alt="' + alt + '">';
    });

    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
        return '<a href="' + escapeHtml(safeUrl(url)) + '" target="_blank" rel="noopener noreferrer">' + label + "</a>";
    });

    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(/(^|[^_])_([^_\n]+)_/g, "$1<em>$2</em>");
    out = out.replace(/~~([^~]+)~~/g, "<s>$1</s>");
    out = out.replace(/==([^=]+)==/g, "<mark>$1</mark>");

    return out;
}

function renderMarkdown(src) {
    const lines = String(src).replace(/\r\n/g, "\n").split("\n");
    let html = "";
    let listType = null;
    let inCode = false;
    let codeBuffer = [];
    let tableBuffer = [];

    function flushList() {
        if (listType) {
            html += listType === "ol" ? "</ol>" : "</ul>";
            listType = null;
        }
    }

    function flushTable() {
        if (tableBuffer.length === 0) return;
        const rows = tableBuffer.map(r => r.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim()));
        if (rows.length < 2) { tableBuffer = []; return; }
        const header = rows[0];
        const body = rows.slice(rows[1].every(c => /^:?-{2,}:?$/.test(c)) ? 2 : 1);
        html += "<table><thead><tr>";
        header.forEach(c => { html += "<th>" + inline(c) + "</th>"; });
        html += "</tr></thead><tbody>";
        body.forEach(row => {
            html += "<tr>";
            row.forEach(c => { html += "<td>" + inline(c) + "</td>"; });
            html += "</tr>";
        });
        html += "</tbody></table>";
        tableBuffer = [];
    }

    function flushCode() {
        html += "<pre><code>" + escapeHtml(codeBuffer.join("\n")) + "</code></pre>";
        codeBuffer = [];
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (/^```/.test(line.trim())) {
            flushList(); flushTable();
            if (inCode) { flushCode(); inCode = false; }
            else { inCode = true; }
            continue;
        }
        if (inCode) { codeBuffer.push(line); continue; }

        if (/^\s*\|.*\|\s*$/.test(line) && line.indexOf("|") !== -1) {
            flushList();
            tableBuffer.push(line);
            continue;
        } else if (tableBuffer.length) {
            flushTable();
        }

        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading) {
            flushList();
            const level = heading[1].length;
            html += "<h" + level + ">" + inline(heading[2]) + "</h" + level + ">";
            continue;
        }

        if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
            flushList();
            html += "<hr>";
            continue;
        }

        const quote = /^\s*>\s*(.*)$/.exec(line);
        if (quote) {
            flushList();
            html += "<blockquote>" + inline(quote[1]) + "</blockquote>";
            continue;
        }

        const task = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
        if (task) {
            if (listType !== "task") { flushList(); html += '<ul class="task-line">'; listType = "task"; }
            const checked = task[1].toLowerCase() === "x" ? " checked" : "";
            html += '<li><input type="checkbox" disabled' + checked + ">" + inline(task[2]) + "</li>";
            continue;
        }

        const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
        if (bullet) {
            if (listType !== "ul") { flushList(); html += "<ul>"; listType = "ul"; }
            html += "<li>" + inline(bullet[1]) + "</li>";
            continue;
        }

        const ordered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
        if (ordered) {
            if (listType !== "ol") { flushList(); html += "<ol>"; listType = "ol"; }
            html += "<li>" + inline(ordered[2]) + "</li>";
            continue;
        }

        if (!line.trim()) { flushList(); continue; }

        flushList();
        html += "<p>" + inline(line) + "</p>";
    }

    flushList();
    flushTable();
    if (inCode && codeBuffer.length) flushCode();

    return html || '<p style="opacity:0.5;font-style:italic">Nothing to preview yet</p>';
}

function getFiltered() {
    let list = [...notes];

    if (filter === "pinned") list = list.filter(n => n.pinned);
    else if (filter === "recent") list = list.filter(n => Date.now() - n.updated < 7 * 24 * 3600 * 1000);

    if (searchTerm) {
        const q = searchTerm.toLowerCase();
        list = list.filter(n =>
            n.title.toLowerCase().includes(q) ||
            n.body.toLowerCase().includes(q) ||
            n.tags.some(t => t.toLowerCase().includes(q))
        );
    }

    if (sortBy === "updated") list.sort((a, b) => b.updated - a.updated);
    else if (sortBy === "created") list.sort((a, b) => b.created - a.created);
    else list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));

    return list;
}

function relTime(ts) {
    const diff = Date.now() - ts;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m ago";
    const hours = Math.floor(mins / 60);
    if (hours < 24) return hours + "h ago";
    const days = Math.floor(hours / 24);
    if (days < 7) return days + "d ago";
    return new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function renderList() {
    const list = getFiltered();
    document.getElementById("listCount").textContent = list.length + (list.length === 1 ? " note" : " notes");

    if (list.length === 0) {
        notesListEl.innerHTML = '<div class="empty-list">No notes found</div>';
        return;
    }

    notesListEl.innerHTML = list.map(n => {
        const plain = n.body.replace(/[#*_>`~\[\]|-]/g, " ").replace(/\s+/g, " ").trim();
        return `
            <div class="note-item ${n.id === currentId ? "active" : ""}" data-id="${n.id}">
                <div class="note-item-top">
                    <span class="note-title">${escapeHtml(n.title || "Untitled")}</span>
                    ${n.pinned ? '<i class="fas fa-thumb-tack note-pin"></i>' : ""}
                </div>
                <div class="note-preview">${escapeHtml(plain.slice(0, 60))}</div>
                ${n.tags.length ? '<div class="note-meta">' + n.tags.map(t => '<span class="mini-tag">#' + escapeHtml(t) + "</span>").join("") + "</div>" : ""}
                <span class="note-date">${relTime(n.updated)}</span>
            </div>`;
    }).join("");
}

function updateStorageInfo() {
    const bytes = new Blob([JSON.stringify(notes)]).size;
    const kb = bytes / 1024;
    const limit = 5120;
    document.getElementById("storageFill").style.width = Math.min(100, (kb / limit) * 100) + "%";
    document.getElementById("storageText").textContent = kb.toFixed(1) + " KB used of 5 MB";
}

function renderNote() {
    const note = currentNote();
    if (!note) {
        editorArea.classList.add("hidden");
        emptyState.classList.remove("hidden");
        return;
    }
    emptyState.classList.add("hidden");
    editorArea.classList.remove("hidden");
    titleInput.value = note.title;
    bodyInput.value = note.body;
    previewEl.innerHTML = renderMarkdown(note.body);
    renderTags();
    updatePinBtn();
    updateStats();
}

function renderTags() {
    const note = currentNote();
    const wrap = document.getElementById("tagChips");
    if (!note) { wrap.innerHTML = ""; return; }
    wrap.innerHTML = note.tags.map((t, i) =>
        '<span class="mini-tag mini-tag-removable">#' + escapeHtml(t) +
        ' <button data-tag-idx="' + i + '" aria-label="remove tag">&times;</button></span>'
    ).join("");
}

function updatePinBtn() {
    const note = currentNote();
    const btn = document.getElementById("pinBtn");
    btn.classList.toggle("active", !!(note && note.pinned));
    btn.querySelector("i").className = note && note.pinned ? "fas fa-thumb-tack" : "far fa-thumb-tack";
}

function updateStats() {
    const body = bodyInput.value;
    const words = body.trim() ? body.trim().split(/\s+/).length : 0;
    document.getElementById("wcWords").textContent = words;
    document.getElementById("wcChars").textContent = body.length;
    document.getElementById("readTime").textContent = Math.max(1, Math.ceil(words / 200));
}

function setSaveStatus(state) {
    const el = document.getElementById("saveStatus");
    el.className = state;
    el.textContent = state === "saving" ? "Saving..." : state === "unsaved" ? "Unsaved" : "Saved";
}

function scheduleSave() {
    setSaveStatus("unsaved");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        const note = currentNote();
        if (!note) return;
        note.title = titleInput.value;
        note.body = bodyInput.value;
        note.updated = Date.now();
        persist();
        setSaveStatus("saved");
        renderList();
    }, 400);
}

function createNote() {
    const id = "n" + Date.now() + Math.random().toString(36).slice(2, 7);
    notes.unshift({
        id,
        title: "Untitled Note",
        body: "# New Note\n\nStart typing here...",
        tags: [],
        pinned: false,
        created: Date.now(),
        updated: Date.now()
    });
    currentId = id;
    persist();
    renderList();
    renderNote();
    titleInput.focus();
    titleInput.select();
}

function deleteNote() {
    const note = currentNote();
    if (!note) return;
    if (!confirm('Delete "' + (note.title || "Untitled") + '"?')) return;
    const idx = notes.findIndex(n => n.id === currentId);
    notes.splice(idx, 1);
    currentId = notes.length ? notes[0].id : null;
    persist();
    renderList();
    renderNote();
}

function insertWrap(prefix, suffix) {
    const start = bodyInput.selectionStart;
    const end = bodyInput.selectionEnd;
    const value = bodyInput.value;
    const selected = value.slice(start, end) || "text";
    const isBlock = prefix.endsWith("\n") || ["# ", "> ", "- ", "1. ", "```\n"].includes(prefix);

    let inserted;
    if (isBlock) {
        const lineStart = value.lastIndexOf("\n", start - 1) + 1;
        inserted = prefix + value.slice(lineStart, end);
        bodyInput.value = value.slice(0, lineStart) + inserted + value.slice(end);
        bodyInput.selectionStart = lineStart + prefix.length;
        bodyInput.selectionEnd = lineStart + inserted.length;
    } else {
        inserted = prefix + selected + (suffix || "");
        bodyInput.value = value.slice(0, start) + inserted + value.slice(end);
        bodyInput.selectionStart = start + prefix.length;
        bodyInput.selectionEnd = start + prefix.length + selected.length;
    }

    bodyInput.focus();
    bodyInput.dispatchEvent(new Event("input"));
}

const SNIPPETS = {
    todo: "## To-Do\n\n- [ ] First task\n- [ ] Second task\n- [x] Completed task\n",
    meeting: "# Meeting Notes\n\n**Date:** \n**Attendees:** \n\n## Agenda\n- \n\n## Notes\n- \n\n## Action Items\n- [ ] \n",
    code: "```js\n// your code here\n```\n",
    table: "| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Row 1 | | |\n| Row 2 | | |\n"
};

notesListEl.addEventListener("click", e => {
    const item = e.target.closest(".note-item");
    if (!item) return;
    currentId = item.dataset.id;
    renderList();
    renderNote();
});

titleInput.addEventListener("input", () => {
    const note = currentNote();
    if (note) { note.title = titleInput.value; note.updated = Date.now(); }
    scheduleSave();
});

bodyInput.addEventListener("input", () => {
    previewEl.innerHTML = renderMarkdown(bodyInput.value);
    updateStats();
    scheduleSave();
});

document.getElementById("tagChips").addEventListener("click", e => {
    const btn = e.target.closest("button[data-tag-idx]");
    if (!btn) return;
    const note = currentNote();
    if (!note) return;
    note.tags.splice(parseInt(btn.dataset.tagIdx, 10), 1);
    note.updated = Date.now();
    persist();
    renderTags();
    renderList();
});

tagInput.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const note = currentNote();
    const v = tagInput.value.trim().replace(/^#/, "");
    if (!note || !v) return;
    if (!note.tags.includes(v)) note.tags.push(v);
    note.updated = Date.now();
    tagInput.value = "";
    persist();
    renderTags();
    renderList();
});

document.getElementById("pinBtn").addEventListener("click", () => {
    const note = currentNote();
    if (!note) return;
    note.pinned = !note.pinned;
    note.updated = Date.now();
    persist();
    updatePinBtn();
    renderList();
});

document.getElementById("deleteBtn").addEventListener("click", deleteNote);
document.getElementById("newNoteBtn").addEventListener("click", createNote);

searchInput.addEventListener("input", () => {
    searchTerm = searchInput.value.trim();
    document.getElementById("clearSearch").classList.toggle("hidden", searchTerm === "");
    renderList();
});

document.getElementById("clearSearch").addEventListener("click", () => {
    searchInput.value = "";
    searchTerm = "";
    document.getElementById("clearSearch").classList.add("hidden");
    renderList();
});

document.querySelectorAll(".fbtn").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".fbtn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        filter = btn.dataset.filter;
        renderList();
    });
});

document.getElementById("sortSelect").addEventListener("change", e => {
    sortBy = e.target.value;
    renderList();
});

document.getElementById("formatBar").addEventListener("click", e => {
    const btn = e.target.closest("button[data-wrap]");
    if (!btn) return;
    const wrap = btn.dataset.wrap;
    const parts = wrap.split("\n");
    const prefix = parts[0];
    const suffix = wrap.replace(prefix + "\n", "") || "";
    insertWrap(prefix, suffix);
});

document.getElementById("tableBtn").addEventListener("click", () => {
    const md = "| Column 1 | Column 2 |\n| --- | --- |\n| Value | Value |\n";
    const start = bodyInput.selectionStart;
    bodyInput.value = bodyInput.value.slice(0, start) + md + bodyInput.value.slice(bodyInput.selectionEnd);
    bodyInput.dispatchEvent(new Event("input"));
    bodyInput.focus();
});

document.getElementById("viewToggle").addEventListener("click", e => {
    const btn = e.currentTarget;
    const current = btn.dataset.view;
    const next = current === "split" ? "read" : (current === "read" ? "write" : "split");
    btn.dataset.view = next;
    btn.classList.toggle("active", next === "split");
    btn.innerHTML = next === "read"
        ? '<i class="fas fa-eye"></i> Preview'
        : next === "write" ? '<i class="fas fa-pen"></i> Write' : '<i class="fas fa-columns"></i> Split';
    const panes = document.getElementById("panes");
    panes.className = "panes" + (next === "read" ? " read-only" : next === "write" ? " write-only" : "");
});

document.getElementById("templateSelect").addEventListener("change", e => {
    const key = e.target.value;
    if (!key || !SNIPPETS[key]) return;
    const start = bodyInput.selectionStart;
    bodyInput.value = bodyInput.value.slice(0, start) + SNIPPETS[key] + bodyInput.value.slice(bodyInput.selectionEnd);
    bodyInput.dispatchEvent(new Event("input"));
    bodyInput.focus();
    e.target.value = "";
});

document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        clearTimeout(saveTimer);
        const note = currentNote();
        if (note) {
            note.title = titleInput.value;
            note.body = bodyInput.value;
            note.updated = Date.now();
            persist();
            renderList();
            setSaveStatus("saved");
        }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        createNote();
    }
});

const themeToggle = document.getElementById("themeToggle");
const savedTheme = localStorage.getItem("quicknotes_theme") || "light";
document.body.setAttribute("data-theme", savedTheme);
themeToggle.querySelector("i").className = savedTheme === "dark" ? "fas fa-sun" : "fas fa-moon";
themeToggle.addEventListener("click", () => {
    const cur = document.body.getAttribute("data-theme");
    const next = cur === "light" ? "dark" : "light";
    document.body.setAttribute("data-theme", next);
    localStorage.setItem("quicknotes_theme", next);
    themeToggle.querySelector("i").className = next === "dark" ? "fas fa-sun" : "fas fa-moon";
});

currentId = notes.length ? notes[0].id : null;
renderList();
renderNote();
updateStorageInfo();
