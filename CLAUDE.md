# מילה טובה – כח גדול!

## כלל עבודה (חובה)
**לא מעלים שום שינוי בלי אישור מראש של תמיר.** בכל בקשה:
1. מכינים את השינוי מקומית בלבד – בלי commit/push (push לענף הראשי מעלה אוטומטית לאתר).
2. מציגים תצוגה: צילומי מסך (מחשב + טלפון), ולשינוי עם תנועה/אינטראקציה גם עמוד תצוגה מקדימה חי (Artifact).
3. מחכים לאישור מפורש ("מאשר") או לתיקונים.
4. רק אחרי האישור: commit, push, ווידוא שההעלאה ל-GitHub Pages הצליחה.

זה חל גם על שינויים קטנים (טקסט, צבע) וגם על `firestore.rules` – את הכללים תמיר מפרסם בעצמו ב-Firebase, אבל קודם מציגים לו מה משתנה ולמה.

## הפרויקט בקצרה
- אתר סטטי (HTML/CSS/JS, RTL) ב-`public/`, מתפרסם ל-GitHub Pages דרך `.github/workflows/pages.yml` בכל push לענף הראשי: https://t-code-now.github.io/mila_tova/
- נתונים: Firebase (Firestore + Authentication). `public/js/backend/firebase.js`; כללי אבטחה ב-`firestore.rules`.
- `public/js/backend/local.js` – שכבת נתונים בדפדפן בלבד, לתצוגות מקדימות ולבדיקות (`config.js`: `backend: 'local', demo: true`).
- דף ניהול פרטי ב-`#admin` – רק בעל האתר (`config/owner` ב-Firestore) יוצר ומנהל לוחות.
- שבת: כל הלוחות ננעלים משישי 12:00 עד ראשון 07:00 (`public/js/shabbat.js` + `shabbatNow()` בכללים).
- אימוג׳י: תמונות Fluent 3D ב-`public/vendor/fluent-3d/`.

## בדיקות
- `npm test` – בדיקות שכבת הנתונים המקומית.
- `npm start` – שרת מקומי ב-http://localhost:8080 לבדיקה בדפדפן (Playwright).
