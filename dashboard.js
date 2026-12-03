const CREDIT = { maker: "Quinten De Smet", assistant: "Claude (Anthropic)" }; // pas hier de naam bij de credits aan
const KEY = "loopstatus.settings.v1";
const PRESETS = [
  [5, "5 km"],
  [10, "10 km"],
  [16.0934, "10 mijl"],
  [21.0975, "Halve"],
  [42.195, "Marathon"],
];
let S = {};
try {
  S = JSON.parse(localStorage.getItem(KEY)) || {};
} catch (e) {
  S = {};
}
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {}
};
let GOAL = null,
  LONG = 8;
function applySettings() {
  GOAL =
    S.distKm > 0 && S.timeSec > 0
      ? {
          distKm: S.distKm,
          timeSec: S.timeSec,
          pace: S.timeSec / S.distKm,
          date: S.raceDate || null,
        }
      : null;
  LONG = GOAL ? Math.max(5, Math.round(GOAL.distKm / 2)) : 8; // "lange run" = minstens de helft van je doelafstand
}
const parseTime = (s) => {
  const p = String(s).trim().split(":").map(Number);
  if (
    (!p[0] && p.length < 2) ||
    p.length > 3 ||
    p.some((x) => !isFinite(x) || x < 0)
  )
    return null;
  const v =
    p.length === 3
      ? p[0] * 3600 + p[1] * 60 + p[2]
      : p.length === 2
        ? p[0] * 60 + p[1]
        : null;
  return v > 0 ? v : null;
};
const fmtTime = (s) => {
  s = Math.round(s);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return (
    (h ? h + ":" + String(m).padStart(2, "0") : m) +
    ":" +
    String(s % 60).padStart(2, "0")
  );
};
const distLabel = (k) => {
  const p = PRESETS.find((p) => Math.abs(p[0] - k) < 0.05);
  return p ? p[1] : nf(k, 1) + " km";
};
const D = window.GARMIN || { activities: {}, days: {}, vo2: {} };
const DAY = 864e5,
  t = (s) => Date.parse(s);
