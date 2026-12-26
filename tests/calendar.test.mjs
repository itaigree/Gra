// Checks every day of the years the app offers (5700-5849), in Israel and abroad, against the rules
// table shown in the app ("הצג את לוח הכללים השלם"). The expected psalm is worked out from the Hebrew
// date and the weekday only; the app's answer comes from Hebcal event data.
// The app works out the calendar by itself (gra-logic.js), with no server: on the same days, its events, Hebrew dates and
// date lines are compared with Hebcal's own libraries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { HDate, months, gematriya } from '@hebcal/core';
import { hebcalJson } from './hebcal-mock.mjs';
import logic from '../gra-logic.js';

const {
  getDayPsalms, getHolidayPsalm, getDecidingPrinciple, getDayEvents, getHebrewDate, getHebrewDateLine, getCivilDate, getMonthsOfYear,
  formatDateStr, parseDateStr, HEBREW_DAY_NAMES, PSALM_TEXTS, PRINCIPLES,
} = logic;
const { TISHREI, NISAN, SIVAN, KISLEV, ADAR_I, ADAR_II } = months;
const [SUN, MON, TUE, WED, THU, FRI, SAT] = [0, 1, 2, 3, 4, 5, 6];
const ALL = [SUN, MON, TUE, WED, THU, FRI, SAT];
const WEEKDAY_PSALMS = [24, 48, 82, 94, 81, 93, 92];

// The heading shown for a psalm: its number in Hebrew letters, and the verses for part of a psalm
const psalmLabel = (chapter) => {
  const letters = n => gematriya(n).replace(/[׳״]/g, '');
  const [c, from, to] = String(chapter).split(/[.-]/).map(Number);
  return from ? `${letters(c)} (${letters(from)}-${letters(to)})` : letters(c);
};

// [month, day, weekdays, psalm] — one entry per row of the table. Rows marked abroad only apply
// outside Israel and replace the Israeli rows for that date; the other rows apply in both.
const ISRAEL_ROWS = [
  [TISHREI, 1, ALL, 81], [TISHREI, 2, ALL, 81],
  [TISHREI, 10, ALL, 32],
  [TISHREI, 15, [MON, TUE, THU], 76],
  [TISHREI, 16, [SUN, TUE, WED, FRI], 29],
  [TISHREI, 17, [MON, WED, THU], 50],
  [TISHREI, 18, [TUE, THU, FRI], '94.16-23'], [TISHREI, 18, [SUN], 50],
  [TISHREI, 19, [WED, FRI], '94.1-15'], [TISHREI, 19, [MON], '94.16-23'],
  [TISHREI, 20, [THU], 81], [TISHREI, 20, [SUN, TUE], '94.1-15'],
  [TISHREI, 21, [FRI], 82], [TISHREI, 21, [SUN, MON, WED], 81],
  [TISHREI, 22, [MON, TUE, THU], 12],
  [NISAN, 15, [SUN, TUE, THU], 114],
  [NISAN, 16, [MON, WED, FRI], 78], [NISAN, 16, [SUN], 114],
  [NISAN, 17, [TUE, THU], 80], [NISAN, 17, [MON], 78],
  [NISAN, 18, [WED, FRI], 105], [NISAN, 18, [SUN, TUE], 80],
  [NISAN, 19, [THU], 135], [NISAN, 19, [MON, WED], 105],
  [NISAN, 20, [FRI], 66], [NISAN, 20, [SUN, TUE, THU], 135],
  [NISAN, 21, [MON, WED, FRI], 18],
  [SIVAN, 6, ALL, 19],
];
const ABROAD_ROWS = [
  // Sukkot abroad (Koren Siddur, מדריך להלכות תפילה): Chol HaMoed starts on 17 Tishrei with 29, Psalm 94 is said whole
  // on one day, 82 only when no Shabbat falls in Chol HaMoed (Hoshana Raba on Friday); when the first day is Shabbat
  // the second day says the displaced 76
  [TISHREI, 16, [TUE, WED, FRI], 42], [TISHREI, 16, [SUN], 76],
  [TISHREI, 17, [MON, WED, THU], 29],
  [TISHREI, 18, [TUE, THU, FRI], 50], [TISHREI, 18, [SUN], 29],
  [TISHREI, 19, [WED, FRI], 94], [TISHREI, 19, [MON], 50],
  [TISHREI, 20, [SUN, TUE], 94], [TISHREI, 20, [THU], 81],
  [TISHREI, 21, [SUN, MON, WED], 81], [TISHREI, 21, [FRI], 82],
  [TISHREI, 23, [TUE, WED, FRI], 8], [TISHREI, 23, [SUN], 12],
  // Pesach is the same as in Israel: after a Shabbat first day, the second day (Sunday) says 114, then 78.
  // The 8th day says 138, or 18 on a Sunday, when the 7th day was Shabbat (Koren Siddur)
  [NISAN, 16, [MON, WED, FRI], 78], [NISAN, 16, [SUN], 114],
  [NISAN, 22, [TUE, THU], 138], [NISAN, 22, [SUN], 18],
  [SIVAN, 7, ALL, 68],
];

