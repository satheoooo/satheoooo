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
 if(days.length<365||days.length>366||new Set(days.map(d=>d.date)).size!==days.length)throw Error(`Expected a complete calendar; received ${days.length} days`);
 const dates=days.map(d=>Date.parse(d.date+"T00:00:00Z"));
 if(!dates.every((d,i)=>i===0||d-dates[i-1]===86400000))throw Error("Noncontiguous public calendar");
 const headline=clean(html).match(/\b([\d,]+)\s+contributions?\s+in the last year\b/i);
 if(headline&&Number(headline[1].replace(/,/g,""))!==days.reduce((s,d)=>s+d.count,0))throw Error("Public total does not match individual days");
 return days;
}

function renderPulse(days,theme){
 const dark=theme==="dark";const pal=dark?{bg:"#081D35",border:"#345B88",fg:"#E2F1FF",muted:"#9CBAD7",empty:"#142D49",c:["#142D49","#21518A","#3479C5","#63B2FF","#C0E2FF"],pulse:"#EAF9FF",pill:"#112D4A",grid:"#4D84B9",outline:"#4D79A6",accent:"#70BDFF"}:{bg:"#F1F7FE",border:"#A8C8E9",fg:"#12395F",muted:"#496C91",empty:"#DDEAF7",c:["#DDEAF7","#B0D5FA","#72B3EE","#347BC6","#17549A"],pulse:"#FFFFFF",pill:"#E0EEFC",grid:"#9DBFE1",outline:"#A5C4E4",accent:"#286BAA"};
 const DAY=86400000, date=d=>new Date(d+"T00:00:00Z");
 const first=date(days[0].date),origin=first.getTime()-first.getUTCDay()*DAY,last=date(days.at(-1).date);
 const weeks=Math.floor((last.getTime()-origin)/(7*DAY))+1;
 const cell=9.8,gap=12.2,x0=48,y0=90,gridWidth=(weeks-1)*gap+cell;
 const colors=Array.from({length:5},()=>[]), active=[];
 const labels=[];let lastMonth=-1;
 for(const d of days){
  const dt=date(d.date),offset=Math.round((dt.getTime()-origin)/DAY),col=Math.floor(offset/7),row=dt.getUTCDay(),x=x0+col*gap,y=y0+row*gap;
  const l=d.count===0?0:d.count<=2?1:d.count<=5?2:d.count<=10?3:4;
  const rect=`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="1" stroke="${pal.outline}" stroke-width=".35"/>`;
  colors[l].push(rect);if(l)active.push(rect);
  if(dt.getUTCMonth()!==lastMonth){ const mon=dt.toLocaleString("en",{month:"short",timeZone:"UTC"}); if((offset>=10||dt.getUTCDate()<=20)&&(!labels.length||x-labels.at(-1).x>29))labels.push({x,mon});lastMonth=dt.getUTCMonth(); }
 }
 const total=days.reduce((n,d)=>n+d.count,0),activeDays=days.filter(d=>d.count>0).length;
 const format=d=>date(d).toLocaleString("en",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
 const range=`${format(days[0].date)} – ${format(days.at(-1).date)}`;
 return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 222" role="img" aria-labelledby="pulse-title pulse-desc">
<title id="pulse-title">Contribution Blueprint · ${total} public contributions</title>
<desc id="pulse-desc">${activeDays} active days, ${range}. Blueprint grid with contribution intensity in blue. A subtle scanning wave moves over active days.</desc>
<style>
text{font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.label{fill:${pal.muted};font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:10px;letter-spacing:.3px}
.blueprint-heading{font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:14px;letter-spacing:1px;font-weight:700}
.mover{animation:sweep 8s cubic-bezier(.2,.65,.4,1) infinite}
@keyframes sweep{0%{transform:translateX(-140px)}75%,100%{transform:translateX(780px)}}
@media(prefers-reduced-motion:reduce){.mover{animation:none;display:none}}
</style>
<defs>
 <pattern id="minor-grid" width="12.2" height="12.2" patternUnits="userSpaceOnUse"><path d="M12.2 .5H.5V12.2" fill="none" stroke="${pal.grid}" stroke-width=".5" opacity=".14"/></pattern>
 <pattern id="major-grid" width="61" height="61" patternUnits="userSpaceOnUse"><path d="M61 .5H.5V61" fill="none" stroke="${pal.grid}" stroke-width=".8" opacity=".17"/></pattern>
 <clipPath id="card-clip"><rect x=".5" y=".5" width="759" height="221" rx="12"/></clipPath>
 <linearGradient id="wave"><stop stop-color="${pal.pulse}" stop-opacity="0"/><stop offset=".5" stop-color="${pal.pulse}" stop-opacity=".78"/><stop offset="1" stop-color="${pal.pulse}" stop-opacity="0"/></linearGradient>
 <clipPath id="active">${active.join("")}</clipPath>
</defs>
<rect x=".5" y=".5" width="759" height="221" rx="12" fill="${pal.bg}" stroke="${pal.border}"/>
<g clip-path="url(#card-clip)"><rect width="760" height="222" fill="url(#minor-grid)"/><rect width="760" height="222" fill="url(#major-grid)"/></g>
<g fill="none" stroke="${pal.accent}" stroke-width="1.2" opacity=".75"><path d="M12 29V12H29M731 12H748V29M12 193V210H29M731 210H748V193"/></g>
<g transform="translate(26 23)">
<g stroke="${pal.accent}" fill="none" stroke-width="1.2"><rect x=".5" y="3.5" width="12" height="12"/><path d="M6.5 0V19M-3 9.5H16"/></g>
<text x="22" y="14" class="blueprint-heading" fill="${pal.fg}">CONTRIBUTION BLUEPRINT</text>
<text x="0" y="38" class="label">PUBLIC GITHUB ACTIVITY  /  ${range}</text>
</g>
<g transform="translate(566 18)">
<rect width="168" height="41" rx="3" fill="${pal.pill}" stroke="${pal.border}"/>
<text x="12" y="17" font-size="14" font-weight="700" fill="${pal.fg}">${total.toLocaleString("en-US")} contributions</text>
<text x="12" y="31" class="label">${activeDays} active days</text>
</g>
${labels.map(a=>`<text x="${a.x.toFixed(1)}" y="80" class="label">${a.mon}</text>`).join("\n")}
<g class="label"><text x="26" y="110">M</text><text x="26" y="134">W</text><text x="26" y="159">F</text></g>
<rect x="42" y="85" width="${(gridWidth+12).toFixed(1)}" height="92" rx="2" fill="none" stroke="${pal.outline}" stroke-width=".8" stroke-dasharray="3 3"/>
${colors.map((rects,i)=>`<g fill="${pal.c[i]}">${rects.join("")}</g>`).join("\n")}
<g clip-path="url(#active)"><rect class="mover" x="-140" y="${y0-4}" width="140" height="96" fill="url(#wave)"/></g>
<path d="M26 185H734" stroke="${pal.border}" stroke-dasharray="3 3" stroke-opacity=".9"/>
<text x="26" y="205" class="label">${days.length} DAYS  /  PUBLIC DATA ONLY</text>
<g transform="translate(582 194)"><text class="label" x="-27" y="10">Less</text>${pal.c.map((c,i)=>`<rect x="${i*15}" y="0" width="11" height="11" rx="1" fill="${c}" stroke="${pal.outline}" stroke-width=".4"/>`).join("")}<text class="label" x="82" y="10">More</text></g>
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
