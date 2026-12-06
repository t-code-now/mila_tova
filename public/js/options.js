// Shared options — imported by both the browser app and the server (for validation).

export const LIMITS = {
  text: 400,
  person: 40,
  boardName: 60,
  notesPerDay: 600,
};

// Note colors. `bg` may be a plain color or a CSS gradient. `ink` is the text color.
export const COLORS = [
  { id: 'lemon', name: 'לימון', bg: '#fff59d', ink: '#3a3200' },
  { id: 'sun', name: 'שמש', bg: '#ffe066', ink: '#3a2d00' },
  { id: 'peach', name: 'אפרסק', bg: '#ffd6a5', ink: '#4a2600' },
  { id: 'orange', name: 'תפוז', bg: '#ffb86b', ink: '#4a2100' },
  { id: 'coral', name: 'אלמוג', bg: '#ff9e8f', ink: '#4a0f05' },
  { id: 'rose', name: 'ורוד', bg: '#ffc2d1', ink: '#4a0f22' },
  { id: 'bubblegum', name: 'מסטיק', bg: '#ff8fc8', ink: '#4a0028' },
  { id: 'lilac', name: 'לילך', bg: '#efe2ff', ink: '#2d1b4e' },
  { id: 'lavender', name: 'לבנדר', bg: '#d4bfff', ink: '#2a1250' },
  { id: 'grape', name: 'ענבים', bg: '#b79cf0', ink: '#1f0a45' },
  { id: 'sky', name: 'שמיים', bg: '#cfe8ff', ink: '#0b2a4a' },
  { id: 'blue', name: 'כחול', bg: '#90c2ff', ink: '#06203d' },
  { id: 'aqua', name: 'אקווה', bg: '#b4f5f0', ink: '#033b37' },
  { id: 'teal', name: 'טורקיז', bg: '#7fdcd0', ink: '#023530' },
  { id: 'mint', name: 'מנטה', bg: '#e3f7dc', ink: '#123d12' },
  { id: 'lime', name: 'ליים', bg: '#d9f99d', ink: '#253a00' },
  { id: 'leaf', name: 'עלה', bg: '#a7e3a1', ink: '#0f3a0b' },
  { id: 'sand', name: 'חול', bg: '#f3e5c8', ink: '#3d2c0c' },
  { id: 'cream', name: 'שמנת', bg: '#fffaf0', ink: '#3b3127' },
  { id: 'cloud', name: 'ענן', bg: '#eef1f5', ink: '#1f2933' },
  { id: 'kraft', name: 'קראפט', bg: '#d6ad7f', ink: '#33200d' },
  { id: 'chalk', name: 'לוח גיר', bg: '#2f4a3a', ink: '#f6f7f0' },
  { id: 'night', name: 'לילה', bg: '#2b2d42', ink: '#fdf6e3' },
  { id: 'navy', name: 'כחול עמוק', bg: '#1d3557', ink: '#f1faee' },
  { id: 'forest', name: 'יער', bg: '#2d6a4f', ink: '#fefae0' },
  { id: 'berry', name: 'פטל', bg: '#9d174d', ink: '#fff0f6' },
  { id: 'sunset', name: 'שקיעה', bg: 'linear-gradient(135deg,#ffd29d 0%,#ff9a9e 100%)', ink: '#4a1010' },
  { id: 'rainbow', name: 'קשת', bg: 'linear-gradient(135deg,#ffadad,#ffd6a5,#fdffb6,#caffbf,#9bf6ff,#bdb2ff)', ink: '#2b2140' },
  { id: 'ocean', name: 'אוקיינוס', bg: 'linear-gradient(135deg,#a1c4fd 0%,#c2e9fb 100%)', ink: '#0b2a4a' },
  { id: 'cotton', name: 'צמר גפן', bg: 'linear-gradient(135deg,#fbc2eb 0%,#a6c1ee 100%)', ink: '#2d1b4e' },
  { id: 'spring', name: 'אביב', bg: 'linear-gradient(135deg,#e2fc9a 0%,#96e6a1 100%)', ink: '#123d12' },
  { id: 'gold', name: 'זהב', bg: 'linear-gradient(135deg,#f6d365 0%,#fda085 100%)', ink: '#3d1f00' },
  { id: 'aurora', name: 'זוהר צפוני', bg: 'linear-gradient(135deg,#43cea2 0%,#185a9d 100%)', ink: '#ffffff' },
  { id: 'galaxy', name: 'גלקסיה', bg: 'linear-gradient(135deg,#5b2a86 0%,#1a0b3a 100%)', ink: '#ffe8f6' },
];

