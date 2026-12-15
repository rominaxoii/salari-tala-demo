"use strict";
(function () {
const WISH_KEY = "salari_wishlist_v1";
const RECENT_KEY = "salari_recent_v1";
const FLASH_KEY = "salari_flash_v1";
const WISH_MAX = 100;
const RECENT_MAX = 12;
const fa = (value) => String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
function readIds(key, max) {
try {
const raw = JSON.parse(window.localStorage.getItem(key) || "[]");
if (!Array.isArray(raw)) return [];
const seen = new Set();
const out = [];
raw.forEach((id) => {
if (Number.isInteger(id) && id > 0 && !seen.has(id) && out.length < max) {
seen.add(id);
out.push(id);
}
});
return out;
} catch {
return [];
}
}
function writeIds(key, ids) {
try {
window.localStorage.setItem(key, JSON.stringify(ids));
} catch {
/* حافظه‌ی مرورگر در دسترس نیست */
}
}
const validId = (id) => Number.isInteger(id) && id > 0;
let toastTimer = null;
function toast(message, duration) {
const el = document.getElementById("toast");
if (!el || !message) return;
el.hidden = false;
el.textContent = "";
el.classList.remove("is-visible");
void el.offsetWidth;
el.textContent = String(message);
el.classList.add("is-visible");
clearTimeout(toastTimer);
toastTimer = setTimeout(() => {
el.classList.remove("is-visible");
}, duration || 3000);
}
const FLASH_TEXT = { "cart-added": "به سبد اضافه شد" };
function flashNext(code) {
try {
if (FLASH_TEXT[code]) window.sessionStorage.setItem(FLASH_KEY, code);
} catch {
/* مهم نیست */
}
}
function showFlash() {
try {
const code = window.sessionStorage.getItem(FLASH_KEY);
if (!code) return;
window.sessionStorage.removeItem(FLASH_KEY);
if (FLASH_TEXT[code]) toast(FLASH_TEXT[code]);
} catch {
/* مهم نیست */
}
}
const FOCUSABLE =
'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const openDialogs = []; // [{ el, opener }]
const isVisible = (node) => Boolean(node && node.getClientRects().length > 0);
const focusables = (root) => Array.from(root.querySelectorAll(FOCUSABLE)).filter(isVisible);
function dialogOpened(el, focusTarget) {
if (!el) return;
const active = document.activeElement;
const existing = openDialogs.findIndex((d) => d.el === el);
if (existing !== -1) openDialogs.splice(existing, 1);
openDialogs.push({ el, opener: active && active !== document.body && !el.contains(active) ? active : null });
const target = focusTarget && isVisible(focusTarget) ? focusTarget : focusables(el)[0];
if (target) target.focus();
}
function dialogClosed(el, restoreFocus) {
const index = openDialogs.findIndex((d) => d.el === el);
if (index === -1) return;
const [entry] = openDialogs.splice(index, 1);
const opener = entry.opener;
if (restoreFocus !== false && opener && document.contains(opener) && isVisible(opener)) opener.focus();
}
document.addEventListener("keydown", (e) => {
if (e.key !== "Tab" || openDialogs.length === 0) return;
const top = openDialogs[openDialogs.length - 1].el;
if (!isVisible(top)) return;
const items = focusables(top);
if (items.length === 0) {
e.preventDefault();
return;
}
const first = items[0];
const last = items[items.length - 1];
const active = document.activeElement;
if (!top.contains(active)) {
e.preventDefault();
(e.shiftKey ? last : first).focus();
} else if (e.shiftKey && active === first) {
e.preventDefault();
last.focus();
} else if (!e.shiftKey && active === last) {
e.preventDefault();
first.focus();
}
});
const wishIds = () => readIds(WISH_KEY, WISH_MAX);
const wishHas = (id) => wishIds().includes(id);
function syncWishButtons() {
const ids = wishIds();
document.querySelectorAll("[data-wish]").forEach((btn) => {
btn.setAttribute("aria-pressed", String(ids.includes(Number(btn.dataset.wish))));
});
document.querySelectorAll("[data-wish-count]").forEach((badge) => {
badge.textContent = fa(ids.length);
badge.hidden = ids.length === 0;
});
}
function wishToggle(id) {
if (!validId(id)) return false;
let ids = wishIds();
const had = ids.includes(id);
if (had) {
ids = ids.filter((x) => x !== id);
} else {
ids = [id, ...ids].slice(0, WISH_MAX);
}
writeIds(WISH_KEY, ids);
syncWishButtons();
document.dispatchEvent(new CustomEvent("salari:wishlist", { detail: { id, saved: !had } }));
return !had;
}
const recentIds = () => readIds(RECENT_KEY, RECENT_MAX);
function recentAdd(id) {
if (!validId(id)) return;
writeIds(RECENT_KEY, [id, ...recentIds().filter((x) => x !== id)].slice(0, RECENT_MAX));
}
function recentClear() {
writeIds(RECENT_KEY, []);
}
async function sharePage() {
const canonical = document.querySelector('link[rel="canonical"]');
let url = window.location.href.split("#")[0];
if (canonical && canonical.href && canonical.href.startsWith(window.location.origin + "/")) url = canonical.href;
const title = document.title;
if (typeof navigator.share === "function") {
try {
await navigator.share({ title, url });
return;
} catch (err) {
if (err && err.name === "AbortError") return; // کاربر پنجره‌ی هم‌رسانی را بست
}
}
try {
await navigator.clipboard.writeText(url);
toast("نشانی این محصول کپی شد");
} catch {
window.prompt("این نشانی را کپی کنید:", url);
}
}
const reducedMotion = () => Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
function gallery(strip, thumbs, counter, onChange) {
const slides = Array.from(strip.children);
const total = slides.length;
let current = 0;
const show = (index) => {
current = index;
(thumbs || []).forEach((thumb, i) => {
thumb.classList.toggle("is-active", i === index);
if (i === index) thumb.setAttribute("aria-current", "true");
else thumb.removeAttribute("aria-current");
});
if (counter) counter.textContent = `${fa(index + 1)} / ${fa(total)}`;
if (typeof onChange === "function") onChange(index);
};
const goTo = (index, instant) => {
const target = Math.max(0, Math.min(total - 1, index));
strip.scrollTo({ left: slides[target].offsetLeft - slides[0].offsetLeft, behavior: instant || reducedMotion() ? "auto" : "smooth" });
show(target);
};
let frame = 0;
strip.addEventListener("scroll", () => {
if (frame) return;
frame = window.requestAnimationFrame(() => {
frame = 0;
const width = strip.clientWidth || 1;
const index = Math.max(0, Math.min(total - 1, Math.round(Math.abs(strip.scrollLeft) / width)));
if (index !== current) show(index);
});
}, { passive: true });
strip.addEventListener("keydown", (e) => {
const step = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
if (!step) return;
e.preventDefault();
goTo(current + step);
});
(thumbs || []).forEach((thumb, index) => {
thumb.addEventListener("click", (e) => {
e.preventDefault();
goTo(index);
});
});
show(0);
return { goTo, index: () => current, count: total };
}
window.SalariUI = {
toast,
gallery,
flashNext,
dialogOpened,
dialogClosed,
wish: { ids: wishIds, has: wishHas, toggle: wishToggle, sync: syncWishButtons },
recent: { ids: recentIds, add: recentAdd, clear: recentClear }
};
document.addEventListener("click", (e) => {
const wishBtn = e.target.closest("[data-wish]");
if (wishBtn) {
e.preventDefault();
const saved = wishToggle(Number(wishBtn.dataset.wish));
if (saved) {
wishBtn.classList.remove("is-pop");
void wishBtn.offsetWidth;
wishBtn.classList.add("is-pop");
}
toast(saved ? "در علاقه‌مندی‌ها ذخیره شد" : "از علاقه‌مندی‌ها برداشته شد");
return;
}
if (e.target.closest("[data-share]")) {
e.preventDefault();
sharePage();
}
});
window.addEventListener("storage", (e) => {
if (e.key === WISH_KEY) {
syncWishButtons();
document.dispatchEvent(new CustomEvent("salari:wishlist", { detail: { id: null, saved: null } }));
}
});
document.addEventListener("DOMContentLoaded", () => {
const toastEl = document.getElementById("toast");
if (toastEl) toastEl.hidden = false; // ناحیه‌ی اعلام همیشه در صفحه می‌ماند؛ دیده شدنش با کلاس is-visible است
const productBox = document.querySelector("[data-product-id]");
if (productBox) recentAdd(Number(productBox.dataset.productId));
document.querySelectorAll("details.faq__item").forEach((item, index) => {
const summary = item.querySelector("summary");
const panel = item.querySelector("summary ~ *");
if (!summary || !panel) return;
if (!panel.id) panel.id = `faqPanel${index + 1}`;
summary.setAttribute("aria-controls", panel.id);
const sync = () => summary.setAttribute("aria-expanded", String(item.open));
item.addEventListener("toggle", sync);
sync();
});
syncWishButtons();
showFlash();
});
})();
