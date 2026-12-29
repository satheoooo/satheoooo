// Fetch only the contribution information visible on the public GitHub profile.
// No access token, private repository data, or third-party service is used.
import { mkdir, readFile, writeFile } from "node:fs/promises";

function parseCalendar(html){
 const attrs=s=>Object.fromEntries([...s.matchAll(/([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1].toLowerCase(),m[2]??m[3]]));
 const clean=s=>s.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
 const tips=new Map([...html.matchAll(/<tool-tip\b([^>]*)>([\s\S]*?)<\/tool-tip>/gi)].map(m=>[attrs(m[1]).for,clean(m[2])]));
 const days=[];
 const datePattern=/^\d{4}-\d{2}-\d{2}$/;
 for(const match of html.matchAll(/<td\b([^>]*\bdata-date\s*=\s*["'][^"']+["'][^>]*)>/gi)){
  const a=attrs(match[1]);if(!datePattern.test(a["data-date"]||""))continue;
  const label=tips.get(a.id)||a["aria-label"]||"";
  const n=label.match(/\b(No|[\d,]+)\s+contributions?\b/i);
  const raw=a["data-count"];
  let count=n?(n[1].toLowerCase()==="no"?0:Number(n[1].replace(/,/g,""))):(/^\d+$/.test(raw||"")?Number(raw):null);
  if(count===null||!Number.isSafeInteger(count)||count<0)throw Error(`Unrecognized public contribution count for ${a["data-date"]}`);
  days.push({date:a["data-date"],count});
 }
 days.sort((a,b)=>a.date.localeCompare(b.date));
 // The first displayed week can include up to six leading calendar days.
 if(days.length<365||days.length>372||new Set(days.map(d=>d.date)).size!==days.length)throw Error(`Expected a complete calendar; received ${days.length} days`);
 const dates=days.map(d=>Date.parse(d.date+"T00:00:00Z"));
 if(!dates.every((d,i)=>i===0||d-dates[i-1]===86400000))throw Error("Noncontiguous public calendar");
 const headline=clean(html).match(/\b([\d,]+)\s+contributions?\s+in the last year\b/i);
 if(headline&&Number(headline[1].replace(/,/g,""))!==days.reduce((s,d)=>s+d.count,0))throw Error("Public total does not match individual days");
 return days;
}

function renderPulse(days, theme) {
  const dark = theme === "dark";
  const p = dark
    ? { bg:"#0B1120", border:"#29394F", fg:"#F1F5FF", muted:"#9BAFCB", grid:"#1C2B40", ground:"#19263A", groundSide:"#101B2C", groundEdge:"#25364D",
        top:["#376FB3","#4792E2","#70B8FF","#A4D6FF"], front:["#20518D","#2469BE","#287EDB","#388FF1"], side:["#173D6B","#194C91","#195FAF","#216AC2"], glow:"#BCE5FF", accent:"#60A5FA", badge:"#142B4A" }
    : { bg:"#F6F9FE", border:"#D1DEED", fg:"#152338", muted:"#4C607A", grid:"#E5EDF7", ground:"#DFE8F4", groundSide:"#C5D4E6", groundEdge:"#D2DFEF",
        top:["#77B5FA","#5AA4F8","#398DF1","#2B79DB"], front:["#4B8CDB","#2876D1","#175CB1","#1451A0"], side:["#3E70A9","#205CA8","#154B91","#103B76"], glow:"#D5E9FF", accent:"#2563EB", badge:"#E3EDFF" };
  const millis = 86400000, date = d => new Date(d + "T00:00:00Z");
  const first = date(days[0].date), origin = first.getTime() - first.getUTCDay() * millis;
  const total = days.reduce((s,d) => s + d.count, 0);
  const activeDays = days.filter(d => d.count > 0).length;
  const maximum = Math.max(0, ...days.map(d=>d.count));
  const format = s => date(s).toLocaleDateString("en-US", { month:"short",day:"numeric",year:"numeric",timeZone:"UTC" });
  const range = format(days[0].date) + " – " + format(days.at(-1).date);
  const fmt = n => n.toLocaleString("en-US");
  // Shallow axonometric projection preserves the familiar weekly calendar order.
  // Each day has exactly one plot; zero has no raised building, and building
  // height is linear in the real daily count (scaled to fit the largest day).
  const originX=67, originY=123, ux=12.4, uy=.72, vx=-5.4, vy=7.4;
  const a=.80, b=.82;
  const project = (col,row) => [originX+col*ux+row*vx,originY+col*uy+row*vy];
  const add = (q, dx, dy) => [q[0]+dx,q[1]+dy];
  const point = q => q.map(v=>v.toFixed(2)).join(",");
  const polygon = (points,fill,extra="") => `<polygon points="${points.map(point).join(" ")}" fill="${fill}" ${extra}/>`;
  const plots = days.map(d=>{
    const offset=Math.round((date(d.date).getTime()-origin)/millis);
    const col=Math.floor(offset/7),row=offset%7;
    return {...d,col,row,xy:project(col,row)};
  }).sort((a,b)=>a.xy[1]-b.xy[1] || a.col-b.col);
  const scale= maximum > 0 ? 66/maximum : 0;
  const building = d => {
    const bl=d.xy, br=add(bl,ux*a,uy*a), fl=add(bl,vx*b,vy*b), fr=add(br,vx*b,vy*b);
    const height = d.count*scale;
    const lift=q=>add(q,0,-height), t=[bl,br,fr,fl].map(lift);
    const label = format(d.date) + ": " + fmt(d.count) + (d.count===1?" contribution":" contributions");
    if (!d.count) {
      const depth=1.6;
      return `<g><title>${label}</title>${polygon([fl,fr,add(fr,0,depth),add(fl,0,depth)],p.groundSide)}${polygon([bl,br,fr,fl],p.ground,'stroke="'+p.groundEdge+'" stroke-width=".35"')}</g>`;
    }
    const level=Math.min(3,Math.floor((d.count-1)*4/Math.max(1,maximum)));
    const phase=((d.col*.21+d.row*.31)%6).toFixed(2);
    return `<g><title>${label}</title>`+
      polygon([t[1],t[2],fr,br],p.side[level])+
      polygon([t[3],t[2],fr,fl],p.front[level])+
      polygon(t,p.top[level],'class="city-roof" style="animation-delay:-'+phase+'s" stroke="'+p.glow+'" stroke-opacity=".33" stroke-width=".45"')+
      `</g>`;
  };
  const labels=[];
  let prevMonth="";
  // Label each month by the first plotted week; omit an almost identical
  // leading partial month when it would collide with the next month.
  for (const d of days) {
    const key=d.date.slice(0,7);
    if (key===prevMonth) continue;
    prevMonth=key;
    const offset=Math.round((date(d.date).getTime()-origin)/millis), col=Math.floor(offset/7);
    if (labels.length && col-labels.at(-1).col<3) labels.pop();
    labels.push({col,label:date(d.date).toLocaleDateString("en-US",{month:"short",timeZone:"UTC"})});
  }
  const monthText=labels.map(m=>{
    const [x]=project(m.col,6);
    return `<text x="${x.toFixed(1)}" y="225" class="small">${m.label}</text>`;
  }).join("");
  const weekdays=[[1,"M"],[3,"W"],[5,"F"]].map(([r,label])=>{
    const [x,y]=project(0,r);
    return `<text x="${(x-7).toFixed(1)}" y="${(y+5).toFixed(1)}" class="tiny" text-anchor="end">${label}</text>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 270" role="img" aria-labelledby="city-title city-desc">
<title id="city-title">3D Contribution City · ${fmt(total)} visible GitHub contributions</title>
<desc id="city-desc">${fmt(total)} contributions visible on the public GitHub profile, across ${activeDays} active days, ${range}. Each plot represents one calendar day; height is proportional to its daily contribution count. The tallest day has ${maximum} contributions. Blue roofs pulse gently.</desc>
<style>
 text{font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;fill:${p.fg}}
 .heading{font-size:19px;font-weight:700;letter-spacing:-.35px}
 .label{font-size:12px;fill:${p.muted}}
 .small{font-size:11px;fill:${p.muted}}
 .tiny{font-size:9px;fill:${p.muted};font-weight:600}
 .value{font-size:15px;font-weight:700}
 .city-roof{animation:roof-pulse 6s ease-in-out infinite}
 @keyframes roof-pulse{0%,100%{opacity:1}50%{opacity:.68}}
 @media(prefers-reduced-motion:reduce){.city-roof{animation:none;opacity:1}}
</style>
<rect x=".5" y=".5" width="759" height="269" rx="16" fill="${p.bg}" stroke="${p.border}"/>
<g transform="translate(19 18)">
 <path d="M0 12l9-5 9 5-9 5z M9 7V0l9 5v7M0 12v7l9 5 9-5v-7" stroke="${p.accent}" stroke-width="1.4" stroke-linejoin="round" fill="none"/>
</g>
<text x="48" y="32" class="heading">Contribution City</text>
<text x="20" y="53" class="label">One plot per day · building height = visible contribution count</text>
<rect x="552" y="16" width="188" height="43" rx="10" fill="${p.badge}"/>
<text x="565" y="34" class="value">${fmt(total)} contributions</text>
<text x="565" y="49" class="small">${activeDays} active days · peak ${maximum}/day</text>
${weekdays}
${plots.map(building).join("\n")}
${monthText}
<path d="M20 235H740" stroke="${p.border}"/>
<text x="20" y="253" class="small">${range}</text>
<g transform="translate(564 241)">
 <text x="0" y="12" class="tiny">Less</text>
 ${[p.ground,...p.top].map((c,i)=>`<rect x="${25+i*16}" y="2" width="12" height="12" rx="2" fill="${c}"/>`).join("")}
 <text x="109" y="12" class="tiny">More</text>
</g>
</svg>
`;
}

const username = "satheoooo";
let html;
if(process.argv[2] === "--fixture" && process.argv[3]){
  html = await readFile(process.argv[3], "utf8");
} else {
  const url = "https://github.com/users/" + username + "/contributions";
  const response = await fetch(url, {
    headers: { "User-Agent": "ContributionPulse/1.0 (public profile visualization)", "Accept": "text/html" },
    redirect: "error",
    signal: AbortSignal.timeout(30000)
  });
  if(!response.ok) throw Error("Public contribution fetch failed: HTTP " + response.status);
  html = await response.text();
}
const days = parseCalendar(html);
const assets = {
  dark: renderPulse(days, "dark"),
  light: renderPulse(days, "light")
};
await mkdir("assets", {recursive: true});
for (const [theme, svg] of Object.entries(assets)) {
  await writeFile("assets/contribution-pulse-" + theme + ".svg", svg, "utf8");
}
console.log("Verified and rendered " + days.length + " public contribution days.");