// Fonts (all from Google Fonts, all support Hebrew).
// `scale` compensates for fonts that are visually narrower/wider than average.
export const FONTS = [
  { id: 'rubik', name: 'רוביק', family: "'Rubik', sans-serif", scale: 1 },
  { id: 'playpen', name: 'כתב יד', family: "'Playpen Sans Hebrew', 'Rubik', cursive", scale: 0.95 },
  { id: 'karantina', name: 'קרנטינה', family: "'Karantina', 'Rubik', cursive", scale: 1.45 },
  { id: 'amatic', name: 'אמטיק', family: "'Amatic SC', 'Rubik', cursive", scale: 1.35 },
  { id: 'solitreo', name: 'סוליטריאו', family: "'Solitreo', 'Rubik', cursive", scale: 1.1 },
  { id: 'varela', name: 'עגול', family: "'Varela Round', 'Rubik', sans-serif", scale: 1 },
  { id: 'secular', name: 'סקולר', family: "'Secular One', 'Rubik', sans-serif", scale: 1 },
  { id: 'suez', name: 'סואץ', family: "'Suez One', 'Rubik', serif", scale: 1 },
  { id: 'fredoka', name: 'פרדוקה', family: "'Fredoka', 'Rubik', sans-serif", scale: 1 },
  { id: 'heebo', name: 'היבו', family: "'Heebo', 'Rubik', sans-serif", scale: 1 },
  { id: 'miriam', name: 'מרים', family: "'Miriam Libre', 'Rubik', sans-serif", scale: 0.95 },
  { id: 'frank', name: 'פרנק רוהל', family: "'Frank Ruhl Libre', 'Rubik', serif", scale: 1.05 },
  { id: 'david', name: 'דוד', family: "'David Libre', 'Rubik', serif", scale: 1.05 },
  { id: 'bona', name: 'בונה נובה', family: "'Bona Nova', 'Rubik', serif", scale: 1 },
  { id: 'rashi', name: 'רש״י', family: "'Noto Rashi Hebrew', 'Rubik', serif", scale: 1 },
];

export const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;700&family=Playpen+Sans+Hebrew:wght@400;600' +
  '&family=Karantina:wght@400;700&family=Amatic+SC:wght@400;700&family=Solitreo&family=Varela+Round' +
  '&family=Secular+One&family=Suez+One&family=Fredoka:wght@400;600&family=Heebo:wght@400;700' +
  '&family=Miriam+Libre:wght@400;700&family=Frank+Ruhl+Libre:wght@400;700&family=David+Libre:wght@400;700' +
  '&family=Bona+Nova:wght@400;700&family=Noto+Rashi+Hebrew:wght@400;700&display=swap';

// One-tap emojis shown above the text box.
export const QUICK_EMOJIS = [
  '❤️', '🥰', '😍', '🤗', '👏', '🙌', '💪', '🌟', '✨', '🔥', '🏆', '💯',
  '🎉', '🌈', '🌻', '🌸', '🙏', '👍', '😊', '🤩', '💐', '🍀', '🎁', '📚',
  '🍎', '✏️', '🧠', '💡', '🚀', '🫶', '💛', '💜',
];

