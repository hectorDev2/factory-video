// Motor de movimiento para videos de collage de papel, sin suscripciones (HTML + captura de fotogramas + ffmpeg).
// Idea tomada de bang-motion (MIT): el texto vive DENTRO de la escena, la cámara trabaja y las escenas se unen con una transición con cuerpo.
//   node collage-motion.mjs motion.json [salida.mp4]
// motion.json: { "escenas": [{ "img": "full-01.jpg", "dur": 8, "camara": [[seg, zoom, x, y], …],
//     "titulo": "¿ESTANDO VIVOS?", "tituloAt": 0.3, "tituloY": 0.1, "etiqueta": "NI ANESTESIA", "etiquetaAt": 1.8,
//     "golpes": [4.4] }], "paleta": ["#f4e8cd", …] }
// Todo es una función del tiempo (sin reloj): cada fotograma sale igual siempre. Se dibuja a 12 imágenes/s (aire de papel recortado) y se sube a 30.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { codecVideo } from "./encoder.mjs";

const spec = process.argv[2], salida = path.resolve(process.argv[3] ?? "motion.mp4");
if (!spec) { console.error("Uso: node collage-motion.mjs motion.json [salida.mp4]"); process.exit(1); }
const base = path.dirname(path.resolve(spec)), M = JSON.parse(fs.readFileSync(spec, "utf8"));
const FPS = 12, OUT_FPS = 30, TRANS = 0.5;
const durs = M.escenas.map((e) => e.dur ?? 8), total = durs.reduce((a, b) => a + b, 0);
const paleta = M.paleta ?? ["#f4e8cd", "#e0a526", "#b9462d", "#1d3a52", "#2c7a7b"];

