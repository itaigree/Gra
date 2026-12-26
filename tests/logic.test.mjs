// Unit tests for gra-logic.js: Hebcal title parsing, time-zone-independent dates, Hebrew numerals.
// (The Hebrew calendar itself is compared with Hebcal's libraries in calendar.test.mjs.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gematriya } from '@hebcal/core';
import logic from '../gra-logic.js';

const {
  getHolidayPsalm, getDayPsalms, getDayOfWeek, addDays, getTodayDateStr,
  getHebrewNumber, getHebrewVerseNumber, getHebrewYearString, isHebrewLeapYear,
} = logic;

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const TIME_ZONES = [
  'Asia/Jerusalem', 'UTC', 'Europe/London', 'Europe/Lisbon', 'Europe/Paris', 'America/New_York',
  'America/Los_Angeles', 'America/Sao_Paulo', 'Australia/Sydney', 'Pacific/Auckland',
  'Pacific/Kiritimati', 'Pacific/Pago_Pago',
];

const inTimeZone = (tz, fn) => {
  const saved = process.env.TZ;
  process.env.TZ = tz;
  try { fn(); } finally { if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved; }
};

test('Chanukah: every day is recognised, Erev Chanukah is not', () => {
  assert.equal(getHolidayPsalm('Chanukah: 1 Candle', 4, false), null);
  const letters = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז'];
  for (let candles = 2; candles <= 8; candles++) {
    const p = getHolidayPsalm(`Chanukah: ${candles} Candles`, 0, false);
    assert.equal(p.chapter, 30);
    assert.equal(p.reason, `${letters[candles - 2]}' דחנוכה`);
  }
  assert.deepEqual(getHolidayPsalm('Chanukah: 8th Day', 0, true), { num: 'ל', chapter: 30, reason: "ח' דחנוכה" });
});

test('Hoshana Rabba is labelled as such in Israel and abroad', () => {
  for (const isDiaspora of [false, true]) {
    for (const dow of [0, 1, 3, 5]) {
      assert.equal(getHolidayPsalm('Sukkot VII (Hoshana Raba)', dow, isDiaspora).reason, 'הושענא רבה');
    }
  }
  assert.equal(getHolidayPsalm('Sukkot VII (Hoshana Raba)', 5, false).chapter, 82);
  assert.equal(getHolidayPsalm('Sukkot VII (Hoshana Raba)', 0, false).chapter, 81);
});

test('only the real holidays match, not look-alike Hebcal titles', () => {
  for (const title of ['Rosh Hashana LaBehemot', 'Purim Katan', 'Shushan Purim Katan', 'Purim Meshulash', 'Pesach Sheni',
    'Erev Rosh Hashana', 'Erev Yom Kippur', 'Erev Sukkot', 'Erev Pesach', 'Erev Shavuot', 'Erev Purim',
    'Rosh Chodesh Elul', 'Tu BiShvat', 'Lag BaOmer', 'Tish’a B’Av']) {
    for (const isDiaspora of [false, true]) assert.equal(getHolidayPsalm(title, 1, isDiaspora), null, title);
  }
  assert.equal(getHolidayPsalm('Rosh Hashana 5787', 6, false).chapter, 81);
  assert.equal(getHolidayPsalm('Rosh Hashana II', 0, false).chapter, 81);
  assert.equal(getHolidayPsalm('Yom Kippur', 1, false).chapter, 32);
  assert.equal(getHolidayPsalm('Purim', 2, false).chapter, 22);
});

test('Shushan Purim is offered, but never chosen as the default', () => {
  assert.deepEqual(getHolidayPsalm('Shushan Purim', 3, false), { num: 'כב', chapter: 22, reason: 'שושן פורים (ירושלים)', optional: true });
  const items = [{ date: '2027-03-24', title: 'Shushan Purim' }];
  const { events, defaultEvent } = getDayPsalms('2027-03-24', items, false);
  assert.deepEqual(events.map(e => e.name), ['יום רביעי', 'שושן פורים (ירושלים)']);
  assert.equal(defaultEvent.chapter, 94);
});

