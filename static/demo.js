(function(){
"use strict";
var D=window.SALARI_DEMO_DATA||{products:[],home:{},rate:null,details:{}};
var NOTICE="نسخه نمایشی — در سایت اصلی فعال می‌شود";
function toast(msg){ if(window.SalariUI&&window.SalariUI.toast){window.SalariUI.toast(msg,4200);} else { alert(msg);} }
window.SalariDemoNotice=function(){toast(NOTICE);};
function jsonRes(obj,status){status=status||200;
if(typeof Response!=="undefined"){try{return Promise.resolve(new Response(JSON.stringify(obj),{status:status,headers:{"Content-Type":"application/json"}}));}catch(e){}}
return Promise.resolve({ok:status>=200&&status<300,status:status,
headers:{get:function(){return "application/json";}},
json:function(){return Promise.resolve(obj);},
text:function(){return Promise.resolve(JSON.stringify(obj));}});}
function clone(o){return JSON.parse(JSON.stringify(o));}
var origFetch=window.fetch?window.fetch.bind(window):null;
window.fetch=function(input,opts){
var url=typeof input==="string"?input:(input&&input.url)||"";
var path=url.replace(/^https?:\/\/[^/]+/,"");
if(path.indexOf("/api/")!==0 && path.indexOf("api/")!==0){
return origFetch?origFetch(input,opts):Promise.reject(new Error("offline demo"));
}
var u=new URL(path,"http://demo.local"); var q=u.searchParams;
if(u.pathname==="/api/home") return jsonRes(clone(D.home));
if(u.pathname==="/api/gold-rate") return jsonRes(clone(D.rate));
if(u.pathname==="/api/catalog"||u.pathname==="/api/products"){
var items=clone(D.products);
if(q.get("ids")){var ids=q.get("ids").split(",").map(Number);items=items.filter(function(p){return ids.indexOf(p.id)>=0;});}
if(q.get("category")) items=items.filter(function(p){return p.category&&p.category.slug===q.get("category");});
if(q.get("q")){var s=q.get("q").trim();items=items.filter(function(p){return (p.name+" "+(p.category?p.category.name:"")).indexOf(s)>=0;});}
if(q.get("price_min")) items=items.filter(function(p){return p.price>=+q.get("price_min");});
if(q.get("price_max")) items=items.filter(function(p){return p.price<=+q.get("price_max");});
if(q.get("weight_min")) items=items.filter(function(p){return p.weight_mg>=+q.get("weight_min");});
if(q.get("weight_max")) items=items.filter(function(p){return p.weight_mg<=+q.get("weight_max");});
if(q.get("in_stock")==="1") items=items.filter(function(p){return p.in_stock;});
var sort=q.get("sort");
if(sort==="price-asc"||sort==="cheapest") items.sort(function(a,b){return a.price-b.price;});
if(sort==="price-desc"||sort==="expensive") items.sort(function(a,b){return b.price-a.price;});
if(sort==="weight-asc"||sort==="lightest") items.sort(function(a,b){return a.weight_mg-b.weight_mg;});
if(sort==="weight-desc"||sort==="heaviest") items.sort(function(a,b){return b.weight_mg-a.weight_mg;});
if(sort==="newest") items.sort(function(a,b){return b.id-a.id;});
var per=Math.max(1,+q.get("per_page")||24), page=Math.max(1,+q.get("page")||1);
var total=items.length, slice=items.slice((page-1)*per,page*per);
return jsonRes({products:slice,total:total,page:page,per_page:per,pages:Math.max(1,Math.ceil(total/per)),has_more:page*per<total,rate:clone(D.rate),suggestions:null});
}
var m=u.pathname.match(/^\/api\/products\/(\d+)$/);
if(m){var d=D.details[m[1]]; return d?jsonRes(clone(d)):jsonRes({error:NOTICE},404);}
if(u.pathname==="/api/advisor"){
var budget=+q.get("budget")||0;
var ok=D.products.filter(function(p){return p.price<=budget;}).sort(function(a,b){return b.price-a.price;});
var cheapest=D.products.slice().sort(function(a,b){return a.price-b.price;})[0]||null;
return jsonRes({budget:budget,priced:true,count:ok.length,rate:clone(D.rate),
items:ok.slice(0,5).map(function(p){return{id:p.id,name:p.name,price:p.price,weight_grams:p.weight_grams};}),
cheapest:cheapest?{id:cheapest.id,name:cheapest.name,price:cheapest.price,weight_grams:cheapest.weight_grams}:null});
}
if(u.pathname==="/api/cart/quote"){
var body={}; try{body=JSON.parse((opts&&opts.body)||"{}");}catch(e){}
var lines=[],total=0,weight=0,complete=true;
(body.items||[]).forEach(function(it){
var p=D.products.filter(function(x){return x.id===it.id;})[0];
if(!p){complete=false;lines.push({id:it.id,qty:it.qty,ok:false,problem:"not_found",name:"",line_total:null,unit_price:null,weight_grams:"0",image:null});return;}
var qty=Math.max(1,Math.min(99,it.qty||1));
var ok=p.in_stock&&qty<=1; if(!ok)complete=false;
lines.push({id:p.id,qty:qty,ok:ok,problem:ok?null:(p.in_stock?"insufficient_stock":"out_of_stock"),
name:p.name,category:p.category?p.category.name:"",unit_price:p.price,line_total:p.price*qty,
weight_grams:p.weight_grams,image:p.image?{thumb:p.image.thumb}:null});
if(ok){total+=p.price*qty;weight+=parseFloat(p.weight_grams)*qty;}
});
return jsonRes({complete:complete,lines:lines,total:complete?total:null,total_weight_grams:weight.toFixed(3),
post_fee:0,lock_minutes:30,price_status:"ok",quoted_at:Math.floor(Date.now()/1000),rate:clone(D.rate)});
}
toast(NOTICE);
return jsonRes({error:NOTICE},501);
};
document.addEventListener("submit",function(e){
var f=e.target;
if(f&&f.id==="searchForm") return; // handled by app.js search on home; elsewhere rewritten
e.preventDefault(); toast(NOTICE);
},true);
document.addEventListener("click",function(e){
var a=e.target.closest?e.target.closest("a"):null;
if(a){var h=a.getAttribute("href")||"";
if(h.indexOf("/admin")===0||h==="#demo-notice"){e.preventDefault();toast(NOTICE);return;}}
var b=e.target.closest?e.target.closest("button"):null;
if(b&&(b.type==="submit")){var f=b.closest("form"); if(f&&f.id!=="searchForm"){e.preventDefault();toast(NOTICE);}}
},true);
})();
