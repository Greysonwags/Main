// Steps: a daily step count that levels up through 5 tiers, like a game.
// The iPhone gives widgets no step count, so steps are added with buttons.
const TIERS = [
  { name: "Beetle", at: 0, color: null, icon: "bug-beetle" },
  { name: "Rabbit", at: 2500, color: "#D08A4E", icon: "rabbit" },
  { name: "Cat", at: 5000, color: "#C9CED8", icon: "cat" },
  { name: "Dog", at: 7500, color: "#FFD23F", icon: "dog" },
  { name: "Horse", at: 10000, color: "#7FE3D6", icon: "horse" },
  { name: "Bird", at: 15000, color: "#8FB8FF", icon: "bird" },
];
const STEPS = [500, 1000, 2500];
const P = (light, dark) => ({ light, dark });
const GROUND = P("#1B1838", "#0E0C1F"), INK = "#F2F0FF", GRAY = "#F2F0FFB3", MUTED = "#F2F0FF8C", ACCENT = "#A893FF";
const TRACK = { color: INK, opacity: 0.15 }, DARK = "#14122B";

// from start.js, as they are
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);
const streak = (markOf, today) => { if (markOf(today) === false) return 0; let n = 0; for (let day = markOf(today) ? today : today - 1; markOf(day) && n < 3660; day--) n++; return n; };
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

const keyOf = day => new Date(day * DAY).toISOString().slice(0, 10);
const todayDay = ctx => dayOf(ctx.now, ctx.timeZone);
const stepsOn = (ctx, day) => ctx.state.log[keyOf(day)] ?? 0;
const today = ctx => stepsOn(ctx, todayDay(ctx));
const levelOf = n => TIERS.reduce((lv, t, i) => (n >= t.at ? i : lv), 0);
const num = (ctx, n) => new Intl.NumberFormat(ctx.locale).format(n);
const short = n => (n >= 1000 ? (n / 1000).toFixed(n % 1000 ? 1 : 0) + "K" : String(n));
const toNext = (ctx, n) => { const lv = levelOf(n); return lv === TIERS.length - 1 ? "Top tier reached" : num(ctx, TIERS[lv + 1].at - n) + " to " + TIERS[lv + 1].name; };
const tierLine = n => (levelOf(n) ? "Level " + levelOf(n) + " · " + TIERS[levelOf(n)].name : "Level 0 · " + TIERS[0].name);

const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });

// The XP bar: 5 segments, 1 per tier, each fills in its tier's color.
function xpBar(n, w, h) {
  const seg = (w - 4 * 4) / 5;
  return HStack({ spacing: 4, label: num("en-US", n) + " steps, " + TIERS[levelOf(n)].name },
    TIERS.slice(1).map((tier, i) => {
      const lo = TIERS[i].at, share = Math.max(0, Math.min(1, (n - lo) / (tier.at - lo)));
      return ZStack({ align: "leading", width: seg, height: h, clip: "capsule" }, Rectangle({ fill: TRACK }),
        share > 0 ? Rectangle({ fill: tier.color, width: Math.max(h, share * seg), accentable: true }) : null);
    }));
}
const badge = (lv, d, font, lit = lv > 0) => ZStack({ width: d, height: d },
  Circle({ fill: lit ? TIERS[lv].color : TRACK }), Icon(TIERS[lv].icon, { font, style: "fill", color: lit ? DARK : MUTED }));

const stepBtn = (ctx, by, main) => Button({ action: "add", args: { by } }, t("+" + short(by), 15, "semibold", {
  color: main ? DARK : INK, maxWidth: "infinity", height: 40, background: main ? INK : null, border: main ? null : { color: { color: INK, opacity: 0.3 }, width: 1 }, clip: "capsule", label: "Add " + num(ctx, by) + " steps" }));
const undo = ctx => Button({ action: "undo", hidden: !(ctx.state.undo?.[keyOf(todayDay(ctx))]?.length) },
  Icon("arrow-bend-up-left", { label: "Undo", font: 17, weight: "semibold", color: INK, width: 40, height: 40, border: { color: { color: INK, opacity: 0.3 }, width: 1 }, clip: "circle" }));
const row = (kids, o = {}) => HStack({ spacing: 8, maxWidth: "infinity", margin: { horizontal: -4, bottom: -4 }, ...o }, kids);

// The ladder: each tier, reached or not, and how far the next one is.
function ladder(ctx, n, h) {
  const lv = levelOf(n);
  return VStack({ spacing: 0 }, TIERS.slice(1).reverse().map(tier => {
    const i = TIERS.indexOf(tier), got = lv >= i, next = i === lv + 1;
    return HStack({ spacing: 12, height: h, maxWidth: "infinity" }, Icon(tier.icon, { font: 17, style: "fill", color: got ? tier.color : MUTED, width: 22 }),
      t(tier.name, 15, got || next ? "semibold" : "regular", { color: got || next ? INK : MUTED, ...LEFT }),
      next ? t(num(ctx, tier.at - n) + " to go", 15, "semibold", { color: ACCENT, fixedSize: true })
        : t(num(ctx, tier.at), 15, "regular", { color: got ? GRAY : MUTED, monospacedDigit: true, fixedSize: true }),
      Icon(got ? "check-circle" : "lock", { font: 17, style: got ? "fill" : undefined, color: got ? tier.color : MUTED, label: got ? "Reached" : "Locked" }));
  }));
}