test('Sukkot abroad: Chol HaMoed starts with 29 and says all of Psalm 94 on one day', () => {
  // 5788: 15 Tishrei on Thursday, so 17 Tishrei is Shabbat
  const days = [['Sukkot III (CH’’M)', 6], ['Sukkot IV (CH’’M)', 0], ['Sukkot V (CH’’M)', 1], ['Sukkot VI (CH’’M)', 2], ['Sukkot VII (Hoshana Raba)', 3]];
  assert.deepEqual(days.map(([title, dow]) => getHolidayPsalm(title, dow, true).chapter), [29, 29, 50, 94, 81]);
  assert.equal(getHolidayPsalm('Sukkot VI (CH’’M)', 2, true).num, 'צד');
  // in Israel the same days keep the two halves of 94
  assert.equal(getHolidayPsalm('Sukkot VI (CH’’M)', 2, false).chapter, '94.1-15');
  // second day abroad: 42, or the displaced 76 when the first day was Shabbat
  assert.equal(getHolidayPsalm('Sukkot II', 5, true).chapter, 42);
  assert.equal(getHolidayPsalm('Sukkot II', 0, true).chapter, 76);
  assert.equal(getHolidayPsalm('Sukkot II', 0, true).reason, 'ב\' של סוכות (חו"ל)');
});

test('the 8th day of Pesach abroad', () => {
  assert.deepEqual(getHolidayPsalm('Pesach VIII', 2, true), { num: 'קלח', chapter: 138, reason: 'אחרון של פסח (חו"ל)' });
  assert.equal(getHolidayPsalm('Pesach VIII', 4, true).chapter, 138);
  assert.equal(getHolidayPsalm('Pesach VIII', 0, true).chapter, 18); // the 7th day was Shabbat
});

test('Shavuot, Shmini Atzeret and Simchat Torah', () => {
  assert.equal(getHolidayPsalm('Shavuot', 0, false).chapter, 19);
  assert.equal(getHolidayPsalm('Shavuot I', 0, true).chapter, 19);
  assert.equal(getHolidayPsalm('Shavuot II', 1, true).chapter, 68);
  assert.equal(getHolidayPsalm('Shmini Atzeret', 4, false).chapter, 12);
  assert.equal(getHolidayPsalm('Simchat Torah', 5, true).chapter, 8);
  assert.equal(getHolidayPsalm('Simchat Torah', 0, true).chapter, 12);
});

test('getDayOfWeek and addDays do not depend on the time zone', () => {
  for (const tz of TIME_ZONES) {
    inTimeZone(tz, () => {
      assert.equal(getDayOfWeek('2026-10-24'), 6, tz);
      assert.equal(getDayOfWeek('2026-03-01'), 0, tz);
      let date = '2025-12-25';
      let expected = Date.UTC(2025, 11, 25);
      for (let i = 0; i < 800; i++) {
        const next = addDays(date, 1);
        expected += 86400000;
        assert.equal(next, new Date(expected).toISOString().slice(0, 10), `${tz} ${date} +1`);
        assert.equal(addDays(next, -1), date, `${tz} ${next} -1`);
        date = next;
      }
    });
  }
});

test('dates before the year 100 and impossible dates', () => {
  assert.equal(getDayOfWeek('0050-10-25'), new Date('0050-10-25T00:00:00Z').getUTCDay());
  assert.equal(addDays('0099-12-31', 1), '0100-01-01');
  assert.equal(addDays('0001-01-01', -1), '0000-12-31');
  for (const bad of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-1-01', '', null, '2026-10-24T00:00']) {
    assert.equal(logic.parseDateStr(bad), null, String(bad));
  }
  assert.deepEqual(logic.parseDateStr('2024-02-29'), { year: 2024, month: 2, day: 29 });
});

test('getTodayDateStr uses the local date and moves to tomorrow from 18:00', () => {
  for (const tz of TIME_ZONES) {
    inTimeZone(tz, () => {
      assert.equal(getTodayDateStr(new Date(2026, 9, 24, 0, 30)), '2026-10-24', tz);
      assert.equal(getTodayDateStr(new Date(2026, 9, 24, 17, 59)), '2026-10-24', tz);
      assert.equal(getTodayDateStr(new Date(2026, 9, 24, 18, 0)), '2026-10-25', tz);
      assert.equal(getTodayDateStr(new Date(2026, 11, 31, 23, 59)), '2027-01-01', tz);
      assert.equal(getTodayDateStr(new Date(2027, 2, 28, 19, 0)), '2027-03-29', tz);
    });
  }
});