const LETTERS = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'];
// Purim is kept on 15 Adar only in Jerusalem, which the table does not cover: the app offers it without the crown
const SHUSHAN_PURIM = 'שושן פורים (ירושלים)';

// The holiday chip the app should offer on this Hebrew date (whether or not it wins), or null.
function holidayLabel(hd, isDiaspora) {
  const m = hd.getMonth(), d = hd.getDate();
  const cholHamoed = (first, name) => `${LETTERS[d - first + 1]}' דחוה"מ ${name}`;
  if (m === TISHREI) {
    if (d === 1 || d === 2) return 'ראש השנה';
    if (d === 10) return 'יום כיפור';
    if (d === 15) return "א' של סוכות";
    if (d === 16 && isDiaspora) return 'ב\' של סוכות (חו"ל)';
    if (d >= 16 && d <= 20) return cholHamoed(isDiaspora ? 17 : 16, 'סוכות');
    if (d === 21) return 'הושענא רבה';
    if (d === 22) return 'שמיני עצרת';
    if (d === 23 && isDiaspora) return 'שמחת תורה (חו"ל)';
  }
  if (m === NISAN) {
    if (d === 15) return "א' של פסח";
    if (d === 16 && isDiaspora) return 'ב\' של פסח (חו"ל)';
    if (d >= 16 && d <= 20) return cholHamoed(isDiaspora ? 17 : 16, 'פסח');
    if (d === 21) return 'שביעי של פסח';
    if (d === 22 && isDiaspora) return 'אחרון של פסח (חו"ל)';
  }
  if (m === SIVAN && d === 6) return 'שבועות';
  if (m === SIVAN && d === 7 && isDiaspora) return 'שני של שבועות (חו"ל)';
  const purimMonth = HDate.isLeapYear(hd.getFullYear()) ? ADAR_II : ADAR_I;
  if (m === purimMonth && d === 14) return 'פורים';
  if (m === purimMonth && d === 15) return SHUSHAN_PURIM;
  const chanukahDay = hd.deltaDays(new HDate(25, KISLEV, hd.getFullYear())) + 1;
  if (chanukahDay >= 1 && chanukahDay <= 8) return `${LETTERS[chanukahDay]}' דחנוכה`;
  return null;
}

function expectedDay(hd, dow, isDiaspora) {
  const m = hd.getMonth(), d = hd.getDate();
  const isRoshChodesh = d === 30 || (d === 1 && m !== TISHREI);
  const holiday = holidayLabel(hd, isDiaspora);
  const chips = [`יום ${HEBREW_DAY_NAMES[dow]}`];
  if (isRoshChodesh) chips.push('ראש חודש');
  if (holiday) chips.push(holiday);

  let psalm;
  if (isRoshChodesh) psalm = 104;
  else if (dow === SAT) psalm = 92;
  else if (holiday && holiday !== SHUSHAN_PURIM) {
    const matches = rows => rows.filter(([rm, rd, days]) => rm === m && rd === d && days.includes(dow));
    const abroad = isDiaspora ? ABROAD_ROWS.filter(([rm, rd]) => rm === m && rd === d) : [];
    const row = abroad.length ? matches(abroad)[0] : matches(ISRAEL_ROWS)[0];
    if (holiday === 'פורים' || holiday.endsWith('דחנוכה')) psalm = holiday === 'פורים' ? 22 : 30;
    else if (!row) throw new Error(`no table row for ${hd.toString()} weekday ${dow} diaspora=${isDiaspora}`);
    else psalm = row[3];
  } else psalm = WEEKDAY_PSALMS[dow];
  return { chips, psalm };
}

// What is wrong with the app's own Hebrew date for this day, compared with @hebcal/core
function dateFailures(dateStr, hd) {
  const own = getHebrewDate(dateStr);
  const wanted = { hy: hd.getFullYear(), hm: hd.getMonthName(), hd: hd.getDate() };
  const failures = [];
  if (!isDeepStrictEqual(own, wanted)) failures.push(`${dateStr}: ${JSON.stringify(own)}, not ${JSON.stringify(wanted)}`);
  if (getHebrewDateLine(dateStr) !== hd.renderGematriya()) failures.push(`${dateStr}: "${getHebrewDateLine(dateStr)}", not "${hd.renderGematriya()}"`);
  if (getCivilDate(own.hy, own.hm, own.hd) !== dateStr) failures.push(`${dateStr}: converting back gives ${getCivilDate(own.hy, own.hm, own.hd)}`);
  return failures;
}

