"use strict";
const REFRESH_MS = 60000;
const PRICE_PENDING_TEXT = "قیمت در حال به‌روزرسانی";
const SVG_NS = "http://www.w3.org/2000/svg";
const MILLION = 1000000;
const PAGE_SIZE = 24; // تعداد کارت در هر صفحه‌ی ویترین
const IDS_PER_REQUEST = 60; // سقف شناسه در یک درخواست ‎/api/products?ids=‎
const SEARCH_MAX = 60;
const INPUT_DELAY_MS = 300; // مکث کوتاه پس از تایپ، پیش از پرسیدن از سرور
const MAX_BUDGET = 10000000000000;
const state = {
categories: [],
rate: null, // { status: "ok" | "updating", rate_18k_toman, updated_at }
totals: { products: 0, in_stock: 0 },
home: {}, // آخرین پاسخ ‎/api/home‎ (ردیف‌ها و بازه‌های هدیه)
loaded: false,
loadError: false,
activeFilter: "all",
search: "",
budgetFilter: "all",
weightFilter: "all",
stockOnly: false,
sortBy: "featured",
wishOnly: false, // نمای «علاقه‌مندی‌ها» (‎#wishlist‎): فقط قطعه‌های ذخیره‌شده در همین مرورگر
list: { items: [], total: 0, page: 0, hasMore: false, loading: false, loaded: false, error: false, seq: 0 },
wish: { items: [], loaded: false, error: false },
cart: [], // [{ id, qty }]
quote: null, // آخرین پاسخ سرور برای سبد
quoteSeq: 0
};
const known = new Map();
const CATEGORY_STYLES = [
[/انگشتر|حلقه/, "ring"],
[/نیم/, "halfset"],
[/تمام|سرویس/, "fullset"],
[/گردن/, "necklace"],
[/دستبند|النگو/, "bracelet"],
[/گوشواره/, "earring"],
[/پلاک|آویز/, "pendant"],
[/آب/, "melted"],
[/دفتری|شمش|سکه/, "daftari"]
];
const byId = (id) => document.getElementById(id);
const toPersianDigits = (value) =>
String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const formatToman = (amount) =>
`${toPersianDigits(Math.round(amount).toLocaleString("en-US"))} تومان`;
function formatGrams(gramsText) {
let text = String(gramsText);
if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "");
return `${toPersianDigits(text.replace(".", "/"))} گرم`;
}
const karatLabel = (karat) =>
karat === 750 ? "۱۸ عیار" : `عیار ${toPersianDigits(karat)}`;
const normalize = (text) =>
String(text || "")
.replace(/[يىئ]/g, "ی")
.replace(/ك/g, "ک")
.replace(/[أإآٱ]/g, "ا")
.replace(/ؤ/g, "و")
.replace(/ة/g, "ه")
.replace(/[\u064b-\u065f\u0670\u0640]/g, "")
.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
.replace(/[\u200c\u200d\u200e\u200f\s]+/g, " ")
.trim()
.toLowerCase();
const squash = (text) => text.replace(/ /g, "");
function el(tag, options = {}, children = []) {
const node = document.createElement(tag);
if (options.className) node.className = options.className;
if (options.text !== undefined) node.textContent = options.text;
if (options.attrs) {
Object.entries(options.attrs).forEach(([key, value]) => node.setAttribute(key, value));
}
if (options.dataset) {
Object.entries(options.dataset).forEach(([key, value]) => {
node.dataset[key] = value;
});
}
children.forEach((child) => {
if (child) node.appendChild(child);
});
return node;
}
function icon(name) {
const svg = document.createElementNS(SVG_NS, "svg");
svg.setAttribute("class", "icon");
svg.setAttribute("aria-hidden", "true");
const use = document.createElementNS(SVG_NS, "use");
use.setAttribute("href", `#i-${name}`);
svg.appendChild(use);
return svg;
}
function clear(node) {
while (node.firstChild) node.removeChild(node.firstChild);
}
const categoryIcon = (name) => {
const found = CATEGORY_STYLES.find(([pattern]) => pattern.test(name || ""));
return found ? found[1] : "gem";
};
const safeImageUrl = (url) => (typeof url === "string" && (url.startsWith("media/")||url.startsWith("/media/")||/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url)) ? url : null);
function imagePlaceholder(categoryName) {
return el("div", { className: "image-placeholder" }, [
icon(categoryIcon(categoryName)),
el("span", { text: "تصویر به‌زودی" })
]);
}
const IMAGE_SIZES = { card: "(max-width: 640px) 46vw, 300px", circle: "104px", cart: "72px", detail: "(min-width: 640px) 440px, 92vw" };
function safeSrcset(value) {
if (typeof value !== "string" || !value.trim()) return null;
if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+\s+\d{1,5}w$/.test(value.trim())) return value.trim();
if (value.length > 2000) return null;
const parts = value.split(",").map((part) => part.trim());
const valid = parts.every((part) => {
const match = /^(\S+)\s+\d{1,5}w$/.exec(part);
if (!match) return false;
const url = match[1];
return (url.startsWith("media/") || url.startsWith("static/")) && !url.startsWith("//") && !/[\\"'<>]/.test(url);
});
return valid ? parts.join(", ") : null;
}
function productImage(imageInfo, altText, useThumb, categoryName, sizes) {
const url = imageInfo ? safeImageUrl(useThumb ? imageInfo.thumb : imageInfo.url) : null;
if (!url) return imagePlaceholder(categoryName);
const webp = safeSrcset(imageInfo.webp_srcset);
if (!webp) return el("img", { attrs: { src: url, alt: altText, loading: "lazy", decoding: "async" } });
const sizesValue = sizes || IMAGE_SIZES.card;
const attrs = { src: url, alt: altText, loading: "lazy", decoding: "async" };
const jpeg = safeSrcset(imageInfo.srcset);
if (jpeg) {
attrs.srcset = jpeg;
attrs.sizes = sizesValue;
}
return el("picture", {}, [
el("source", { attrs: { type: "image/webp", srcset: webp, sizes: sizesValue } }),
el("img", { attrs })
]);
}
async function fetchJson(url, options) {
const res = await fetch(url, { cache: "no-store", credentials: "same-origin", ...options });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
return res.json();
}
const CART_KEY = "salari_cart_v1";
function loadStoredCart() {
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
function saveStoredCart() {
try {
window.localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
} catch {
/* حافظه‌ی مرورگر در دسترس نیست */
}
}
function ratingNode(rating) {
if (!rating || !rating.count) return null;
const full = Math.max(0, Math.min(5, Math.round(Number(rating.average))));
return el("p", { className: "rating" }, [
el("span", { className: "stars", text: "★".repeat(full) + "☆".repeat(5 - full), attrs: { "aria-hidden": "true" } }),
el("span", { text: `${toPersianDigits(rating.average)} (${toPersianDigits(rating.count)} نظر)` })
]);
}
const findCategory = (slug) => state.categories.find((c) => c.slug === slug);
const rateUsable = () => Boolean(state.rate && state.rate.status === "ok" && state.rate.rate_18k_toman);
function showToast(message, duration) {
if (window.SalariUI) window.SalariUI.toast(message, duration);
}
function wishButton(item, extraClass) {
const saved = Boolean(window.SalariUI && window.SalariUI.wish.has(item.id));
return el(
"button",
{
className: `wish-btn${extraClass ? ` ${extraClass}` : ""}`,
attrs: { type: "button", "aria-pressed": String(saved), "aria-label": `ذخیره «${item.name}» در علاقه‌مندی‌ها`, title: "علاقه‌مندی" },
dataset: { wish: String(item.id) }
},
[icon("heart")]
);
}
function syncScrollLock() {
const open = !byId("productModal").hidden || !byId("cartDrawer").hidden;
document.body.classList.toggle("no-scroll", open);
document.body.classList.toggle("cart-open", !byId("cartDrawer").hidden);
}
function remember(products) {
(Array.isArray(products) ? products : []).forEach((item) => {
if (item && Number.isInteger(item.id)) known.set(item.id, item);
});
}
const cardSignature = (p) =>
`${p.id}:${p.price}:${p.in_stock ? 1 : 0}:${p.rating ? p.rating.count : 0}:${p.rating ? p.rating.average : ""}:${p.name}:${p.badge}:${p.image ? p.image.thumb : ""}`;
function patchCards(products) {
remember(products);
(Array.isArray(products) ? products : []).forEach((item) => {
const signature = cardSignature(item);
document.querySelectorAll(`[data-card="${Number(item.id)}"]`).forEach((node) => {
if (node.dataset.sig === signature || node.contains(document.activeElement)) return;
node.replaceWith(buildProductCard(item));
});
});
}
async function loadHome() {
try {
const data = await fetchJson("/api/home");
state.categories = Array.isArray(data.categories) ? data.categories : [];
state.rate = data.rate || null;
state.totals = data.totals || { products: 0, in_stock: 0 };
state.home = data;
state.loaded = true;
state.loadError = false;
} catch {
state.loadError = true;
}
renderRate();
renderCategories();
renderHomeRows();
renderGiftBudget();
renderGhollak();
if (state.loaded && state.activeFilter !== "all" && !findCategory(state.activeFilter)) {
state.activeFilter = "all";
renderCategories();
loadListing(true);
} else {
renderCatalogHead();
}
}
async function refreshAll() {
await loadHome();
if (state.wishOnly) {
loadWishlist(true);
} else {
const ids = state.list.items.map((item) => item.id);
for (let start = 0; start < ids.length; start += IDS_PER_REQUEST) {
fetchByIds(ids.slice(start, start + IDS_PER_REQUEST)).then(patchCards).catch(() => {});
}
}
loadRecentRow();
if (state.cart.length > 0) refreshQuote();
if (advisorActive) requestAdvisor();
}
async function fetchByIds(ids) {
if (!ids.length) return [];
const data = await fetchJson(`/api/products?ids=${ids.map((id) => Number(id)).join(",")}`);
const products = Array.isArray(data.products) ? data.products : [];
remember(products);
return products;
}
function renderRate() {
const chrome = window.SalariChrome;
if (chrome) {
chrome.setRate(state.loaded || !state.loadError ? state.rate : null, Boolean(state.loadError));
}
const text = byId("headerGoldRateText");
const badge = byId("rateSourceBadge");
const updated = byId("rateUpdatedText");
const pulse = byId("ratePulse");
badge.classList.remove("is-live", "is-warn");
pulse.classList.remove("is-live");
updated.textContent = "";
if (state.loadError && !state.loaded) {
text.textContent = "—";
badge.textContent = "ارتباط با سرور برقرار نشد";
return;
}
if (rateUsable()) {
const live = chrome ? chrome.rateIsLive(state.rate) : state.rate.kind === "live";
text.textContent = formatToman(state.rate.rate_18k_toman);
badge.classList.add(live && !state.loadError ? "is-live" : "is-warn");
if (live && !state.loadError) pulse.classList.add("is-live");
badge.textContent = state.loadError ? "آخرین نرخ دریافت‌شده" : (chrome ? chrome.rateSourceLabel(state.rate) : "نرخ روز");
const when = chrome ? chrome.rateTimeLabel(state.rate) : "";
updated.textContent = when ? `به‌روزرسانی: ${when}` : "";
} else {
text.textContent = "—";
badge.textContent = "نرخ در حال به‌روزرسانی";
}
}
function categoryHref(slug) {
return slug === "all" ? "#catalog" : `#cat/${encodeURIComponent(slug)}`;
}
let categoriesSignature = null;
function renderCategories() {
if (!state.loaded) return;
const signature = state.categories
.map((c) => `${c.slug}:${c.name}:${c.count}:${c.cover ? c.cover.thumb : ""}`)
.join("|");
if (signature !== categoriesSignature) {
categoriesSignature = signature;
buildCategoryNodes();
}
document.querySelectorAll("#categoryGrid .cat-circle[data-category-link]").forEach((tile) => {
tile.classList.toggle("is-active", !state.wishOnly && tile.dataset.categoryLink === state.activeFilter);
});
const select = byId("categoryFilter");
if (select) select.value = state.activeFilter;
byId("highlightTrack").querySelectorAll(".chip[data-filter]").forEach((chip) => {
const active = !state.wishOnly && chip.dataset.filter === state.activeFilter;
chip.classList.toggle("is-active", active);
chip.setAttribute("aria-pressed", String(active));
});
}
function buildCategoryNodes() {
const grid = byId("categoryGrid");
clear(grid);
state.categories.forEach((category) => {
const empty = !category.count;
const cover = category.cover && safeImageUrl(category.cover.thumb || category.cover.url) ? category.cover : null;
const inner = cover
? productImage(cover, "", Boolean(safeImageUrl(cover.thumb)), category.name, IMAGE_SIZES.circle)
: icon(categoryIcon(category.name));
grid.appendChild(
el(
"a",
{
className: `cat-circle${empty ? " is-empty" : ""}`,
attrs: { href: categoryHref(category.slug) },
dataset: { categoryLink: category.slug }
},
[
el("span", { className: "cat-circle__ring" }, [el("span", { className: "cat-circle__inner" }, [inner])]),
el("span", { className: "cat-circle__name", text: category.name }),
el("span", {
className: "cat-circle__count",
text: empty ? "به‌زودی" : `${toPersianDigits(category.count)} محصول`
})
]
)
);
});
if (state.categories.length === 0) {
grid.appendChild(el("p", { className: "section-sub", text: "دسته‌بندی‌ها به‌زودی اضافه می‌شوند." }));
}
const select = byId("categoryFilter");
if (select) {
select.querySelectorAll("option[data-category-option]").forEach((node) => node.remove());
state.categories.forEach((category) => {
select.appendChild(
el("option", {
text: category.count ? `${category.name} (${toPersianDigits(category.count)})` : `${category.name} — به‌زودی`,
attrs: { value: category.slug },
dataset: { categoryOption: "1" }
})
);
});
}
const track = byId("highlightTrack");
track.querySelectorAll("[data-category-chip]").forEach((node) => node.remove());
state.categories.forEach((category) => {
track.appendChild(
el(
"button",
{ className: "chip", attrs: { type: "button" }, dataset: { filter: category.slug, categoryChip: "1" } },
[
el("span", { text: category.name }),
el("span", { className: "chip__count", text: toPersianDigits(category.count || 0) })
]
)
);
});
}
function parseRange(value, unit) {
if (value === "all") return null;
const [low, high] = value.split("-");
return [Number(low || 0) * unit, high ? Number(high) * unit : Infinity];
}
function filtersActive() {
return state.budgetFilter !== "all" || state.weightFilter !== "all" || state.stockOnly;
}
function listingQuery(page) {
const params = new URLSearchParams();
if (state.activeFilter !== "all") params.set("category", state.activeFilter);
const query = state.search.trim().slice(0, SEARCH_MAX);
if (query) params.set("q", query);
const budget = parseRange(state.budgetFilter, MILLION);
if (budget) {
params.set("price_min", String(Math.round(budget[0])));
if (Number.isFinite(budget[1])) params.set("price_max", String(Math.round(budget[1])));
}
const weight = parseRange(state.weightFilter, 1000);
if (weight) {
params.set("weight_min", String(Math.round(weight[0])));
if (Number.isFinite(weight[1])) params.set("weight_max", String(Math.round(weight[1])));
}
if (state.stockOnly) params.set("in_stock", "1");
if (state.sortBy !== "featured") params.set("sort", state.sortBy);
params.set("page", String(page));
params.set("per_page", String(PAGE_SIZE));
return params.toString();
}
function skeletonCard() {
return el("div", { className: "product-card product-card--skeleton", attrs: { "aria-hidden": "true" } }, [
el("div", { className: "skeleton sk-media" }),
el("div", { className: "sk-body" }, [
el("div", { className: "skeleton sk-line sk-line--short" }),
el("div", { className: "skeleton sk-line" }),
el("div", { className: "skeleton sk-line sk-line--mid" })
])
]);
}
function showSkeletons(grid, count) {
clear(grid);
grid.setAttribute("aria-busy", "true");
for (let i = 0; i < count; i += 1) grid.appendChild(skeletonCard());
}
async function loadListing(reset) {
if (state.wishOnly) {
loadWishlist(reset);
return;
}
const list = state.list;
if (!reset && (list.loading || !list.hasMore)) return;
const seq = ++list.seq;
const page = reset ? 1 : list.page + 1;
list.loading = true;
list.error = false;
const grid = byId("catalogGrid");
if (reset) {
showSkeletons(grid, 8);
byId("catalogMore").hidden = true;
}
renderCatalogHead();
renderMore();
let data = null;
try {
data = await fetchJson(`/api/products?${listingQuery(page)}`);
} catch {
data = null;
}
if (seq !== list.seq) return; // انتخاب‌ها در این فاصله عوض شده‌اند
list.loading = false;
if (!data || !Array.isArray(data.products)) {
list.error = true;
if (reset) {
list.items = [];
list.total = 0;
list.page = 0;
list.hasMore = false;
list.loaded = false;
}
renderListing(0);
return;
}
remember(data.products);
const fresh = reset ? data.products : data.products.filter((p) => !list.items.some((old) => old.id === p.id));
const before = reset ? 0 : list.items.length;
list.items = reset ? fresh : list.items.concat(fresh);
list.total = Number(data.total) || 0;
list.suggestions = data.suggestions && typeof data.suggestions === "object" ? data.suggestions : null;
list.page = Number(data.page) || page;
list.hasMore = Boolean(data.has_more);
list.loaded = true;
if (data.rate) {
state.rate = data.rate;
renderRate();
}
renderListing(before);
if (!reset && fresh.length > 0) {
const first = grid.querySelector(`[data-card="${Number(fresh[0].id)}"] .product-card__media`);
if (first && document.activeElement === byId("loadMoreBtn")) first.focus({ preventScroll: true });
}
}
function renderMore() {
const list = state.list;
const box = byId("catalogMore");
const button = byId("loadMoreBtn");
const shown = state.wishOnly ? 0 : list.items.length;
box.hidden = state.wishOnly || !list.loaded || shown === 0 || (!list.hasMore && !list.loading);
button.hidden = !list.hasMore;
button.disabled = list.loading;
button.textContent = list.loading ? "در حال بارگذاری…" : "نمایش بیشتر";
byId("catalogMoreText").textContent =
shown > 0 ? `نمایش ${toPersianDigits(shown)} از ${toPersianDigits(list.total)} محصول` : "";
}
function renderCatalogHead() {
const category = state.activeFilter === "all" ? null : findCategory(state.activeFilter);
byId("catalogTitle").textContent = state.wishOnly ? "علاقه‌مندی‌های شما" : category ? category.name : "همه محصولات";
byId("clearFilters").hidden = !filtersActive();
byId("filterDot").hidden = !filtersActive();
const crumbs = byId("catalogCrumbs");
const here = state.wishOnly ? "علاقه‌مندی‌ها" : category ? category.name : "";
crumbs.hidden = !here;
byId("catalogCrumbHere").textContent = here;
}
function renderListing(from) {
const grid = byId("catalogGrid");
const list = state.list;
const category = state.activeFilter === "all" ? null : findCategory(state.activeFilter);
renderCatalogHead();
grid.setAttribute("aria-busy", "false");
if (from === 0) clear(grid);
if (list.error && list.items.length === 0) {
byId("resultCount").textContent = "";
byId("showingText").textContent = "";
grid.appendChild(
emptyState("clock", "ویترین بارگذاری نشد", "اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "تلاش دوباره", "reload")
);
renderMore();
return;
}
if (list.error) showToast("ادامه‌ی فهرست بارگذاری نشد؛ دوباره تلاش کنید.");
byId("resultCount").textContent = list.total > 0 ? `${toPersianDigits(list.total)} محصول` : "";
byId("showingText").textContent =
list.total > 0 ? `نمایش ${toPersianDigits(list.items.length)} از ${toPersianDigits(list.total)} محصول` : "";
if (list.items.length === 0) {
const searching = Boolean(state.search.trim()) || filtersActive();
if (state.loaded && state.totals.products === 0) {
grid.appendChild(emptyState("gem", "ویترین در حال چیده شدن است", "محصولات گالری به‌زودی اینجا قرار می‌گیرند."));
} else if (category && !category.count && !searching) {
grid.appendChild(
emptyState(categoryIcon(category.name), `${category.name} — به‌زودی`, "محصولات این دسته به‌زودی به ویترین اضافه می‌شوند. برای استعلام همین حالا در دایرکت یا تلگرام پیام بدهید.", "دیدن همه محصولات", "all")
);
} else {
grid.appendChild(
emptyState("search", "موردی پیدا نشد", "با این جستجو و فیلترها محصولی نیست. فیلترها را تغییر دهید یا پاک کنید.", "پاک کردن جستجو و فیلترها", "reset")
);
appendSuggestions(grid, list.suggestions);
}
renderMore();
return;
}
list.items.slice(from).forEach((item) => grid.appendChild(buildProductCard(item)));
renderMore();
}
async function loadWishlist(showLoading) {
const ids = window.SalariUI ? window.SalariUI.wish.ids() : [];
const seq = ++state.list.seq; // پاسخِ در راهِ ویترین معمولی کنار گذاشته می‌شود
state.list.loading = false;
state.list.loaded = false;
renderCatalogHead();
byId("catalogMore").hidden = true;
if (showLoading && !state.wish.loaded && ids.length > 0) showSkeletons(byId("catalogGrid"), Math.min(8, ids.length));
let items = [];
let failed = false;
try {
const chunks = [];
for (let start = 0; start < ids.length; start += IDS_PER_REQUEST) chunks.push(ids.slice(start, start + IDS_PER_REQUEST));
const answers = await Promise.all(chunks.map((chunk) => fetchByIds(chunk)));
items = answers.flat();
} catch {
failed = true;
}
if (seq !== state.list.seq || !state.wishOnly) return;
state.wish = { items, loaded: !failed, error: failed };
renderWishlist();
}
function getFilteredProducts() {
const budget = parseRange(state.budgetFilter, MILLION);
const weight = parseRange(state.weightFilter, 1000);
const query = normalize(state.search);
const wished = window.SalariUI ? window.SalariUI.wish.ids() : [];
const filtered = state.wish.items.filter((item) => {
if (!wished.includes(item.id)) return false;
if (state.stockOnly && !item.in_stock) return false;
if (weight && (item.weight_mg < weight[0] || item.weight_mg >= weight[1])) return false;
if (budget && (item.price === null || item.price < budget[0] || item.price > budget[1])) return false;
if (query) {
const haystack = normalize(`${item.name} ${item.category.name} ${item.badge}`);
if (!haystack.includes(query) && !squash(haystack).includes(squash(query))) return false;
}
return true;
});
const priceOf = (item, missing) => (item.price === null ? missing : item.price);
if (state.sortBy === "price-asc") {
filtered.sort((a, b) => priceOf(a, Infinity) - priceOf(b, Infinity));
} else if (state.sortBy === "price-desc") {
filtered.sort((a, b) => priceOf(b, -Infinity) - priceOf(a, -Infinity));
} else if (state.sortBy === "weight-asc") {
filtered.sort((a, b) => a.weight_mg - b.weight_mg);
} else if (state.sortBy === "weight-desc") {
filtered.sort((a, b) => b.weight_mg - a.weight_mg);
} else if (state.sortBy === "newest") {
filtered.sort((a, b) => b.id - a.id);
}
filtered.sort((a, b) => Number(b.in_stock) - Number(a.in_stock));
return filtered;
}
function renderWishlist() {
const grid = byId("catalogGrid");
renderCatalogHead();
clear(grid);
grid.setAttribute("aria-busy", "false");
byId("catalogMore").hidden = true;
if (state.wish.error) {
byId("resultCount").textContent = "";
byId("showingText").textContent = "";
grid.appendChild(
emptyState("clock", "ویترین بارگذاری نشد", "اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "تلاش دوباره", "reload")
);
return;
}
const wished = window.SalariUI ? window.SalariUI.wish.ids() : [];
const inShop = state.wish.items.filter((item) => wished.includes(item.id)).length;
const items = getFilteredProducts();
byId("resultCount").textContent = items.length > 0 ? `${toPersianDigits(items.length)} محصول` : "";
byId("showingText").textContent =
inShop > 0 ? `نمایش ${toPersianDigits(items.length)} از ${toPersianDigits(inShop)} محصول` : "";
if (inShop === 0) {
grid.appendChild(
emptyState("heart", "هنوز چیزی ذخیره نکرده‌اید", "روی نشان قلبِ هر قطعه بزنید تا اینجا بماند و بعداً راحت پیدایش کنید. این فهرست فقط در همین مرورگر نگه داشته می‌شود.", "دیدن همه محصولات", "all")
);
return;
}
if (items.length === 0) {
grid.appendChild(
emptyState("search", "موردی پیدا نشد", "با این جستجو و فیلترها محصولی نیست. فیلترها را تغییر دهید یا پاک کنید.", "پاک کردن جستجو و فیلترها", "reset")
);
return;
}
items.forEach((item) => grid.appendChild(buildProductCard(item)));
}
function applyListingChange() {
if (state.wishOnly) renderWishlist();
else loadListing(true);
}
function priceNode(price) {
if (price === null || price === undefined) {
return el("strong", { className: "price-value price-value--pending", text: PRICE_PENDING_TEXT });
}
return el("strong", { className: "price-value", text: formatToman(price) });
}
function buildProductCard(item) {
const media = el(
"button",
{
className: "product-card__media",
attrs: { type: "button", "aria-label": `مشخصات ${item.name}` },
dataset: { inspect: String(item.id) }
},
[
productImage(item.image, item.name, true, item.category.name),
item.badge ? el("span", { className: "product-badge", text: item.badge }) : null,
el("span", {
className: `stock-badge${item.in_stock ? "" : " stock-badge--out"}`,
text: item.in_stock ? "موجود" : "ناموجود"
})
]
);
const addBtn = el("button", {
className: "btn btn--gold btn-sm",
text: item.in_stock ? "افزودن به سبد" : "ناموجود",
attrs: { type: "button" },
dataset: { addCart: String(item.id) }
});
if (!item.in_stock) addBtn.disabled = true;
const body = el("div", { className: "product-card__body" }, [
el("span", { className: "product-card__meta", text: item.category.name }),
el("h3", { className: "product-card__title", text: item.name }),
ratingNode(item.rating),
el("div", { className: "spec-row" }, [
el("span", { className: "spec" }, [icon("scale"), el("span", { text: formatGrams(item.weight_grams) })]),
el("span", { className: "spec", text: karatLabel(item.karat) })
]),
el("div", { className: "product-card__price" }, [
el("span", { className: "price-label", text: "قیمت لحظه‌ای" }),
priceNode(item.price)
]),
el("div", { className: "product-card__actions" }, [
addBtn,
el(
"button",
{
className: "icon-btn",
attrs: { type: "button", "aria-label": `مشخصات ${item.name}`, title: "مشخصات" },
dataset: { inspect: String(item.id) }
},
[icon("eye")]
)
])
]);
return el(
"article",
{
className: `product-card${item.in_stock ? "" : " is-sold-out"}`,
dataset: { card: String(item.id), sig: cardSignature(item) }
},
[media, wishButton(item), body]
);
}
function appendSuggestions(grid, suggestions) {
if (!suggestions) return;
const categories = Array.isArray(suggestions.categories) ? suggestions.categories : [];
const products = Array.isArray(suggestions.products) ? suggestions.products : [];
if (categories.length) {
grid.appendChild(
el("div", { className: "suggest" }, [
el("p", { className: "suggest__title", text: "شاید این دسته‌ها را بخواهید:" }),
el(
"div",
{ className: "suggest__chips" },
categories.map((category) =>
el("a", {
className: "chip",
text: `${category.name} (${toPersianDigits(category.count)})`,
attrs: { href: categoryHref(category.slug) },
dataset: { suggestCategory: category.slug }
})
)
)
])
);
}
if (products.length) {
remember(products);
grid.appendChild(el("p", { className: "suggest__title suggest__title--wide", text: "چند قطعه‌ی موجود:" }));
products.forEach((item) => grid.appendChild(buildProductCard(item)));
}
}
function emptyState(iconName, title, message, actionLabel, action) {
const box = el("div", { className: "empty-state" }, [
el("span", { className: "empty-state__icon" }, [icon(iconName)]),
el("h3", { text: title }),
el("p", { text: message })
]);
if (actionLabel) {
box.appendChild(
el("button", {
className: "btn btn--outline btn-sm",
text: actionLabel,
attrs: { type: "button" },
dataset: { emptyAction: action }
})
);
}
return box;
}
let homeRowsSignature = "";
function buildRow(title, iconName, items, action) {
const track = el("div", { className: "row-track", attrs: { tabindex: "0", role: "group", "aria-label": title } });
items.forEach((item) => track.appendChild(buildProductCard(item)));
const navButton = (dir, label) =>
el("button", { className: `row-nav row-nav--${dir}`, attrs: { type: "button", "aria-label": label }, dataset: { rowNav: dir } }, [icon("arrow")]);
const moreButton = action === "recent-clear"
? el("button", { className: "row-more", text: "پاک کردن", attrs: { type: "button", "aria-label": "پاک کردن بازدیدهای اخیر" }, dataset: { recentClear: "1" } })
: el("button", { className: "row-more", text: "مشاهده همه", attrs: { type: "button" }, dataset: { rowAction: action } });
return el("section", { className: "row-panel" }, [
el("div", { className: "row-panel__head" }, [
el("h2", {}, [icon(iconName), el("span", { text: title })]),
el("div", { className: "row-panel__tools" }, [
navButton("prev", "قبلی"),
navButton("next", "بعدی"),
moreButton
])
]),
track
]);
}
let recentRowSignature = null;
let recentSeq = 0;
async function loadRecentRow() {
const section = byId("recent");
const box = byId("recentRows");
if (!section || !box || !window.SalariUI) return;
const ids = window.SalariUI.recent.ids();
const seq = ++recentSeq;
let items = [];
if (ids.length > 0) {
try {
const found = await fetchByIds(ids);
items = ids.map((id) => found.find((p) => p.id === id)).filter(Boolean);
} catch {
return; // ردیف قبلی همان‌طور می‌ماند
}
}
if (seq !== recentSeq) return;
const signature = items.map((p) => p.id).join("|");
if (signature === recentRowSignature) {
patchCards(items); // همان محصولات؛ جای اسکرول ردیف دست نخورد
return;
}
recentRowSignature = signature;
clear(box);
section.hidden = items.length === 0;
if (items.length > 0) box.appendChild(buildRow("بازدیدهای اخیر شما", "eye", items, "recent-clear"));
}
const ROW_TITLES = { newest: ["تازه‌های ویترین", "spark", "sort:newest"], light: ["سبک و مناسب هدیه", "gem", "sort:weight-asc"] };
function renderHomeRows() {
const section = byId("showcase");
const box = byId("homeRows");
if (!section || !box) return;
if (!state.loaded) {
if (state.loadError) section.hidden = true; // اسکلت بارگذاری بی‌دلیل نماند؛ پیام خطا در ویترین پایین است
return;
}
const rows = Array.isArray(state.home.rows) ? state.home.rows.filter((row) => Array.isArray(row.products) && row.products.length > 0) : [];
rows.forEach((row) => remember(row.products));
if (rows.length === 0) {
section.hidden = true;
clear(box);
homeRowsSignature = "";
return;
}
const more = Array.isArray(state.home.more_categories) ? state.home.more_categories : [];
const signature = rows
.map((row) => `${row.kind}:${row.category ? row.category.slug : ""}:${row.products.map((p) => p.id).join(",")}`)
.concat(more.map((c) => c.slug))
.join("|");
if (signature === homeRowsSignature) {
rows.forEach((row) => patchCards(row.products)); // همان چیدمان؛ فقط قیمت و موجودی تازه می‌شود
return;
}
homeRowsSignature = signature;
clear(box);
rows.forEach((row) => {
if (row.kind === "category" && row.category) {
box.appendChild(buildRow(row.category.name, categoryIcon(row.category.name), row.products, `cat:${row.category.slug}`));
} else if (ROW_TITLES[row.kind]) {
const [title, iconName, action] = ROW_TITLES[row.kind];
box.appendChild(buildRow(title, iconName, row.products, action));
}
});
if (more.length > 0) {
box.appendChild(
el("nav", { className: "rows-more", attrs: { "aria-label": "دسته‌های دیگر" } }, [
el("span", { className: "rows-more__label", text: "دسته‌های دیگر" }),
...more.map((category) =>
el("a", { className: "chip", attrs: { href: categoryHref(category.slug) } }, [
el("span", { text: category.name }),
el("span", { className: "chip__count", text: toPersianDigits(category.count || 0) })
])
)
])
);
}
section.hidden = false;
}
function renderGiftBudget() {
const section = byId("gift-budget");
const grid = byId("giftGrid");
if (!section || !grid || !state.loaded) return;
const bands = (Array.isArray(state.home.gift_bands) ? state.home.gift_bands : []).filter(
(band) => Number.isInteger(band.from) && Number.isInteger(band.to) && band.from >= 0 && band.to > band.from
);
clear(grid);
section.hidden = bands.length === 0;
bands.forEach((band) => {
const value = `${band.from}-${band.to}`;
grid.appendChild(
el(
"button",
{
className: `gift-card${state.budgetFilter === value ? " is-active" : ""}`,
attrs: { type: "button" },
dataset: { giftRange: value }
},
[
el("span", { className: "gift-card__icon" }, [icon("gem")]),
el("span", { className: "gift-card__label", text: "هدیه با بودجه‌ی" }),
el("strong", {
className: "gift-card__range",
text: `${toPersianDigits(band.from)} تا ${toPersianDigits(band.to)} میلیون تومان`
}),
el("span", { className: "gift-card__count", text: `${toPersianDigits(band.count)} قطعه‌ی موجود` })
]
)
);
});
}
function setBudgetFilter(value) {
const select = byId("budgetFilter");
if (!Array.from(select.options).some((o) => o.value === value)) {
const [from, to] = value.split("-");
const option = el("option", { text: `${toPersianDigits(from)} تا ${toPersianDigits(to)} میلیون`, attrs: { value } });
select.appendChild(option);
}
select.value = value;
state.budgetFilter = value;
}
function scrollToCatalog() {
byId("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
}
function setCategory(slug, scroll) {
const wasWish = state.wishOnly;
const previous = state.activeFilter;
state.wishOnly = false; // هر انتخاب دسته، نمای «علاقه‌مندی‌ها» را می‌بندد
state.activeFilter = slug === "all" || !state.loaded || findCategory(slug) ? slug : "all";
renderCategories();
if (wasWish || previous !== state.activeFilter || !state.list.loaded) loadListing(true);
else renderCatalogHead();
if (scroll) byId("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
}
function applyRoute(scroll) {
const hash = window.location.hash || "";
if (hash === "#wishlist") {
state.activeFilter = "all";
state.wishOnly = true;
state.wish = { items: [], loaded: false, error: false };
renderCategories();
loadWishlist(true);
byId("catalog").scrollIntoView({ behavior: scroll ? "smooth" : "auto", block: "start" });
return;
}
if (!hash.startsWith("#cat/")) {
if (state.wishOnly) setCategory(state.activeFilter, false);
return;
}
let slug = hash.slice(5);
try {
slug = decodeURIComponent(slug);
} catch {
slug = "all";
}
setCategory(slug.slice(0, 80), scroll);
}
function resetFilters() {
state.search = "";
state.budgetFilter = "all";
state.weightFilter = "all";
state.stockOnly = false;
byId("searchInput").value = "";
byId("budgetFilter").value = "all";
byId("weightFilter").value = "all";
byId("stockOnly").checked = false;
}
let advisorActive = false; // این بخش‌ها تا نزدیک شدن به دید کاربر چیزی از سرور نمی‌خواهند
let ghollakActive = false;
let advisorSeq = 0;
let ghollakSeq = 0;
let advisorTimer = null;
let ghollakTimer = null;
const budgetValue = (input) => Math.max(0, Math.min(MAX_BUDGET, Math.floor(Number(input.value) || 0)));
async function requestAdvisor() {
const budgetInput = byId("advisorBudgetInput");
if (!budgetInput || !advisorActive) return;
const seq = ++advisorSeq;
let data = null;
try {
data = await fetchJson(`/api/advisor?budget=${budgetValue(budgetInput)}`);
} catch {
data = null;
}
if (seq !== advisorSeq) return;
const countEl = byId("advisorMatchCount");
const namesEl = byId("advisorMatchNames");
const bestEl = byId("advisorBestMatch");
if (!data || !data.priced) {
countEl.textContent = "—";
namesEl.textContent = data && state.totals.products > 0 ? PRICE_PENDING_TEXT : "—";
bestEl.textContent = "—";
return;
}
const items = Array.isArray(data.items) ? data.items : [];
const count = Number(data.count) || 0;
countEl.textContent = count > 0 ? `${toPersianDigits(count)} مدل` : "مدلی در این سقف نیست";
const names = items.map((m) => m.name).reverse();
namesEl.textContent =
count > 0 ? names.join("، ") + (count > names.length ? " و …" : "") : "بودجه را کمی افزایش دهید";
const best = count > 0 ? items[0] : data.cheapest;
bestEl.textContent = best ? `${best.name} (${formatToman(best.price)})` : "—";
}
function renderBudgetAdvisor() {
clearTimeout(advisorTimer);
advisorTimer = setTimeout(requestAdvisor, INPUT_DELAY_MS);
}
async function requestGhollakSuggestion() {
const suggestionEl = byId("ghollakSuggestion");
if (!ghollakActive || !rateUsable()) return;
const seq = ++ghollakSeq;
let data = null;
try {
data = await fetchJson(`/api/advisor?budget=${budgetValue(byId("monthlyBudgetRange"))}`);
} catch {
data = null;
}
if (seq !== ghollakSeq || !rateUsable()) return;
const affordable = data && Array.isArray(data.items) ? data.items.slice(0, 2) : [];
suggestionEl.textContent =
affordable.length > 0
? affordable.map((item) => `${item.name} (${formatGrams(item.weight_grams)})`).join(" یا ")
: "پس‌انداز طلایی تا خرید قطعه دلخواه";
}
function renderGhollak() {
const budget = Number(byId("monthlyBudgetRange").value);
byId("monthlyBudgetDisplay").textContent = formatToman(budget);
const monthlyEl = byId("monthlyGrams");
const sixEl = byId("sixMonthGrams");
const suggestionEl = byId("ghollakSuggestion");
if (!rateUsable()) {
monthlyEl.textContent = "—";
sixEl.textContent = "—";
suggestionEl.textContent = "نرخ در حال به‌روزرسانی";
return;
}
const effectiveGramPrice = state.rate.rate_18k_toman * 1.08;
const gramsPerMonth = budget / effectiveGramPrice;
const approx = (grams) => `~ ${toPersianDigits(grams.toFixed(2).replace(".", "/"))} گرم`;
monthlyEl.textContent = approx(gramsPerMonth);
sixEl.textContent = approx(gramsPerMonth * 6);
if (suggestionEl.textContent === "نرخ در حال به‌روزرسانی") suggestionEl.textContent = "—";
clearTimeout(ghollakTimer);
ghollakTimer = setTimeout(requestGhollakSuggestion, INPUT_DELAY_MS);
}
function activateWhenNear(sectionId, activate) {
const section = byId(sectionId);
if (!section) return;
if (!("IntersectionObserver" in window)) {
activate();
return;
}
const observer = new IntersectionObserver(
(entries) => {
if (entries.some((entry) => entry.isIntersecting)) {
observer.disconnect();
activate();
}
},
{ rootMargin: "400px 0px" }
);
observer.observe(section);
}
function detailRow(label, value, isTotal) {
return el("div", { className: `invoice-row${isTotal ? " invoice-row--total" : ""}` }, [
el("span", { text: label }),
el("strong", { text: value })
]);
}
function galleryPicture(image, altText, eager) {
const attrs = { src: safeImageUrl(image.url), alt: altText, decoding: "async", loading: eager ? "eager" : "lazy", width: "960", height: "960" };
const jpeg = safeSrcset(image.srcset);
if (jpeg) {
attrs.srcset = jpeg;
attrs.sizes = IMAGE_SIZES.detail;
}
const img = el("img", { className: "modal-gallery__main", attrs });
const webp = safeSrcset(image.webp_srcset);
if (!webp) return img;
return el("picture", {}, [
el("source", { attrs: { type: "image/webp", srcset: webp, sizes: IMAGE_SIZES.detail } }),
img
]);
}
function buildGallery(product) {
const images = Array.isArray(product.images) ? product.images.filter((i) => safeImageUrl(i.url)) : [];
const wrapper = el("div", { className: "modal-gallery" });
if (images.length === 0) {
wrapper.appendChild(imagePlaceholder(product.category.name));
return wrapper;
}
const strip = el(
"div",
{ className: "gal__strip", attrs: { role: "group", "aria-label": "تصاویر محصول" } },
images.map((image, index) =>
el("div", { className: "gal__slide", dataset: { gallerySlide: String(index) } }, [
galleryPicture(image, images.length > 1 ? `${product.name} — تصویر ${toPersianDigits(index + 1)}` : product.name, index === 0)
])
)
);
const frame = el("div", { className: "gal" }, [strip]);
wrapper.appendChild(frame);
if (images.length > 1) {
strip.setAttribute("tabindex", "0");
const counter = el("span", { className: "gal__count", attrs: { "aria-hidden": "true" } });
frame.appendChild(counter);
const thumbs = el("div", { className: "modal-gallery__thumbs" });
images.forEach((image, index) => {
thumbs.appendChild(
el(
"button",
{
className: index === 0 ? "is-active" : "",
attrs: { type: "button", "aria-label": `تصویر ${toPersianDigits(index + 1)}` },
dataset: { galleryThumb: String(index) }
},
[el("img", { attrs: { src: safeImageUrl(image.thumb) || safeImageUrl(image.url), alt: "", loading: "lazy", decoding: "async", width: "58", height: "58" } })]
)
);
});
wrapper.appendChild(thumbs);
if (window.SalariUI) window.SalariUI.gallery(strip, Array.from(thumbs.children), counter);
}
return wrapper;
}
function closeProductModal() {
byId("productModal").hidden = true;
syncScrollLock();
if (window.SalariUI) window.SalariUI.dialogClosed(byId("productModal")); // فوکوس به دکمه‌ای که پنجره را باز کرد برمی‌گردد
const focused = document.activeElement;
const recentBox = byId("recentRows");
const inspectId = focused && recentBox && recentBox.contains(focused) ? Number(focused.dataset.inspect) : 0;
loadRecentRow().then(() => {
if (inspectId && !document.contains(focused) && byId("productModal").hidden) {
const again = recentBox.querySelector(`[data-inspect="${inspectId}"]`);
if (again) again.focus();
}
});
}
async function openProductModal(productId) {
const body = byId("productModalBody");
clear(body);
body.appendChild(el("p", { className: "modal-note", text: "در حال دریافت مشخصات…" }));
byId("productModal").hidden = false;
syncScrollLock();
if (window.SalariUI) window.SalariUI.dialogOpened(byId("productModal"), byId("closeProductModal"));
else byId("closeProductModal").focus();
let product;
try {
const data = await fetchJson(`/api/products/${encodeURIComponent(productId)}`);
product = data.product;
remember([product]); // «افزودن به سبد» از همین پنجره هم کار می‌کند
} catch {
clear(body);
body.appendChild(el("p", { className: "modal-note", text: "مشخصات این محصول در دسترس نیست." }));
return;
}
const rows = el("div", { className: "invoice-preview" }, [
detailRow("وزن دقیق", formatGrams(product.weight_grams)),
detailRow("عیار", product.karat === 750 ? "۱۸ عیار (۷۵۰)" : toPersianDigits(product.karat)),
product.size ? detailRow("سایز", product.size) : null,
product.length ? detailRow("طول", product.length) : null,
product.colour ? detailRow("رنگ", product.colour) : null,
detailRow("ضمانت", "فاکتور رسمی ممهور سالاری"),
detailRow("وضعیت", product.in_stock ? "موجود" : "ناموجود")
]);
if (product.breakdown) {
rows.appendChild(detailRow("ارزش طلا", formatToman(product.breakdown.gold_value)));
rows.appendChild(detailRow("ساخت و کارمزد", formatToman(product.breakdown.making_and_fees)));
rows.appendChild(detailRow("مالیات", formatToman(product.breakdown.tax)));
if (product.breakdown.per_gram) {
rows.appendChild(detailRow("قیمت هر گرم (با همه‌ی هزینه‌ها)", formatToman(product.breakdown.per_gram)));
}
}
const addBtn = el("button", {
className: "btn btn--gold btn--full",
text: product.in_stock ? "افزودن به سبد استعلام" : "ناموجود",
attrs: { type: "button" },
dataset: { addCart: String(product.id) }
});
if (!product.in_stock) addBtn.disabled = true;
const eyebrowText = [product.category.name, product.badge].filter(Boolean).join(" • ");
if (window.SalariUI) window.SalariUI.recent.add(product.id); // ردیف «بازدیدهای اخیر» با بستن پنجره تازه می‌شود
clear(body);
body.appendChild(buildGallery(product));
body.appendChild(
el("div", {}, [
el("span", { className: "eyebrow", text: eyebrowText }),
el("h3", { className: "modal-title", text: product.name, attrs: { id: "modalTitle" } }),
product.description ? el("p", { className: "modal-note", text: product.description }) : null,
el("div", { className: "modal-price" }, [
el("span", { className: "price-label", text: "قیمت لحظه‌ای" }),
priceNode(product.price)
]),
rows,
el("p", { className: "fine-print", text: "قیمت با تغییر نرخ طلا به‌روز می‌شود و هنگام ثبت سفارش قفل می‌گردد." }),
el("div", { className: "modal-actions" }, [addBtn, wishButton(product, "wish-btn--static icon-btn")]),
ratingNode(product.rating),
el("a", {
className: "link-more",
text: product.rating && product.rating.count ? "دیدن نظرها و صفحه‌ی کامل محصول" : "صفحه‌ی کامل محصول و ثبت نظر",
attrs: { href: `product-${encodeURIComponent(product.id)}.html` }
})
])
);
}
const PROBLEM_TEXT = {
not_found: "این محصول دیگر در ویترین نیست.",
out_of_stock: "این محصول ناموجود شده است.",
insufficient_stock: "موجودی این محصول کمتر از تعداد انتخابی است."
};
function openCart() {
const wasHidden = byId("cartDrawer").hidden;
byId("cartDrawer").hidden = false;
byId("cartBackdrop").hidden = false;
syncScrollLock();
if (wasHidden && window.SalariUI) window.SalariUI.dialogOpened(byId("cartDrawer"), byId("closeCartBtn"));
if (state.cart.length > 0) refreshQuote();
}
function closeCart() {
byId("cartDrawer").hidden = true;
byId("cartBackdrop").hidden = true;
syncScrollLock();
if (window.SalariUI) window.SalariUI.dialogClosed(byId("cartDrawer"));
}
async function refreshQuote() {
const seq = ++state.quoteSeq;
if (state.cart.length === 0) {
state.quote = null;
renderCart();
return;
}
try {
const quote = await fetchJson("/api/cart/quote", {
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({ items: state.cart.map((entry) => ({ id: entry.id, qty: entry.qty })) })
});
if (seq !== state.quoteSeq) return; // پاسخ قدیمی
state.quote = quote;
} catch {
if (seq !== state.quoteSeq) return;
state.quote = { failed: true };
}
renderCart();
}
function cartFocusKeeper(container) {
const active = document.activeElement;
if (!active || !container.contains(active)) return () => {};
const { qtyDelta, id, removeId } = active.dataset;
return () => {
let again = null;
if (qtyDelta && id) again = container.querySelector(`[data-qty-delta="${Number(qtyDelta)}"][data-id="${Number(id)}"]`);
else if (removeId) again = container.querySelector(`[data-remove-id="${Number(removeId)}"]`);
(again || container.querySelector("button") || byId("closeCartBtn")).focus();
};
}
function renderCart() {
const container = byId("cartItemsContainer");
const restoreCartFocus = cartFocusKeeper(container);
const totalWeightEl = byId("cartTotalWeight");
const totalPriceEl = byId("cartTotalPrice");
const copyBtn = byId("copyOrderBtn");
const totalCount = state.cart.reduce((sum, entry) => sum + entry.qty, 0);
byId("cartCount").textContent = toPersianDigits(totalCount);
if (window.SalariChrome) {
const q = state.quote;
let total;
if (q) total = !q.failed && Array.isArray(q.lines) && q.lines.some((l) => l.ok) && typeof q.total === "number" ? q.total : null;
window.SalariChrome.setCart(totalCount, total);
}
saveStoredCart();
byId("checkoutLink").setAttribute("aria-disabled", String(state.cart.length === 0));
clear(container);
if (state.cart.length === 0) {
container.appendChild(
emptyState("bag", "سبد شما خالی است", "از ویترین، قطعه مورد نظر را به سبد اضافه کنید.", "دیدن ویترین", "browse")
);
totalWeightEl.textContent = "۰ گرم";
totalPriceEl.textContent = "۰ تومان";
copyBtn.disabled = true;
restoreCartFocus();
return;
}
const quote = state.quote;
const quoteLines = quote && Array.isArray(quote.lines) ? quote.lines : [];
state.cart.forEach((entry) => {
const product = known.get(entry.id);
const line = quoteLines.find((l) => l.id === entry.id);
const image = (line && line.image) || (product && product.image) || null;
const categoryName = (line && line.category) || (product && product.category.name) || "";
const name = (line && line.name) || (product && product.name) || "محصول";
const weight = (line && line.weight_grams) || (product && product.weight_grams);
const unitPrice = line ? line.unit_price : null;
const metaParts = [];
if (weight) metaParts.push(formatGrams(weight));
metaParts.push(unitPrice === null || unitPrice === undefined ? PRICE_PENDING_TEXT : formatToman(unitPrice));
const idText = String(entry.id);
const info = el("div", {}, [
el("div", { className: "cart-item__title", text: name }),
el("div", { className: "cart-item__meta", text: metaParts.join(" • ") }),
line && line.problem
? el("div", { className: "cart-line-problem", text: PROBLEM_TEXT[line.problem] || "این مورد قابل سفارش نیست." })
: null,
el("div", { className: "cart-item__controls" }, [
el("div", { className: "qty-group" }, [
el("button", { className: "qty-btn", text: "−", attrs: { type: "button", "aria-label": `کم کردن تعداد ${name}` }, dataset: { qtyDelta: "-1", id: idText } }),
el("span", { text: toPersianDigits(entry.qty) }),
el("button", { className: "qty-btn", text: "+", attrs: { type: "button", "aria-label": `زیاد کردن تعداد ${name}` }, dataset: { qtyDelta: "1", id: idText } })
]),
el("button", { className: "remove-btn", text: "حذف", attrs: { type: "button", "aria-label": `حذف ${name} از سبد` }, dataset: { removeId: idText } })
])
]);
container.appendChild(
el("div", { className: "cart-item" }, [
productImage(image && safeImageUrl(image.thumb) ? { thumb: image.thumb } : null, name, true, categoryName, IMAGE_SIZES.cart),
info
])
);
});
restoreCartFocus();
if (!quote) {
totalWeightEl.textContent = "…";
totalPriceEl.textContent = "در حال محاسبه…";
copyBtn.disabled = true;
} else if (quote.failed) {
totalWeightEl.textContent = "—";
totalPriceEl.textContent = "محاسبه انجام نشد؛ دوباره تلاش کنید";
copyBtn.disabled = true;
} else {
const anyOk = quoteLines.some((l) => l.ok);
totalWeightEl.textContent = anyOk ? formatGrams(quote.total_weight_grams) : "—";
if (!anyOk) {
totalPriceEl.textContent = "—";
} else {
totalPriceEl.textContent = quote.total === null ? PRICE_PENDING_TEXT : formatToman(quote.total);
}
copyBtn.disabled = !anyOk;
}
}
function addToCart(productId) {
if (!Number.isInteger(productId) || productId < 1) return;
const product = known.get(productId);
if (product && !product.in_stock) return; // موجودی را سرور هنگام محاسبه‌ی سبد دوباره می‌سنجد
const existing = state.cart.find((c) => c.id === productId);
if (existing) {
existing.qty = Math.min(99, existing.qty + 1);
} else {
if (state.cart.length >= 50) return;
state.cart.push({ id: productId, qty: 1 });
}
state.quote = null;
renderCart();
refreshQuote();
const badge = byId("cartCount");
badge.classList.remove("is-bump");
void badge.offsetWidth;
badge.classList.add("is-bump");
closeProductModal();
openCart();
showToast(product ? `«${product.name}» به سبد اضافه شد` : "به سبد اضافه شد");
}
function buildOrderText() {
const quote = state.quote;
if (!quote || quote.failed || !Array.isArray(quote.lines)) return null;
const lines = ["سلام گالری طلا و جواهر سالاری؛ استعلام اقلام زیر:"];
quote.lines.forEach((line) => {
if (!line.ok) return;
lines.push(`- ${line.name} (${toPersianDigits(line.qty)} عدد | ${formatGrams(line.weight_grams)})`);
});
if (lines.length === 1) return null;
if (quote.rate && quote.rate.status === "ok") {
lines.push(`نرخ مبنای طلای ۱۸ عیار: ${formatToman(quote.rate.rate_18k_toman)}`);
}
lines.push(
quote.total === null ? `برآورد کل: ${PRICE_PENDING_TEXT}` : `برآورد کل: ${formatToman(quote.total)}`
);
lines.push("(قیمت نهایی هنگام ثبت سفارش بر اساس نرخ همان لحظه تأیید می‌شود.)");
return lines.join("\n");
}
document.addEventListener("DOMContentLoaded", () => {
state.cart = loadStoredCart();
renderCart();
if (state.cart.length > 0) refreshQuote();
renderGhollak();
const searchInput = byId("searchInput");
const initialQuery = new URLSearchParams(window.location.search).get("q");
if (initialQuery) {
searchInput.value = initialQuery.slice(0, SEARCH_MAX);
state.search = searchInput.value;
}
loadHome();
applyRoute(false);
if (!state.wishOnly && !state.list.loading && !state.list.loaded) loadListing(true);
loadRecentRow();
if (initialQuery) byId("catalog").scrollIntoView({ block: "start" });
setInterval(refreshAll, REFRESH_MS);
window.addEventListener("hashchange", () => applyRoute(true));
document.addEventListener("salari:wishlist", (e) => {
if (!state.wishOnly) return;
const detail = e.detail || {};
if (detail.saved === false) renderWishlist(); // برداشته شد: همان فهرست، بدون درخواست تازه
else loadWishlist(false);
});
byId("loadMoreBtn").addEventListener("click", () => loadListing(false));
byId("highlightTrack").addEventListener("click", (e) => {
const chip = e.target.closest(".chip[data-filter]");
if (!chip) return;
setCategory(chip.dataset.filter, false);
const target = categoryHref(chip.dataset.filter);
if (window.location.hash !== target && window.history.replaceState) {
window.history.replaceState(null, "", target);
}
});
let searchTimer = null;
const runSearch = () => {
clearTimeout(searchTimer);
if (state.search === searchInput.value) return;
state.search = searchInput.value;
applyListingChange();
};
searchInput.addEventListener("input", () => {
clearTimeout(searchTimer);
searchTimer = setTimeout(runSearch, INPUT_DELAY_MS);
});
byId("searchForm").addEventListener("submit", (e) => {
e.preventDefault();
runSearch();
searchInput.blur();
byId("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
});
byId("budgetFilter").addEventListener("change", (e) => {
state.budgetFilter = e.target.value;
applyListingChange();
renderGiftBudget();
});
byId("weightFilter").addEventListener("change", (e) => {
state.weightFilter = e.target.value;
applyListingChange();
});
byId("stockOnly").addEventListener("change", (e) => {
state.stockOnly = e.target.checked;
applyListingChange();
});
byId("sortSelect").addEventListener("change", (e) => {
state.sortBy = e.target.value;
applyListingChange();
});
byId("clearFilters").addEventListener("click", () => {
resetFilters();
applyListingChange();
renderGiftBudget();
});
const filterToggle = byId("filterToggle");
const filterPanel = byId("filterPanel");
const sheetMode = window.matchMedia("(max-width: 959px)"); // در موبایل و تبلت، فیلترها برگه‌ای از پایین صفحه‌اند
const setFilterPanel = (open) => {
const wasOpen = filterPanel.classList.contains("is-open");
filterPanel.classList.toggle("is-open", open);
byId("filterBackdrop").hidden = !open;
filterToggle.setAttribute("aria-expanded", String(open));
const ui = window.SalariUI;
if (open && sheetMode.matches) {
filterPanel.setAttribute("role", "dialog");
filterPanel.setAttribute("aria-modal", "true");
filterPanel.setAttribute("aria-labelledby", "filterPanelTitle");
document.body.classList.add("sheet-open");
if (!wasOpen && ui) ui.dialogOpened(filterPanel, byId("filterClose"));
} else if (!open) {
["role", "aria-modal", "aria-labelledby"].forEach((name) => filterPanel.removeAttribute(name));
document.body.classList.remove("sheet-open");
if (wasOpen && ui) ui.dialogClosed(filterPanel);
}
};
sheetMode.addEventListener("change", () => {
if (!sheetMode.matches && filterPanel.classList.contains("is-open")) {
setFilterPanel(false);
setFilterPanel(true);
}
});
filterToggle.addEventListener("click", () => setFilterPanel(!byId("filterPanel").classList.contains("is-open")));
byId("filterClose").addEventListener("click", () => setFilterPanel(false));
byId("filterBackdrop").addEventListener("click", () => setFilterPanel(false));
byId("filterApply").addEventListener("click", () => {
setFilterPanel(false);
byId("catalog").scrollIntoView({ behavior: "smooth", block: "start" });
});
byId("categoryFilter").addEventListener("change", (e) => {
setCategory(e.target.value, false);
const target = categoryHref(state.activeFilter);
if (window.location.hash !== target && window.history.replaceState) {
window.history.replaceState(null, "", target);
}
});
document.addEventListener("keydown", (e) => {
if (e.key === "Escape") setFilterPanel(false);
});
document.addEventListener("click", (e) => {
const addBtn = e.target.closest("[data-add-cart]");
if (addBtn) {
addToCart(Number(addBtn.dataset.addCart));
return;
}
const inspectBtn = e.target.closest("[data-inspect]");
if (inspectBtn) {
openProductModal(Number(inspectBtn.dataset.inspect));
return;
}
const giftBtn = e.target.closest("[data-gift-range]");
if (giftBtn) {
resetFilters();
setBudgetFilter(giftBtn.dataset.giftRange);
if (window.history.replaceState) window.history.replaceState(null, "", "#catalog");
state.wishOnly = false;
state.activeFilter = "all";
renderCategories();
loadListing(true);
renderGiftBudget();
scrollToCatalog();
return;
}
const rowNav = e.target.closest("[data-row-nav]");
if (rowNav) {
const track = rowNav.closest(".row-panel").querySelector(".row-track");
const delta = track.clientWidth * 0.8 * (rowNav.dataset.rowNav === "next" ? -1 : 1);
track.scrollBy({ left: delta, behavior: "smooth" });
return;
}
const rowMore = e.target.closest("[data-row-action]");
const recentClear = e.target.closest("[data-recent-clear]");
if (recentClear) {
if (window.SalariUI) window.SalariUI.recent.clear();
loadRecentRow();
showToast("بازدیدهای اخیر پاک شد");
return;
}
const wishLink = e.target.closest('a[href="#wishlist"]');
if (wishLink && window.location.hash === "#wishlist") {
e.preventDefault();
applyRoute(true);
return;
}
if (rowMore) {
const [kind, value] = rowMore.dataset.rowAction.split(":");
resetFilters();
state.list.loaded = false; // فیلترها پاک شدند: فهرست حتماً از نو خوانده شود
if (kind === "cat") {
state.sortBy = "featured";
byId("sortSelect").value = "featured";
if (window.location.hash === categoryHref(value)) setCategory(value, true);
else window.location.hash = categoryHref(value); // رویداد hashchange دسته را اعمال می‌کند
} else {
state.sortBy = value;
byId("sortSelect").value = value;
if (window.history.replaceState) window.history.replaceState(null, "", "#catalog");
setCategory("all", false);
scrollToCatalog();
}
renderGiftBudget();
return;
}
const allLink = e.target.closest('[data-category-link="all"]');
if (allLink) {
setCategory("all", false);
return;
}
if (e.target.closest("[data-crumb-home]")) {
e.preventDefault();
if (window.history.replaceState) window.history.replaceState(null, "", window.location.pathname + window.location.search);
setCategory("all", false);
window.scrollTo({ top: 0, behavior: "smooth" });
return;
}
const suggested = e.target.closest("[data-suggest-category]");
if (suggested) {
e.preventDefault();
resetFilters();
const slug = suggested.dataset.suggestCategory;
state.list.loaded = false;
if (window.location.hash === categoryHref(slug)) setCategory(slug, true);
else window.location.hash = categoryHref(slug);
return;
}
const emptyBtn = e.target.closest("[data-empty-action]");
if (emptyBtn) {
const action = emptyBtn.dataset.emptyAction;
if (action === "reload") {
if (!state.loaded) loadHome();
loadListing(true);
} else if (action === "browse") {
closeCart();
scrollToCatalog();
} else {
resetFilters();
if (action === "all") {
if (window.history.replaceState) window.history.replaceState(null, "", "#catalog");
state.list.loaded = false;
setCategory("all", false);
} else {
applyListingChange();
}
}
return;
}
const qtyBtn = e.target.closest("[data-qty-delta]");
if (qtyBtn) {
const id = Number(qtyBtn.dataset.id);
const entry = state.cart.find((c) => c.id === id);
if (entry) {
entry.qty = Math.min(99, entry.qty + Number(qtyBtn.dataset.qtyDelta));
if (entry.qty <= 0) {
state.cart = state.cart.filter((c) => c.id !== id);
}
state.quote = null;
renderCart();
refreshQuote();
}
return;
}
const removeBtn = e.target.closest("[data-remove-id]");
if (removeBtn) {
const id = Number(removeBtn.dataset.removeId);
state.cart = state.cart.filter((c) => c.id !== id);
state.quote = null;
renderCart();
refreshQuote();
}
});
const advisorInput = byId("advisorBudgetInput");
advisorInput.addEventListener("input", renderBudgetAdvisor);
activateWhenNear("budget-advisor", () => {
advisorActive = true;
requestAdvisor();
});
activateWhenNear("ghollak", () => {
ghollakActive = true;
requestGhollakSuggestion();
});
document.querySelectorAll(".preset-btn[data-budget]").forEach((btn) => {
btn.addEventListener("click", () => {
advisorInput.value = btn.dataset.budget;
renderBudgetAdvisor();
});
});
byId("monthlyBudgetRange").addEventListener("input", renderGhollak);
byId("closeProductModal").addEventListener("click", closeProductModal);
byId("productModal").addEventListener("click", (e) => {
if (e.target.id === "productModal") closeProductModal();
});
byId("openCartBtn").addEventListener("click", openCart);
byId("closeCartBtn").addEventListener("click", closeCart);
byId("cartBackdrop").addEventListener("click", closeCart);
document.addEventListener("keydown", (e) => {
if (e.key === "Escape") {
closeProductModal();
closeCart();
}
});
const bottomCart = byId("bottomCartBtn");
if (bottomCart) bottomCart.addEventListener("click", openCart);
if ("IntersectionObserver" in window) {
document.documentElement.classList.add("js-reveal");
const observer = new IntersectionObserver(
(entries) => {
entries.forEach((entry) => {
if (entry.isIntersecting) {
entry.target.classList.add("is-in");
observer.unobserve(entry.target);
}
});
},
{ rootMargin: "0px 0px -8% 0px" }
);
document.querySelectorAll(".reveal").forEach((node) => observer.observe(node));
}
byId("copyOrderBtn").addEventListener("click", async () => {
const text = buildOrderText();
if (!text) return;
try {
await navigator.clipboard.writeText(text);
showToast("متن سفارش کپی شد. آن را در یکی از راه‌های تماس گالری بفرستید.", 4500);
} catch {
window.alert(text);
}
});
});
