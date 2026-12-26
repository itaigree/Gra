// הלוגיקה של בחירת שיר של יום לפי מנהג הגר"א, בלי React ובלי רשת.
// כולל את הלוח העברי: התאריך, החגים וראשי החודשים.
// נטען ע"י index.html (window.GraLogic) וע"י הבדיקות ב-Node (module.exports).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GraLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const REGULAR_DAYS = {
    0: { num: 'כד', chapter: 24 },
    1: { num: 'מח', chapter: 48 },
    2: { num: 'פב', chapter: 82 },
    3: { num: 'צד', chapter: 94 },
    4: { num: 'פא', chapter: 81 },
    5: { num: 'צג', chapter: 93 },
    6: { num: 'צב', chapter: 92 },
  };

  const HEBREW_DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

  const ROSH_CHODESH = { name: 'ראש חודש', num: 'קד', chapter: 104 };

  const PESACH_SEQ = [
    { num: 'קיד', chapter: 114 }, { num: 'עח', chapter: 78 }, { num: 'פ', chapter: 80 },
    { num: 'קה', chapter: 105 }, { num: 'קלה', chapter: 135 }, { num: 'סו', chapter: 66 },
  ];

  const SUKKOT_CHM_SEQ = [
    { num: 'כט', chapter: 29 }, { num: 'נ', chapter: 50 }, { num: 'צד (טז-כג)', chapter: '94.16-23' },
    { num: 'צד (א-טו)', chapter: '94.1-15' }, { num: 'פא', chapter: 81 }, { num: 'פב', chapter: 82 }
  ];

  // בחו"ל יש יום אחד פחות של חול המועד, ולכן מזמור צד נאמר כולו ביום אחד (מדריך להלכות תפילה, סידור קורן)
  const SUKKOT_CHM_SEQ_DIASPORA = [
    { num: 'כט', chapter: 29 }, { num: 'נ', chapter: 50 }, { num: 'צד', chapter: 94 },
    { num: 'פא', chapter: 81 }, { num: 'פב', chapter: 82 }
  ];

  const getHebrewNumber = (num) => {
    if (!num) return '';
    if (num === 15) return 'ט״ו';
    if (num === 16) return 'ט״ז';
    const units = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    const tens = ['', 'י', 'כ', 'ל'];
    const result = tens[Math.floor(num / 10)] + units[num % 10];
    return result.length === 1 ? result + '׳' : result.slice(0, -1) + '״' + result.slice(-1);
  };

  const getHebrewVerseNumber = (num) => {
    let str = '', n = num;
    while(n >= 400) { str += 'ת'; n -= 400; }
    if (n >= 300) { str += 'ש'; n -= 300; }
    if (n >= 200) { str += 'ר'; n -= 200; }
    if (n >= 100) { str += 'ק'; n -= 100; }
    if (n === 15) return str + 'טו';
    if (n === 16) return str + 'טז';
    const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
    const units = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    str += tens[Math.floor((n % 100) / 10)] + units[n % 10];
    return str;
  };

  const getHebrewYearString = (year) => {
    if (!year) return '';
    let y = year % 1000, str = '';
    while (y >= 400) { str += 'ת'; y -= 400; }
    if (y >= 300) { str += 'ש'; y -= 300; }
    if (y >= 200) { str += 'ר'; y -= 200; }
    if (y >= 100) { str += 'ק'; y -= 100; }
    const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
    const units = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    if (y % 100 === 15) str += 'טו';
    else if (y % 100 === 16) str += 'טז';
    else str += tens[Math.floor((y % 100) / 10)] + units[y % 10];
    const thousands = getHebrewNumber(Math.floor(year / 1000));
    if (!str) return thousands; // 6000
    return `${thousands} ${str.length > 1 ? str.slice(0, -1) + '״' + str.slice(-1) : str + '׳'}`;
  };

  const isHebrewLeapYear = (year) => (7 * year + 1) % 19 < 7;

  // חודשי השנה העברית. en הוא שם החודש כפי ש-Hebcal כותב אותו; pointed הוא השם המנוקד שבשורת התאריך
  const HEBREW_MONTHS = [
    { en: 'Tishrei', he: 'תשרי', pointed: 'תִּשְׁרֵי' },
    { en: 'Cheshvan', he: 'חשוון', pointed: 'חֶשְׁוָן' },
    { en: 'Kislev', he: 'כסלו', pointed: 'כִּסְלֵו' },
    { en: 'Tevet', he: 'טבת', pointed: 'טֵבֵת' },
    { en: "Sh'vat", he: 'שבט', pointed: 'שְׁבָט' },
    { en: 'Adar', he: 'אדר', pointed: 'אֲדָר' },
    { en: 'Adar I', he: "אדר א'", pointed: 'אֲדָר א׳' },
    { en: 'Adar II', he: "אדר ב'", pointed: 'אֲדָר ב׳' },
    { en: 'Nisan', he: 'ניסן', pointed: 'נִיסָן' },
    { en: 'Iyyar', he: 'אייר', pointed: 'אִיָּיר' },
    { en: 'Sivan', he: 'סיוון', pointed: 'סִיוָן' },
    { en: 'Tamuz', he: 'תמוז', pointed: 'תַּמּוּז' },
    { en: 'Av', he: 'אב', pointed: 'אָב' },
    { en: 'Elul', he: 'אלול', pointed: 'אֱלוּל' },
  ];

  // בשנה מעוברת יש אדר א' ואדר ב', ובשנה פשוטה רק אדר
  const getMonthsOfYear = (year) => HEBREW_MONTHS.filter(m =>
    isHebrewLeapYear(year) ? m.en !== 'Adar' : !m.en.startsWith('Adar '));
  // החודש שנבחר כפי שהוא קיים בשנה שנבחרה (הבחירה עצמה נשמרת, כך שאדר ב' חוזר כשחוזרים לשנה מעוברת)
  const monthInYear = (year, month) => isHebrewLeapYear(year)
    ? (month === 'Adar' ? 'Adar I' : month)
    : (month.startsWith('Adar ') ? 'Adar' : month);

  // תאריכים נשמרים כמחרוזת YYYY-MM-DD. new Date('YYYY-MM-DD') מתפרש כחצות UTC, ולכן getDay()/getDate()
  // המקומיים נותנים את היום הקודם מערבית ל-UTC (אמריקה). כל החישובים כאן ב-UTC ואינם תלויים באזור הזמן.
  // Date.UTC מפרש שנים 0-99 כ-1900-1999, ולכן השנה נקבעת בנפרד
  const toUtcDate = (year, month, day) => {
    const d = new Date(0);
    d.setUTCFullYear(year, month - 1, day);
    return d;
  };

  const parseDateStr = (dateStr) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const d = toUtcDate(year, month, day);
    // תאריך שאינו קיים (למשל 2026-02-30)
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
    return { year, month, day };
  };

  const formatDateStr = (year, month, day) =>
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const getDayOfWeek = (dateStr) => {
    const { year, month, day } = parseDateStr(dateStr);
    return toUtcDate(year, month, day).getUTCDay();
  };

  const addDays = (dateStr, amount) => {
    const { year, month, day } = parseDateStr(dateStr);
    const d = toUtcDate(year, month, day + amount);
    return formatDateStr(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  };

  // התאריך הלועזי של היום, לפי השעון של המכשיר
  const getCivilToday = (now = new Date()) => formatDateStr(now.getFullYear(), now.getMonth() + 1, now.getDate());

  // היום שמוצג מעצמו: היום לפי השעון המקומי; מ-18:00 ואילך מציגים כבר את השיר של מחר
  const getTodayDateStr = (now = new Date()) => {
    const today = getCivilToday(now);
    return now.getHours() >= 18 ? addDays(today, 1) : today;
  };

  const CIVIL_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

  // היום בשבוע והתאריך הלועזי, למשל 'יום חמישי, 22 באפריל 2027'
  const getCivilDateLine = (dateStr) => {
    const { year, month, day } = parseDateStr(dateStr);
    return `יום ${HEBREW_DAY_NAMES[getDayOfWeek(dateStr)]}, ${day} ב${CIVIL_MONTHS[month - 1]} ${year}`;
  };

  // המילה שאומרת איפה התאריך ביחס להיום של המכשיר
  const getRelativeDay = (dateStr, today) =>
    dateStr === today ? 'היום'
      : dateStr === addDays(today, -1) ? 'אתמול'
      : dateStr === addDays(today, 1) ? 'מחר'
      : 'לא היום';

  // המקום לפי אזור הזמן של המכשיר, לפתיחה הראשונה: האזור של ישראל, גם בשמותיו הישנים, הוא בארץ, וגם Asia/Hebron
  // ו-Asia/Gaza, שמכשיר יכול לקבוע לפי המיקום שלו. כל אזור אחר הוא בחו"ל. כשאי אפשר לדעת מה האזור: בארץ
  const ISRAEL_TIME_ZONES = ['Asia/Jerusalem', 'Asia/Tel_Aviv', 'Israel', 'Asia/Hebron', 'Asia/Gaza'];
  const isDiasporaTimeZone = (timeZone) => !!timeZone && !ISRAEL_TIME_ZONES.includes(timeZone);

  // === הלוח העברי, לפי החשבון הקבוע ===
  // מחושב כאן, בלי שרת, כדי שהאפליקציה תדע תמיד איזה יום היום, גם בלי קליטה. tests/calendar.test.mjs משווה כל יום
  // בשנים 5700-5849, בארץ ובחו"ל, לספריות של Hebcal.
  const DAY_MS = 24 * 60 * 60 * 1000;
  // מספר היום של א' בתשרי של שנת 1, כשיום 0 הוא 1.1.1970
  const HEBREW_EPOCH = -2092590;

  // הימים מתחילת המניין עד המולד של תשרי, כולל דחיית מולד זקן ודחיית לא אד"ו.
  // מחודש לחודש עוברים 29 ימים, 12 שעות ו-793 חלקים (בשעה 1080 חלקים); 12084 הם החלקים של המולד הראשון ושל מולד זקן
  const daysToMolad = (year) => {
    const monthsBefore = Math.floor((235 * year - 234) / 19);
    const day = 29 * monthsBefore + Math.floor((12084 + 13753 * monthsBefore) / 25920);
    return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
  };

  // היום של א' בתשרי, כולל שתי הדחיות שנועדו לכך שלא תהיה שנה של 356 או של 382 ימים
  const newYearDay = (year) => {
    const [before, molad, after] = [year - 1, year, year + 1].map(daysToMolad);
    const delay = after - molad === 356 ? 2 : molad - before === 382 ? 1 : 0;
    return HEBREW_EPOCH + molad + delay;
  };

  // חודשי השנה עם מספר הימים בכל אחד. רק חשוון וכסלו משתנים משנה לשנה, לפי אורך השנה (353-355 או 383-385)
  const FULL_MONTHS = ['Tishrei', "Sh'vat", 'Adar I', 'Nisan', 'Sivan', 'Av'];
  const getMonthLengths = (year) => {
    const lastDigit = (newYearDay(year + 1) - newYearDay(year)) % 10; // 3, 4 או 5
    return getMonthsOfYear(year).map(({ en }) => {
      const isFull = en === 'Cheshvan' ? lastDigit === 5 : en === 'Kislev' ? lastDigit !== 3 : FULL_MONTHS.includes(en);
      return { hm: en, days: isFull ? 30 : 29 };
    });
  };

  // התאריך העברי של תאריך לועזי: { hy, hm, hd }, למשל { hy: 5787, hm: 'Kislev', hd: 3 }
  const getHebrewDate = (dateStr) => {
    const { year, month, day } = parseDateStr(dateStr);
    const dayNumber = toUtcDate(year, month, day).getTime() / DAY_MS;
    let hy = year + 3760;
    if (dayNumber >= newYearDay(hy + 1)) hy++;
    let hd = dayNumber - newYearDay(hy) + 1;
    for (const { hm, days } of getMonthLengths(hy)) {
      if (hd <= days) return { hy, hm, hd };
      hd -= days;
    }
  };

  // התאריך הלועזי של תאריך עברי. ל' בחודש של 29 יום הוא היום האחרון של החודש.
  // null כשהתאריך מחוץ לשנים שהאפליקציה יודעת להציג
  const getCivilDate = (hy, hm, hd) => {
    let dayNumber = newYearDay(hy) - 1;
    for (const { hm: name, days } of getMonthLengths(hy)) {
      if (name === hm) {
        const d = new Date((dayNumber + Math.min(hd, days)) * DAY_MS);
        const dateStr = formatDateStr(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
        return parseDateStr(dateStr) && dateStr;
      }
      dayNumber += days;
    }
    return null;
  };

  // שורת התאריך העברי, למשל ג׳ כִּסְלֵו תשפ״ז
  const getHebrewDateLine = (dateStr) => {
    const { hy, hm, hd } = getHebrewDate(dateStr);
    const thousands = Math.floor(hy / 1000);
    const letters = getHebrewVerseNumber(hy % 1000);
    const year = (thousands === 5 ? '' : getHebrewVerseNumber(thousands) + '׳') +
      (letters.length > 1 ? letters.slice(0, -1) + '״' + letters.slice(-1) : letters && letters + '׳');
    return `${getHebrewNumber(hd)} ${HEBREW_MONTHS.find(m => m.en === hm).pointed} ${year}`;
  };

  // אירועי היום שהאפליקציה מגיבה להם (ראשי חודשים וחגים), באותם שמות ובאותה צורה ש-Hebcal מחזיר אותם
  const getDayEvents = (dateStr, isDiaspora) => {
    const { hy, hm, hd } = getHebrewDate(dateStr);
    const roman = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
    const cholHamoed = (day) => day >= (isDiaspora ? 3 : 2) && day <= 6 ? ' (CH’’M)' : '';
    const titles = [];

    // ל' בחודש הוא היום הראשון של ראש החודש הבא; א' בתשרי הוא ראש השנה, ולא ראש חודש
    const months = getMonthsOfYear(hy).map(m => m.en);
    const newMonth = hd === 30 ? months[months.indexOf(hm) + 1] : hd === 1 && hm !== 'Tishrei' ? hm : null;
    if (newMonth) titles.push(`Rosh Chodesh ${newMonth.replace("'", '’')}`);

    if (hm === 'Tishrei') {
      const day = hd - 14; // היום בחג הסוכות
      if (hd === 1) titles.push(`Rosh Hashana ${hy}`);
      if (hd === 2) titles.push('Rosh Hashana II');
      if (hd === 10) titles.push('Yom Kippur');
      if (day >= 1 && day <= 6) titles.push(`Sukkot ${roman[day]}${cholHamoed(day)}`);
      if (day === 7) titles.push('Sukkot VII (Hoshana Raba)');
      if (day === 8) titles.push('Shmini Atzeret');
      if (day === 9 && isDiaspora) titles.push('Simchat Torah');
    }

    // היום הראשון של חנוכה, כ"ה בכסלו, נקרא לפי שני הנרות שמדליקים בערבו; ראו getHolidayPsalm
    const chanukahDay = hm === 'Kislev' ? hd - 24
      : hm === 'Tevet' ? hd - 24 + getMonthLengths(hy).find(m => m.hm === 'Kislev').days : 0;
    if (chanukahDay >= 1 && chanukahDay <= 7) titles.push(`Chanukah: ${chanukahDay + 1} Candles`);
    if (chanukahDay === 8) titles.push('Chanukah: 8th Day');

    if (hm === 'Adar' || hm === 'Adar II') {
      if (hd === 14) titles.push('Purim');
      if (hd === 15) titles.push('Shushan Purim');
    }

    if (hm === 'Nisan') {
      const day = hd - 14; // היום בחג הפסח
      if (day >= 1 && day <= (isDiaspora ? 8 : 7)) titles.push(`Pesach ${roman[day]}${cholHamoed(day)}`);
    }

    if (hm === 'Sivan') {
      if (hd === 6) titles.push(isDiaspora ? 'Shavuot I' : 'Shavuot');
      if (hd === 7 && isDiaspora) titles.push('Shavuot II');
    }

    return titles.map(title => ({ title, date: dateStr }));
  };

  const getHolidayPsalm = (holidayName, dayOfWeek, isDiaspora) => {
    // מנגנון סינון קשיח נגד כל מה שהוא "ערב" חג כדי למנוע קפיצות מוקדמות (כמו Erev Rosh Hashana)
    if (holidayName.includes('Erev')) return null;

    // 'Rosh Hashana 5787' / 'Rosh Hashana II', אבל לא 'Rosh Hashana LaBehemot' (א' באלול)
    if (/^Rosh Hashana( \d+| II)$/.test(holidayName)) return { num: 'פא', chapter: 81, reason: 'ראש השנה' };
    if (holidayName === 'Yom Kippur') return { num: 'לב', chapter: 32, reason: 'יום כיפור' };
    if (holidayName === 'Purim') return { num: 'כב', chapter: 22, reason: 'פורים' };
    // שושן פורים הוא פורים רק בירושלים, ולכן הוא מוצג כאפשרות בלי כתר
    if (holidayName === 'Shushan Purim') return { num: 'כב', chapter: 22, reason: 'שושן פורים (ירושלים)', optional: true };

    if (holidayName.includes('Shavuot')) {
       if (holidayName.includes('II') && isDiaspora) return { num: 'סח', chapter: 68, reason: 'שני של שבועות (חו"ל)' };
       if (!holidayName.includes('II')) return { num: 'יט', chapter: 19, reason: 'שבועות' };
    }

    if (holidayName.includes('Chanukah')) {
      // ב-Hebcal כל יום נקרא לפי מספר הנרות שמדליקים בערבו: 'Chanukah: 2 Candles' הוא היום הראשון,
      // 'Chanukah: 1 Candle' הוא ערב חנוכה, והיום האחרון הוא 'Chanukah: 8th Day'
      const candles = holidayName.match(/(\d+) Candles?/);
      const num = candles ? parseInt(candles[1], 10) - 1 : (/8th Day/.test(holidayName) ? 8 : 0);
      if (num < 1 || num > 8) return null;
      const hebLetters = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'];
      return { num: 'ל', chapter: 30, reason: `${hebLetters[num]}' דחנוכה` };
    }

    const romanToArabic = { I:1, II:2, III:3, IV:4, V:5, VI:6, VII:7, VIII:8 };
    const hebLetters = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו'];

    if (holidayName.includes('Pesach')) {
       const match = holidayName.match(/Pesach ([IVX]+)/);
       if (match) {
          const dayNum = romanToArabic[match[1]];
          if (dayNum === 7) return { num: 'יח', chapter: 18, reason: 'שביעי של פסח' };
          if (dayNum === 8 && isDiaspora) {
              if (dayOfWeek === 0) return { num: 'יח', chapter: 18, reason: 'אחרון של פסח (חו"ל)' }; // יום א'
              return { num: 'קלח', chapter: 138, reason: 'אחרון של פסח (חו"ל)' };
          }

          if (dayNum >= 1 && dayNum <= 6) {
             // המזמורים נאמרים לפי הסדר בימים שאינם שבת; בשבת מוצג המזמור שנדחה ממנה (ולא של אתמול)
             let saidBefore = 0;
             for (let d = 1; d < dayNum; d++) {
               const dow = (dayOfWeek - (dayNum - d) + 7) % 7;
               if (dow !== 6) saidBefore++;
             }
             const psalmInfo = PESACH_SEQ[saidBefore];
             let reason = dayNum === 1 ? "א' של פסח" : (dayNum === 2 && isDiaspora) ? "ב' של פסח (חו\"ל)" : `${hebLetters[isDiaspora ? dayNum - 2 : dayNum - 1]}' דחוה"מ פסח`;
             return { num: psalmInfo.num, chapter: psalmInfo.chapter, reason: reason };
          }
       }
    }

    let isSukkot = holidayName.includes('Sukkot');
    let isHoshanaRabba = /Hoshana Rabb?a/.test(holidayName); // ב-Hebcal: 'Sukkot VII (Hoshana Raba)'

    if (isSukkot || isHoshanaRabba) {
        let dayNum = 0;
        if (isHoshanaRabba) {
            dayNum = 7;
        } else {
            const match = holidayName.match(/Sukkot ([IVX]+)/);
            if (match) dayNum = romanToArabic[match[1]];
        }

        if (dayNum === 1) return { num: 'עו', chapter: 76, reason: 'א\' של סוכות' };
        if (dayNum === 2 && isDiaspora) {
            // כשיום טוב ראשון חל בשבת, אומרים ביום טוב שני את המזמור שנדחה ממנו
            if (dayOfWeek === 0) return { num: 'עו', chapter: 76, reason: 'ב\' של סוכות (חו"ל)' };
            return { num: 'מב', chapter: 42, reason: 'ב\' של סוכות (חו"ל)' };
        }

        if (dayNum >= 2 && dayNum <= 7) {
           // חול המועד מתחיל ב-ט"ז בתשרי בארץ וב-י"ז בחו"ל; אם חלה בו שבת, המזמור האחרון לא נאמר
           const firstDay = isDiaspora ? 3 : 2;
           let saidBefore = 0;
           for (let d = firstDay; d < dayNum; d++) {
             const dow = (dayOfWeek - (dayNum - d) + 7) % 7;
             if (dow !== 6) saidBefore++;
           }

           const psalmInfo = (isDiaspora ? SUKKOT_CHM_SEQ_DIASPORA : SUKKOT_CHM_SEQ)[saidBefore];

           let reason = isHoshanaRabba ? 'הושענא רבה' : `${hebLetters[isDiaspora ? dayNum - 2 : dayNum - 1]}' דחוה"מ סוכות`;
           return { num: psalmInfo.num, chapter: psalmInfo.chapter, reason: reason };
        }
    }

    if (holidayName.includes('Atzeret')) return { num: 'יב', chapter: 12, reason: 'שמיני עצרת' };
    if (holidayName.includes('Simchat Torah') && isDiaspora) {
        if (dayOfWeek === 0) return { num: 'יב', chapter: 12, reason: 'שמחת תורה (חו"ל)' }; // יום א'
        return { num: 'ח', chapter: 8, reason: 'שמחת תורה (חו"ל)' };
    }

    return null;
  };

  // כל השירים האפשריים ליום (לכפתורים) והשיר שהגר"א פוסק לו (כתר).
  // items: רשימת האירועים של Hebcal (מספיק שתכיל את היום הזה).
  const getDayPsalms = (dateStr, items, isDiaspora) => {
    const dayOfWeek = getDayOfWeek(dateStr);
    const daysEvents = (items || []).filter(item => item.date === dateStr);

    const events = [{
      name: `יום ${HEBREW_DAY_NAMES[dayOfWeek]}`,
      chapter: REGULAR_DAYS[dayOfWeek].chapter,
      num: REGULAR_DAYS[dayOfWeek].num,
      isGraDefault: false
    }];

    const isShabbat = dayOfWeek === 6;
    const isRoshChodesh = daysEvents.some(e => e.title.includes('Rosh Chodesh'));

    if (isRoshChodesh) {
      events.push({ name: ROSH_CHODESH.name, chapter: ROSH_CHODESH.chapter, num: ROSH_CHODESH.num, isGraDefault: false });
    }

    let holidayPsalmResult = null;
    for (const event of daysEvents) {
      const hp = getHolidayPsalm(event.title, dayOfWeek, isDiaspora);
      if (hp) {
        if (!hp.optional) holidayPsalmResult = hp;
        events.push({ name: hp.reason, chapter: hp.chapter, num: hp.num, isGraDefault: false });
      }
    }

    // ראש חודש דוחה הכל, שבת דוחה יום טוב וחנוכה
    let winnerName;
    if (isRoshChodesh) winnerName = ROSH_CHODESH.name;
    else if (isShabbat) winnerName = `יום ${HEBREW_DAY_NAMES[6]}`;
    else if (holidayPsalmResult) winnerName = holidayPsalmResult.reason;
    else winnerName = `יום ${HEBREW_DAY_NAMES[dayOfWeek]}`;

    const defaultEvent = events.find(e => e.name === winnerName) || events[0];
    defaultEvent.isGraDefault = true;
    return { events, defaultEvent };
  };

  // העקרונות שבלוח הכללים. הנוסח כתוב רק כאן, ומשמש גם את לוח הכללים וגם את השורה שמתחת לשירים של היום
  const PRINCIPLES = {
    onePsalm: 'אין אומרים שני מזמורים ביום אחד.',
    roshChodesh: 'שיר של ראש חודש דוחה כל שיר אחר.',
    shabbat: 'שיר של שבת דוחה שיר של יום טוב ושל חנוכה.',
  };

  // העיקרון שהכריע ביום הזה, או null כשאף אחד מהם לא הכריע: ביום שיש בו שיר אחד, ובחג, בחנוכה, בפורים ובשושן פורים
  // שאינם בשבת או בראש חודש. במקרים האלה לא נכתב נימוק: אין לו נוסח בלוח הכללים
  const getDecidingPrinciple = (dateStr, items, isDiaspora) => {
    const { events, defaultEvent } = getDayPsalms(dateStr, items, isDiaspora);
    if (events.length < 2) return null;
    if (defaultEvent.name === ROSH_CHODESH.name) return PRINCIPLES.roshChodesh;
    const dayOfWeek = getDayOfWeek(dateStr);
    const isHoliday = items.some(item => {
      const psalm = item.date === dateStr && getHolidayPsalm(item.title, dayOfWeek, isDiaspora);
      return psalm && !psalm.optional;
    });
    return dayOfWeek === 6 && isHoliday ? PRINCIPLES.shabbat : null;
  };

  // כל הפרקים וחלקי הפרקים שהאפליקציה יכולה להציג, בארץ ובחו"ל: ימי השבוע וראש חודש קודם, ואחריהם החגים לפי סדר השנה.
  // לפי הרשימה הזו האפליקציה שומרת את הטקסטים מראש; הבדיקות משוות אותה לכל הימים בשנים 5700-5849
  const PSALM_TEXTS = [
    24, 48, 82, 94, 81, 93, 92, 104,
    32, 76, 42, 29, 50, '94.16-23', '94.1-15', 12, 8, 30, 22, 114, 78, 80, 105, 135, 66, 18, 138, 19, 68,
  ];

  return {
    REGULAR_DAYS, HEBREW_DAY_NAMES, ROSH_CHODESH, PESACH_SEQ, SUKKOT_CHM_SEQ, SUKKOT_CHM_SEQ_DIASPORA,
    PSALM_TEXTS, HEBREW_MONTHS, PRINCIPLES,
    getHebrewNumber, getHebrewVerseNumber, getHebrewYearString, isHebrewLeapYear, getMonthsOfYear, monthInYear,
    getHebrewDate, getCivilDate, getHebrewDateLine, getDayEvents,
    parseDateStr, formatDateStr, getDayOfWeek, addDays, getCivilToday, getTodayDateStr,
    getCivilDateLine, getRelativeDay, isDiasporaTimeZone,
    getHolidayPsalm, getDayPsalms, getDecidingPrinciple,
  };
});
