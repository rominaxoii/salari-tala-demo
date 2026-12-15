"use strict";
const CART_KEY = "salari_cart_v1";
const PENDING = "قیمت در حال به‌روزرسانی";
const PROBLEMS = {
not_found: "این محصول دیگر در ویترین نیست.",
out_of_stock: "این محصول ناموجود شده است.",
insufficient_stock: "موجودی این محصول کمتر از تعداد انتخابی است."
};
const $ = (id) => document.getElementById(id);
const fa = (value) => String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const toman = (amount) => `${fa(Math.round(amount).toLocaleString("en-US"))} تومان`;
const grams = (text) => {
let t = String(text);
if (t.includes(".")) t = t.replace(/0+$/, "").replace(/\.$/, "");
return `${fa(t.replace(".", "/"))} گرم`;
};
function node(tag, className, text) {
const n = document.createElement(tag);
if (className) n.className = className;
if (text !== undefined) n.textContent = text;
return n;
}
function loadCart() {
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
function saveCart(cart) {
try {
window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
} catch {
/* حافظه‌ی مرورگر در دسترس نیست؛ سبد فقط تا بستن صفحه می‌ماند */
}
}
function toast(message) {
if (window.SalariUI) window.SalariUI.toast(message);
}
function updateBadge() {
if (window.SalariChrome) window.SalariChrome.refreshCart();
}
async function copyText(text) {
try {
await navigator.clipboard.writeText(text);
toast("کپی شد.");
} catch {
window.prompt("این متن را کپی کنید:", text);
}
}
const co = { cart: [], quote: null, seq: 0, busy: false };
const delivery = () => {
const checked = document.querySelector('input[name="delivery"]:checked');
return checked ? checked.value : "pickup";
};
function shippingFee() {
if (!co.quote || co.quote.failed) return 0;
return delivery() === "post" ? Number(co.quote.post_fee) || 0 : 0;
}
function grandTotal() {
if (!co.quote || co.quote.failed || co.quote.total === null || !co.quote.complete) return null;
return co.quote.total + shippingFee(); // جمع دو عددی که سرور داده؛ سرور هنگام ثبت دوباره همین را حساب و مقایسه می‌کند
}
async function refreshQuote() {
const seq = ++co.seq;
if (co.cart.length === 0) {
co.quote = null;
renderCheckout();
return;
}
try {
const res = await fetch("/api/cart/quote", {
method: "POST",
cache: "no-store",
credentials: "same-origin",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({ items: co.cart })
});
if (!res.ok) throw new Error(String(res.status));
const data = await res.json();
if (seq !== co.seq) return;
co.quote = data;
} catch {
if (seq !== co.seq) return;
co.quote = { failed: true };
}
renderCheckout();
}
function changeCart(mutator) {
mutator();
co.cart = co.cart.filter((e) => e.qty > 0);
saveCart(co.cart);
updateBadge(co.cart);
co.quote = null;
renderCheckout();
refreshQuote();
}
function renderCheckout() {
const box = $("coLines");
while (box.firstChild) box.removeChild(box.firstChild);
const submit = $("coSubmit");
const set = (id, text) => {
$(id).textContent = text;
};
if (co.cart.length === 0) {
const empty = node("div", "empty-state");
const badge = node("span", "empty-state__icon");
const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
svg.setAttribute("class", "icon");
svg.setAttribute("aria-hidden", "true");
const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
use.setAttribute("href", "#i-bag");
svg.appendChild(use);
badge.appendChild(svg);
empty.appendChild(badge);
empty.appendChild(node("h3", "", "سبد شما خالی است"));
empty.appendChild(node("p", "", "از ویترین، قطعه‌ی مورد نظر را به سبد اضافه کنید."));
const back = node("a", "btn btn--outline btn-sm", "رفتن به ویترین");
back.href = "index.html#catalog";
empty.appendChild(back);
box.appendChild(empty);
["coRate", "coWeight", "coItemsTotal", "coShipping", "coTotal"].forEach((id) => set(id, "—"));
submit.disabled = true;
return;
}
const quote = co.quote;
const lines = quote && Array.isArray(quote.lines) ? quote.lines : [];
co.cart.forEach((entry) => {
const line = lines.find((l) => l.id === entry.id);
const row = node("div", "co-line");
const info = node("div");
info.appendChild(node("div", "co-line__title", line && line.name ? line.name : "محصول"));
const meta = [];
if (line && line.weight_grams) meta.push(grams(line.weight_grams));
if (line && line.unit_price) meta.push(`هر عدد ${toman(line.unit_price)}`);
info.appendChild(node("div", "co-line__meta", meta.join(" • ")));
if (line && line.problem) {
info.appendChild(node("div", "cart-line-problem", PROBLEMS[line.problem] || "این مورد قابل سفارش نیست."));
}
row.appendChild(info);
row.appendChild(
node("div", "co-line__price", line && line.ok && line.line_total ? toman(line.line_total) : quote ? "—" : "…")
);
const controls = node("div", "co-line__controls");
const group = node("div", "qty-group");
const minus = node("button", "qty-btn", "−");
minus.type = "button";
minus.setAttribute("aria-label", "کم کردن");
minus.addEventListener("click", () => changeCart(() => { entry.qty -= 1; }));
const plus = node("button", "qty-btn", "+");
plus.type = "button";
plus.setAttribute("aria-label", "زیاد کردن");
plus.addEventListener("click", () => changeCart(() => { entry.qty = Math.min(99, entry.qty + 1); }));
group.appendChild(minus);
group.appendChild(node("span", "", fa(entry.qty)));
group.appendChild(plus);
const remove = node("button", "remove-btn", "حذف");
remove.type = "button";
remove.addEventListener("click", () => changeCart(() => { entry.qty = 0; }));
controls.appendChild(group);
controls.appendChild(remove);
row.appendChild(controls);
box.appendChild(row);
});
if (!quote) {
["coRate", "coWeight", "coItemsTotal", "coShipping", "coTotal"].forEach((id) => set(id, "در حال محاسبه…"));
submit.disabled = true;
return;
}
if (quote.failed) {
["coRate", "coWeight", "coItemsTotal", "coShipping"].forEach((id) => set(id, "—"));
set("coTotal", "محاسبه انجام نشد؛ صفحه را دوباره باز کنید");
submit.disabled = true;
return;
}
const rateOk = quote.rate && quote.rate.status === "ok";
set("coRate", rateOk ? toman(quote.rate.rate_18k_toman) : PENDING);
set("coWeight", grams(quote.total_weight_grams));
set("coItemsTotal", quote.total === null ? PENDING : toman(quote.total));
const fee = shippingFee();
set("coShipping", delivery() === "post" ? (fee ? toman(fee) : "با هماهنگی گالری") : "ندارد (تحویل حضوری)");
const total = grandTotal();
set("coTotal", total === null ? (quote.complete ? PENDING : "ابتدا موارد مشکل‌دار را اصلاح کنید") : toman(total));
submit.disabled = total === null || co.busy;
}
function showError(message) {
const box = $("coError");
box.textContent = message;
box.hidden = !message;
if (message) box.scrollIntoView({ behavior: "smooth", block: "center" });
}
async function submitOrder() {
const total = grandTotal();
if (total === null || co.busy) return;
showError("");
if (!$("coConsent").checked) {
showError("برای ثبت سفارش، تیک موافقت با نحوه‌ی نگهداری اطلاعات را بزنید.");
return;
}
const tokenMeta = document.querySelector('meta[name="csrf-token"]');
const payload = {
items: co.cart,
expected_total: total, // فقط برای مقایسه؛ مبلغ را سرور تعیین می‌کند
customer: {
name: $("coName").value,
mobile: $("coMobile").value,
delivery: delivery(),
province: $("coProvince").value,
city: $("coCity").value,
address: $("coAddressText").value,
postal_code: $("coPostal").value,
note: $("coNote").value,
consent: $("coConsent").checked
}
};
co.busy = true;
$("coSubmit").disabled = true;
$("coSubmit").textContent = "در حال ثبت…";
let res = null;
let data = null;
try {
res = await fetch("/api/orders", {
method: "POST",
cache: "no-store",
credentials: "same-origin",
headers: { "Content-Type": "application/json", "X-CSRF-Token": tokenMeta ? tokenMeta.content : "" },
body: JSON.stringify(payload)
});
data = await res.json();
} catch {
data = null;
}
co.busy = false;
$("coSubmit").textContent = "ثبت سفارش و قفل قیمت";
if (res && res.status === 201 && data && typeof data.url === "string" && data.url.startsWith("/order/")) {
saveCart([]);
window.location.assign(data.url);
return;
}
showError((data && data.error) || "ثبت سفارش انجام نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.");
await refreshQuote(); // قیمت یا موجودی ممکن است عوض شده باشد
}
function orderSummaryText() {
const q = co.quote;
if (!q || q.failed || !Array.isArray(q.lines)) return null;
const out = ["سلام گالری طلا و جواهر سالاری؛ استعلام اقلام زیر:"];
q.lines.forEach((l) => {
if (l.ok) out.push(`- ${l.name} (${fa(l.qty)} عدد | ${grams(l.weight_grams)})`);
});
if (out.length === 1) return null;
if (q.rate && q.rate.status === "ok") out.push(`نرخ مبنای طلای ۱۸ عیار: ${toman(q.rate.rate_18k_toman)}`);
out.push(q.total === null ? `برآورد کل: ${PENDING}` : `برآورد کل: ${toman(q.total)}`);
out.push("(قیمت نهایی هنگام ثبت سفارش بر اساس نرخ همان لحظه تأیید می‌شود.)");
return out.join("\n");
}
function initCheckout() {
co.cart = loadCart();
document.querySelectorAll('input[name="delivery"]').forEach((radio) => {
radio.addEventListener("change", () => {
$("coAddress").hidden = delivery() !== "post";
renderCheckout();
});
});
$("coSubmit").addEventListener("click", submitOrder);
$("coCopyBtn").addEventListener("click", () => {
const text = orderSummaryText();
if (text) copyText(text);
});
renderCheckout();
refreshQuote();
setInterval(refreshQuote, 60000);
}
function initLightbox(slides, view) {
const box = $("ppLightbox");
const img = $("ppLightboxImg");
const stage = $("ppLightboxStage");
const count = $("ppLightboxCount");
if (!box || !img || !stage || slides.length === 0) return;
const urls = slides.map((slide) => slide.getAttribute("href") || "");
const usable = (url) => /^\/media\/[A-Za-z0-9._-]+$/.test(url) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
let index = 0;
const setZoom = (on, event) => {
if (on && event) {
const rect = img.getBoundingClientRect();
const x = rect.width ? ((event.clientX - rect.left) / rect.width) * 100 : 50;
const y = rect.height ? ((event.clientY - rect.top) / rect.height) * 100 : 50;
img.style.transformOrigin = `${Math.max(0, Math.min(100, x))}% ${Math.max(0, Math.min(100, y))}%`;
}
img.classList.toggle("is-zoomed", on);
};
const show = (next) => {
index = (next + urls.length) % urls.length;
if (!usable(urls[index])) return;
setZoom(false);
img.src = urls[index];
if (count) count.textContent = `${fa(index + 1)} / ${fa(urls.length)}`;
};
const close = () => {
if (box.hidden) return;
box.hidden = true;
document.body.classList.remove("no-scroll");
view.goTo(index, true); // نوار پشت پنجره روی همان تصویر می‌ماند
if (window.SalariUI) window.SalariUI.dialogClosed(box);
};
const open = (start) => {
if (!usable(urls[start])) return false;
box.hidden = false;
document.body.classList.add("no-scroll");
show(start);
if (window.SalariUI) window.SalariUI.dialogOpened(box, $("ppLightboxClose"));
return true;
};
slides.forEach((slide, i) => {
slide.addEventListener("click", (event) => {
if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return; // «باز کردن در زبانه‌ی تازه» سر جایش
if (open(i)) event.preventDefault();
});
});
$("ppLightboxClose").addEventListener("click", close);
box.querySelectorAll("[data-lightbox-step]").forEach((btn) => {
btn.addEventListener("click", () => show(index + Number(btn.dataset.lightboxStep)));
});
img.addEventListener("click", (event) => setZoom(!img.classList.contains("is-zoomed"), event));
stage.addEventListener("click", (event) => {
if (event.target === stage) close(); // زدن روی زمینه‌ی تیره
});
document.addEventListener("keydown", (event) => {
if (box.hidden) return;
if (event.key === "Escape") {
event.preventDefault();
close();
} else if (urls.length > 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
event.preventDefault();
show(index + (event.key === "ArrowLeft" ? 1 : -1)); // راست‌به‌چپ: «چپ» یعنی تصویر بعدی
}
});
}
document.addEventListener("DOMContentLoaded", () => {
updateBadge(loadCart());
document.querySelectorAll("[data-add-to-cart]").forEach((btn) => {
btn.addEventListener("click", () => {
const id = Number(btn.dataset.addToCart);
if (!Number.isInteger(id) || id < 1) return;
const cart = loadCart();
const existing = cart.find((e) => e.id === id);
if (existing) existing.qty = Math.min(99, existing.qty + 1);
else if (cart.length < 50) cart.push({ id, qty: 1 });
saveCart(cart);
if (window.SalariUI) window.SalariUI.flashNext("cart-added"); // پیام «به سبد اضافه شد» در صفحه‌ی بعد
window.location.assign("checkout.html");
});
});
document.querySelectorAll("[data-copy-target]").forEach((btn) => {
btn.addEventListener("click", () => {
const target = $(btn.dataset.copyTarget);
if (target) copyText(target.textContent.trim());
});
});
document.addEventListener("click", (event) => {
if (event.target instanceof Element && event.target.closest("[data-print]")) window.print();
});
document.addEventListener("submit", (event) => {
const form = event.target;
if (form instanceof HTMLFormElement && form.dataset.confirm && !window.confirm(form.dataset.confirm)) {
event.preventDefault();
}
});
const strip = $("ppStrip");
if (strip && window.SalariUI) {
const slides = Array.from(strip.querySelectorAll("[data-gallery-slide]"));
const thumbs = Array.from(document.querySelectorAll("[data-gallery-thumb]"));
const view = window.SalariUI.gallery(strip, thumbs, $("ppCounter"));
initLightbox(slides, view);
}
const tabs = Array.from(document.querySelectorAll("[data-tab]"));
const showTab = (active, focus) => {
tabs.forEach((tab) => {
const on = tab === active;
tab.classList.toggle("is-active", on);
tab.setAttribute("aria-selected", String(on));
tab.tabIndex = on ? 0 : -1;
const panel = $(tab.dataset.tab);
if (panel) {
panel.hidden = !on;
panel.tabIndex = 0;
}
});
if (focus) active.focus();
};
tabs.forEach((tab, index) => {
tab.addEventListener("click", () => showTab(tab, false));
tab.addEventListener("keydown", (event) => {
const step = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[event.key];
let next = null;
if (step) next = tabs[(index + step + tabs.length) % tabs.length];
else if (event.key === "Home") next = tabs[0];
else if (event.key === "End") next = tabs[tabs.length - 1];
if (!next) return;
event.preventDefault();
showTab(next, true);
});
});
if (tabs.length) showTab(tabs[0], false);
if ($("checkoutRoot")) initCheckout();
});