const TODAY = t(new Date().toISOString().slice(0, 10));
const age = (d) => Math.round((TODAY - t(d)) / DAY);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const avg = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);
const mmss = (s) => {
  s = Math.round(s);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const nf = (v, n = 2) => v.toFixed(n).replace(".", ",");
const MON = [
  "jan",
  "feb",
  "mrt",
  "apr",
  "mei",
  "jun",
  "jul",
  "aug",
  "sep",
  "okt",
  "nov",
  "dec",
];
const fmtDate = (s, long) => {
  const [y, m, d] = s.split("-");
  return long ? `${MON[m - 1]} ’${y.slice(2)}` : `${+d} ${MON[m - 1]}`;
};
const fmtFull = (s) => {
  const [y, m, d] = s.split("-");
  return `${+d} ${MON[m - 1]} ${y}`;
};

// Data opschonen: alleen echte runs met geloofwaardige waarden
const acts = Object.values(D.activities)
  .filter((a) => a.km >= 3 && a.dur >= 600 && a.hr >= 80 && a.hr <= 215)
  .map((a) => ({ ...a, mpb: (a.km * 1000) / (a.dur / 60) / a.hr }))
  .filter((a) => a.mpb > 0.8 && a.mpb < 2.5)
  .sort((a, b) => (a.date < b.date ? -1 : 1));
acts.forEach((a) => {
  if (!(a.f5k >= 700 && a.f5k <= 2400)) a.f5k = null;
});
const days = Object.keys(D.days)
  .sort()
  .map((d) => ({ date: d, ...D.days[d] }));
const inW = (arr, a, b) =>
  arr.filter((x) => {
    const g = age(x.date);
    return g >= a && g < b;
  });

function compare(
  cur,
  prev,
  {
    minN = 1,
    higher = true,
    thr,
    pct = true,
    words = ["Beter", "Gelijk", "Slechter"],
  },
) {
  if (cur.length < minN)
    return {
      cls: "none",
      word: "Geen data",
      note: "Geen meting in deze periode. Draai de sync opnieuw als dit niet klopt.",
    };
  if (prev.length < minN)
    return {
      cls: "none",
      word: "Nog geen vergelijking",
      c: avg(cur),
      note: "Geen data in de periode ervoor",
    };
  const c = avg(cur),
    p = avg(prev),
    d = pct ? ((c - p) / p) * 100 : c - p;
  const good = higher ? d > thr : d < -thr,
    bad = higher ? d < -thr : d > thr;
  return {
    cls: good ? "good" : bad ? "bad" : "flat",
    word: good ? words[0] : bad ? words[2] : words[1],
    c,
    p,
    d,
  };
}

// Kies 4, 8 of 12 weken, zodat er in beide periodes genoeg runs zitten
function pickWindow() {
  for (const L of [28, 56, 84])
    if (inW(acts, 0, L).length >= 3 && inW(acts, L, 2 * L).length >= 3)
      return L;
  return 84;
}

function buildCards() {
  const L = pickWindow(),
    wk = L / 7,
    a0 = inW(acts, 0, L),
    a1 = inW(acts, L, 2 * L);
  const pace = (l) => l.filter((x) => x.km >= LONG).map((x) => x.dur / x.km);
  const mx = (l) => (l.length ? [Math.max(...l.map((x) => x.km))] : []);
  const sum = (l) => l.reduce((s, x) => s + x.km, 0);
  const col = (k, a, b) =>
    inW(days, a, b)
      .filter((x) => x[k])
      .map((x) => x[k]);
  const per = `Laatste ${wk} weken tegenover de ${wk} weken ervoor.`,
    wkd = "Laatste 7 dagen tegenover de 7 ervoor.";
  return [
    {
      t: "Conditie",
      note: "meter per hartslag",
      fmt: (v) => nf(v) + " m/slag",
      why: `${per} Het aantal meter dat je aflegt per hartslag. Hoger is beter. Meer dan 1,5% verschil telt als beter of slechter.`,
      r: compare(
        a0.map((x) => x.mpb),
        a1.map((x) => x.mpb),
        { minN: 2, thr: 1.5 },
      ),
    },
    {
      t: "Tempo lange runs",
      note: `runs van ${LONG} km of meer`,
      fmt: (v) => mmss(v) + "/km",
      why: `${per} Gemiddeld tempo van je runs van ${LONG} km of meer. Sneller is beter. Meer dan 1,5% verschil telt.`,
      r: compare(pace(a0), pace(a1), { minN: 2, higher: false, thr: 1.5 }),
    },
    {
      t: "Langste run",
      note: "per periode",
      fmt: (v) => nf(v, 1) + " km",
      why: `${per} Je langste run. Lange runs zijn de basis voor een lange wedstrijdafstand. Meer dan 10% verschil telt.`,
      r: compare(mx(a0), mx(a1), {
        thr: 10,
        words: ["Langer", "Gelijk", "Korter"],
      }),
    },
    {
      t: "Volume",
      note: `km per ${wk} weken`,
      fmt: (v) => Math.round(v) + " km",
      why: `${per} Totaal aantal gelopen kilometers. Bij opbouw wil je een geleidelijke stijging. Meer dan 10% verschil telt.`,
      r:
        a0.length + a1.length
          ? compare([sum(a0)], [sum(a1)], {
              thr: 10,
              words: ["Meer", "Gelijk", "Minder"],
            })
          : { cls: "none", word: "Geen data", note: "Geen runs gevonden" },
    },
    {
      t: "HRV",
      note: "nachtgemiddelde",
      fmt: (v) => Math.round(v) + " ms",
      why: `${wkd} Variatie in je hartslag tijdens de slaap. Hoger is meestal beter hersteld. Meer dan 5% verschil telt.`,
      r: compare(col("hrv", 0, 7), col("hrv", 7, 14), { minN: 3, thr: 5 }),
    },
    {
      t: "Rusthartslag",
      note: "per dag",
      fmt: (v) => Math.round(v) + " bpm",
      why: `${wkd} Je laagste hartslag in rust. Lager is beter. Meer dan 1,5 slag verschil telt.`,
      r: compare(col("rhr", 0, 7), col("rhr", 7, 14), {
        minN: 3,
        higher: false,
        thr: 1.5,
        pct: false,
      }),
    },
    {
      t: "Slaap",
      note: "slaapscore",
      fmt: (v) => Math.round(v) + " pt",
      why: `${wkd} Garmins slaapscore van 0 tot 100. Meer dan 3 punten verschil telt.`,
      r: compare(col("sleepScore", 0, 7), col("sleepScore", 7, 14), {
        minN: 3,
        thr: 3,
        pct: false,
      }),
    },
    {
      t: "Body Battery",
      note: "hoogste per dag",
      fmt: (v) => String(Math.round(v)),
      why: `${wkd} Je energie op een schaal van 0 tot 100, gemiddelde van het hoogste punt per dag. Hoger is beter hersteld. Meer dan 5 punten telt.`,
      r: compare(col("bbHigh", 0, 7), col("bbHigh", 7, 14), {
        minN: 3,
        thr: 5,
        pct: false,
      }),
    },
  ];
}

function render() {
  const app = document.getElementById("app");
  document.getElementById("upd").textContent = D.updated
    ? "Laatste sync " + fmtFull(D.updated)
    : "Nog geen data";
  if (!acts.length && !days.length) {
    app.innerHTML =
      '<div class="empty">Geen data gevonden. Draai garmin_sync.py en ververs deze pagina.</div>';
    return;
  }
  const defs = buildCards();
  const core = [defs[0], defs[1], defs[4], defs[5]].filter(
    (d) => d.r.cls !== "none",
  );
  const up = core.filter((d) => d.r.cls === "good").length,
    down = core.filter((d) => d.r.cls === "bad").length;
  const enough = core.length >= 2;
  const head = !enough
    ? "Nog te weinig data voor een oordeel"
    : up > down
      ? "Je gaat vooruit"
      : down > up
        ? "Je zit in een mindere periode"
        : "Je niveau is stabiel";
  const sub = enough
    ? `Gebaseerd op ${core.length} van 4 metingen met genoeg data: conditie, tempo bij lange runs, HRV en rusthartslag.`
    : "Een eindoordeel vraagt minstens 2 metingen met genoeg data. Draai de sync opnieuw als er dagdata ontbreekt.";
  const R8 = inW(acts, 0, 56),
    LRN = R8.filter((x) => x.km >= LONG);
  const lp = LRN.length
    ? LRN.reduce((s, x) => s + x.dur, 0) / LRN.reduce((s, x) => s + x.km, 0)
    : null;
  const lk = R8.length ? Math.max(...R8.map((x) => x.km)) : null;
  const gap =
    lp && GOAL
      ? lp > GOAL.pace
        ? ` (${Math.round(lp - GOAL.pace)} s/km te traag)`
        : " (op streeftempo)"
      : "";
  const weeks =
    GOAL && GOAL.date ? Math.ceil((t(GOAL.date) - TODAY) / DAY / 7) : null;
  const A = advice(defs),
    li = (l, e) => (l.length ? l : [e]).map((x) => `<li>${x}</li>`).join("");
  const goalHtml = GOAL
    ? `<section class="goal"><h2>Doel: ${distLabel(GOAL.distKm)} in ${fmtTime(GOAL.timeSec)}</h2>
      <div class="stat"><b>${mmss(GOAL.pace)}</b><span>Streeftempo per km</span></div>
      <div class="stat"><b>${lp ? mmss(lp) : "–"}</b><span>Je tempo bij runs van ${LONG} km of meer, laatste 8 weken${gap}</span></div>
      <div class="stat"><b>${lk ? nf(lk, 1) : "–"}</b><span>Langste run, laatste 8 weken (doel ${nf(GOAL.distKm, 1)} km)</span></div>
      <div class="stat"><b>${weeks != null ? Math.max(weeks, 0) : "–"}</b><span>${weeks != null ? "Weken tot de wedstrijd" : "Geen wedstrijddatum ingesteld"}</span></div>
      <p class="note">Lange runs loop je meestal rustig, dus kijk vooral naar de richting.</p></section>`
    : `<section class="goal"><h2>Stel je doel in</h2><p class="note">Vul je doelafstand en streeftijd in voor een persoonlijk advies en een vergelijking met je doel.</p><div><button class="btn" data-open-settings>Doel instellen</button></div></section>`;
  const adviceHtml = `<section class="advice"><h2>Jouw analyse</h2>
      ${A.pred ? `<div class="pred"><div class="stat"><b>${fmtTime(A.pred)}</b><span>Geschatte tijd op ${distLabel(GOAL.distKm)}, nu</span></div><div class="stat"><b>${fmtTime(GOAL.timeSec)}</b><span>Je streeftijd</span></div></div><p class="note">${A.predNote}</p>` : ""}
      <div class="cols"><div class="good"><h3>Wat goed gaat</h3><ul>${li(A.good, "Er is nog te weinig data voor een compliment. Blijf regelmatig lopen.")}</ul></div>
      <div class="todo"><h3>Wat je kunt aanpakken</h3><ul>${li(A.todo, "Niets urgents gevonden. Houd je opbouw vol.")}</ul></div></div>
      <p class="note">Automatisch gegenereerd uit je laatste 8 tot 12 weken en je doel. Dit zijn richtlijnen en geen vervanging van een trainer of arts.</p></section>`;
  const det = (d) =>
    d.r.d != null
      ? `nu ${d.fmt(d.r.c)}<br>daarvoor ${d.fmt(d.r.p)}`
      : d.r.c != null
        ? `nu ${d.fmt(d.r.c)}<br>${d.r.note}`
        : d.r.note || d.note;
  app.innerHTML = `
    <section class="hero"><h1>${head}</h1><p>${sub}</p></section>
    <section class="metrics">
      <p class="hint">Tik op een meting of op een grafiektitel voor uitleg.</p>
      ${defs.map((d) => `<button class="metric ${d.r.cls}" aria-expanded="false"><span class="label">${d.t}</span><span class="verdict">${d.r.word}</span><span class="detail">${det(d)}</span></button>`).join("")}
      <div class="explain" id="mex" hidden></div>
    </section>
    ${goalHtml}
    ${adviceHtml}
    <section class="charts" id="charts"></section>`;
  const mex = document.getElementById("mex"),
    ms = [...document.querySelectorAll(".metric")];
  ms.forEach(
    (b, i) =>
      (b.onclick = () => {
        const open = b.getAttribute("aria-expanded") === "true";
        ms.forEach((x) => x.setAttribute("aria-expanded", "false"));
        mex.hidden = open;
        if (!open) {
          b.setAttribute("aria-expanded", "true");
          mex.innerHTML = `<p><b>${defs[i].t}.</b> ${defs[i].why}</p>`;
        }
      }),
  );
  document
    .querySelectorAll("[data-open-settings]")
    .forEach((b) => (b.onclick = () => openSetup(false)));
  drawCharts();
}

let charts = [],
  range = 180;
const merge = (a, b) => {
  for (const k in b)
    a[k] =
      b[k] && typeof b[k] === "object" && !Array.isArray(b[k])
        ? merge(a[k] || {}, b[k])
        : b[k];
  return a;
};

function drawCharts() {
  charts.forEach((c) => c.destroy());
  charts = [];
  const host = document.getElementById("charts");
  host.innerHTML = "";
  const since = iso(TODAY - range * DAY),
    long = range > 400;
  const A = acts.filter((x) => x.date >= since),
    Dy = days.filter((x) => x.date >= since);
  const cs = (n) =>
    getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const blue = cs("--blue"),
    good = cs("--good"),
    bad = cs("--bad"),
    flat = cs("--flat"),
    hair = cs("--hair"),
    ink = cs("--ink"),
    bg = cs("--bg");
  Chart.defaults.font.family = cs("--font");
  Chart.defaults.font.size = 12;
  Chart.defaults.color = cs("--mute");
  const ma = (v, n) =>
    v.map((_, i) => {
      const s = v.slice(Math.max(0, i - n + 1), i + 1).filter((x) => x != null);
      return s.length ? avg(s) : null;
    });
  const line = (c, label, data, x = {}) => ({
    label,
    data,
    borderColor: c,
    backgroundColor: c,
    borderWidth: 2,
    pointRadius: 0,
    pointHoverRadius: 4,
    tension: 0.3,
    ...x,
  });
  const dots = (c, label, data) => ({
    label,
    data,
    borderColor: "transparent",
    backgroundColor: c + "66",
    pointRadius: 2.5,
    pointHoverRadius: 4,
    showLine: false,
  });
  const n = A.length > 60 ? 10 : 3;

  function add(title, sub, help, cfg) {
    const el = document.createElement("div");
    el.className = "chart";
    el.innerHTML = `<h2><button class="toggle" aria-expanded="false">${title}<span class="i" aria-hidden="true">i</span></button></h2><p>${sub}</p>
      <div class="explain" hidden>${help.map((h, i) => `<p><b>${["Wat zie je.", "Zo lees je het."][i]}</b> ${h}</p>`).join("")}</div>
      <div class="box"><canvas></canvas></div>`;
    host.appendChild(el);
    const tg = el.querySelector(".toggle"),
      ex = el.querySelector(".explain");
    tg.onclick = () => {
      ex.hidden = !ex.hidden;
      tg.setAttribute("aria-expanded", !ex.hidden);
    };
    if (!cfg.data.labels.length) {
      el.querySelector(".box").innerHTML =
        '<div class="empty">Geen data in deze periode</div>';
      return;
    }
    const base = {
      responsive: true,
      maintainAspectRatio: false,
      spanGaps: true,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            maxTicksLimit: 6,
            maxRotation: 0,
            callback(v) {
              return fmtDate(this.getLabelForValue(v), long);
            },
          },
        },
        y: {
          grid: { color: hair },
          border: { display: false },
          ticks: { maxTicksLimit: 5 },
        },
      },
      plugins: {
        legend: {
          display: cfg.data.datasets.length > 1,
          align: "start",
          labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8 },
        },
        tooltip: {
          backgroundColor: ink,
          titleColor: bg,
          bodyColor: bg,
          cornerRadius: 10,
          padding: 10,
          displayColors: false,
          callbacks: { title: (i) => fmtFull(i[0].label) },
        },
      },
    };
    cfg.options = merge(base, cfg.options || {});
    charts.push(new Chart(el.querySelector("canvas"), cfg));
  }

  add(
    "Conditie per run",
    "Meter per hartslag. Hoger is beter.",
    [
      "Voor elke run hoeveel meter je aflegt per hartslag (afstand gedeeld door het aantal hartslagen). De lijn is het gemiddelde van je laatste runs, de stippen zijn losse runs.",
      "Een stijgende lijn betekent dat je verder komt met dezelfde inspanning: je conditie groeit. Een rustige duurloop scoort anders dan een interval, dus kijk naar de lijn en niet naar losse stippen.",
    ],
    {
      type: "line",
      data: {
        labels: A.map((x) => x.date),
        datasets: [
          line(
            blue,
            "Trend",
            ma(
              A.map((x) => x.mpb),
              n,
            ),
          ),
          dots(
            blue,
            "Per run",
            A.map((x) => +x.mpb.toFixed(3)),
          ),
        ],
      },
    },
  );

  const LR = A.filter((x) => x.km >= LONG);
  add(
    "Tempo bij lange runs",
    `Gemiddeld tempo per km, runs van ${LONG} km of meer.`,
    [
      `Het gemiddelde tempo van elke run van ${LONG} km of meer, de afstanden die het meest op je wedstrijd lijken.${GOAL ? " De groene stippellijn is je streeftempo." : ""}`,
      "Omhoog op de grafiek is sneller. Lange runs loop je vaak rustig, dus een trage run is geen slecht teken. Let op de richting van de lijn over meerdere weken.",
    ],
    {
      type: "line",
      data: {
        labels: LR.map((x) => x.date),
        datasets: [
          line(
            blue,
            "Trend",
            ma(
              LR.map((x) => x.dur / x.km),
              n,
            ),
          ),
          dots(
            blue,
            "Per run",
            LR.map((x) => x.dur / x.km),
          ),
          ...(GOAL
            ? [
                line(
                  good,
                  "Streeftempo",
                  LR.map(() => GOAL.pace),
                  { borderDash: [6, 4], borderWidth: 1.5 },
                ),
              ]
            : []),
        ],
      },
      options: {
        scales: { y: { reverse: true, ticks: { callback: (v) => mmss(v) } } },
        plugins: {
          tooltip: {
            callbacks: {
              label: (c) => c.dataset.label + ": " + mmss(c.parsed.y) + "/km",
            },
          },
        },
      },
    },
  );

  const wk = (d) => {
    const x = new Date(t(d)),
      w = (x.getUTCDay() + 6) % 7;
    return iso(x - w * DAY);
  };
  const W = {};
  A.forEach((x) => {
    const k = wk(x.date);
    W[k] = W[k] || { km: 0, load: 0, max: 0 };
    W[k].km += x.km;
    W[k].load += x.load || 0;
    W[k].max = Math.max(W[k].max, x.km);
  });
  const wl = [];
  if (A.length)
    for (let s = t(wk(A[0].date)); s <= TODAY; s += 7 * DAY) wl.push(iso(s));
  add(
    "Langste run per week",
    "De lange duurloop per week.",
    [
      "De langste run van elke week in kilometers." +
        (GOAL
          ? " De stippellijn is je doelafstand van " +
            nf(GOAL.distKm, 1) +
            " km."
          : ""),
      "Groeit je langste run geleidelijk, dan went je lichaam aan langere afstanden. Een week zonder staaf betekent dat je niet liep.",
    ],
    {
      type: "bar",
      data: {
        labels: wl,
        datasets: [
          {
            label: "Langste run (km)",
            data: wl.map((k) => (W[k] ? +W[k].max.toFixed(1) : 0)),
            backgroundColor: blue,
            borderRadius: 3,
            barPercentage: 0.7,
          },
          ...(GOAL
            ? [
                {
                  ...line(
                    good,
                    "Doelafstand",
                    wl.map(() => GOAL.distKm),
                    { borderDash: [6, 4], borderWidth: 1.5 },
                  ),
                  type: "line",
                },
              ]
            : []),
        ],
      },
      options: { scales: { y: { beginAtZero: true } } },
    },
  );

  add(
    "Volume en belasting per week",
    "Kilometers en trainingsbelasting.",
    [
      "De balken zijn je kilometers per week. De lijn is de trainingsbelasting volgens Garmin: hoe zwaar je runs samen waren.",
      "Een geleidelijke stijging betekent dat je opbouwt. Een plotselinge piek vergroot het risico op overbelasting. Een daling betekent rust of minder trainen.",
    ],
    {
      type: "bar",
      data: {
        labels: wl,
        datasets: [
          {
            label: "Kilometers",
            data: wl.map((k) => (W[k] ? +W[k].km.toFixed(1) : 0)),
            backgroundColor: blue,
            borderRadius: 3,
            barPercentage: 0.7,
            yAxisID: "y",
          },
          {
            ...line(
              ink,
              "Belasting",
              wl.map((k) => (W[k] ? W[k].load : 0)),
              { borderWidth: 1.5, tension: 0.2 },
            ),
            type: "line",
            yAxisID: "y1",
          },
        ],
      },
      options: {
        scales: {
          y: { beginAtZero: true },
          y1: {
            position: "right",
            beginAtZero: true,
            grid: { drawOnChartArea: false },
            border: { display: false },
            ticks: { maxTicksLimit: 5 },
          },
        },
      },
    },
  );

  const series = (title, sub, help, key, c, opts) => {
    const S = Dy.filter((x) => x[key]);
    add(title, sub, help, {
      type: "line",
      data: {
        labels: S.map((x) => x.date),
        datasets: [
          line(
            c,
            "7-daags gemiddelde",
            ma(
              S.map((x) => x[key]),
              7,
            ),
          ),
          dots(
            c,
            "Per dag",
            S.map((x) => x[key]),
          ),
        ],
      },
      options: opts,
    });
  };
  series(
    "HRV",
    "Gemiddelde per nacht in ms.",
    [
      "Hoeveel je hartslag tijdens de slaap varieert, als gemiddelde per nacht in milliseconden, gemeten door je horloge.",
      "Hoger dan je eigen normaal wijst meestal op goed herstel, structureel lager op vermoeidheid of stress. Vergelijk met je eigen lijn, niet met anderen.",
    ],
    "hrv",
    blue,
  );
  series(
    "Rusthartslag",
    "Slagen per minuut, lager is beter.",
    [
      "Je laagste hartslag in rust per dag.",
      "Een daling over weken is een teken van betere conditie. Een stijging van enkele slagen over meerdere dagen kan wijzen op vermoeidheid, ziekte of te weinig herstel.",
    ],
    "rhr",
    bad,
  );
  series(
    "Slaap",
    "Slaapscore per nacht.",
    [
      "Garmins slaapscore van 0 tot 100 per nacht.",
      "Vanaf 90 is excellent, 80 tot 89 goed, 60 tot 79 redelijk en onder 60 slecht. Kijk vooral naar het 7-daagse gemiddelde.",
    ],
    "sleepScore",
    blue,
    { scales: { y: { suggestedMin: 40, suggestedMax: 100 } } },
  );

  const B = Dy.filter((x) => x.bbHigh != null);
  add(
    "Body Battery",
    "Hoogste en laagste waarde per dag.",
    [
      "Je energie volgens Garmin op een schaal van 0 tot 100. De blauwe lijn is het hoogste punt van de dag (meestal na het slapen), de grijze het laagste.",
      "Een hoge top betekent dat je goed hersteld bent. Blijft de top laag, dan heb je minder hersteld. Dat is een goed moment voor een rustdag.",
    ],
    {
      type: "line",
      data: {
        labels: B.map((x) => x.date),
        datasets: [
          line(
            blue,
            "Hoogste",
            B.map((x) => x.bbHigh),
            { pointRadius: 2 },
          ),
          line(
            flat,
            "Laagste",
            B.map((x) => x.bbLow),
            { pointRadius: 2 },
          ),
        ],
      },
      options: { scales: { y: { min: 0, max: 100 } } },
    },
  );
}

