// Shabbat: every board closes from Friday 12:00 until Sunday 07:00 (the board's time zone,
// Israel by default) and shows a "Shabbat Shalom" screen with two lit candles.
// The Firestore rules block writing in the same window (see shabbatNow() in firestore.rules).

export const SHABBAT = {
  startDay: 5, startHour: 12, // Friday 12:00
  endDay: 0, endHour: 7, //      Sunday 07:00
  style: 'bare', // 'holders' = candles in silver candlesticks, 'bare' = candles without candlesticks
};

const fmt = new Map();
function partsIn(tz, d) {
  let f = fmt.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hourCycle: 'h23' });
    fmt.set(tz, f);
  }
  const o = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday), hour: +o.hour };
}

export function isShabbat(tz = 'Asia/Jerusalem', now = new Date()) {
  let day;
  let hour;
  try {
    ({ day, hour } = partsIn(tz, now));
  } catch {
    ({ day, hour } = partsIn('Asia/Jerusalem', now));
  }
  if (day === SHABBAT.startDay) return hour >= SHABBAT.startHour;
  if (day === 6) return true;
  if (day === SHABBAT.endDay) return hour < SHABBAT.endHour;
  return false;
}

// The screen itself (markup; styles are in css/style.css under .shabbat-screen).
export function shabbatScreen() {
  const candle = `
    <div class="sh-candle">
      <div class="sh-halo"></div>
      <div class="sh-wax">
        <div class="sh-flame-wrap"><div class="sh-flame"></div></div>
        <div class="sh-wick"></div>
        <span class="sh-drip d1"></span><span class="sh-drip d2"></span>
      </div>
      <div class="sh-holder"><div class="sh-cup"></div><div class="sh-stem"></div><div class="sh-knot"></div><div class="sh-foot"></div></div>
    </div>`;
  const el = document.createElement('section');
  el.className = 'shabbat-screen';
  el.setAttribute('aria-label', 'שבת שלום');
  el.innerHTML = `
    <div class="sh-candles ${SHABBAT.style === 'bare' ? 'bare' : ''}" aria-hidden="true">${candle}${candle}</div>
    <h1 class="sh-greeting">שבת שלום</h1>
    <p class="sh-back">נחזור לחיזוקים ואור ביום ראשון ☀️</p>
    <p class="sh-when">הלוח ייפתח שוב ביום ראשון ב־07:00</p>
    <div class="sh-brand">מילה טובה – כח גדול!</div>`;
  return el;
}
