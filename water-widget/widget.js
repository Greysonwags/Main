// Water: 8 glasses a day. Each glass is a shape that fills when you tap +.
const GOAL = 8;
const P = (light, dark) => ({ light, dark });
const GROUND = P("#FFFFFF", "#10161E"), INK = P("#1B2430", "#EEF2F7"), GRAY = P("#1B2430B3", "#EEF2F7B3"), MUTED = P("#1B24309E", "#EEF2F78C");
const BLUE = P("#1E6FD9", "#4D9BFF"), EMPTY = { color: BLUE, opacity: 0.2 };

const dayKey = (ms, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(ms));
const hourOf = (ms, tz) => Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(ms)));
const today = ctx => ctx.state.log[dayKey(ctx.now, ctx.timeZone)] ?? 0;
const due = ctx => Math.max(0, Math.min(GOAL, Math.floor(((hourOf(ctx.now, ctx.timeZone) - 8) / 14) * GOAL) + 1));
function verdict(ctx, n) {
  if (n >= GOAL) return "Done for today";
  if (n === 0) return "First glass";
  return n >= due(ctx) ? "On track" : due(ctx) - n + " behind";
}
function nextBy(ctx, n) {
  if (n >= GOAL) return "Back tomorrow";
  const d = new Date(ctx.now); d.setHours(8 + Math.ceil(((n + 1) * 14) / GOAL), 0, 0, 0);
  if (d.getTime() <= ctx.now) return "Have one now";
  return "Next by " + new Intl.DateTimeFormat(ctx.locale, ctx.units.hours === 12 ? { hour: "numeric", hour12: true } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const hero = (label, value, font, o = {}) => VStack({ align: "leading", spacing: 2 }, second(label, 15), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o }));
const pair = (title, line) => VStack({ align: "leading", spacing: 6, ...LEFT }, t(title, 15, "semibold"), second(line, 15));
const countText = n => (n ? n + " of " + GOAL : GOAL + " a day");

// One glass: a tapered cup, solid when drunk, faint when still to go.
const GLASS = [["M", 0, 0], ["L", 1, 0], ["L", 0.84, 1], ["L", 0.16, 1], ["Z"]];
const glass = (full, w, h) => Path({ d: GLASS, fill: full ? BLUE : EMPTY, width: w, height: h, accentable: full });
function glasses(n, w, h, gap, perRow = GOAL) {
  const row = from => HStack({ spacing: gap }, Array.from({ length: perRow }, (_, i) => glass(from + i < n, w, h)));
  const rows = Array.from({ length: GOAL / perRow }, (_, r) => row(r * perRow));
  return VStack({ spacing: gap, label: Math.min(n, GOAL) + " of " + GOAL + " glasses" }, rows);
}

const add = word => Button({ action: "add" }, HStack({ spacing: 6, maxWidth: "infinity", height: 40, background: INK, clip: "capsule" },
  Icon("plus", { ...(word ? {} : { label: "Add a glass" }), font: 17, weight: "semibold", color: GROUND }), word ? t("Glass", 15, "semibold", { color: GROUND, padding: { trailing: 4 } }) : null));
const undo = n => Button({ action: "undo", hidden: n === 0 }, Icon("arrow-bend-up-left", { label: "Undo", font: 17, weight: "semibold", color: INK, width: 40, height: 40, border: { color: { color: INK, opacity: 0.3 }, width: 1 }, clip: "circle" }));
const buttons = (n, word, o) => HStack({ spacing: 8, margin: { horizontal: -4, bottom: -4 }, ...o }, word ? [undo(n), add(word)] : [add(), undo(n)]);

// The week: a bar for each day, as full as the day was. A day with nothing is a dot.
function week(ctx, n, h) {
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], dow = new Date(ctx.now).getDay();
  return HStack({ spacing: 0 }, days.map((day, i) => {
    const got = i === dow ? n : i < dow ? (ctx.state.log[dayKey(ctx.now - (dow - i) * 86400000, ctx.timeZone)] ?? 0) : 0;
    const share = Math.min(got, GOAL) / GOAL;
    return [i ? Spacer({ minLength: 0 }) : null, VStack({ spacing: 6, width: 30 },
      ZStack({ align: "bottom", width: 14, height: h }, Capsule({ fill: got > 0 || i === dow ? BLUE : EMPTY, width: 14, height: Math.max(14, share * h) })),
      t(day[0], 13, i === dow ? "semibold" : "regular", { label: day + ", " + got + " of " + GOAL, color: i === dow ? INK : MUTED }))];
  }));
}