document.querySelectorAll(".seg button").forEach((b) => {
  b.setAttribute("aria-pressed", +b.dataset.range === range);
  b.onclick = () => {
    range = +b.dataset.range;
    document
      .querySelectorAll(".seg button")
      .forEach((x) => x.setAttribute("aria-pressed", x === b));
    if (document.getElementById("charts")) drawCharts();
  };
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (document.getElementById("charts")) drawCharts();
});
// ---------- Persoonlijke analyse ----------
function advice(defs) {
  const cls = (n) => defs.find((d) => d.t === n).r.cls;
  const R = inW(acts, 0, 56),
    R4 = inW(acts, 0, 28),
    D = GOAL ? GOAL.distKm : null;
  const mh =
    S.maxHr ||
    (() => {
      const v = acts
        .map((x) => x.maxhr)
        .filter(Boolean)
        .sort((a, b) => a - b);
      return v.length >= 5 ? v[Math.floor(v.length * 0.95)] : null;
    })();
  const hard = (x) => mh && x.hr >= 0.85 * mh;
  const good = [],
    todo = [],
    warn = [];
  const perWeek = R.length / 8,
    active = new Set(R.map((x) => Math.floor(age(x.date) / 7))).size;
  const wkly = R4.reduce((s, x) => s + x.km, 0) / 4,
    longest = R.length ? Math.max(...R.map((x) => x.km)) : 0;
  const wkTarget = D
    ? Math.min(80, Math.max(25, Math.round((D * 3) / 5) * 5))
    : null;
  const longTarget = D ? (D <= 10 ? 12 : D <= 21.2 ? D : 32) : null;
  const hardShare =
    mh && R.length >= 3 ? R.filter(hard).length / R.length : null;
  const last7 = inW(acts, 0, 7).reduce((s, x) => s + x.km, 0),
    prior = inW(acts, 7, 35).reduce((s, x) => s + x.km, 0) / 4;

  let pred = null,
    predNote = "";
  if (GOAL && mh) {
    const h = inW(acts, 0, 84).filter((x) => hard(x) && x.km >= 3);
    if (h.length)
      pred = Math.min(...h.map((x) => x.dur * Math.pow(D / x.km, 1.06)));
  }
  if (pred) {
    const g = ((pred - GOAL.timeSec) / pred) * 100,
      wks = GOAL.date ? Math.ceil((t(GOAL.date) - TODAY) / DAY / 7) : null;
    if (g <= 1)
      predNote =
        "Je schatting ligt op of onder je streeftijd. Houd je vorm vast.";
    else if (!wks || wks < 1)
      predNote = `Je streeftijd ligt ${Math.round(g)}% onder je schatting.${wks ? "" : " Zonder wedstrijddatum kan ik de haalbaarheid niet inschatten."}`;
    else {
      const r = g / wks;
      predNote =
        `Je moet ${Math.round(g)}% sneller worden in ${wks} weken. ` +
        (r <= 0.25
          ? "Dat is haalbaar met consequente training."
          : r <= 0.5
            ? "Dat is ambitieus, maar mogelijk met goede opbouw."
            : `Dat is zeer ambitieus. Een tussendoel rond ${fmtTime(Math.max(GOAL.timeSec, pred * (1 - 0.003 * wks)))} is realistischer (vuistregel).`);
    }
    predNote += " Grove schatting op basis van je zwaarste recente run.";
    if (g > 1 && (hardShare == null || hardShare <= 0.5))
      todo.push(
        `Train 1 keer per week op je streeftempo (${mmss(GOAL.pace)}/km) in blokken, bijvoorbeeld 3 × 2 km met rustig joggen ertussen.`,
      );
  }

  if (active >= 6)
    good.push(`Je liep in ${active} van de laatste 8 weken: mooie regelmaat.`);
  else if (perWeek >= 2)
    good.push(`Je loopt gemiddeld ${nf(perWeek, 1)} keer per week.`);
  if (cls("Volume") === "good")
    good.push("Je kilometers stijgen ten opzichte van de periode ervoor.");
  if (cls("Conditie") === "good")
    good.push("Je conditie groeit: je legt meer meter af per hartslag.");
  if (cls("Tempo lange runs") === "good")
    good.push("Je tempo bij lange runs wordt sneller.");
  if (longTarget && longest >= 0.8 * longTarget)
    good.push(
      `Je langste run (${nf(longest, 1)} km) komt dicht bij wat je voor ${distLabel(D)} nodig hebt.`,
    );
  if (cls("HRV") === "good" || cls("Rusthartslag") === "good")
    good.push("Je herstelwaarden (HRV of rusthartslag) verbeteren.");
  if (hardShare != null && hardShare >= 0.15 && hardShare <= 0.4)
    good.push("Je mix van rustige en pittige runs is gezond.");

  if (prior > 0 && last7 > 1.3 * prior)
    warn.push(
      `Deze week liep je ${Math.round(last7)} km, ruim boven je gemiddelde van ${Math.round(prior)} km. Neem een rustigere week om overbelasting te voorkomen.`,
    );
  if (cls("HRV") === "bad" || cls("Rusthartslag") === "bad")
    warn.push(
      "Je HRV daalt of je rusthartslag stijgt. Plan een rustdag of een rustige week.",
    );
  if (!R.some((x) => age(x.date) < 14))
    todo.unshift(
      "Je liep de laatste 2 weken niet. Pak de draad op met 2 rustige runs per week.",
    );
  else if (perWeek < 2)
    todo.unshift(
      `Je loopt gemiddeld ${nf(perWeek, 1)} keer per week. Groei naar 3 runs per week: regelmaat levert meer op dan één lange run.`,
    );
  if (wkTarget && wkly < 0.7 * wkTarget)
    todo.push(
      `Bouw je weekvolume op van ${Math.round(wkly)} richting ${wkTarget} km (richtwaarde voor ${distLabel(D)}), met maximaal 10% extra per week.`,
    );
  if (longTarget && longest < 0.75 * longTarget)
    todo.push(
      `Verleng je lange duurloop stapsgewijs (1 tot 2 km per week) richting ${Math.round(longTarget)} km. Nu is je langste run ${nf(longest, 1)} km.`,
    );
  if (hardShare != null && hardShare > 0.5)
    todo.push(
      `${Math.round(hardShare * 100)}% van je runs is zwaar (hartslag boven 85% van je max). Loop meer rustige duurlopen: ongeveer 3 van de 4 runs in een tempo waarbij je nog kunt praten.`,
    );
  else if (hardShare != null && hardShare < 0.15 && GOAL)
    todo.push(
      "Voeg 1 keer per week een tempo- of intervaltraining toe, anders wordt je snelheid niet geprikkeld.",
    );
  return {
    pred,
    predNote,
    good: good.slice(0, 4),
    todo: [...warn, ...todo].slice(0, 4),
  };
}

