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
 const dark=theme==="dark";
 const pal=dark?{bg:"#080F1C",border:"#23446C",fg:"#E9F5FF",muted:"#8CA8C6",c:["#142238","#1D4377","#2679D8","#43B6FF","#B6E8FF"],panel:"#0B1B2F",accent:"#5AC8FF",edge:"#285580"}:{bg:"#F4F8FF",border:"#A5C7E8",fg:"#173858",muted:"#476A90",c:["#E0EAF5","#AFD5FC","#69AEF5","#2679D8","#15569D"],panel:"#E6F0FD",accent:"#176EBE",edge:"#A5C7E8"};
 const DAY=86400000,date=d=>new Date(d+"T00:00:00Z");
 const first=date(days[0].date),origin=first.getTime()-first.getUTCDay()*DAY,last=date(days.at(-1).date);
 const weeks=Math.floor((last.getTime()-origin)/(7*DAY))+1;
 const cell=9.8,gap=12.2,x0=48,y0=90,gridWidth=(weeks-1)*gap+cell;
 const colors=Array.from({length:5},()=>[]);
 const labels=[];let lastMonth=-1;
 for(const d of days){
  const dt=date(d.date),offset=Math.round((dt.getTime()-origin)/DAY),col=Math.floor(offset/7),row=dt.getUTCDay(),x=x0+col*gap,y=y0+row*gap;
  const l=d.count===0?0:d.count<=2?1:d.count<=5?2:d.count<=10?3:4;
  const phase=((col*0.17+row*0.23)%6).toFixed(2);
  const animation=l?' class="pixel" style="animation-delay:-'+phase+'s"':'';
  colors[l].push('<rect x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+cell+'" height="'+cell+'"'+animation+'/>');
  if(dt.getUTCMonth()!==lastMonth){const mon=dt.toLocaleString("en",{month:"short",timeZone:"UTC"});if((offset>=10||dt.getUTCDate()<=20)&&(!labels.length||x-labels.at(-1).x>29))labels.push({x,mon});lastMonth=dt.getUTCMonth();}
 }
 const total=days.reduce((n,d)=>n+d.count,0),activeDays=days.filter(d=>d.count>0).length;
 const format=d=>date(d).toLocaleString("en",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
 const range=format(days[0].date)+" – "+format(days.at(-1).date);
 return '<?xml version="1.0" encoding="UTF-8"?>\n'+
 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 222" role="img" aria-labelledby="pulse-title pulse-desc">\n'+
 '<title id="pulse-title">Contribution Pixel Matrix · '+total+' public contributions</title>\n'+
 '<desc id="pulse-desc">'+activeDays+' active days, '+range+'. Animated blue pixels show the intensity of public contributions. Only active days pulse, at staggered intervals.</desc>\n'+
 '<style>\ntext{font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace}\n'+
 '.label{fill:'+pal.muted+';font-size:10px;letter-spacing:.2px}\n'+
 '.pixel{animation:pixel-pulse 6s steps(3,end) infinite}\n'+
 '@keyframes pixel-pulse{0%,22%,100%{opacity:.87}42%,58%{opacity:1}76%{opacity:.70}90%{opacity:.87}}\n'+
 '@media(prefers-reduced-motion:reduce){.pixel{animation:none;opacity:1}}\n</style>\n'+
 '<path d="M8 .5H752L759.5 8V214L752 221.5H8L.5 214V8Z" fill="'+pal.bg+'" stroke="'+pal.border+'"/>\n'+
 '<path d="M9 7H751M9 215H751" fill="none" stroke="'+pal.edge+'" stroke-opacity=".5"/>\n'+
 '<g transform="translate(26 23)">\n'+
 '<g fill="'+pal.accent+'"><rect x="0" y="1" width="4" height="4"/><rect x="6" y="1" width="4" height="4"/><rect x="12" y="1" width="4" height="4"/><rect x="0" y="7" width="4" height="4" opacity=".45"/><rect x="6" y="7" width="4" height="4"/><rect x="12" y="7" width="4" height="4" opacity=".45"/><rect x="0" y="13" width="4" height="4"/><rect x="6" y="13" width="4" height="4" opacity=".45"/><rect x="12" y="13" width="4" height="4"/></g>\n'+
 '<text x="25" y="14" font-size="14" font-weight="700" fill="'+pal.fg+'" letter-spacing="1.25">CONTRIBUTION MATRIX</text>\n'+
 '<text x="0" y="38" class="label">PUBLIC GITHUB ACTIVITY / '+range+'</text></g>\n'+
 '<g transform="translate(566 18)"><path d="M0 0H161L168 7V41H7L0 34Z" fill="'+pal.panel+'" stroke="'+pal.border+'"/><text x="12" y="17" font-size="13" font-weight="700" fill="'+pal.fg+'">'+total.toLocaleString("en-US")+' contributions</text><text x="12" y="31" class="label">'+activeDays+' active days</text></g>\n'+
 labels.map(a=>'<text x="'+a.x.toFixed(1)+'" y="80" class="label">'+a.mon+'</text>').join("\n")+'\n'+
 '<g class="label"><text x="26" y="110">M</text><text x="26" y="134">W</text><text x="26" y="159">F</text></g>\n'+
 '<rect x="42" y="85" width="'+(gridWidth+12).toFixed(1)+'" height="92" fill="'+pal.panel+'" stroke="'+pal.border+'" stroke-opacity=".7"/>\n'+
 colors.map((rects,i)=>'<g fill="'+pal.c[i]+'">'+rects.join("")+'</g>').join("\n")+'\n'+
 '<path d="M26 185H734" stroke="'+pal.border+'"/>\n'+
 '<text x="26" y="205" class="label">'+days.length+' DAYS  /  PUBLIC DATA ONLY</text>\n'+
 '<g transform="translate(582 194)"><text class="label" x="-30" y="10">Less</text>'+pal.c.map((c,i)=>'<rect x="'+(i*15)+'" y="0" width="11" height="11" fill="'+c+'"/>').join("")+'<text class="label" x="82" y="10">More</text></g>\n'+
 '</svg>\n';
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