// Curated categories (work even without the full emoji picker, which has all ~1,900 emoji).
export const EMOJI_GROUPS = [
  { name: 'חיוכים ושמחה', items: ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '☺️', '😚', '😙', '🥲', '😋', '😛', '😜', '🤪', '😝', '🤑', '😌', '😎', '🤓', '🥳', '🤠', '🥹', '😺', '😸', '😹', '😻', '😽'] },
  { name: 'פרצופים מיוחדים', items: ['🫠', '🤗', '🤭', '🫢', '🫣', '🤫', '🤔', '🫡', '🤐', '🤨', '😏', '🙄', '😬', '🫨', '😶‍🌫️', '🫥', '😴', '🤤', '🥴', '😵‍💫', '🤯', '🥸', '🧐', '😮', '😲', '😳', '🥺', '😢', '😭', '😱', '🥱', '😤', '🤡', '👻', '👽', '🤖', '🙈', '🙉', '🙊', '😼', '🙀'] },
  { name: 'לבבות', items: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🤎', '🖤', '🤍', '🩷', '🩵', '🩶', '💖', '💗', '💓', '💞', '💕', '💘', '💝', '💟', '❣️', '❤️‍🔥', '❤️‍🩹', '💌', '💋', '🫶', '😘', '🥰', '😻', '💑'] },
  { name: 'ידיים', items: ['👏', '🙌', '👍', '💪', '🙏', '🤝', '🫶', '👐', '🤲', '✌️', '🤞', '🫰', '🤟', '🤘', '🤙', '👌', '🤌', '🤏', '👋', '🤚', '✋', '🖐️', '🖖', '🫱', '🫲', '👊', '✊', '🤛', '🤜', '☝️', '👆', '👉', '👈', '👇', '🫵', '✍️', '💅', '🦾'] },
  { name: 'כל הכבוד', items: ['🏆', '🥇', '🥈', '🥉', '🎖️', '🏅', '👑', '💯', '✅', '☑️', '✔️', '⭐', '🌟', '✨', '💫', '🔥', '⚡', '🚀', '💎', '🎯', '📈', '🆒', '🆙', '💡', '🧠', '🦸', '🦸‍♀️', '🦸‍♂️'] },
  { name: 'חגיגה', items: ['🎉', '🎊', '🥳', '🎈', '🎁', '🎂', '🍰', '🧁', '🍾', '🥂', '🎶', '🎵', '🪅', '🎆', '🎇', '🌠', '🪄', '🏁', '🎀', '🕺', '💃', '🙆', '🤸', '🎤', '🎸', '🥁', '🎺', '🪩'] },
  { name: 'חיות חמודות', items: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐤', '🦄', '🐝', '🦋', '🐞', '🐢', '🐬', '🐳', '🦒', '🐘', '🦔', '🦥', '🦦', '🐙', '🦩'] },
  { name: 'טבע', items: ['🌈', '☀️', '🌤️', '⛅', '🌙', '⭐', '🌻', '🌸', '🌺', '🌷', '🌹', '💐', '🌼', '🪻', '🍀', '🌱', '🌿', '🌳', '🌴', '🌵', '🍁', '🌊', '❄️', '☃️', '🕊️', '🌍', '🏔️', '🌅'] },
  { name: 'בית ספר', items: ['📚', '📖', '✏️', '🖍️', '📝', '📐', '📏', '🎒', '🍎', '🧠', '💡', '🔬', '🧪', '🎨', '🖌️', '🧮', '🌍', '🏫', '👩‍🏫', '👨‍🏫', '🧑‍🎓', '🎓', '⏰', '☕', '📎', '🗂️', '💻', '🔔'] },
  { name: 'מתוקים', items: ['🍫', '🍬', '🍭', '🍩', '🍪', '🍦', '🍨', '🍓', '🍒', '🍉', '🍇', '🍌', '🥐', '🥨', '🍕', '🍿', '🧃', '🥤', '🍵', '☕', '🍯', '🥞', '🧇', '🍮', '🎂', '🧁', '🍰', '🥧'] },
  { name: 'יהדות וישראל', items: ['🇮🇱', '✡️', '🕎', '🕯️', '🍷', '🍞', '📜', '🙏', '🕍', '🍯', '🍏', '🌾', '🫒', '🍇', '🌙', '⭐', '🎺', '💙', '🤍', '🕊️', '🌅', '🏔️', '🌊', '🏜️'] },
];

// Animated 3D stickers (Microsoft Fluent Emoji Animated, MIT). Stored on a note as "f:<emoji>".
export const STICKERS_3D = ['🥰', '😍', '🤩', '🥳', '🤗', '😎', '😇', '😂', '🤣', '😁', '😊', '☺️', '😆', '🥹', '😋', '😜', '🤪', '🤭', '🫠', '🤓', '🧐', '🤠', '🥸', '🤯', '🤔', '🤤', '😴', '🥺', '😻', '🙈', '👻', '🤖', '👏', '🙌', '💪', '🙏', '👍', '✌️', '🫶', '🤝', '👌', '🤟', '✍️', '👋', '❤️', '💖', '💛', '💜', '💙', '💚', '🧡', '💗', '💞', '💝', '❤️‍🔥', '💌', '🎉', '🎂', '🔥', '🌟', '⭐', '💯', '🚀', '🧠', '☕', '🌈', '☀️', '🦄', '🐶', '🐱', '🦊', '🐼', '🦋', '🐣', '🧸'];

// Classic animated stickers (Google Noto Animated Emoji, CC BY 4.0). Stored on a note as "n:<emoji>".
export const STICKERS = [
  '', '🥰', '😍', '🤩', '🥳', '🤗', '😎', '😇', '😂', '🤣', '😁', '😊', '🥹', '😋', '😜', '🤪', '🤭', '🫡',
  '🫠', '🤓', '🧐', '🤠', '🥸', '🤯', '😴', '🥺', '😻', '🙈', '👻', '🤖',
  '👏', '🙌', '💪', '🙏', '👍', '🫶', '❤️', '💖', '💛', '💜', '🔥', '✨', '🌟', '💥',
  '🎉', '🎊', '🎈', '🎁', '🌈', '🌹', '💐', '🍀', '🏆', '🥇', '👑', '💯', '🚀', '💡', '🧠',
  '📚', '☕', '🦄', '🐶', '🐱', '🦊', '🐼', '🦋',
];