// ---------- Instellingen en onboarding ----------
const dlg = document.getElementById("setup"),
  $ = (id) => document.getElementById(id);
const dist = () => {
  const c = document.querySelector("#chips input:checked");
  return c
    ? +c.value || parseFloat($("distCustom").value.replace(",", ".")) || null
    : null;
};
function link(from) {
  const d = dist();
  if (!d) return;
  if (from === "time") {
    const s = parseTime($("time").value);
    $("pace").value = s ? mmss(s / d) : "";
  } else {
    const s = parseTime($("pace").value);
    $("time").value = s ? fmtTime(s * d) : "";
  }
}
const relink = () => link(parseTime($("time").value) ? "time" : "pace");
function openSetup(first) {
  $("chips").innerHTML = [...PRESETS, [0, "Anders"]]
    .map(
      ([k, l]) =>
        `<label class="chip"><input type="radio" name="dist" value="${k}"><span>${l}</span></label>`,
    )
    .join("");
  const known =
      S.distKm && PRESETS.find((p) => Math.abs(p[0] - S.distKm) < 0.05),
    pick = known ? known[0] : S.distKm ? 0 : null;
  document.querySelectorAll("#chips input").forEach((i) => {
    i.checked = pick !== null && +i.value === pick;
  });
  $("distCustom").hidden = pick !== 0;
  $("distCustom").value = pick === 0 ? String(S.distKm).replace(".", ",") : "";
  $("time").value = S.timeSec ? fmtTime(S.timeSec) : "";
  $("pace").value = "";
  link("time");
  $("date").value = S.raceDate || "";
  $("maxhr").value = S.maxHr || "";
  $("setupTitle").textContent = first
    ? "Welkom bij Loopstatus"
    : "Instellingen";
  $("setupLead").textContent = first
    ? "Stel in 30 seconden je doel in. Alles blijft in je eigen browser."
    : "Pas je doel en gegevens aan.";
  $("skip").textContent = first ? "Later" : "Annuleer";
  $("reset").hidden = first;
  $("err").hidden = true;
  dlg.showModal();
}
$("chips").onchange = (e) => {
  $("distCustom").hidden = +e.target.value !== 0;
  if (!$("distCustom").hidden) $("distCustom").focus();
  relink();
};
$("distCustom").oninput = relink;
$("time").oninput = () => link("time");
$("pace").oninput = () => link("pace");
$("setupForm").onsubmit = (e) => {
  e.preventDefault();
  const d = dist(),
    s = parseTime($("time").value),
    mh = parseInt($("maxhr").value) || null;
  if (!d || !s) {
    $("err").textContent =
      "Kies een afstand en vul een streeftijd of streeftempo in, bijvoorbeeld 1:00:00 of 3:43.";
    $("err").hidden = false;
    return;
  }
  S = {
    distKm: d,
    timeSec: s,
    raceDate: $("date").value || null,
    maxHr: mh > 120 && mh < 230 ? mh : null,
    done: true,
  };
  persist();
  dlg.close();
  applySettings();
  render();
};
$("skip").onclick = () => {
  if (!S.done) {
    S.done = true;
    persist();
  }
  dlg.close();
};
$("reset").onclick = () => {
  S = { done: true };
  persist();
  dlg.close();
  applySettings();
  render();
};
$("settingsBtn").onclick = () => openSetup(!S.done);
$("credit").innerHTML =
  `Gemaakt door <b>${CREDIT.maker}</b> met ${CREDIT.assistant} als AI-assistent. Je gegevens blijven op je eigen apparaat. Geen medisch advies.`;

applySettings();
render();
if (!S.done) openSetup(true);
