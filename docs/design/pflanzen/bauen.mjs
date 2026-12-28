/* Baut index.html: node docs/design/pflanzen/bauen.mjs. Nur Beispieldaten, kein App-Code. */
import { readFileSync, writeFileSync } from "node:fs";
const HERE = import.meta.url, b64 = (p) => readFileSync(new URL(p, HERE)).toString("base64");

// ---------- Zeichnungen: dunkle Blätter und ein blaues, wie bei Hans ----------
const INK = "#22242c", BLUE = "#002b8f", RIB = "#e7e4dc", POT = "#faf9f6", RIM = "#ddd9d0", GREY = "#62646d";
const leaf = (x, y, l, w, a, f = INK, extra = "") =>
  `<g transform="translate(${x} ${y}) rotate(${a})"><path fill="${f}" d="M0 0C${w} ${-l * .2} ${w} ${-l * .75} 0 ${-l}C${-w} ${-l * .75} ${-w} ${-l * .2} 0 0"/><path d="M0 ${-l * .08}V${-l * .85}" stroke="${RIB}" stroke-width="1.1" stroke-linecap="round"/><path d="${extra}" stroke="${RIB}" stroke-width="2.4" stroke-linecap="round"/></g>`;
const stem = (d, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
const pot = `<path fill="${POT}" d="M36 76h28l-3 24H39z"/><rect fill="${RIM}" x="33" y="71" width="34" height="8" rx="2.5"/>`;
const slit = "M5 -9L17 -11M5 -16L17 -20M-5 -9L-17 -11M-5 -16L-17 -20";
const DRAW = {
  monstera: () => stem("M50 73C48 58 38 52 30 47M50 73C51 55 50 45 50 36M50 73C53 58 62 52 70 46M50 73C46 65 38 64 28 66M50 73C55 66 64 65 73 67")
    + leaf(30, 49, 30, 17, -32, INK, slit) + leaf(70, 48, 30, 17, 34, INK, slit) + leaf(30, 67, 21, 11, -78, BLUE) + leaf(71, 68, 21, 11, 80) + leaf(50, 40, 34, 19, 2, INK, slit),
  einblatt: () => stem("M50 73C49 50 45 30 40 20M52 73C55 52 61 40 65 32", GREY) + [-62, -38, 40, 64].map((a, i) => leaf(50, 74, 42, 10, a, i === 1 ? BLUE : INK)).join("") + leaf(50, 74, 48, 11, -12) + leaf(51, 74, 46, 11, 16)
    + `<g fill="${POT}" stroke="${GREY}" stroke-width="1.2"><path d="M40 21C28 12 34 2 42 1C48 8 47 16 40 21"/><path d="M65 33C57 24 62 14 71 13C76 21 73 29 65 33"/></g>`,
  kaktus: () => `<g stroke-linecap="round" fill="none"><path d="M50 73V28" stroke="${INK}" stroke-width="19"/><path d="M50 58H71V42" stroke="${BLUE}" stroke-width="10" stroke-linejoin="round"/><path d="M50 51H31V37" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M45 28V68M50 25V68M55 28V68" stroke="${RIB}" stroke-width="1" stroke-dasharray="1.5 5"/></g>`,
  bogenhanf: () => [[42, -13, 46], [58, 14, 48], [46, -4, 62], [54, 6, 66]].map(([x, a, l], i) => `<g transform="translate(${x} 74) rotate(${a})"><path fill="${i === 1 ? BLUE : INK}" d="M-5 0C-7 ${-l * .6} -4 ${-l * .85} 0 ${-l}C4 ${-l * .85} 7 ${-l * .6} 5 0z"/><path d="M-3 ${-l * .2}l3 -3 3 3M-4 ${-l * .4}l4 -3 4 3M-3 ${-l * .6}l3 -3 3 3" stroke="${RIB}" fill="none"/></g>`).join(""),
  efeu: () => stem("M48 73C36 48 20 58 19 88M52 73C62 48 80 54 82 84M50 73C47 58 53 48 47 34")
    + [[30, 60, -40], [20, 74, -70], [19, 90, -110], [40, 60, 20], [70, 58, 40], [80, 70, 80], [82, 86, 110], [60, 62, -15], [49, 52, 45], [48, 42, -45], [47, 38, 10]].map(([x, y, a], i) => leaf(x, y, 17, 10, a, i === 4 ? BLUE : INK)).join(""),
  basilikum: () => stem("M50 73V32M50 62L34 50M50 62L66 50M50 50L38 38M50 50L63 38")
    + [[34, 51, -75], [34, 51, -20], [66, 51, 75], [66, 51, 20], [38, 39, -65], [38, 39, -5], [63, 39, 65], [63, 39, 5], [50, 35, -28], [50, 35, 28], [50, 62, -55], [50, 62, 55]].map(([x, y, a], i) => leaf(x, y, 19, 10, a, i === 8 ? BLUE : INK)).join(""),
  pilea: () => [[50, 18, 11], [30, 28, 11], [70, 27, 12], [20, 47, 10], [80, 47, 10], [41, 41, 10], [61, 44, 11], [28, 63, 9], [72, 64, 9]].map(([x, y, r], i) => stem(`M50 74Q${(x + 50) / 2 + 2} ${y + 14} ${x} ${y}`, GREY) + `<circle cx="${x}" cy="${y}" r="${r}" fill="${i === 6 ? BLUE : INK}"/><circle cx="${x}" cy="${y}" r="1.6" fill="${RIB}"/>`).join(""),
};
const pic = (k, cls) => `<span class="pic ${cls}"><svg viewBox="${/round|sq/.test(cls) ? "-12 -8 124 124" : "8 0 84 100"}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${DRAW[k]()}${pot}</svg></span>`;

// ---------- Beispieldaten ----------
const P = {
  fred: { name: "Fred", art: "monstera", kind: "Monstera", at: "Wohnzimmer, am Fenster", next: "heute" },
  olga: { name: "Olga", art: "einblatt", kind: "Einblatt", at: "Schlafzimmer, Kommode", next: "heute" },
  efi: { name: "Efi", art: "efeu", kind: "Efeu", at: "Küche, Regal", next: "heute" },
  basti: { name: "Basti", art: "basilikum", kind: "Basilikum", at: "Küche, Fensterbank", next: "Mittwoch" },
  berta: { name: "Berta", art: "bogenhanf", kind: "Bogenhanf", at: "Flur, Boden", next: "10. Januar" },
  kalle: { name: "Kalle", art: "kaktus", kind: "Kaktus", at: "Wohnzimmer, Fensterbank", next: "17. Januar" },
};
const DUE = ["fred", "olga", "efi"], LATER = ["basti", "berta", "kalle"];
const ARTEN = [["Ufopflanze", "Pilea peperomioides", "sehr sicher"], ["Zwergpfeffer", "Peperomia polybotrya", "möglich"], ["Kapuzinerkresse", "Tropaeolum majus", "eher nicht"]];
const NAMEN = ["Lotte", "Ufi", "Paul", "Pilli", "Greta"];
const FACTS = [["Gießen", "etwa alle 7 Tage"], ["Licht", "hell, ohne pralle Sonne"], ["Temperatur", "18 bis 27 Grad"], ["Tipp", "Erst gießen, wenn die Erde oben trocken ist."]];
const LOG = [["So", "27", "27. Dezember, 10:12", "Gegossen", "Alex", ""], ["Mi", "23", "23. Dezember, 18:40", "Behandelt", "Du", "Neemöl gegen Milben"], ["So", "20", "20. Dezember, 11:05", "Gegossen", "Du", "Neues Blatt"]];
const KI = "Vorschlag einer KI, bitte prüfen";
const GIFT = "Laut KI giftig für Katzen und Hunde.";
const PRIVACY = "Zum Bestimmen geht das Foto an Anthropic in den USA.";
const FAIL = "Hans erkennt die Pflanze auf dem Foto nicht. Nimm bei Tageslicht ein neues auf oder trag die Art selbst ein.";

// ---------- Bausteine ----------
const PATHS = {
  back: "M15 5l-7 7 7 7", close: "M6 6l12 12M18 6L6 18", down: "M6 9l6 6 6-6", right: "M9 5l7 7-7 7", check: "M5 12.5l4.5 4.5L19 7.5", plus: "M12 5v14M5 12h14",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4", drop: "M12 3.5C8.5 8 6 11 6 14.5a6 6 0 0 0 12 0C18 11 15.5 8 12 3.5z", cal: "M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7",
  leaf: "M5 19C4 10 9 5 19 5c0 10-5 15-14 14zM5 19l8-8", temp: "M10 13.5V5.5a2 2 0 0 1 4 0v8a4 4 0 1 1-4 0zM12 9v8", sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 5V2.5M12 21.5V19M5 12H2.5M21.5 12H19M7.05 7.05L5.3 5.3M18.7 18.7l-1.75-1.75M7.05 16.95L5.3 18.7M18.7 5.3l-1.75 1.75",
};
const ic = (n, c = "") => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`;
const ib = (n, l, c = "") => `<button class="icon ${c}" aria-label="${l}">${ic(n)}</button>`;
const label = (t) => `<div class="label">${t}</div>`;
const btn = (t, q = "", a = "") => `<button class="btn ${q}" ${a}>${t}</button>`;
const hans = (m, s) => `<span class="hans ${m}" style="width:${s}px" role="img" aria-label="Hans, eine Topfpflanze"></span>`;
const top_ = (extra = "") => `<div class="top"><div class="title">Zuhause</div>${extra}${ib("gear", "Haushalt")}</div>`;
const head = (t, x = "", close) => `<div class="head">${ib(close ? "close" : "back", close ? "Schließen" : "Zurück")}<div class="title">${t}</div>${x}</div>`;
const content = (h) => `<div class="content">${h}</div>`;
const ticks = (id) => `<button class="tick" data-water="${id}" aria-pressed="false" aria-label="${P[id].name} gegossen">${ic("drop")}</button>`;
const chips = (list, on = 0) => `<div class="chips" data-one>${list.map((t, i) => `<button class="chip" aria-pressed="${i === on}">${t}</button>`).join("")}</div>`;
const field = (l, v, ph = "") => `<label style="display:block">${label(l)}<input class="input" value="${v}" placeholder="${ph}"></label>`;
const allBtn = `<div data-all>${btn("Alle gegossen", "", "data-waterall")}</div>`;
const sw = (l) => `<button class="switch" role="switch" aria-checked="true" aria-label="${l}"></button>`;
const reminder = `<div>${label("Erinnerung")}<div class="card"><div class="row"><div class="t body">Auf diesem Handy</div>${sw("Erinnerung auf diesem Handy")}</div><button class="row"><span class="t body">Uhrzeit, für alle</span><span class="body muted">10 Uhr</span>${ic("right")}</button></div><p class="small muted" style="padding:8px 4px 0">Eine Mitteilung am Gießtag. Hat schon jemand gegossen, kommt keine.</p></div>`;
const water = (cls = "") => `<div class="${cls}" data-log><div class="two">${btn("Gegossen", "", 'data-done="Gegossen"')}${btn("Behandelt", "quiet", 'data-done="Behandelt"')}</div></div>`;
const arten = (rows = ARTEN) => `<div class="card" data-one>${rows.map(([d, b, s], i) => `<button class="row" aria-pressed="${i === 0}"><i class="radio"></i><span class="t"><span class="strong" style="display:block">${d}</span><span class="small muted">${b}, ${s}</span></span></button>`).join("")}<button class="row accent"><span class="t body">Andere Art eintragen</span>${ic("pencil")}</button></div>`;
const facts = (kiInside = true) => `<div class="card">${FACTS.map(([k, v]) => `<div class="row"><div class="t"><div class="small muted">${k}</div><div class="body">${v}</div></div></div>`).join("")}<div class="row"><div class="t"><div class="small bad">Giftigkeit ungeprüft</div><div class="body">${GIFT}</div></div></div></div>${kiInside ? `<p class="small muted" style="padding:8px 4px 0">${KI}.</p>` : ""}`;
const TABS = {
  a: `<nav class="tabs"><button>${ic("temp")}Klima</button><button class="on" aria-current="page">${ic("leaf")}Pflanzen</button></nav>`,
  b: `<nav class="tabs pill"><div class="seg"><button>Klima</button><button class="on" aria-current="page">Pflanzen</button></div></nav>`,
  c: `<nav class="tabs text"><button>Klima</button><button class="on" aria-current="page">Pflanzen</button></nav>`,
};
const phone = (cap, inner, cls = "") => `<figure><figcaption>${cap}</figcaption><div class="phone ${cls}"><div class="clock">09:41</div>${inner}</div><i class="fold"></i></figure>`;

// ---------- A Liste ----------
const aRow = (id, due) => { const p = P[id]; return `<div class="row" data-plant="${id}">${pic(p.art, "round")}<div class="t"><div class="strong name">${p.name}</div><div class="small muted">${p.at}</div></div>${due ? ticks(id) : `<span class="small muted">${p.next}</span>`}</div>`; };
const aFoot = `<div class="g12"><div class="card"><button class="row"><span class="t body">Gießtage</span><span class="body muted">So und Mi</span>${ic("right")}</button></div>${btn("Pflanze hinzufügen", "quiet")}</div>`;
const aHome = (size) => top_() + content(`<div class="g8 c">${hans("okay", size)}<div class="display">Drei haben Durst.</div></div>
  <div>${label("Heute dran")}<div class="card">${DUE.map((i) => aRow(i, 1)).join("")}</div><div style="margin-top:12px">${allBtn}</div></div>
  <div>${label("Später")}<div class="card">${LATER.map((i) => aRow(i)).join("")}</div></div>${aFoot}`) + TABS.a;
const photoStart = (title, big) => `<div class="mid">${big}<div class="g8 c"><div class="display">${title}</div><p class="body muted">Hans schaut nach, welche Pflanze es ist.</p></div>${btn("Foto aufnehmen")}${btn("Aus deinen Fotos wählen", "quiet")}<button class="link">Ohne Foto anlegen</button><p class="small muted c">${PRIVACY}</p></div>`;
const A = [
  phone("1 Übersicht", aHome(130)),
  phone("2 Anlegen, Foto", head("Neue Pflanze", "", 1) + content(photoStart("Mach ein Foto.", hans("good", 150)))),
  phone("2 Anlegen, alles auf einer Seite", head("Neue Pflanze", "", 1) + content(`${pic("pilea", "wide")}
    <div>${label("Welche ist es?")}${arten()}<p class="small muted" style="padding:8px 4px 0">${KI}.</p></div>
    <div class="g12">${field("Name", "Lotte")}<div data-names>${chips(NAMEN)}</div></div>
    <div>${label("Raum")}${chips(["Wohnzimmer", "Küche", "Schlafzimmer", "Flur", "Anderer"])}</div>
    <div>${label("Platz")}${chips(["Fensterbank", "Regal", "Boden", "Anderer"])}</div>
    ${btn("Pflanze anlegen")}`)),
  phone("3 Pflanze", head("Fred", ib("pencil", "Fred bearbeiten")) + content(`${pic("monstera", "wide")}
    <div class="g4" style="padding:0 4px"><div class="strong">Monstera</div><div class="small muted">Monstera deliciosa</div><div class="small muted">Wohnzimmer, am Fenster</div></div>
    <div class="g12"><p class="body" style="padding:0 4px">Heute dran. Alex hat vor 7 Tagen gegossen.</p>${water()}</div>
    <div>${label("Steckbrief")}${facts()}</div>
    <div>${label("Logbuch")}<div class="card">${LOG.map(([, , d, w, who, n]) => `<div class="row"><div class="t"><div class="body">${w}${n ? `, ${n}` : ""}</div><div class="small muted">${who}, ${d}</div></div>${w === "Behandelt" ? pic("monstera", "round") : ""}</div>`).join("")}</div></div>`)),
  phone("4 Gießtage", head("Gießtage") + content(`<p class="body muted" style="padding:0 4px">Hans legt alle Pflanzen auf diese zwei Tage. So gießt du möglichst selten.</p>
    <div>${label("Haupttag")}<div class="days" data-one>${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => `<button class="chip" aria-pressed="${d === "So"}">${d}</button>`).join("")}</div><p class="small muted" style="padding:8px 4px 0">Für alle Pflanzen</p></div>
    <div>${label("Zweiter Tag")}<div class="days" data-one>${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => `<button class="chip" aria-pressed="${d === "Mi"}">${d}</button>`).join("")}</div><p class="small muted" style="padding:8px 4px 0">Nur für durstige, gerade Olga und Basti</p></div>${reminder}`)),
  phone("Noch keine Pflanze", top_() + content(`<div class="mid">${hans("good", 170)}<div class="g8 c"><div class="display">Noch keine Pflanze</div><p class="body muted">Leg deine erste an. Ein Foto reicht.</p></div>${btn("Pflanze hinzufügen")}</div>`) + TABS.a),
  phone("Nichts zu gießen", top_() + content(`<div class="g8 c">${hans("glowing", 150)}<div class="display">Heute hat niemand Durst.</div></div>
    <div>${label("Mittwoch")}<div class="card">${["olga", "basti"].map((i) => aRow(i).replace(/<span class="small muted">[^<]*<\/span><\/div>$/, "</div>")).join("")}</div></div>
    <div>${label("Später")}<div class="card">${[["fred", "10. Januar"], ["efi", "10. Januar"], ["berta", "10. Januar"], ["kalle", "17. Januar"]].map(([i, n]) => aRow(i).replace(P[i].next + "</span>", n + "</span>")).join("")}</div></div>${aFoot}`) + TABS.a),
  phone("Bestimmung hat nicht geklappt", head("Neue Pflanze", "", 1) + content(`${pic("pilea", "wide")}
    <div class="g12"><div class="g4" style="padding:0 4px"><div class="strong bad">Das hat nicht geklappt.</div><p class="body">${FAIL}</p></div>${btn("Neues Foto", "quiet")}</div>
    ${field("Art", "", "zum Beispiel Efeu")}
    <div class="g12">${field("Name", "", "Wie soll sie heißen?")}${chips(NAMEN, -1)}</div>
    <div>${label("Raum")}${chips(["Wohnzimmer", "Küche", "Schlafzimmer", "Flur", "Anderer"])}</div>
    <div>${label("Platz")}${chips(["Fensterbank", "Regal", "Boden", "Anderer"])}</div>${btn("Pflanze anlegen")}`)),
  phone("Große Schrift", aHome(110), "big"),
];

// ---------- B Fensterbank ----------
const bPlant = (id, due, next) => { const p = P[id]; return `<div class="plant" data-plant="${id}"><button aria-label="${p.name} öffnen">${pic(p.art, "arch")}</button><div class="sill"></div><div class="cap"><div class="strong name">${p.name}</div><div class="small ${due ? "accent" : "muted"}" data-when>${next || p.next}</div></div>${due ? `<button class="drop" data-water="${id}" aria-pressed="false" aria-label="${p.name} gegossen">${ic("drop")}</button>` : ""}</div>`; };
const ROOMS = [["Wohnzimmer", ["fred", "kalle"]], ["Flur", ["berta"]], ["Küche", ["efi", "basti"]], ["Schlafzimmer", ["olga"]]];
const shelf = (due, next = {}) => `<div class="rooms">${ROOMS.map(([r, ids]) => `<section class="room" style="--n:${ids.length}">${label(r)}<div class="stand">${ids.map((i) => bPlant(i, due.includes(i), next[i])).join("")}</div></section>`).join("")}</div>`;
const calBtn = ib("cal", "Gießtage");
const bHome = top_(calBtn) + content(`<div class="g12"><div class="g4"><div class="display">Heute gießen</div><p class="body muted">Fred, Olga und Efi</p></div>${allBtn}</div>${shelf(DUE)}${btn("Pflanze hinzufügen", "quiet")}`) + TABS.b;
const hero = (a) => `<div class="hero">${pic(a, "arch")}<div class="sill"></div></div>`;
const step = (n, inner, foot) => head("Neue Pflanze", "", 1) + `<div class="steps" role="img" aria-label="Schritt ${n} von 3">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</div>` + content(inner) + (foot ? `<div class="stick">${foot}</div>` : "");
const emptyArch = `<div class="hero"><span class="arch" style="display:grid;place-items:center;padding:0;color:var(--muted)">${ic("plus")}</span><div class="sill"></div></div>`;
const bPlantPage = (tab, inner) => head("", ib("pencil", "Fred bearbeiten")) + content(`${hero("monstera")}<div class="g4 c"><div class="display">Fred</div><p class="body muted">Monstera, Wohnzimmer am Fenster</p></div>
  <div class="seg"><button class="${tab ? "" : "on"}">Steckbrief</button><button class="${tab ? "on" : ""}">Logbuch</button></div>${inner}`) + water("stick");
const B = [
  phone("1 Übersicht", bHome),
  phone("2 Anlegen, Schritt 1", step(1, photoStart("Wer zieht ein?", emptyArch))),
  phone("2 Anlegen, Schritt 2", step(2, `${hero("pilea")}<div class="g4 c"><div class="display">Welche ist es?</div><p class="small muted">${KI}.</p></div>${arten()}`, btn("Weiter"))),
  phone("2 Anlegen, Schritt 3", step(3, `<div class="display c">Wie heißt sie?</div><div class="g12">${field("Name", "Lotte")}<div data-names>${chips(NAMEN)}</div></div>
    <div class="display c" style="margin-top:12px">Wo steht sie?</div><div>${label("Raum")}${chips(["Wohnzimmer", "Küche", "Schlafzimmer", "Flur", "Anderer"])}</div><div>${label("Platz")}${chips(["Fensterbank", "Regal", "Boden", "Anderer"])}</div>`, btn("Pflanze anlegen"))),
  phone("3 Pflanze, Steckbrief", bPlantPage(0, `<div class="facts"><div class="fact"><span class="accent">${ic("drop")}</span><b>7 Tage</b><span class="small muted">Gießen</span></div><div class="fact"><span class="accent">${ic("sun")}</span><b>hell</b><span class="small muted">Licht</span></div><div class="fact"><span class="accent">${ic("temp")}</span><b>18–27°</b><span class="small muted">Wärme</span></div></div>
    <div class="card"><div class="row"><div class="t body">Keine pralle Sonne. Erst gießen, wenn die Erde oben trocken ist.</div></div><div class="row"><div class="t"><div class="small bad">Giftigkeit ungeprüft</div><div class="body">${GIFT}</div></div></div></div><p class="small muted c">${KI}.</p>`)),
  phone("3 Pflanze, Logbuch", bPlantPage(1, `<div class="card">${LOG.map(([, , d, w, who, n]) => `<div class="row"><span class="${w === "Gegossen" ? "accent" : ""}">${ic(w === "Gegossen" ? "drop" : "leaf")}</span><div class="t"><div class="body">${w} von ${who === "Du" ? "dir" : who}</div><div class="small muted">${d}</div>${n ? `<div class="small">${n}</div>` : ""}</div>${w === "Behandelt" ? pic("monstera", "sq") : ""}</div>`).join("")}</div>`)),
  phone("4 Gießtage", head("Gießtage") + content(`<div class="display">Wann gießt ihr?</div>
    <div class="seg" data-tabs><button class="on">Haupttag</button><button>Zweiter Tag</button></div>
    <div class="days" data-one>${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => `<button class="chip" aria-pressed="${d === "So"}"${d === "Mi" ? ' style="background:var(--soft);color:var(--accent)"' : ""}>${d}</button>`).join("")}</div>
    <div class="card"><div class="row"><div class="t"><div class="body">Sonntag</div><div class="small muted">alle Pflanzen</div></div></div><div class="row"><div class="t"><div class="body">Mittwoch</div><div class="small muted">zusätzlich Olga und Basti, die brauchen mehr</div></div></div></div>${reminder}`)),
  phone("Noch keine Pflanze", top_() + content(`<div class="mid">${emptyArch}<div class="g8 c"><div class="display">Hier ist noch Platz.</div><p class="body muted">Leg deine erste Pflanze an. Ein Foto reicht.</p></div>${btn("Pflanze hinzufügen")}</div>`) + TABS.b),
  phone("Nichts zu gießen", top_(calBtn) + content(`<div class="g4"><div class="display">Alle versorgt</div><p class="body muted">Am Mittwoch sind Olga und Basti dran.</p></div>${shelf([], { fred: "10. Januar", efi: "10. Januar", olga: "Mittwoch" })}${btn("Pflanze hinzufügen", "quiet")}`) + TABS.b),
  phone("Bestimmung hat nicht geklappt", step(2, `${hero("pilea")}<div class="g8 c"><div class="display">Das hat nicht geklappt.</div><p class="body muted">${FAIL}</p></div>${field("Art", "", "zum Beispiel Efeu")}`, `<div class="g8">${btn("Weiter")}${btn("Neues Foto", "quiet")}</div>`)),
  phone("Große Schrift", bHome, "big"),
];

// ---------- C Woche ----------
const strip = (now, days) => `<button class="week" aria-label="Gießtage ändern">${days.map(([w, d]) => `<span class="${d === now ? "now" : /So|Mi/.test(w) ? "day" : ""}">${w}<b>${d}</b></span>`).join("")}</button>`;
const W1 = [["So", 3], ["Mo", 4], ["Di", 5], ["Mi", 6], ["Do", 7], ["Fr", 8], ["Sa", 9]], W2 = [["Mo", 4], ["Di", 5], ["Mi", 6], ["Do", 7], ["Fr", 8], ["Sa", 9], ["So", 10]];
const date = (w, d, now) => `<div class="date ${now ? "now" : ""}">${w}<b>${d}</b></div>`;
const cRow = (id, due) => { const p = P[id]; return `<div class="row" data-plant="${id}">${pic(p.art, "round")}<div class="t"><div class="strong name">${p.name}</div><div class="small muted">${p.at}</div></div>${due ? ticks(id) : ""}</div>`; };
const cDay = (w, d, ids) => date(w, d) + `<div class="card">${ids.map((i) => cRow(i)).join("")}</div>`;
const plus = ib("plus", "Pflanze hinzufügen");
const cHome = top_(plus) + content(`${strip(3, W1)}<div class="time">
  ${date("Sa", 2)}<div class="small muted" style="align-self:center">Alex hat Basti gegossen.</div>
  ${date("So", 3, 1)}<div class="card today"><div class="pad" style="padding-bottom:0"><div class="title">Heute dran</div></div>${DUE.map((i) => cRow(i, 1)).join("")}<div class="foot">${allBtn}</div></div>
  ${cDay("Mi", 6, ["basti"])}${cDay("So", 10, ["berta"])}${cDay("So", 17, ["kalle"])}</div>`) + TABS.c;
const cLog = LOG.map(([w, d, t, what, who, n]) => date(w, d) + `<div class="card">${what === "Behandelt" ? pic("monstera", "wide").replace("pic wide", "pic wide flat") : ""}<div class="row"><div class="t"><div class="strong">${what}</div><div class="small muted">${who}, ${t.split(", ")[1]} Uhr</div>${n ? `<div class="body">${n}</div>` : ""}</div></div></div>`).join("");
const cPlant = (open) => head("Fred", ib("pencil", "Fred bearbeiten")) + content(`<div style="display:flex;gap:16px;align-items:center">${pic("monstera", "sq")}<div class="g4"><div class="strong">Monstera</div><div class="small muted">Wohnzimmer, am Fenster</div></div></div>
  <details ${open ? "open" : ""}><summary class="card row"><span class="t"><span class="strong" style="display:block">Steckbrief</span><span class="small muted">alle 7 Tage, hell, 18 bis 27 Grad</span></span>${ic("down", "chev")}</summary><div style="margin-top:8px">${facts()}</div></details>
  <div class="time">${date("So", 3, 1)}<div class="card today"><div class="pad g12"><div class="title">Heute dran</div>${water()}</div></div>${cLog}</div>`);
const change = (k, v, extra = "") => `<div class="row" style="flex-wrap:wrap"><div class="t"><div class="small muted">${k}</div><div class="strong" ${k === "Name" ? "data-name" : ""}>${v}</div></div>${ib("pencil", k + " ändern", "accent")}${extra ? `<div style="flex-basis:100%">${extra}</div>` : ""}</div>`;
const C = [
  phone("1 Übersicht", cHome),
  phone("2 Anlegen, Foto", head("Neue Pflanze", "", 1) + content(photoStart("Zeig sie Hans.", hans("good", 150)))),
  phone("2 Anlegen, Hans schlägt vor", head("Neue Pflanze", "", 1) + content(`<div>${pic("pilea", "wide")}</div><div class="g4 c"><div class="display">Stimmt das so?</div><p class="small muted">${KI}.</p></div>
    <div class="card">${change("Art", "Ufopflanze", `<div class="small muted" style="margin-bottom:8px">Oder ist es eine von diesen?</div>${chips(["Zwergpfeffer", "Kapuzinerkresse"], -1)}`)}${change("Name", "Lotte", `<div data-names>${chips(NAMEN.slice(1), -1)}</div>`)}<div class="row"><div class="t g8"><div class="small muted">Wo steht sie?</div>${chips(["Wohnzimmer", "Küche", "Schlafzimmer", "Flur", "Anderer"])}<div style="height:4px"></div>${chips(["Fensterbank", "Regal", "Boden", "Anderer"])}</div></div><div class="row"><div class="t"><div class="small muted">Gießen</div><div class="strong">sonntags</div><div class="small muted">braucht etwa alle 7 Tage Wasser</div></div></div></div>
    ${btn("Passt, anlegen")}`)),
  phone("3 Pflanze, Logbuch zuerst", cPlant(0)),
  phone("3 Pflanze, Steckbrief offen", cPlant(1)),
  phone("4 Gießtage", head("Gießtage") + content(`<p class="body muted" style="padding:0 4px">Tippe auf einen Tag, um ihn zu tauschen. Hans verteilt die Pflanzen neu.</p>
    <div class="card">${["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"].map((d) => { const m = d === "Sonntag", z = d === "Mittwoch"; return `<button class="row" ${m || z ? 'style="background:var(--soft)"' : ""}><span class="t"><span class="${m || z ? "strong" : "body muted"}">${d}</span>${m ? '<span class="small muted" style="display:block">alle sechs</span>' : z ? '<span class="small muted" style="display:block">zusätzlich Olga und Basti</span>' : ""}</span>${m || z ? `<span class="tag" style="background:var(--surface)">${m ? "Haupttag" : "Zweiter Tag"}</span>` : ""}</button>`; }).join("")}</div>${reminder}`)),
  phone("Noch keine Pflanze", top_() + content(`${strip(3, W1)}<div class="mid">${hans("good", 160)}<div class="g8 c"><div class="display">Noch nichts zu gießen</div><p class="body muted">Leg deine erste Pflanze an. Ein Foto reicht.</p></div>${btn("Pflanze hinzufügen")}</div>`) + TABS.c),
  phone("Nichts zu gießen", top_(plus) + content(`${strip(4, W2)}<div class="time">${date("So", 3)}<div class="small muted" style="align-self:center">Du hast Fred, Olga und Efi gegossen.</div>${date("Mo", 4, 1)}<div class="card today"><div class="pad g4"><div class="title">Heute ist frei.</div><p class="body muted">Am Mittwoch geht es weiter.</p></div></div>${cDay("Mi", 6, ["olga", "basti"])}${cDay("So", 10, ["fred", "efi", "berta"])}${cDay("So", 17, ["kalle"])}</div>`) + TABS.c),
  phone("Bestimmung hat nicht geklappt", head("Neue Pflanze", "", 1) + content(`<div>${pic("pilea", "wide")}</div><div class="g8 c"><div class="display">Das hat nicht geklappt.</div><p class="body muted">${FAIL}</p></div>${btn("Neues Foto")}${field("Art", "", "zum Beispiel Efeu")}${btn("Mit dieser Art weiter", "quiet")}`)),
  phone("Große Schrift", cHome, "big"),
];

// ---------- Seite ----------
const V = [
  ["a", "A Liste", "Aufgebaut wie der Klima-Bereich: Hans oben, darunter Listen. Angelegt wird auf einer einzigen Seite.", A],
  ["b", "B Fensterbank", "Deine Fotos stehen nach Räumen auf der Fensterbank. Wer Durst hat, trägt einen Tropfen. Angelegt wird in drei Schritten.", B],
  ["c", "C Woche", "Alles ist nach Gießtagen sortiert, auch das Logbuch. Beim Anlegen füllt Hans Art, Name und Gießtag aus, du sagst nur noch, wo sie steht.", C],
];

// Alles steckt in einer Datei, damit sie überall ohne Server aufgeht
const css = readFileSync(new URL("stil.css", HERE), "utf8").replace(/url\((\S+?\.(ttf|png))\)/g, (_, p, t) => `url(data:${t === "ttf" ? "font/ttf" : "image/png"};base64,${b64(p)})`);

// Läuft in der Seite. Ohne Skript sind alle Bildschirme trotzdem zu sehen.
function client() {
  // ?bild=a zeigt nur eine Variante, für die Bilder
  const only = new URLSearchParams(location.search).get("bild");
  if (only) { document.body.classList.add("bild"); document.querySelectorAll(".variant").forEach((x) => { if (x.id !== only) x.remove(); }); }
  const set = (b, on) => {
    b.setAttribute("aria-pressed", on);
    b.innerHTML = ic(on ? "check" : "drop");
    const box = b.closest("[data-plant]"), when = box.querySelector("[data-when]");
    box.classList.toggle("done", on);
    if (when) when.textContent = on ? "gegossen" : "heute";
  };
  const sync = (ph) => {
    const all = [...ph.querySelectorAll("[data-water]")], box = ph.querySelector("[data-all]");
    if (box) box.innerHTML = all.every((b) => b.getAttribute("aria-pressed") === "true")
      ? `<div class="undo" role="status"><span class="body">Alle gegossen.</span><button class="link" data-undoall>Rückgängig</button></div>` : btn("Alle gegossen", "", "data-waterall");
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const ph = b.closest(".phone"), one = b.closest("[data-one]"), d = b.dataset;
    if ("water" in d) { set(b, b.getAttribute("aria-pressed") !== "true"); sync(ph); }
    else if ("waterall" in d || "undoall" in d) { ph.querySelectorAll("[data-water]").forEach((x) => set(x, "waterall" in d)); sync(ph); }
    else if (d.done) b.closest("[data-log]").innerHTML = `<div class="g4" role="status"><div class="undo"><span class="strong">${d.done}. Eingetragen.</span><button class="link" data-undo>Rückgängig</button></div>${btn("Foto oder Notiz dazu", "quiet")}</div>`;
    else if ("undo" in d) { const l = b.closest("[data-log]"); l.outerHTML = water(l.className); }
    else if (b.classList.contains("switch")) b.setAttribute("aria-checked", b.getAttribute("aria-checked") !== "true");
    else if (one && b.hasAttribute("aria-pressed")) {
      one.querySelectorAll("[aria-pressed]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      if (b.closest("[data-names]")) { const i = ph.querySelector("input"), n = ph.querySelector("[data-name]"); if (i) i.value = b.textContent; if (n) n.textContent = b.textContent; }
    }
  });
}
const CLIENT = `const PATHS = ${JSON.stringify({ drop: PATHS.drop, check: PATHS.check })};
const ic = ${ic};
const btn = ${btn};
const water = ${water};
(${client})();`;
writeFileSync(new URL("index.html", HERE), `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hans, Entwürfe für Pflanzen</title>
<link rel="icon" href="data:image/png;base64,${b64("../../../mobile/assets/favicon.png")}">
<style>
${css}</style>
</head>
<body>
<main class="page">
<div class="intro">
<h1>Pflanzen: drei Entwürfe</h1>
<p>Alle zeigen dieselben Pflanzen am selben Tag: Sonntag, 3. Januar. Lange Seiten sind ganz ausgerollt, der kleine Strich rechts zeigt, wo das Handy aufhört.</p>
<p class="muted">Abhaken und Auswählen kannst du ausprobieren, der Rest ist nur gezeichnet. Die gezeichneten Pflanzen stehen für deine Fotos.</p>
<nav class="jump"><a href="#a">A Liste</a><a href="#b">B Fensterbank</a><a href="#c">C Woche</a></nav>
</div>
${V.map(([k, t, d, list]) => `<section class="variant" id="${k}"><header><h2>${t}</h2><p>${d}</p></header><div class="wall">${list.join("\n")}</div></section>`).join("\n")}
</main>
<script>
${CLIENT}
</script>
</body>
</html>
`);