widget = {
  layout: 2,
  initialState: { log: {} },
  refreshMinutes: 360,
  timeline(ctx) { const d = new Date(ctx.now); return Array.from({ length: 24 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + i + 1)).filter(at => at.getHours() === 0 || at.getHours() >= 8).map(at => ({ at: at.getTime() + 1000, state: {} })); },
  actions: {
    add(ctx) { ctx.state.log[dayKey(ctx.now, ctx.timeZone)] = Math.min(99, today(ctx) + 1); },
    undo(ctx) { if (today(ctx) > 0) ctx.state.log[dayKey(ctx.now, ctx.timeZone)] = today(ctx) - 1; },
  },
  render(ctx) {
    const n = today(ctx), f = ctx.family, gap = Spacer({ minLength: 8 });
    const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: BLUE, color: INK, lineGap: 3, padding: 4, design: "rounded", ...FULL };
    const foot = HStack({ spacing: 12, align: "bottom" }, pair(verdict(ctx, n), nextBy(ctx, n)), buttons(n, true, { width: 148, margin: { trailing: -4, bottom: -4 } }));
    if (f === "small") {
      const gw = (ctx.width - 40 - 7 * 4) / 8;
      return VStack({ ...root, align: "leading", spacing: 0 },
        hero(verdict(ctx, n), countText(n), 28, { minScale: 0.8, ...LEFT }), gap, glasses(n, gw, 14, 4), gap, buttons(n));
    }
    if (f === "medium") {
      const gw = (ctx.width - 40 - 7 * 8) / 8;
      return VStack({ ...root, align: "leading", spacing: 0 },
        HStack({ align: "top", spacing: 12 }, hero("Water · " + verdict(ctx, n), countText(n), 34, { minScale: 0.8, ...LEFT }), buttons(n, true, { width: 136, margin: { trailing: -4, top: -4 } })),
        gap, glasses(n, gw, 40, 8));
    }
    const big = f === "extraLarge", head = s => t(s, 17, "semibold", { ...LEFT, padding: { bottom: 12 } });
    const gw = (ctx.width - 40 - 7 * 8) / 8;
    const full = Object.entries(ctx.state.log).filter(([k, v]) => v >= GOAL && k <= dayKey(ctx.now, ctx.timeZone)).length;
    const hasPast = Object.entries(ctx.state.log).some(([day, v]) => v > 0 && day < dayKey(ctx.now, ctx.timeZone));
    return VStack({ ...root, align: "leading", spacing: 0 },
      hero(n ? "Glasses today" : "Water", countText(n), 34, { minScale: 0.8, ...LEFT }), gap,
      big ? head("Today") : null, glasses(n, gw, hasPast ? (big ? 80 : 56) : (big ? 140 : 110), 8), gap,
      hasPast ? [big ? head("This week") : null, week(ctx, n, big ? 72 : 44), gap] : null,
      big ? [HStack({ spacing: 8 }, t(GOAL + " glasses a day", 15, "semibold", LEFT),
        second(full ? full + (full === 1 ? " full day" : " full days") : hasPast ? "No full day yet" : "Day 1 of your log")), gap] : null,
      foot);
  },
  lockScreen: {
    circular: ctx => Gauge({ value: Math.min(today(ctx), GOAL), max: GOAL, valueLabel: String(today(ctx)), label: "Glasses", style: "circularCapacity" }),
    rectangular: ctx => VStack({ align: "leading", spacing: 3, maxWidth: "infinity", frameAlign: "leading" },
      HStack({ spacing: 4 }, Icon("drop", { font: 14, style: "fill" }), Text("Water", { font: 15, weight: "semibold" })),
      Text(today(ctx) + " of " + GOAL + " glasses", { font: 15, lineLimit: 1 }),
      Progress({ value: Math.min(today(ctx), GOAL), total: GOAL })),
    inline: ctx => Text(today(ctx) + " of " + GOAL + " glasses"),
  },
  control: ctx => ({ title: "Add a glass", value: today(ctx) + " of " + GOAL, icon: "drop", action: "add" }),
};