const html = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:#000;overflow:hidden}#st{position:relative;width:1080px;height:1920px;overflow:hidden;background:#222}
.sc{position:absolute;inset:0;overflow:hidden}.sc img{position:absolute;left:0;top:0;width:1080px;height:1935px;transform-origin:0 0;will-change:transform}
.sc img.b{box-shadow:-16px 0 0 #efe3c4,-28px 0 34px rgba(0,0,0,.45)}
.tit{position:absolute;left:0;width:1080px;text-align:center;white-space:nowrap}.tit .l{display:inline-block;margin:0 10px 12px}
.ch{display:inline-block;font-family:"Arial Black","Impact",sans-serif;font-weight:900;padding:2px 9px 0;margin:0 3px;box-shadow:3px 5px 0 rgba(0,0,0,.28),0 0 0 3px rgba(255,255,255,.85) inset;border-radius:3px;line-height:1.05}
.eti{position:absolute;font-family:"Arial Black",sans-serif;font-weight:900;color:#2a2018;background:#efe3c4;padding:10px 26px;font-size:46px;box-shadow:4px 6px 0 rgba(0,0,0,.3);letter-spacing:1px}
.eti:before{content:"";position:absolute;left:-22px;top:-14px;width:70px;height:30px;background:rgba(214,184,110,.85);transform:rotate(-24deg)}
#gr{position:absolute;inset:-120px;background:url(NOISE) 0 0/256px 256px;mix-blend-mode:multiply;opacity:.16;pointer-events:none}
#vg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,rgba(0,0,0,0) 55%,rgba(0,0,0,.32) 100%);pointer-events:none}
#wp{position:absolute;inset:0;pointer-events:none}
.tit,.eti{z-index:5}.sc img.fig{top:auto;left:auto;width:auto;height:720px;object-fit:contain;object-position:bottom;position:absolute;z-index:3;max-width:620px;max-height:760px;filter:drop-shadow(14px 22px 14px rgba(0,0,0,.45));will-change:transform}.cap{z-index:2;position:absolute;inset:0;pointer-events:none;overflow:hidden}.cap>*{position:absolute;will-change:transform,opacity}
.scr{box-shadow:3px 6px 8px rgba(0,0,0,.35)}.mk{overflow:visible}
</style><div id="st"><div id="scs"></div><div id="gr"></div><div id="vg"></div><svg id="wp" viewBox="0 0 1080 1920"><defs><filter id="sh" x="-20%" y="-5%" width="140%" height="110%"><feDropShadow dx="-10" dy="0" stdDeviation="9" flood-opacity=".45"/></filter></defs><polygon id="wpp" fill="#efe3c4" filter="url(#sh)" points=""/></svg></div>
<script>
const M=${JSON.stringify(M)},FPS=${FPS},TRANS=${TRANS},PAL=${JSON.stringify(paleta)};
const durs=M.escenas.map(e=>e.dur??8),starts=durs.map((d,i)=>durs.slice(0,i).reduce((a,b)=>a+b,0));
const rnd=(s)=>{const x=Math.sin(s*12.9898+78.233)*43758.5453;return x-Math.floor(x)};
const ss=(u)=>{u=Math.min(1,Math.max(0,u));return u*u*(3-2*u)};
const back=(u)=>{u=Math.min(1,Math.max(0,u));const c=2.2;return 1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2)};
function path_(p,t){if(t<=p[0][0])return p[0].slice(1);for(let i=0;i<p.length-1;i++){const[a,...va]=p[i],[b,...vb]=p[i+1];if(t<b){const u=ss((t-a)/(b-a));return va.map((v,k)=>v+(vb[k]-v)*u)}}return p.at(-1).slice(1)}
const scs=document.getElementById("scs");
M.escenas.forEach((e,i)=>{
 const d=document.createElement("div");d.className="sc";d.id="s"+i;d.style.display="none";
 const im=document.createElement("img");im.src=e.img;d.appendChild(im);
 if(e.img2){const b=document.createElement("img");b.src=e.img2;b.className="b";d.appendChild(b)}
 if(e.figura){const f=document.createElement("img");f.src=e.figura;f.className="fig";f.style[i%2?"left":"right"]="30px";f.style.bottom="430px";d.appendChild(f)}
 if(e.titulo){const t=document.createElement("div");t.className="tit";t.style.top=Math.round((e.tituloY??.07)*1920)+"px";
  const words=e.titulo.split(" ");const total=e.titulo.replace(/ /g,"").length;const fs=Math.max(70,Math.min(150,Math.floor(920/(Math.max(...words.map(w=>w.length))*0.78))));
  let k=0;words.forEach((w,wi)=>{const l=document.createElement("span");l.className="l";[...w].forEach(c=>{const s=document.createElement("span");s.className="ch";s.textContent=c;
   const bg=PAL[Math.floor(rnd(i*97+k)*PAL.length)];const dark=["#1d3a52","#b9462d","#2c7a7b"].includes(bg);s.style.background=bg;s.style.color=dark?"#f4e8cd":"#1d1b17";s.style.fontSize=fs+"px";s.dataset.k=k;s.dataset.r=(rnd(i*31+k)-.5)*9;s.dataset.y=(rnd(i*7+k)-.5)*12;l.appendChild(s);k++});t.appendChild(l);t.appendChild(document.createElement("br"))});
  d.appendChild(t)}
 if(e.etiqueta){const x=document.createElement("div");x.className="eti";x.textContent=e.etiqueta;x.style.left=(e.etiquetaX??120)+"px";x.style.top=Math.round((e.etiquetaY??.3)*1920)+"px";d.appendChild(x)}
 if(e.capas!==false){const cap=document.createElement("div");cap.className="cap";d.appendChild(cap);
  const n=e.recortes??5;for(let j=0;j<n;j++){const r=(a)=>rnd(i*131+j*17+a);const sc=document.createElement("div");sc.className="scr";
   const w=90+r(1)*170,h=60+r(2)*120,bg=PAL[Math.floor(r(3)*PAL.length)];sc.style.width=w+"px";sc.style.height=h+"px";sc.style.background=bg;
   const pts=[];for(let q=0;q<7;q++){const a=q/7*Math.PI*2;pts.push((50+Math.cos(a)*(46+r(10+q)*8)).toFixed(0)+"% "+(50+Math.sin(a)*(46+r(20+q)*8)).toFixed(0)+"%")}
   sc.style.clipPath="polygon("+pts.join(",")+")";if(r(4)>.55)sc.style.backgroundImage="radial-gradient(rgba(0,0,0,.28) 22%,transparent 24%)",sc.style.backgroundSize="14px 14px";
   const side=j%2?1:-1;sc.dataset.x=side<0?(-30+r(5)*120):(900+r(5)*120);sc.dataset.y=160+r(6)*1500;sc.dataset.p=.5+r(7)*1.4;sc.dataset.vx=(r(8)-.5)*34;sc.dataset.vy=(r(9)-.5)*34;sc.dataset.r=r(11)*360;sc.dataset.rv=(r(12)-.5)*26;sc.dataset.at=.5+j*.7+r(13)*.5;cap.appendChild(sc)}
 }
 scs.appendChild(d)});
// ajusta el tamaño de cada titular para que ninguna palabra pase de 940 px de ancho
document.fonts.ready.then(()=>{M.escenas.forEach((e,i)=>{const el=document.getElementById("s"+i);el.style.display="block";
 const ls=[...el.querySelectorAll(".l")];if(ls.length){const mx=Math.max(...ls.map(l=>l.offsetWidth));if(mx>940){const f=940/mx;el.querySelectorAll(".ch").forEach(c=>{c.style.fontSize=(parseFloat(c.style.fontSize)*f).toFixed(1)+"px"})}}

 if(e.capas!==false){const tt=el.querySelector(".tit");if(tt){const ls=[...tt.querySelectorAll(".l")];const wmax=Math.max(...ls.map(l=>l.offsetWidth)),top=tt.offsetTop+tt.offsetHeight+6,x0=(1080-wmax)/2;
  const NS="http://www.w3.org/2000/svg",sv=document.createElementNS(NS,"svg");sv.setAttribute("class","mk");sv.style.cssText="position:absolute;left:0;top:"+top+"px;width:1080px;height:60px";sv.setAttribute("viewBox","0 0 1080 60");
  let dd="M"+x0+" 30";const seg=10;for(let q=1;q<=seg;q++)dd+=" L"+(x0+wmax*q/seg).toFixed(0)+" "+(30+(rnd(i*5+q)-.5)*16).toFixed(0);
  const pa=document.createElementNS(NS,"path");pa.setAttribute("d",dd);pa.setAttribute("pathLength","1");pa.setAttribute("fill","none");pa.setAttribute("stroke",PAL[1]);pa.setAttribute("stroke-width","14");pa.setAttribute("stroke-linecap","round");pa.setAttribute("stroke-dasharray","1");pa.setAttribute("stroke-dashoffset","1");pa.setAttribute("opacity",".92");sv.appendChild(pa);sv.id="mk"+i;el.querySelector(".cap").appendChild(sv)}}
 el.style.display="none"});window.listo=true});
const polys=[];function torn(seed,phase){ // borde irregular que barre de izquierda a derecha
 const pts=[];const x0=-200+phase*(1080+500);for(let y=0;y<=1920;y+=60){pts.push([x0+(rnd(seed+y)-.5)*80,y])}
 return "0,0 "+pts.map(p=>p[0].toFixed(0)+","+p[1]).join(" ")+" 0,1920"}
window.draw=function(tr){
 const t=Math.floor(tr*FPS)/FPS;const k=Math.floor(tr*FPS);
 let cur=starts.findIndex((s,i)=>t>=s&&t<s+durs[i]);if(cur<0)cur=durs.length-1;
 M.escenas.forEach((e,i)=>{const el=document.getElementById("s"+i);const show=(i===cur)||(i===cur-1&&t<starts[cur]+TRANS/2);el.style.display=show?"block":"none";
  if(!show)return;const lt=Math.min(t-starts[i],durs[i]);
  const [z,x,y]=path_(e.camara??[[0,1,.5,.5],[durs[i],1.1,.5,.5]],lt);
  let sh=[0,0];for(const g of e.golpes??[]){const a=lt-g;if(a>=0&&a<.45){const f=1-a/.45;sh=[Math.sin(k*9.1)*26*f,Math.cos(k*7.3)*22*f]}}
  const zz=z*(1+.0025*Math.sin(k*7.31)),W=1080*zz,H=1935*zz;
  const cx=Math.min(Math.max(x*W-540,0),W-1080)-sh[0]+2*Math.sin(k*12.9898),cy=Math.min(Math.max(y*H-960,0),H-1920)-sh[1]+2*Math.sin(k*78.233);
  el.firstChild.style.transform="translate("+(-cx).toFixed(1)+"px,"+(-cy).toFixed(1)+"px) scale("+zz.toFixed(4)+")";
  const b=el.querySelector("img.b");if(b){const c=e.cambio??durs[i]/2,a=lt-c;b.style.display=a<0?"none":"block";
   if(a>=0){const u=ss(a/.4),z2=1.03+.14*ss(a/(durs[i]-c));b.style.transform="translate("+((1-u)*1150-540*(z2-1)).toFixed(1)+"px,"+(-1000*(z2-1)).toFixed(1)+"px) rotate("+((1-u)*5).toFixed(2)+"deg) scale("+z2.toFixed(4)+")"}}
  const f=el.querySelector(".fig");if(f){const u=(lt-1.2)/.45,fin=e.img2?(e.cambio??durs[i]/2):durs[i],s=ss((lt-fin+.25)/.3),lado=i%2?-1:1;
   f.style.opacity=u<=0||s>=1?0:1;f.style.transform="translate("+(lado*s*800-(cx-(W-1080)/2)*.6).toFixed(1)+"px,"+((1-back(u))*700+Math.sin(k*.45)*9).toFixed(1)+"px) rotate("+(lado*(3+Math.sin(k*.3)*1.5)).toFixed(2)+"deg)"}
  el.querySelectorAll(".ch").forEach(c=>{const n=+c.dataset.k,at=(e.tituloAt??.3)+n*.05,u=(lt-at)/.32;
   if(u<=0){c.style.opacity=0;return}const s=.2+.8*back(u);c.style.opacity=1;
   c.style.transform="translateY("+(c.dataset.y*1+(1-Math.min(1,u))*40)+"px) rotate("+(+c.dataset.r+Math.sin(k*.9+n*1.7)*1.1)+"deg) scale("+s.toFixed(3)+")"});
  el.querySelectorAll(".scr").forEach(c=>{const at=+c.dataset.at,u=(lt-at)/.4;if(u<=0){c.style.opacity=0;return}const pp=+c.dataset.p,sc2=.3+.7*back(u),fade=Math.min(1,(durs[i]-lt)/.5);
   c.style.opacity=Math.min(1,u)*fade;c.style.transform="translate("+(+c.dataset.x+c.dataset.vx*lt-cx*pp*.5).toFixed(1)+"px,"+(+c.dataset.y+c.dataset.vy*lt-cy*pp*.5).toFixed(1)+"px) rotate("+(+c.dataset.r+c.dataset.rv*lt).toFixed(1)+"deg) scale("+sc2.toFixed(3)+")"});
  const mk=document.getElementById("mk"+i);if(mk){const at=(e.tituloAt??.3)+((e.titulo||"").replace(/ /g,"").length)*.05+.35,u=ss((lt-at)/.45);mk.firstChild.setAttribute("stroke-dashoffset",(1-u).toFixed(3))}
  const eti=el.querySelector(".eti");if(eti){const u=(lt-(e.etiquetaAt??1.8))/.35;eti.style.opacity=u<=0?0:1;eti.style.transform="translateX("+((1-ss(u))*-500)+"px) rotate(-3deg)"}
 });
 // transición: papel rasgado que barre justo en el corte
 const w=document.getElementById("wpp");let ph=-1;for(let i=1;i<starts.length;i++){const u=(t-(starts[i]-TRANS/2))/TRANS;if(u>=0&&u<=1)ph=u}
 w.setAttribute("points",ph<0?"":torn(Math.floor(t*FPS)*3,ph));
 document.getElementById("gr").style.transform="translate("+(-60+rnd(k)*60)+"px,"+(-60+rnd(k+9)*60)+"px)";
};
</script>`;

const noise = path.join(os.tmpdir(), "collage-noise.png");
const { execFileSync } = await import("node:child_process");
execFileSync("python3", ["-c", `
import random
from PIL import Image
random.seed(3); im=Image.new("L",(256,256)); im.putdata([random.randint(120,255) for _ in range(65536)]); im.save("${noise}")`]);
const tmpHtml = path.join(base, "_motion.html");
fs.writeFileSync(tmpHtml, html.replace("NOISE", "file://" + noise));

const b = await chromium.connectOverCDP("http://127.0.0.1:9333");
const ctx = b.contexts()[0], PAGINAS = Math.max(1, Number(process.env.MOTION_PAGINAS ?? 3));   // cada fotograma depende solo del tiempo: varias pestañas dibujan a la vez
const ps = [];
for (let j = 0; j < PAGINAS; j++) {
  const q = await ctx.newPage(); await q.setViewportSize({ width: 1080, height: 1920 });
  await q.goto("file://" + tmpHtml); await q.waitForLoadState("load"); await q.waitForFunction(() => window.listo, null, { timeout: 15000 }); await q.waitForTimeout(500);
  ps.push(q);
}
const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-vf", `fps=${OUT_FPS}`, ...codecVideo("intermedio"), salida], { stdio: ["pipe", "inherit", "inherit"] });
const n = Math.round(total * FPS);
for (let i = 0; i < n; i += PAGINAS) {
  const lote = await Promise.all(ps.slice(0, Math.min(PAGINAS, n - i)).map(async (q, j) => {
    await q.evaluate((t) => window.draw(t), (i + j + 0.01) / FPS);
    return q.screenshot({ type: "jpeg", quality: 92, clip: { x: 0, y: 0, width: 1080, height: 1920 } });
  }));
  for (const img of lote) if (!ff.stdin.write(img)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 60 < PAGINAS) console.log(`${Math.round((i / n) * 100)} %`);
}
ff.stdin.end(); await new Promise((r) => ff.on("close", r));
for (const q of ps) await q.close(); await b.close(); fs.rmSync(tmpHtml, { force: true });
console.log("✓", salida);