function sweep(isDiaspora) {
  const start = new HDate(1, TISHREI, 5700).greg();
  const end = new HDate(29, months.ELUL, 5849).greg();
  const monthCache = new Map();
  const failures = [], calendarFailures = [], principleFailures = [], texts = new Set();
  let days = 0;
  for (let t = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
    t <= Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()); t += 86400000) {
    const g = new Date(t);
    const [y, mo, d] = [g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate()];
    const dateStr = formatDateStr(y, mo, d);
    const key = `${y}-${mo}`;
    if (!monthCache.has(key)) {
      monthCache.clear();
      monthCache.set(key, hebcalJson(new URLSearchParams({ year: y, month: mo, i: isDiaspora ? 'off' : 'on' })).items);
    }
    const hd = new HDate(new Date(y, mo - 1, d));
    const want = expectedDay(hd, g.getUTCDay(), isDiaspora);
    const { events, defaultEvent } = getDayPsalms(dateStr, monthCache.get(key), isDiaspora);
    for (const e of events) texts.add(e.chapter);

    // the app's own calendar: the same titles as Hebcal's (of those it reacts to), and so the same psalms
    const ownEvents = getDayEvents(dateStr, isDiaspora);
    const hebcalEvents = monthCache.get(key).filter(e => e.date === dateStr &&
      (e.title.includes('Rosh Chodesh') || getHolidayPsalm(e.title, g.getUTCDay(), isDiaspora))).map(({ title, date }) => ({ title, date }));
    if (!isDeepStrictEqual(ownEvents, hebcalEvents)) calendarFailures.push(`${dateStr}: ${JSON.stringify(ownEvents)}, not ${JSON.stringify(hebcalEvents)}`);
    const own = getDayPsalms(dateStr, ownEvents, isDiaspora);
    if (!isDeepStrictEqual(own, { events, defaultEvent })) calendarFailures.push(`${dateStr}: ${JSON.stringify(own)}, not ${JSON.stringify({ events, defaultEvent })}`);
    calendarFailures.push(...dateFailures(dateStr, hd));

    // the principle beside the ruling: Rosh Chodesh over anything, Shabbat over a festival or Chanukah, and no other reason
    const isRoshChodesh = want.chips.includes('ראש חודש');
    const overHoliday = g.getUTCDay() === SAT && want.chips.length > 1 && !want.chips.includes(SHUSHAN_PURIM);
    const wantedPrinciple = isRoshChodesh ? PRINCIPLES.roshChodesh : overHoliday ? PRINCIPLES.shabbat : null;
    const principle = getDecidingPrinciple(dateStr, ownEvents, isDiaspora);
    if (principle !== wantedPrinciple) principleFailures.push(`${dateStr} [${want.chips.join(', ')}]: ${principle}, not ${wantedPrinciple}`);
    const got = { chips: events.map(e => e.name), psalm: defaultEvent.chapter };
    days++;
    for (const e of events) {
      if (e.num !== psalmLabel(e.chapter)) failures.push(`${dateStr}: chip ${e.name} is psalm ${e.chapter} but is headed ${e.num}`);
    }
    // On a Shabbat of Chol HaMoed the (uncrowned) festival chip offers the psalm Shabbat pushed to Sunday
    const festivalChip = events.find(e => e.name.includes('דחוה"מ') || e.name === "א' של פסח");
    if (festivalChip && g.getUTCDay() === SAT) {
      const sunday = expectedDay(hd.next(), SUN, isDiaspora);
      if (String(festivalChip.chapter) !== String(sunday.psalm)) {
        failures.push(`${dateStr} (${hd.renderGematriya(true)}, שבת): chip ${festivalChip.name} offers ${festivalChip.chapter}, Sunday's psalm is ${sunday.psalm}`);
      }
    }
    if (String(got.psalm) !== String(want.psalm) || got.chips.join('|') !== want.chips.join('|')) {
      failures.push(`${dateStr} (${hd.renderGematriya(true)}, ${HEBREW_DAY_NAMES[g.getUTCDay()]}): ` +
        `expected ${want.psalm} [${want.chips.join(', ')}] got ${got.psalm} [${got.chips.join(', ')}]`);
    }
  }
  return { days, failures, calendarFailures, principleFailures, texts };
}

