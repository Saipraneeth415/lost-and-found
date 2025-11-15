// --- Config ---
const API_BASE = "http://localhost:8000"; // FastAPI server

// --- Elements ---
const form = document.getElementById("addForm");
const btnAdd = document.getElementById("btnAdd"); // explicit add button
const titleInput = document.getElementById("title");
const descInput = document.getElementById("description");
const contactInput = document.getElementById("contact");
const typeInput = document.getElementById("type");
const imageInput = document.getElementById("image");
const pickFileBtn = document.getElementById("pickFile");
const fileName = document.getElementById("fileName");
const statusEl = document.getElementById("status");

const itemsGrid = document.getElementById("itemsGrid");
const onlyUnresolved = document.getElementById("onlyUnresolved");
const filterType = document.getElementById("filterType");
const refreshBtn = document.getElementById("refreshBtn");
const resetBtn = document.getElementById("resetBtn");
const toasts = document.getElementById("toasts");

// --- Helpers ---
const e = (el, cls) => { const d = document.createElement(el); if (cls) d.className = cls; return d; };
const escapeHtml = (s) => String(s||"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const fmtDate = (d) => { try{ return new Date(d).toLocaleString(); }catch{ return "" } };

function toast(msg) {
  const t = e("div","toast"); t.textContent = msg; toasts.appendChild(t);
  setTimeout(()=>{ t.style.opacity="0"; t.style.transform="translateY(6px)"; setTimeout(()=>t.remove(),200); }, 2200);
}

function skeleton() {
  itemsGrid.innerHTML = "";
  for (let i=0; i<6; i++) {
    const s = e("div","card-item"); s.style.height="250px"; s.style.opacity=".6"; s.style.background="rgba(255,255,255,.06)";
    itemsGrid.appendChild(s);
  }
}

// --- Load & Render ---
async function loadItems(){
  skeleton();
  try {
    const res = await fetch(`${API_BASE}/api/items`, { headers: { "Accept":"application/json" } });
    if(!res.ok) throw new Error("Failed");
    const items = await res.json();
    renderItems(items || []);
  } catch (err) {
    itemsGrid.innerHTML = `<div class="muted" style="grid-column:1/-1">Failed to load items. Is the API running at ${API_BASE}?</div>`;
    console.error(err);
  }
}

function renderItems(items){
  const only = onlyUnresolved?.checked ?? false;
  const typeFilter = filterType?.value ?? "all";

  const filtered = items.filter(it=>{
    if (only && it.resolved) return false;
    if (typeFilter !== "all" && it.type !== typeFilter) return false;
    return true;
  });

  if(!filtered.length){
    itemsGrid.innerHTML = `<div class="muted" style="grid-column:1/-1">No items yet.</div>`;
    return;
  }

  itemsGrid.innerHTML = "";
  for (const it of filtered){
    const card = e("article","card-item");
    if (it.resolved) card.classList.add("resolved");

    const h = e("h4");
    h.innerHTML = `<span>${escapeHtml(it.title)}</span><small class="muted">${fmtDate(it.createdAt)}</small>`;
    card.appendChild(h);

    if (it.imageUrl){
      const img = e("img","thumb");
      img.src = `${API_BASE}${it.imageUrl}`;
      img.alt = it.title;
      img.loading = "lazy";
      card.appendChild(img);
    }

    const meta = e("div","meta");
    meta.innerHTML = `${it.description ? `<div style="margin-bottom:6px">${escapeHtml(it.description)}</div>` : ""}<div style="font-weight:700">Contact: ${escapeHtml(it.contact)}</div>`;
    card.appendChild(meta);

    const actions = e("div","actions");
    const resolveBtn = e("button","btn");
    resolveBtn.textContent = it.resolved ? "Unresolve" : "Mark resolved";
    resolveBtn.style.padding = "8px 10px";
    resolveBtn.onclick = () => toggleResolve(it._id);

    const delBtn = e("button","btn ghost");
    delBtn.textContent = "Delete";
    delBtn.style.borderColor = "rgba(255,255,255,.2)";
    delBtn.onclick = () => deleteItem(it._id);

    actions.appendChild(resolveBtn); actions.appendChild(delBtn);
    card.appendChild(actions);

    const badge = e("span","badge " + (it.type === "lost" ? "lost" : "found"));
    badge.textContent = it.type.toUpperCase();
    card.appendChild(badge);

    itemsGrid.appendChild(card);
  }
}

// --- Validation ---
function validContact(v){
  v = (v||"").trim();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(v);
  const phone = /^(?:\+\d{1,3}\s?)?(?:\d[\s-]?){8,14}\d$/.test(v);
  return email || phone;
}

// --- Submit handler ---
async function handleSubmit(ev){
  if (ev) ev.preventDefault();
  statusEl.textContent = "Submitting…";

  const title = titleInput.value.trim();
  const contact = contactInput.value.trim();
  if(!title){ statusEl.textContent = "Please enter a title"; titleInput.focus(); return; }
  if(!validContact(contact)){ statusEl.textContent = "Enter a valid email or phone"; contactInput.focus(); return; }

  const fd = new FormData();
  fd.append("title", title);
  fd.append("description", descInput.value.trim());
  fd.append("contact", contact);
  fd.append("type", typeInput.value);
  if (imageInput.files[0]) fd.append("image", imageInput.files[0]);

  try {
    const res = await fetch(`${API_BASE}/api/items`, { method:"POST", body: fd });
    const data = await res.json().catch(()=>({}));
    if(!res.ok){ statusEl.textContent = data?.error || "Failed to add"; toast("Could not add item"); return; }
    statusEl.textContent = "Added ✓";
    toast("Item added");
    form.reset(); fileName.textContent = "No file chosen";
    loadItems();
  } catch (err) {
    statusEl.textContent = "Network error";
    toast("Network error");
    console.error(err);
  }
}

// --- Actions ---
async function toggleResolve(id){
  try {
    const res = await fetch(`${API_BASE}/api/items/${id}/resolve`, { method:"PUT" });
    if(!res.ok) throw 0;
    toast("Updated status");
    loadItems();
  } catch (e) { toast("Could not update"); }
}
async function deleteItem(id){
  if(!confirm("Delete this item?")) return;
  try {
    const res = await fetch(`${API_BASE}/api/items/${id}`, { method:"DELETE" });
    if(!res.ok) throw 0;
    toast("Item deleted");
    loadItems();
  } catch (e) { toast("Could not delete"); }
}

// --- UI Events ---
document.addEventListener("DOMContentLoaded", () => {
  // Both submit paths trigger the same handler
  form.addEventListener("submit", handleSubmit);
  btnAdd.addEventListener("click", handleSubmit);

  refreshBtn.addEventListener("click", loadItems);
  onlyUnresolved.addEventListener("change", loadItems);
  filterType.addEventListener("change", loadItems);
  resetBtn.addEventListener("click", ()=>{ form.reset(); statusEl.textContent=""; fileName.textContent="No file chosen"; });
  pickFileBtn.addEventListener("click", ()=> imageInput.click());
  imageInput.addEventListener("change", ()=> fileName.textContent = imageInput.files[0]?.name || "No file chosen");

  // initial
  loadItems();
});
