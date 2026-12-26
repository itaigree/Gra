const CACHE_NAME = 'shir-shel-yom-cache-v6'; // שינינו את שם הגרסה כדי לאלץ את הדפדפן לנקות את הישנה
// הטקסטים של הפרקים (התשובות של Sefaria) נשמרים בנפרד. השם אינו מתחיל ב-'shir-shel-yom-cache-', ולכן גרסה חדשה לא
// מוחקת אותם. אותו שם כתוב ב-index.html
const TEXTS_CACHE = 'shir-shel-yom-texts';

const urlsToCache = [
  './',
  './index.html',
  './gra-logic.js?v=af2c54fa', // כמו ב-index.html
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// הספריות שהאפליקציה טוענת מאתרים אחרים (אותן כתובות כמו ב-index.html), כדי שתיפתח באופליין כבר מהפעם הראשונה.
// אם אחת מהן לא נטענת עכשיו ההתקנה לא נכשלת בגללה; היא תישמר בפעם הבאה שהאפליקציה תיפתח.
const externalUrls = [
  ['https://unpkg.com/react@18.3.1/umd/react.production.min.js', 'cors'],
  ['https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js', 'cors'],
  ['https://unpkg.com/@babel/standalone@8.0.9/babel.min.js', 'cors'],
  ['https://cdn.tailwindcss.com', 'no-cors']
];

// דף האפליקציה עצמו (/Gra/)
const APP_PAGE = new URL('./', self.location).href;

self.addEventListener('install', event => {
  self.skipWaiting(); // כופה על העובד החדש להשתלט מיד על האפליקציה ולא לחכות
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        return Promise.all([
          cache.addAll(urlsToCache),
          ...externalUrls.map(([url, mode]) => fetch(new Request(url, { mode }))
            .then(response => (response.ok || response.type === 'opaque') && cache.put(url, response))
            .catch(() => {}))
        ]);
      })
  );
});

const isText = url => url.startsWith('https://www.sefaria.org/api/texts/');

// האם יש בתשובה פסוקים. גם תשובה תקינה של השרת יכולה להיות הודעת שגיאה או רשימה ריקה, ואותה לא שומרים
const hasVerses = response => response.clone().json()
  .then(({ he }) => [].concat(he).some(verse => typeof verse === 'string' && verse.trim() !== ''))
  .catch(() => false);

// בגרסאות קודמות הטקסטים נשמרו יחד עם כל השאר: מעבירים אותם, ורק אחר כך מוחקים את הזיכרון הישן
const moveTexts = async cacheName => {
  const [old, texts] = await Promise.all([caches.open(cacheName), caches.open(TEXTS_CACHE)]);
  for (const request of await old.keys()) {
    if (!isText(request.url) || await texts.match(request, { ignoreVary: true })) continue;
    const response = await old.match(request, { ignoreVary: true });
    if (response && await hasVerses(response)) await texts.put(request, response);
  }
};

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          // מוחק כל זיכרון ישן של האפליקציה הזו שאינו הגרסה הנוכחית (אם העברת הטקסטים נכשלה הוא נשאר, עד הגרסה הבאה)
          // הזיכרון משותף לכל האפליקציות ב-itaigree.github.io, לכן לא נוגעים בזיכרון של אפליקציות אחרות
          if (cacheName.startsWith('shir-shel-yom-cache-') && cacheName !== CACHE_NAME) {
            return moveTexts(cacheName).then(() => caches.delete(cacheName)).catch(() => {});
          }
        })
      );
    }).then(() => self.clients.claim()) // מחיל את העדכון מיד על כל החלונות הפתוחים
  );
});

// טקסט של פרק: עותק שמור מוצג מיד, והתשובה מהאינטרנט מעדכנת אותו לפעם הבאה. בלי עותק מחכים לאינטרנט.
// נשמרת רק תשובה שיש בה פסוקים, ותשובה לבקשה ישנה שהגיעה באיחור לא מחליפה תשובה לבקשה חדשה ממנה.
let textRequests = 0;
const lastSaved = new Map();
const answerText = event => {
  const { request } = event;
  const number = ++textRequests;
  const saveText = async response => {
    if (!response.ok || !(await hasVerses(response)) || number < (lastSaved.get(request.url) || 0)) return;
    lastSaved.set(request.url, number);
    await (await caches.open(TEXTS_CACHE)).put(request, response);
  };
  const network = fetch(request).then(response => saveText(response.clone()).catch(() => {}).then(() => response));
  const saved = caches.open(TEXTS_CACHE).then(cache => cache.match(request, { ignoreVary: true })).catch(() => {});
  event.respondWith(saved.then(copy => copy || network));
  event.waitUntil(network.catch(() => {}));
};