test('the civil date line is written as in Hebrew, for every month and weekday', () => {
  const months = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' });
  let date = '2026-12-25';
  for (let i = 0; i < 400; i++, date = addDays(date, 1)) {
    const day = new Date(`${date}T00:00:00Z`);
    assert.equal(logic.getCivilDateLine(date), `${weekday.format(day)}, ${months.format(day)}`);
  }
  assert.equal(logic.getCivilDateLine('2027-04-22'), 'יום חמישי, 22 באפריל 2027');
});

test('the word beside the date is about the date of the device, at every hour', () => {
  assert.equal(logic.getRelativeDay('2026-12-31', '2027-01-01'), 'אתמול');
  assert.equal(logic.getRelativeDay('2027-01-01', '2027-01-01'), 'היום');
  assert.equal(logic.getRelativeDay('2027-01-02', '2027-01-01'), 'מחר');
  assert.equal(logic.getRelativeDay('2027-01-03', '2027-01-01'), 'לא היום');
  assert.equal(logic.getRelativeDay('2026-12-30', '2027-01-01'), 'לא היום');
  for (const hour of [0, 9, 17, 18, 23]) assert.equal(logic.getCivilToday(new Date(2027, 0, 31, hour, 59)), '2027-01-31');
});

test('the place by the time zone: Israel, also by its old names, and everything else is abroad', () => {
  for (const zone of ['Asia/Jerusalem', 'Asia/Tel_Aviv', 'Israel']) assert.equal(logic.isDiasporaTimeZone(zone), false, zone);
  // a phone that sets its zone by its location may report one of these
  for (const zone of ['Asia/Hebron', 'Asia/Gaza']) assert.equal(logic.isDiasporaTimeZone(zone), false, zone);
  for (const zone of ['America/New_York', 'Europe/London', 'UTC', 'Asia/Amman']) assert.equal(logic.isDiasporaTimeZone(zone), true, zone);
  for (const unknown of [undefined, null, '']) assert.equal(logic.isDiasporaTimeZone(unknown), false);
});

test('getDayPsalms reads the weekday from the date string, in every time zone', () => {
  for (const tz of TIME_ZONES) {
    inTimeZone(tz, () => {
      const { events, defaultEvent } = getDayPsalms('2026-10-24', [], false);
      assert.deepEqual(events.map(e => e.name), ['יום שבת'], tz);
      assert.equal(defaultEvent.chapter, 92, tz);
    });
  }
});

test('the Hebrew date and the events of a day are the same in every time zone', () => {
  for (const tz of TIME_ZONES) {
    inTimeZone(tz, () => {
      assert.deepEqual(logic.getHebrewDate('2026-12-10'), { hy: 5787, hm: 'Kislev', hd: 30 }, tz);
      assert.equal(logic.getHebrewDateLine('2026-12-10'), 'ל׳ כִּסְלֵו תשפ״ז', tz);
      assert.equal(logic.getCivilDate(5787, 'Kislev', 30), '2026-12-10', tz);
      assert.deepEqual(logic.getDayEvents('2026-12-10', false).map(e => e.title), ['Rosh Chodesh Tevet', 'Chanukah: 7 Candles'], tz);
    });
  }
});

test('the principles are written once, and the rules table shows the same sentences', () => {
  const { PRINCIPLES } = logic;
  assert.deepEqual(PRINCIPLES, {
    onePsalm: 'אין אומרים שני מזמורים ביום אחד.',
    roshChodesh: 'שיר של ראש חודש דוחה כל שיר אחר.',
    shabbat: 'שיר של שבת דוחה שיר של יום טוב ושל חנוכה.',
  });
  const html = read('index.html');
  for (const [name, sentence] of Object.entries(PRINCIPLES)) {
    assert.ok(!html.includes(sentence), `${name} is written in index.html too`);
    assert.ok(html.includes(`{PRINCIPLES.${name}}`), `${name} is missing from the rules table`);
  }
});

