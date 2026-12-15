(function () {
"use strict";
var POLL_MS = 15000;
document.addEventListener("click", function (event) {
var button = event.target.closest ? event.target.closest("[data-copy-target]") : null;
if (!button) return;
var source = document.getElementById(button.getAttribute("data-copy-target"));
if (!source || !navigator.clipboard) return;
navigator.clipboard.writeText(source.textContent.trim()).then(function () {
var old = button.textContent;
button.textContent = "کپی شد";
setTimeout(function () { button.textContent = old; }, 2000);
}, function () {});
});
var box = document.getElementById("chatBox");
if (!box || !box.getAttribute("data-poll") || !window.fetch) return;
var prefix = box.classList.contains("adm-chat") ? "adm-chat" : "chat";
var mineLabel = box.getAttribute("data-mine") || "شما";
var theirsLabel = box.getAttribute("data-theirs") || "گالری سالاری";
var last = parseInt(box.getAttribute("data-last"), 10) || 0;
var etag = "";
var busy = false;
var failures = 0;
box.scrollTop = box.scrollHeight;
function add(message) {
var wrap = document.createElement("div");
wrap.className = prefix + "__msg " + prefix + "__msg--" + (message.mine ? "mine" : "theirs");
var who = document.createElement("p");
who.className = prefix + "__who";
who.textContent = (message.mine ? mineLabel : theirsLabel) + " ";
var when = document.createElement("span");
when.textContent = message.at || "";
who.appendChild(when);
var body = document.createElement("p");
body.className = prefix + "__body";
body.textContent = message.body || "";
wrap.appendChild(who);
wrap.appendChild(body);
box.appendChild(wrap);
}
function poll() {
if (busy || document.hidden || failures >= 5) return;
busy = true;
var headers = { "Accept": "application/json" };
if (etag) headers["If-None-Match"] = etag;
var url = box.getAttribute("data-poll") + "?after=" + encodeURIComponent(last);
fetch(url, { headers: headers, credentials: "same-origin", cache: "no-store" }).then(function (response) {
if (response.status === 304) { failures = 0; return null; }
if (!response.ok) { failures += 1; return null; }
failures = 0;
etag = response.headers.get("ETag") || "";
return response.json();
}).then(function (data) {
if (!data) return;
var list = data.messages || [];
for (var i = 0; i < list.length; i += 1) {
if (list[i].id > last) { add(list[i]); last = list[i].id; }
}
if (list.length) box.scrollTop = box.scrollHeight;
var status = document.getElementById("chatStatus");
if (status && data.status_label) status.textContent = data.status_label;
}).catch(function () { failures += 1; }).then(function () { busy = false; });
}
setInterval(poll, POLL_MS);
document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
})();
