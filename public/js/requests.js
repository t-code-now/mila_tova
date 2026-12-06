// "Request a board" form: the questions, validation, the formatted message and the email.
// Every request is also saved for the site owner (manager page → "📥 בקשות ללוחות").
import { CONFIG } from './config.js';

export const GROUP_TYPES = ['בית ספר', 'גן / מעון', 'אולפנה / ישיבה', 'חברה / עסק', 'ארגון / עמותה', 'קהילה / בית כנסת', 'משפחה / חברים', 'אדם פרטי', 'אחר'];
export const AGES = ['עד 18', '18–30', '31–45', '46–60', '61 ומעלה'];
export const SIZES = ['עד 10', '10–30', '30–100', 'יותר מ־100'];
export const CODE_CHOICES = ['כן, עם קוד כניסה', 'לא, פתוח לכל מי שיש לו קישור', 'עוד לא יודע/ת'];
export const HEARD = ['מחבר/ה או עמית/ה', 'וואטסאפ', 'פייסבוק / אינסטגרם', 'ראיתי לוח קיים', 'אחר'];

// [key, label, emoji, required, max length]
export const FIELDS = [
  ['name', 'שם פרטי ומשפחה', '👤', true, 60],
  ['org', 'ארגון / בית ספר / חברה / אדם פרטי', '🏫', true, 80],
  ['orgType', 'סוג הקבוצה', '🏷️', true, 30],
  ['city', 'עיר / יישוב', '📍', false, 40],
  ['role', 'תפקיד בצוות', '💼', true, 60],
  ['age', 'גיל', '🎂', false, 20],
  ['phone', 'טלפון', '📱', true, 20],
  ['email', 'מייל', '✉️', true, 80],
  ['size', 'כמה אנשים בערך', '👥', false, 20],
  ['boardName', 'שם רצוי ללוח', '🪧', false, 60],
  ['wantsCode', 'קוד כניסה ללוח', '🔑', false, 40],
  ['why', 'למה אני רוצה לוח מילה טובה', '💬', true, 600],
  ['heard', 'איך שמעתי עלינו', '📣', false, 40],
];

export function cleanRequest(raw) {
  const out = {};
  for (const [key, label, , required, max] of FIELDS) {
    let v = typeof raw[key] === 'string' ? raw[key].normalize('NFC').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim() : '';
    if (key !== 'why') v = v.replace(/\s+/g, ' ');
    if ([...v].length > max) v = [...v].slice(0, max).join('');
    if (required && !v) throw Object.assign(new Error(`חסר: ${label}`), { field: key });
    out[key] = v;
  }
  const digits = out.phone.replace(/[^\d+]/g, '');
  if (!/^(\+?972|0)\d{8,9}$/.test(digits)) throw Object.assign(new Error('מספר הטלפון לא נראה תקין'), { field: 'phone' });
  out.phone = digits;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(out.email)) throw Object.assign(new Error('כתובת המייל לא נראית תקינה'), { field: 'email' });
  return out;
}

const when = (t) => new Intl.DateTimeFormat('he-IL', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Jerusalem' }).format(t);

// The message, exactly as it arrives by email and WhatsApp.
export function formatRequest(r, createdAt = Date.now()) {
  const lines = ['🌟 בקשת יצירת לוח מילים טובות:', ''];
  for (const [key, label, emoji] of FIELDS) {
    if (!r[key]) continue;
    if (key === 'why') lines.push('', `${emoji} ${label}:`, r[key], '');
    else lines.push(`${emoji} ${label}: ${r[key]}`);
  }
  lines.push(`🕒 נשלח: ${when(createdAt)}`);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

export const whatsappLink = (text) => (CONFIG.requests?.whatsapp ? `https://wa.me/${CONFIG.requests.whatsapp}?text=${encodeURIComponent(text)}` : '');

// Email to the site owner through Web3Forms (the owner's address is kept by Web3Forms, not in this code).
export async function emailRequest(r, text) {
  const key = CONFIG.requests?.web3formsKey;
  if (!key) return false;
  const res = await fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      access_key: key,
      subject: `🌟 בקשת יצירת לוח מילים טובות – ${r.name} (${r.org})`,
      from_name: 'מילה טובה – כח גדול!',
      replyto: r.email,
      message: text,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return !!data.success;
}