// The week: a disc per day in the color of the tier it reached.
function week(ctx) {
  const now = todayDay(ctx);
  return HStack({ spacing: 0, maxWidth: "infinity" }, weekOf(now).map((day, i) => {
    const v = day <= now ? stepsOn(ctx, day) : 0, lv = levelOf(v);
    return [i ? Spacer({ minLength: 0 }) : null, VStack({ spacing: 6, width: 36 },
      ZStack({ width: 32, height: 32 }, Circle({ fill: lv ? TIERS[lv].color : TRACK }), day === now ? Circle({ stroke: INK, lineWidth: 2, width: 32, height: 32 }) : null,
        lv ? Icon(TIERS[lv].icon, { font: 17, style: "fill", color: DARK }) : null),
      t(sayDay(day, ctx.locale, { weekday: "narrow" }), 13, day === now ? "semibold" : "regular", { color: day === now ? INK : MUTED, label: sayDay(day, ctx.locale, { weekday: "long" }) + ", " + num(ctx, v) + " steps, " + TIERS[lv].name }))];
  }));
}

widget = {
  layout: 2,
  initialState: { log: {}, undo: {} },
  refreshMinutes: 720,
  timeline(ctx) { return midnights(ctx.now); },
  actions: {
    add(ctx, a) {
      const s = ctx.state, k = keyOf(todayDay(ctx)), by = a?.by ?? 1000;
      s.log[k] = Math.min(199999, today(ctx) + by);
      s.undo = { [k]: [...(s.undo?.[k] ?? []), by].slice(-10) };
      s.log = Object.fromEntries(Object.entries(s.log).sort().slice(-60));
    },
    undo(ctx) {
      const s = ctx.state, k = keyOf(todayDay(ctx)), list = s.undo?.[k] ?? [];
      if (!list.length) return;
      s.log[k] = Math.max(0, today(ctx) - list[list.length - 1]);
      s.undo = { [k]: list.slice(0, -1) };
    },
  },
  render(ctx) {
    const n = today(ctx), lv = levelOf(n), f = ctx.family, W = ctx.width, gap = Spacer({ minLength: 8 });
    const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: ACCENT, color: INK, lineGap: 3, padding: 4, design: "rounded", ...FULL, align: "leading", spacing: 0 };
    const tierWord = t(TIERS[lv].name, 15, "semibold", { color: lv ? TIERS[lv].color : GRAY, fixedSize: true });
    const value = (font, unit) => t(num(ctx, n) + (unit ? " steps" : ""), font, "bold", { contentTransition: "numericText", accentable: true, minScale: 0.8, ...LEFT });
    if (f === "small") {
      return VStack(root,
        HStack({ spacing: 4 }, second("Steps", 15, LEFT), tierWord),
        VStack({ spacing: 2 }, value(28, false)), gap,
        xpBar(n, W - 40, 10), gap,
        row([stepBtn(ctx, 1000, true), undo(ctx)]));
    }
    if (f === "medium") {
      return VStack(root,
        HStack({ spacing: 12, align: "top" },
          VStack({ align: "leading", spacing: 2, ...LEFT }, second(TIERS[lv].name + " · " + toNext(ctx, n), 15, { minScale: 0.85, ...LEFT }), value(28, true)),
          ZStack({ label: tierLine(n), margin: { top: -2 } }, badge(lv, 52, 28))), gap,
        xpBar(n, W - 40, 10), gap,
        row([...STEPS.map((by, i) => stepBtn(ctx, by, i === 1)), undo(ctx)]));
    }
    const big = f === "extraLarge", now = todayDay(ctx);
    const markOf = day => (stepsOn(ctx, day) >= TIERS[2].at ? true : day === now ? undefined : false);
    const run = streak(markOf, now);
    const best = Math.max(n, ...Object.values(ctx.state.log));
    return VStack(root,
      HStack({ spacing: 12, align: "top" },
        VStack({ align: "leading", spacing: 2, ...LEFT }, second(tierLine(n)), value(34, true), second(toNext(ctx, n), 15, { padding: { top: 4 } })),
        badge(lv, 56, 28)),
      Spacer({ minLength: 12 }), xpBar(n, W - 40, 12), Spacer({ minLength: 12 }),
      ladder(ctx, n, big ? 36 : 30), gap,
      big ? [t("This week", 17, "semibold", { ...LEFT, padding: { bottom: 12 } }), week(ctx), Spacer({ minLength: 12 }),
        HStack({ spacing: 8 }, t(run ? run + (run === 1 ? " day" : " days") + " at Cat or up" : "Cat streak starts at 5K", 15, "semibold", LEFT),
          second("Best " + num(ctx, best), 15, { fixedSize: true })), gap] : null,
      row([...STEPS.map((by, i) => stepBtn(ctx, by, i === 1)), undo(ctx)]));
  },
  // Lock Screen sizes: Circle, Rectangle and Top line, republished so the iPhone finds them.
  lockScreen: {
    circular: ctx => { const n = today(ctx), lv = levelOf(n), top = lv === TIERS.length - 1;
      return Gauge({ value: top ? 1 : n - TIERS[lv].at, max: top ? 1 : TIERS[lv + 1].at - TIERS[lv].at, valueLabel: "Lv" + lv, label: "Steps", style: "circularCapacity" }); },
    rectangular: ctx => { const n = today(ctx), lv = levelOf(n), top = lv === TIERS.length - 1;
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        Text("Steps · " + TIERS[lv].name, { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(num(ctx, n) + " steps", { font: 15, lineLimit: 1, minScale: 0.6 }),
        Progress({ value: top ? 1 : n - TIERS[lv].at, total: top ? 1 : TIERS[lv + 1].at - TIERS[lv].at })); },
    inline: ctx => Text(num(ctx, today(ctx)) + " steps · " + TIERS[levelOf(today(ctx))].name, { lineLimit: 1 }),
  },
  control: ctx => ({ title: "Add 1,000", value: short(today(ctx)) + " steps", icon: "person-simple-walk", action: "add", args: { by: 1000 } }),
};
