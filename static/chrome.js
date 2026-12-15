"use strict";
(function () {
const CART_KEY = "salari_cart_v1";
const $ = (id) => document.getElementById(id);
const fa = (value) => String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const isHome = document.body.dataset.page === "home";
function readCart() {
try {
const raw = JSON.parse(window.localStorage.getItem(CART_KEY) || "[]");
if (!Array.isArray(raw)) return [];
return raw
.filter((e) => e && Number.isInteger(e.id) && e.id > 0 && Number.isInteger(e.qty) && e.qty > 0)
.slice(0, 50)
.map((e) => ({ id: e.id, qty: Math.min(99, e.qty) }));
} catch {
return [];
}
}
function setCart(count, total) {
const pill = $("cartCount");
if (pill) pill.textContent = fa(count);
const bottom = $("bottomCartCount");
if (bottom) {
bottom.hidden = count === 0;
bottom.textContent = fa(count);
}
const totalEl = $("cartPillTotal");
if (totalEl && (total !== undefined || count === 0)) {
const usable = count > 0 && typeof total === "number" && Number.isFinite(total) && total > 0;
totalEl.hidden = !usable;
totalEl.textContent = usable ? `${fa(Math.round(total).toLocaleString("en-US"))} تومان` : "";
}
}
let quoteSeq = 0;
async function refreshCart() {
const cart = readCart();
const count = cart.reduce((sum, e) => sum + e.qty, 0);
setCart(count, undefined);
if (count === 0) return;
const seq = ++quoteSeq;
try {
const res = await fetch("/api/cart/quote", {
method: "POST",
headers: { "Content-Type": "application/json", Accept: "application/json" },
body: JSON.stringify({ items: cart })
});
if (!res.ok || seq !== quoteSeq) return;
const quote = await res.json();
if (quote && typeof quote.total === "number") setCart(count, quote.total);
} catch {
/* بدون جمع؛ فقط تعداد نمایش داده می‌شود */
}
}
function rateTimeLabel(rate) {
const seconds = rate && (rate.source_at || rate.updated_at);
if (!seconds) return "";
try {
const date = new Date(seconds * 1000);
const zone = { timeZone: "Asia/Tehran" };
const clock = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", ...zone }).format(date);
const dayKey = (d) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", ...zone }).format(d);
if (dayKey(new Date()) === dayKey(date)) return `ساعت ${clock}`;
const day = new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", ...zone }).format(date);
return rate.kind === "daily" ? day : `${day}، ${clock}`;
} catch {
return "";
}
}
function rateSourceLabel(rate) {
if (!rate || rate.status !== "ok") return "";
return rate.source_label || "نرخ روز";
}
const rateIsLive = (rate) => Boolean(rate && rate.status === "ok" && rate.kind === "live");
function setRate(rate, stale) {
const value = $("navRateValue");
const time = $("navRateTime");
const pulse = $("navRatePulse");
const source = $("navRateSource");
if (!value) return;
const usable = rate && rate.status === "ok" && typeof rate.rate_18k_toman === "number";
pulse.classList.toggle("is-live", rateIsLive(rate) && !stale);
if (source) {
source.textContent = usable ? rateSourceLabel(rate) : "";
source.classList.toggle("is-warn", Boolean(usable) && !rateIsLive(rate));
}
if (!usable) {
value.textContent = "در حال به‌روزرسانی";
time.textContent = "";
return;
}
value.textContent = `${fa(Math.round(rate.rate_18k_toman).toLocaleString("en-US"))} تومان`;
time.textContent = rateTimeLabel(rate);
}
async function fetchRate() {
try {
const res = await fetch("/api/gold-rate", { headers: { Accept: "application/json" }, cache: "no-store" });
if (res.ok) setRate(await res.json(), false);
} catch {
/* نرخ قبلی روی صفحه می‌ماند */
}
}
window.SalariChrome = { setCart, setRate, refreshCart, rateTimeLabel, rateSourceLabel, rateIsLive };
document.addEventListener("DOMContentLoaded", () => {
const menuBtn = $("mobileMenuBtn");
const menu = $("sideMenu");
const backdrop = $("sideBackdrop");
const ui = window.SalariUI;
const setMenu = (open, restoreFocus) => {
const wasOpen = !menu.hidden;
menu.hidden = !open;
backdrop.hidden = !open;
menuBtn.setAttribute("aria-expanded", String(open));
document.body.classList.toggle("menu-open", open);
if (open && ui) ui.dialogOpened(menu, $("sideMenuClose"));
else if (open) $("sideMenuClose").focus();
else if (wasOpen && ui) ui.dialogClosed(menu, restoreFocus);
};
menuBtn.addEventListener("click", () => setMenu(menu.hidden));
$("sideMenuClose").addEventListener("click", () => setMenu(false));
backdrop.addEventListener("click", () => setMenu(false));
menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setMenu(false, false)));
document.addEventListener("keydown", (e) => {
if (e.key === "Escape" && !menu.hidden) setMenu(false);
});
const searchInput = $("searchInput");
const focusSearch = () => {
window.scrollTo({ top: 0 });
searchInput.focus();
};
if (isHome) {
document.querySelectorAll("[data-focus-search]").forEach((link) => {
link.addEventListener("click", (e) => {
e.preventDefault();
focusSearch();
});
});
if (new URLSearchParams(window.location.search).get("search") === "1") focusSearch();
}
const toTop = $("toTopBtn");
if (toTop) {
const CARD_CONTROLS = ".product-card .icon-btn, .product-card .wish-btn, .product-card [data-add-cart]";
const coversCardControl = () => {
const b = toTop.getBoundingClientRect();
if (!b.width) return false;
const pad = 4;
const controls = document.querySelectorAll(CARD_CONTROLS);
for (let i = 0; i < controls.length; i += 1) {
const r = controls[i].getBoundingClientRect();
if (r.width && r.right > b.left - pad && r.left < b.right + pad && r.bottom > b.top - pad && r.top < b.bottom + pad) return true;
}
return false;
};
let queued = false;
const sync = () => {
queued = false;
const near = window.scrollY < 700;
toTop.hidden = near;
toTop.classList.toggle("is-away", !near && coversCardControl());
};
const queueSync = () => {
if (queued) return;
queued = true;
window.requestAnimationFrame(sync);
};
window.addEventListener("scroll", queueSync, { passive: true });
document.addEventListener("scroll", queueSync, { passive: true, capture: true });
window.addEventListener("resize", queueSync, { passive: true });
sync();
toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
}
refreshCart();
if (!isHome) {
fetchRate();
setInterval(fetchRate, 60000);
}
});
})();