test('Hebrew numerals match @hebcal/core', () => {
  for (let n = 1; n <= 30; n++) assert.equal(getHebrewNumber(n), gematriya(n), `day ${n}`);
  for (let n = 1; n <= 176; n++) assert.equal(getHebrewVerseNumber(n), gematriya(n).replace(/[׳״]/g, ''), `verse ${n}`);
  for (let y = 5700; y < 5850; y++) assert.equal(getHebrewYearString(y), `ה׳ ${gematriya(y % 1000)}`, `year ${y}`);
});

test('Hebrew years of other millennia get their own thousands letter', () => {
  for (const [year, text] of [[4898, 'ד׳ תתצ״ח'], [5001, 'ה׳ א׳'], [5000, 'ה׳'], [6000, 'ו׳'], [6001, 'ו׳ א׳'], [6015, 'ו׳ ט״ו'], [10787, 'י׳ תשפ״ז'], [13760, 'י״ג תש״ס']]) {
    assert.equal(getHebrewYearString(year), text, `year ${year}`);
  }
});

// The rules table in index.html is written by hand: check its Pesach rows against what the app shows
test('the Pesach rows of the rules table agree with the app', () => {
  const rows = [...read('index.html').matchAll(/<tr [^>]*><td[^>]*>([^<]*)<\/td><td[^>]*>([^<]*)<\/td>/g)].map(([, day, num]) => ({ day, num }));
  const letters = 'אבגדהוש';
  const psalm = (n, dow, diaspora) => getHolidayPsalm(`Pesach ${['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n]}`, dow, diaspora).num;
  const days = [["א' של פסח", 1, false], ['שני של פסח בחו"ל', 2, true], ['שביעי של פסח', 7, false], ['אחרון של פסח בחו"ל', 8, true],
    ...[2, 3, 4, 5, 6].map(n => [`${letters[n - 2]}' חול המועד פסח`, n, false])];
  let checked = 0;
  for (const [name, n, diaspora] of days) {
    const table = {};
    for (const row of rows.filter(r => r.day.startsWith(name))) {
      for (const [, letter] of row.day.slice(name.length).matchAll(/([א-ו])'/g)) table[letter] = row.num;
    }
    for (const first of [0, 2, 4, 6]) { // the first day of Pesach is a Sunday, Tuesday, Thursday or Shabbat
      const dow = (first + n - 1) % 7;
      if (dow === 6) continue;
      assert.equal(table[letters[dow]], psalm(n, dow, diaspora), `${name}, day ${letters[dow]}`);
      checked++;
    }
  }
  assert.ok(checked > 25, `only ${checked} rows checked`);
});

test('isHebrewLeapYear', () => {
  const leap = [5779, 5782, 5784, 5787, 5790];
  for (let y = 5779; y <= 5790; y++) assert.equal(isHebrewLeapYear(y), leap.includes(y), String(y));
});

test('index.html loads the same library versions the tests run', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const { devDependencies } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const name of ['react', 'react-dom', '@babel/standalone']) {
    const pinned = html.match(new RegExp(`unpkg\\.com/${name.replace('/', '\\/')}@([^/]+)/`));
    assert.ok(pinned, `${name} is not loaded with an exact version`);
    assert.equal(pinned[1], devDependencies[name], name);
  }
});

test('the service worker precaches the same library URLs index.html loads', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const pageScripts = [...html.matchAll(/<script src="(https:[^"]+)"/g)].map(m => m[1]);
  const precached = [...sw.matchAll(/\['(https:[^']+)', '(?:no-)?cors'\]/g)].map(m => m[1]);
  assert.deepEqual(precached.sort(), pageScripts.sort());
});

test('index.html and sw.js ask for the current gra-logic.js', () => {
  // The number is the file's fingerprint: with it, a new page never gets the old file from the saved copies.
  const wanted = `./gra-logic.js?v=${createHash('sha256').update(read('gra-logic.js')).digest('hex').slice(0, 8)}`;
  for (const file of ['index.html', 'sw.js']) {
    assert.deepEqual(read(file).match(/\.\/gra-logic\.js[^'"]*/g), [wanted], `${file}: gra-logic.js changed, so its address here should be ${wanted}`);
  }
});
