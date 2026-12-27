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
 const dark=theme==="dark";const pal=dark?{bg:"#111820",border:"#2B3642",fg:"#E6EDF3",muted:"#94A3B8",empty:"#222D38",c:["#222D38","#155F59","#168F7C","#39C8AF","#8AF5D5"],pulse:"#D0FFF1",pill:"#1C2C30"}:{bg:"#FAFBFC",border:"#D8E1E8",fg:"#162432",muted:"#617386",empty:"#E9EFF4",c:["#E9EFF4","#B0DDCD","#68C3B1","#269887","#126E65"],pulse:"#F2FFF9",pill:"#E7F4F0"};
 const DAY=86400000, date=d=>new Date(d+"T00:00:00Z");
 const first=date(days[0].date),origin=first.getTime()-first.getUTCDay()*DAY,last=date(days.at(-1).date);
 const weeks=Math.floor((last.getTime()-origin)/(7*DAY))+1;
 const cell=9.8,gap=12.2,x0=48,y0=90,gridWidth=(weeks-1)*gap+cell;
 const colors=Array.from({length:5},()=>[]), active=[];
 const labels=[];let lastMonth=-1;
 for(const d of days){
  const dt=date(d.date),offset=Math.round((dt.getTime()-origin)/DAY),col=Math.floor(offset/7),row=dt.getUTCDay(),x=x0+col*gap,y=y0+row*gap;
  const l=d.count===0?0:d.count<=2?1:d.count<=5?2:d.count<=10?3:4;
  const rect=`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="2.2"/>`;
  colors[l].push(rect);if(l)active.push(rect);
  if(dt.getUTCMonth()!==lastMonth){ const mon=dt.toLocaleString("en",{month:"short",timeZone:"UTC"}); if((offset>=10||dt.getUTCDate()<=20)&&(!labels.length||x-labels.at(-1).x>29))labels.push({x,mon});lastMonth=dt.getUTCMonth(); }
 }
 const total=days.reduce((n,d)=>n+d.count,0),activeDays=days.filter(d=>d.count>0).length;
 const format=d=>date(d).toLocaleString("en",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
 const range=`${format(days[0].date)} – ${format(days.at(-1).date)}`;
 return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 222" role="img" aria-labelledby="pulse-title pulse-desc">
<title id="pulse-title">Contribution Pulse · ${total} public contributions</title>
<desc id="pulse-desc">${activeDays} active days, ${range}. Darker or brighter tiles indicate more contributions. A subtle light wave sweeps over active days.</desc>
<style>
text{font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.label{fill:${pal.muted};font-size:10px;letter-spacing:.3px}
.mover{animation:sweep 8s cubic-bezier(.2,.65,.4,1) infinite}
@keyframes sweep{0%{transform:translateX(-140px)}75%,100%{transform:translateX(780px)}}
@media(prefers-reduced-motion:reduce){.mover{animation:none;display:none}}
</style>
<defs>
 <linearGradient id="wave"><stop stop-color="${pal.pulse}" stop-opacity="0"/><stop offset=".5" stop-color="${pal.pulse}" stop-opacity=".78"/><stop offset="1" stop-color="${pal.pulse}" stop-opacity="0"/></linearGradient>
 <clipPath id="active">${active.join("")}</clipPath>
</defs>
<rect x="0.5" y="0.5" width="759" height="221" rx="15" fill="${pal.bg}" stroke="${pal.border}"/>
<g transform="translate(26 23)">
<circle cx="6" cy="10" r="5" fill="${pal.c[3]}"/>
<text x="20" y="14" font-size="14" font-weight="700" letter-spacing="1.1" fill="${pal.fg}">CONTRIBUTION PULSE</text>
<text x="0" y="38" font-size="12" fill="${pal.muted}">Public GitHub activity · ${range}</text>
</g>
<g transform="translate(566 18)">
<rect width="168" height="41" rx="8" fill="${pal.pill}"/>
<text x="12" y="17" font-size="14" font-weight="700" fill="${pal.fg}">${total.toLocaleString("en-US")} contributions</text>
<text x="12" y="31" class="label">${activeDays} active days</text>
</g>
${labels.map(a=>`<text x="${a.x.toFixed(1)}" y="80" class="label">${a.mon}</text>`).join("\n")}
<g class="label"><text x="26" y="110">M</text><text x="26" y="134">W</text><text x="26" y="159">F</text></g>
${colors.map((rects,i)=>`<g fill="${pal.c[i]}">${rects.join("")}</g>`).join("\n")}
<g clip-path="url(#active)"><rect class="mover" x="-140" y="${y0-4}" width="140" height="96" fill="url(#wave)"/></g>
<path d="M26 185H734" stroke="${pal.border}" stroke-opacity=".65"/>
<text x="26" y="205" class="label">${days.length}-day calendar · public data only</text>
<g transform="translate(582 194)"><text class="label" x="-27" y="10">Less</text>${pal.c.map((c,i)=>`<rect x="${i*15}" y="0" width="11" height="11" rx="2" fill="${c}"/>`).join("")}<text class="label" x="82" y="10">More</text></g>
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
