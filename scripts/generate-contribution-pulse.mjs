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
    ? { bg: "#0B1120", card: "#121C2C", border: "#263347", fg: "#F1F5FF", muted: "#9BAFCB", accent: "#60A5FA", end: "#2563EB", faint: "#24364D", badge: "#142B4A" }
    : { bg: "#F3F6FB", card: "#FFFFFF", border: "#D5DFEC", fg: "#152338", muted: "#4C607A", accent: "#2563EB", end: "#76A9FF", faint: "#E1E9F4", badge: "#E4EEFF" };
  const dt = s => new Date(s + "T00:00:00Z");
  const format = (s, options) => dt(s).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  const short = s => format(s, { month: "short", day: "numeric" });
  const full = s => format(s, { month: "short", day: "numeric", year: "numeric" });
  const sum = ds => ds.reduce((a, d) => a + d.count, 0);
  const total = sum(days), active = days.filter(d => d.count > 0).length;
  const recent = days.slice(-90), recentTotal = sum(recent);
  const first = days[0].date, last = days.at(-1).date;
  // Keep all 90 days: the first bin may be shorter than seven days.
  const weekly = [];
  let end = recent.length;
  while (end > 0) {
    const start = Math.max(0, end - 7);
    const group = recent.slice(start, end);
    weekly.unshift({ count: sum(group), label: short(group[0].date) + " – " + short(group.at(-1).date) });
    end = start;
  }
  // Twelve calendar months, including the current (possibly incomplete) month.
  const monthly = [];
  const lastDate = dt(last);
  for (let i = 11; i >= 0; i--) {
    const m = new Date(Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth() - i, 1));
    const key = m.toISOString().slice(0, 7);
    monthly.push({ count: sum(days.filter(d => d.date.startsWith(key))),
      label: m.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }),
      month: m.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) });
  }
  const num = n => n.toLocaleString("en-US");
  const card = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${p.card}" stroke="${p.border}"/>`;
  const text = (x, y, value, cls = "label", extra = "") => `<text x="${x}" y="${y}" class="${cls}" ${extra}>${value}</text>`;
  const metric = (x, label, value, sub) => card(x, 52, 236, 87)
    + text(x + 16, 74, label) + text(x + 16, 104, num(value), "value") + text(x + 16, 125, sub, "small");
  const chart = (bins, x, y, w, h, id, showYAxis, monthLabels = false) => {
    const max = Math.max(...bins.map(b => b.count), 1);
    const step = Math.max(1, Math.ceil(max / 2));
    const scale = step * 2;
    const bottom = y + h, spacing = w / bins.length;
    const bw = Math.min(19, spacing * 0.64);
    let output = "";
    for (let i = 0; i <= 2; i++) {
      const yy = bottom - (h * i / 2);
      output += `<path d="M${x} ${yy} H${x + w}" stroke="${p.faint}" stroke-width="1"/>`;
      if (showYAxis) output += text(x - 8, yy + 3, num(step * i), "tiny", 'text-anchor="end"');
    }
    bins.forEach((b, i) => {
      const px = x + i * spacing + (spacing - bw) / 2;
      const height = b.count / scale * h;
      if (b.count > 0) {
        output += `<rect x="${px.toFixed(2)}" y="${(bottom-height).toFixed(2)}" width="${bw.toFixed(2)}" height="${height.toFixed(2)}" rx="${Math.min(4,height/2)}" fill="url(#${id})" class="activity-bar" style="animation-delay:-${(i*.25).toFixed(2)}s"><title>${b.label}: ${num(b.count)} contributions</title></rect>`;
      } else {
        output += `<rect x="${px.toFixed(2)}" y="${bottom-1}" width="${bw.toFixed(2)}" height="1" fill="${p.faint}"><title>${b.label}: 0 contributions</title></rect>`;
      }
      if (monthLabels && [0,3,6,9,11].includes(i)) {
        output += text((px + bw/2).toFixed(2), bottom + 17, b.month, "tiny", 'text-anchor="middle"');
      }
    });
    return output;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 339" role="img" aria-labelledby="bento-title bento-desc">
<title id="bento-title">Activity Bento · ${num(total)} public contributions</title>
<desc id="bento-desc">${num(total)} public contributions and ${num(active)} active days from ${full(first)} to ${full(last)}; ${num(recentTotal)} contributions over the most recent 90 days. Two bar charts show weekly totals over those 90 days and totals across the latest 12 calendar months. The current month can be partial.</desc>
<style>
 text { font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; fill:${p.fg}; }
 .heading { font-size:19px;font-weight:700;letter-spacing:-.45px }
 .value { font-size:25px;font-weight:680;letter-spacing:-.6px }
 .panel-title { font-size:14px;font-weight:650 }
 .label { font-size:12px;fill:${p.muted};font-weight:550 }
 .small { font-size:11px;fill:${p.muted} }
 .tiny { font-size:10px;fill:${p.muted} }
 .badge { font-size:10px;fill:${p.accent};font-weight:600 }
 .activity-bar { animation: breath 5s ease-in-out infinite }
 @keyframes breath { 0%,100% { opacity:1 } 50% { opacity:.76 } }
 @media (prefers-reduced-motion: reduce) { .activity-bar { animation:none;opacity:1 } }
</style>
<defs>
  <linearGradient id="weekly-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${p.accent}"/><stop offset="1" stop-color="${p.end}"/></linearGradient>
  <linearGradient id="monthly-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${p.accent}"/><stop offset="1" stop-color="${p.end}"/></linearGradient>
</defs>
<rect width="759" height="338" x=".5" y=".5" rx="18" fill="${p.bg}" stroke="${p.border}"/>
<g transform="translate(16 15)">
  <rect width="24" height="24" rx="7" fill="${p.badge}"/>
  <path d="M6 15l4-5 3 3 5-7" fill="none" stroke="${p.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</g>
${text(49, 32, "Contribution activity", "heading")}
<rect x="620" y="16" width="124" height="23" rx="11.5" fill="${p.badge}"/>
<circle cx="633" cy="27.5" r="3" fill="${p.accent}"/>
${text(643, 31, "PUBLIC DATA", "badge")}
${metric(16, "Total contributions", total, "Public calendar range")}
${metric(262, "Active days", active, "Public calendar range")}
${metric(508, "Recent contributions", recentTotal, "Last 90 days")}
${card(16, 149, 438, 158)}
${text(32, 172, "Activity over 90 days", "panel-title")}
${text(32, 187, "Weekly totals", "small")}
${chart(weekly, 54, 201, 380, 73, "weekly-fill", true)}
${text(54, 291, short(recent[0].date), "tiny")}
${text(434, 291, short(last), "tiny", 'text-anchor="end"')}
${card(464, 149, 280, 158)}
${text(480, 172, "Monthly trend", "panel-title")}
${text(480, 187, "12 months · includes current month", "small")}
${chart(monthly, 510, 201, 216, 73, "monthly-fill", true, true)}
${text(16, 325, full(first) + " – " + full(last), "small")}
${text(744, 325, "GitHub public contribution calendar", "small", 'text-anchor="end"')}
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