const sweeps = new Map();
const sweepOnce = (isDiaspora) => {
  if (!sweeps.has(isDiaspora)) sweeps.set(isDiaspora, sweep(isDiaspora));
  return sweeps.get(isDiaspora);
};

for (const isDiaspora of [false, true]) {
  test(`every day 5700-5849 ${isDiaspora ? 'abroad' : 'in Israel'} follows the rules table`, () => {
    const { days, failures } = sweepOnce(isDiaspora);
    assert.ok(days > 54000, `only ${days} days checked`);
    assert.equal(failures.length, 0, `${failures.length} wrong days, e.g.:\n${failures.slice(0, 25).join('\n')}`);
  });
}

for (const isDiaspora of [false, true]) {
  test(`the app's own calendar agrees with Hebcal on every day 5700-5849 ${isDiaspora ? 'abroad' : 'in Israel'}`, () => {
    const { days, calendarFailures } = sweepOnce(isDiaspora);
    assert.ok(days > 54000, `only ${days} days checked`);
    assert.equal(calendarFailures.length, 0, `${calendarFailures.length} differences, e.g.:\n${calendarFailures.slice(0, 25).join('\n')}`);
  });
}

test('the principle beside the ruling is given on the right days only, 5700-5849', () => {
  for (const isDiaspora of [false, true]) {
    const { principleFailures } = sweepOnce(isDiaspora);
    assert.equal(principleFailures.length, 0, `${principleFailures.length} wrong days, e.g.:\n${principleFailures.slice(0, 25).join('\n')}`);
  }
});

test('the texts saved ahead are exactly those the app can choose, 5700-5849', () => {
  const chosen = new Set([false, true].flatMap(isDiaspora => [...sweepOnce(isDiaspora).texts]));
  assert.equal(new Set(PSALM_TEXTS).size, PSALM_TEXTS.length, 'a text is listed twice');
  assert.deepEqual([...PSALM_TEXTS].map(String).sort(), [...chosen].map(String).sort());
});

test('Hebrew dates agree with @hebcal/core across the civil years the app accepts (1000-9999)', () => {
  const failures = [];
  let days = 0;
  const check = (y, m, d) => {
    const date = new Date(2000, 0, 1);
    date.setFullYear(y, m - 1, d);
    failures.push(...dateFailures(formatDateStr(y, m, d), new HDate(date)));
    days++;
  };
  for (let y = 1000; y <= 9999; y++) {
    check(y, 1, 1);
    check(y, 1 + y % 12, 1 + y % 28);
    check(y, 12, 31);
  }
  // and every day of a few whole years, the first and the last among them
  for (const y of [1000, 1240, 1582, 1900, 2239, 2240, 4000, 9999]) {
    for (let t = Date.UTC(y, 0, 1); new Date(t).getUTCFullYear() === y; t += 86400000) {
      const g = new Date(t);
      check(y, g.getUTCMonth() + 1, g.getUTCDate());
    }
  }
  assert.ok(days > 29000, `only ${days} days checked`);
  assert.equal(failures.length, 0, `${failures.length} differences, e.g.:\n${failures.slice(0, 25).join('\n')}`);
});

test('holidays outside the usual years agree with Hebcal too', () => {
  for (const year of [1000, 1700, 2300, 9999]) {
    for (const isDiaspora of [false, true]) {
      for (let month = 1; month <= 12; month++) {
        const items = hebcalJson(new URLSearchParams({ year, month, i: isDiaspora ? 'off' : 'on' })).items;
        for (let day = 1; parseDateStr(formatDateStr(year, month, day)); day++) {
          const dateStr = formatDateStr(year, month, day);
          assert.deepEqual(getDayPsalms(dateStr, getDayEvents(dateStr, isDiaspora), isDiaspora), getDayPsalms(dateStr, items, isDiaspora), dateStr);
        }
      }
    }
  }
});

test('the 30th of a month of 29 days is its last day, in every month of the years offered', () => {
  for (let year = 5700; year < 5850; year++) {
    for (const { en } of getMonthsOfYear(year)) {
      const days = HDate.daysInMonth(HDate.monthFromName(en), year);
      assert.equal(getCivilDate(year, en, 30), getCivilDate(year, en, days), `${en} ${year}`);
      assert.deepEqual(getHebrewDate(getCivilDate(year, en, 30)), { hy: year, hm: en, hd: days });
    }
  }
});

test('a Hebrew date outside the years the app can show has no civil date', () => {
  assert.equal(getCivilDate(13760, 'Cheshvan', 28), '9999-12-31');
  assert.equal(getCivilDate(13760, 'Cheshvan', 29), null);
  assert.equal(getCivilDate(5788, 'Adar II', 14), null); // a regular year has a single Adar
});