// כמה מחכים לאינטרנט כשיש עותק שמור. קליטה חלשה לא נכשלת, היא פשוט לא עונה, ובלי הגבלה האפליקציה נשארת דף לבן.
const NETWORK_WAIT_MS = 3000;
// אחרי שחיכינו פעם אחת לשווא, בזמן הזה עונים מיד מהעותק השמור: פתיחה של האפליקציה היא כמה שלבים (דף, ספריות, גופנים),
// ובלי זה מחכים מחדש בכל שלב. תשובה מהירה מהאינטרנט מחזירה את ההמתנה הרגילה.
const SLOW_NETWORK_MS = 60 * 1000;
let slowUntil = 0;

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (isText(request.url)) return answerText(event);
  // דף האפליקציה נשמר תמיד תחת './', גם כשהוא נפתח מקישור עם פרמטרים (למשל ?fbclid=...)
  const url = new URL(request.url);
  const page = url.origin + url.pathname;
  const isAppPage = request.mode === 'navigate' && (page === APP_PAGE || page === APP_PAGE + 'index.html');
  const cacheKey = isAppPage ? './' : request;
  // רק מהזיכרון של האפליקציה הזו, לא של אפליקציות אחרות באותו אתר. ignoreVary: אתר שמוסיף Vary (למשל Vary: Origin)
  // לא ימנע שימוש בעותק ששמרנו בהתקנה
  const fromCache = () => caches.open(CACHE_NAME).then(cache => cache.match(cacheKey, { ignoreVary: true }));

  // אסטרטגיית Network First: תמיד נסה להביא מהאינטרנט קודם כדי לקבל עדכונים
  const started = Date.now();
  let arrived = false;
  const network = fetch(request)
      .then(response => {
        if (response.status >= 400) {
          // שגיאת שרת (למשל 404 או 500): עדיף העותק השמור, אם יש כזה
          return fromCache().then(cached => cached || response);
        }
        // אם הצלחנו להביא מהאינטרנט, נשמור עותק חדש בזיכרון למקרה שנהיה באופליין אחר כך.
        // שומרים גם את מה שמגיע מאתרים אחרים (React, Babel, Tailwind, גופנים) -
        // בלעדיהם האפליקציה נפתחת באופליין כדף לבן. תשובה opaque (בלי CORS) אי אפשר לבדוק אם היא תקינה,
        // ולכן היא נשמרת רק אם עוד אין עותק.
        if (response.ok || response.type === 'opaque') {
          // עונים רק אחרי שהעותק נשמר, כלומר כשהתשובה הגיעה כולה: בקליטה חלשה היא יכולה גם להיתקע באמצע.
          const responseToCache = response.clone();
          return caches.open(CACHE_NAME).then(cache => response.type === 'opaque'
            ? cache.match(cacheKey, { ignoreVary: true }).then(cached => cached || cache.put(cacheKey, responseToCache))
            : cache.put(cacheKey, responseToCache)).catch(() => {}).then(() => response);
        }
        return response;
      })
      .catch(() => {
        // אם ה-fetch נכשל (אין אינטרנט), נביא את מה ששמור בזיכרון
        return fromCache().then(cached => cached || Response.error());
      })
      .then(response => {
        arrived = true;
        if (Date.now() - started < NETWORK_WAIT_MS) slowUntil = 0;
        return response;
      });

  // האינטרנט לא ענה בזמן: העותק השמור, אם יש. אם אין, ממשיכים לחכות.
  const savedCopy = new Promise(resolve => setTimeout(resolve, started < slowUntil ? 0 : NETWORK_WAIT_MS))
    .then(() => arrived ? null : fromCache())
    .then(cached => {
      if (!cached || arrived) return network;
      slowUntil = Date.now() + SLOW_NETWORK_MS;
      return cached;
    })
    .catch(() => network);

  event.respondWith(Promise.race([network, savedCopy]));
  event.waitUntil(network); // תשובה שמגיעה באיחור עדיין מעדכנת את העותק השמור
});
