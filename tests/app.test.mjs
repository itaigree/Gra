// End-to-end tests: the real index.html in Chromium, with Sefaria and the CDNs answered locally (see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, startServer, openApp, readScreen, waitForScreen, VERSE_COUNTS } from './harness.mjs';
import logic from '../gra-logic.js';

let browser, server;
before(async () => { [browser, server] = await Promise.all([chromium.launch(), startServer()]); });
after(async () => { await browser?.close(); await server?.close(); });

const open = (options) => openApp(browser, server.url, options);
const crowned = (screen) => screen.chips.filter(c => c.graDefault).map(c => c.name);
const chipNames = (screen) => screen.chips.map(c => c.name);
const clickChip = (page, name) => page.locator('[data-testid=psalm-chip]', { hasText: name }).click();
const nextDay = (page) => page.getByRole('button', { name: 'יום הבא' }).click();
const prevDay = (page) => page.getByRole('button', { name: 'יום קודם' }).click();
const backToToday = (page) => page.getByRole('button', { name: 'חזרה להיום' });
const showGregorian = (page) => page.getByRole('button', { name: 'לועזי' }).click();
const hebrewSelect = (page, i) => page.locator('footer select').nth(i);
const applyButton = (page) => page.getByRole('button', { name: 'הצג את התאריך שנבחר', exact: true });
const applyDate = (page) => applyButton(page).click();
const applyEnabled = async (page) => (await applyButton(page).getAttribute('aria-disabled')) === 'false';
const isHebrewDate = (screen, day, year) => screen.hebrewDate.startsWith(`${day} `) && screen.hebrewDate.endsWith(` ${year}`);
// A snapshot without waiting for loading to finish
const glance = (page) => page.evaluate(() => ({
  loadingText: document.body.innerText.includes('טוען פסוקים'),
  error: document.querySelector('[role=alert]')?.textContent || '',
}));
const TEXT_ERROR = /^הטקסט של הפרק לא נטען\. בדקו את החיבור לאינטרנט ונסו שוב\./;
const requestsTo = (host, urls) => urls.filter(url => new URL(url).hostname.endsWith(host));
const TEXTS_CACHE = 'shir-shel-yom-texts';
const cachedUrls = (page) => page.evaluate(async () =>
  (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(r => `${name} ${r.url}`)))).flat());
async function waitForCache(page, predicate, what) {
  for (let tries = 0; ; tries++) {
    const urls = await cachedUrls(page);
    if (predicate(urls)) return urls;
    assert.ok(tries < 50, `cache never had ${what}: ${urls.join(', ')}`);
    await page.waitForTimeout(100);
  }
}

test('shows the Shabbat psalm with its full text', async () => {
  const { page, context, errors } = await open({ now: '2026-10-24T09:00:00+03:00' });
  const screen = await readScreen(page);
  assert.ok(isHebrewDate(screen, 'י״ג', 'תשפ״ז'), screen.hebrewDate);
  assert.deepEqual(chipNames(screen), ['יום שבת']);
  assert.deepEqual(crowned(screen), ['יום שבת']);
  assert.equal(screen.heading, 'פרק צב');
  assert.equal(screen.verses.length, VERSE_COUNTS[92]);
  assert.deepEqual(screen.verses[0], { num: 'א', text: 'תהלים 92 פסוק 1' });
  assert.equal(await page.locator('#root .boot').count(), 0); // the loading placeholder is gone
  assert.deepEqual(errors, []);
  await context.close();
});

// Shabbat 24 Oct 2026, 09:00 local time
for (const [timezoneId, now] of [
  ['America/New_York', '2026-10-24T09:00:00-04:00'], ['America/Los_Angeles', '2026-10-24T09:00:00-07:00'],
  ['Pacific/Pago_Pago', '2026-10-24T09:00:00-11:00'], ['Europe/London', '2026-10-24T09:00:00+01:00'],
  ['Pacific/Kiritimati', '2026-10-24T09:00:00+14:00'],
]) {
  test(`shows the right weekday in ${timezoneId}`, async () => {
    const { page, context } = await open({ timezoneId, now });
    const screen = await readScreen(page);
    assert.deepEqual(crowned(screen), ['יום שבת']);
    assert.equal(screen.heading, 'פרק צב');
    assert.ok(isHebrewDate(screen, 'י״ג', 'תשפ״ז'), screen.hebrewDate);
    await context.close();
  });
}

test('holidays on the first of a Gregorian month are found from America', async () => {
  // Mon 1 Nov 2027 = Rosh Chodesh Cheshvan 5788
  let { page, context } = await open({ timezoneId: 'America/Los_Angeles', now: '2027-11-01T09:00:00-07:00' });
  let screen = await readScreen(page);
  assert.deepEqual(chipNames(screen), ['יום שני', 'ראש חודש']);
  assert.deepEqual(crowned(screen), ['ראש חודש']);
  await context.close();

  // Thu 1 Oct 2026 = 20 Tishrei 5787, Chol HaMoed Sukkot (in America the app starts on "בחו"ל")
  ({ page, context } = await open({ timezoneId: 'America/New_York', now: '2026-10-01T09:00:00-04:00' }));
  screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['ד\' דחוה"מ סוכות']);
  assert.equal(screen.heading, 'פרק פא');
  await context.close();
});

test('from 18:00 the next day is shown', async () => {
  const { page, context } = await open({ now: '2026-10-23T18:30:00+03:00' }); // Friday evening
  const screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['יום שבת']);
  await context.close();
});

test('Chanukah: the Chanukah psalm is chosen on every weekday of the festival', async () => {
  // 5787: 25 Kislev = Sat 5 Dec 2026, Rosh Chodesh Tevet = 10-11 Dec, 8th day = Sat 12 Dec
  const { page, context } = await open({ now: '2026-12-06T08:00:00+02:00' });
  let screen = await readScreen(page);
  assert.deepEqual(chipNames(screen), ['יום ראשון', "ב' דחנוכה"]);
  assert.deepEqual(crowned(screen), ["ב' דחנוכה"]);
  assert.equal(screen.heading, 'פרק ל');
  assert.equal(screen.verses.length, VERSE_COUNTS[30]);

  for (const day of ["ג' דחנוכה", "ד' דחנוכה", "ה' דחנוכה"]) {
    await nextDay(page);
    screen = await waitForScreen(page, s => crowned(s)[0] === day);
    assert.equal(screen.heading, 'פרק ל');
  }
  await nextDay(page); // Thu 10 Dec: 30 Kislev
  screen = await waitForScreen(page, s => s.chips.length === 3);
  assert.deepEqual(chipNames(screen), ['יום חמישי', 'ראש חודש', "ו' דחנוכה"]);
  assert.deepEqual(crowned(screen), ['ראש חודש']);
  assert.equal(screen.heading, 'פרק קד');

  // the other options can still be opened
  await clickChip(page, "ו' דחנוכה");
  screen = await waitForScreen(page, s => s.heading === 'פרק ל');
  assert.deepEqual(screen.chips.filter(c => c.active).map(c => c.name), ["ו' דחנוכה"]);
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 30 ')));
  await context.close();
});

test('next/previous day across daylight-saving changes', async () => {
  for (const [timezoneId, from, expected] of [
    ['America/New_York', '2026-03-07T12:00:00-05:00', ['2026-03-08', '2026-03-09', '2026-03-10']],
    ['America/New_York', '2026-10-31T12:00:00-04:00', ['2026-11-01', '2026-11-02', '2026-11-03']],
    ['Europe/London', '2026-03-28T12:00:00Z', ['2026-03-29', '2026-03-30', '2026-03-31']],
    ['Asia/Jerusalem', '2026-10-24T12:00:00+03:00', ['2026-10-25', '2026-10-26', '2026-10-27']],
  ]) {
    const { page, context } = await open({ timezoneId, now: from });
    await readScreen(page);
    await showGregorian(page);
    for (const date of expected) {
      await nextDay(page);
      await waitForScreen(page, s => s.gregorianInput === date).catch(e => assert.fail(`${timezoneId} forward to ${date}: ${e.message}`));
    }
    for (const date of [...expected].reverse().slice(1)) {
      await prevDay(page);
      await waitForScreen(page, s => s.gregorianInput === date).catch(e => assert.fail(`${timezoneId} back to ${date}: ${e.message}`));
    }
    await context.close();
  }
});

test('a slow answer for an earlier date never overwrites a later one', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday
    delay: url => (url.includes('Psalms.48') ? 1500 : 0), // Monday's text is slow
  });
  await readScreen(page);
  await nextDay(page); // Monday (slow)
  await nextDay(page); // Tuesday (fast)
  await page.waitForTimeout(2000);
  const screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['יום שלישי']);
  assert.equal(screen.heading, 'פרק פב');
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 82 ')));
  await context.close();
});

test('the text shown always belongs to the chapter in the heading', async () => {
  let sefariaCalls = 0;
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday (24); its text is slow
    delay: url => (url.includes('sefaria') && ++sefariaCalls === 1 ? 1500 : 0),
  });
  await page.getByText('טוען פסוקים').waitFor(); // Sunday's psalm is on its way
  const sampling = page.evaluate(() => new Promise(resolve => {
    const seen = [];
    const timer = setInterval(() => {
      const heading = document.querySelector('main h2')?.textContent;
      const verse = document.querySelector('[data-testid=verse] p')?.textContent;
      if (heading && verse) seen.push([heading, verse]);
    }, 10);
    setTimeout(() => { clearInterval(timer); resolve(seen); }, 2500);
  }));
  await nextDay(page); // Monday (48), fast, while Sunday's text is still on its way
  const seen = await sampling;
  assert.ok(seen.length > 0);
  for (const [heading, verse] of seen) {
    assert.equal(heading === 'פרק כד', verse.startsWith('תהלים 24 '), `${heading} shown with "${verse}"`);
  }
  const screen = await readScreen(page);
  assert.equal(screen.heading, 'פרק מח');
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 48 ')));
  await context.close();
});

test('Sukkot: partial psalm 94 is numbered from its first verse', async () => {
  // 18 Tishrei 5787 = Tue 29 Sep 2026 -> 94:16-23
  const { page, context } = await open({ now: '2026-09-29T09:00:00+03:00' });
  const screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['ג\' דחוה"מ סוכות']);
  assert.equal(screen.heading, 'פרק צד (טז-כג)');
  assert.deepEqual(screen.verses.map(v => v.num), ['טז', 'יז', 'יח', 'יט', 'כ', 'כא', 'כב', 'כג']);
  assert.equal(screen.verses[0].text, 'תהלים 94 פסוק 16');
  await context.close();
});

test('Hoshana Rabba is named, abroad too', async () => {
  const { page, context } = await open({ now: '2026-10-02T09:00:00+03:00' });
  let screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['הושענא רבה']);
  assert.equal(screen.heading, 'פרק פב');
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  screen = await waitForScreen(page, s => s.chips.length > 0);
  assert.deepEqual(crowned(screen), ['הושענא רבה']);
  await context.close();
});

test('the diaspora switch adds the second day of Shavuot', async () => {
  const { page, context } = await open({ now: '2027-06-12T09:00:00+03:00' }); // Shabbat 7 Sivan 5787
  let screen = await readScreen(page);
  assert.deepEqual(chipNames(screen), ['יום שבת']);
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  screen = await waitForScreen(page, s => s.chips.length === 2);
  assert.deepEqual(chipNames(screen), ['יום שבת', 'שני של שבועות (חו"ל)']);
  assert.deepEqual(crowned(screen), ['יום שבת']);
  await context.close();
});

test('the Hebrew date pickers show the loaded date, including Shvat and Adar', async () => {
  const { page, context } = await open({ now: '2027-01-20T09:00:00+02:00' }); // 12 Sh'vat 5787, a leap year
  let screen = await readScreen(page);
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['י״ב', 'שבט', 'ה׳ תשפ״ז']);
  const months = await hebrewSelect(page, 1).locator('option').allTextContents();
  assert.ok(months.includes("אדר א'") && months.includes("אדר ב'") && !months.includes('אדר'), months.join());

  await hebrewSelect(page, 0).selectOption('14');
  await hebrewSelect(page, 1).selectOption('Adar II'); // Purim of a leap year
  await applyDate(page);
  screen = await waitForScreen(page, s => crowned(s)[0] === 'פורים');
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['י״ד', "אדר ב'", 'ה׳ תשפ״ז']);

  await hebrewSelect(page, 2).selectOption('5788'); // a regular year has a single Adar
  assert.equal((await readScreen(page)).hebrewSelects[1].label, 'אדר');
  await applyDate(page);
  screen = await waitForScreen(page, s => isHebrewDate(s, 'י״ד', 'תשפ״ח') && crowned(s)[0] === 'פורים');
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['י״ד', 'אדר', 'ה׳ תשפ״ח']);
  await showGregorian(page);
  assert.equal((await readScreen(page)).gregorianInput, '2028-03-12'); // the civil date of 14 Adar 5788
  await context.close();
});

test('Purim Katan is an ordinary day', async () => {
  const { page, context } = await open({ now: '2027-02-21T09:00:00+02:00' }); // 14 Adar I 5787, Sunday
  const screen = await readScreen(page);
  assert.deepEqual(chipNames(screen), ['יום ראשון']);
  assert.equal(screen.heading, 'פרק כד');
  await context.close();
});

test('a failed text request shows an error with a working retry button', async () => {
  let failures = 1;
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00',
    fail: url => (url.includes('sefaria') && failures-- > 0 ? 'abort' : false),
  });
  let screen = await waitForScreen(page, s => s.error !== '');
  assert.match(screen.error, TEXT_ERROR);
  await page.getByRole('button', { name: 'נסו שוב' }).click();
  screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(screen.error, '');
  assert.equal(screen.heading, 'פרק כד');
  assert.equal(screen.verses.length, VERSE_COUNTS[24]);
  await context.close();
});

test('a calendar server that fails or never answers changes nothing: the app works out the day by itself', async () => {
  for (const failure of ['500', 'json-error', 'abort', 'hang']) {
    // Chanukah, day 2
    const { page, context, errors } = await open({ now: '2026-12-06T08:00:00+02:00', fail: url => (url.includes('hebcal.com') ? failure : false) });
    const screen = await readScreen(page);
    assert.equal(screen.error, '', failure);
    assert.ok(isHebrewDate(screen, 'כ״ו', 'תשפ״ז'), screen.hebrewDate);
    assert.deepEqual(chipNames(screen), ['יום ראשון', "ב' דחנוכה"], failure);
    assert.deepEqual(crowned(screen), ["ב' דחנוכה"], failure);
    assert.equal(screen.verses.length, VERSE_COUNTS[30], failure);
    assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['כ״ו', 'כסלו', 'ה׳ תשפ״ז']);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('no request ever goes to hebcal.com', async () => {
  const { page, context, apiRequests } = await open({ now: '2026-12-06T08:00:00+02:00', serviceWorkers: 'allow' });
  await readScreen(page);
  await nextDay(page);
  await prevDay(page);
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  await hebrewSelect(page, 1).selectOption('Nisan');
  await applyDate(page);
  await waitForScreen(page, s => s.hebrewSelects[1].label === 'ניסן' && s.verses.length > 0);
  await showGregorian(page);
  await page.locator('footer input[type=date]').fill('2027-09-04');
  await applyDate(page);
  await waitForScreen(page, s => s.gregorianInput === '2027-09-04' && s.verses.length > 0);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await readScreen(page);
  assert.ok(requestsTo('sefaria.org', apiRequests).length > 0);
  assert.deepEqual(requestsTo('hebcal.com', apiRequests), []);
  assert.deepEqual((await cachedUrls(page)).filter(u => u.includes('hebcal')), []);
  await context.close();
});

test('Shushan Purim is offered without the crown', async () => {
  const { page, context } = await open({ now: '2027-03-24T09:00:00+02:00' }); // 15 Adar II 5787, Wednesday
  const screen = await readScreen(page);
  assert.deepEqual(chipNames(screen), ['יום רביעי', 'שושן פורים (ירושלים)']);
  assert.deepEqual(crowned(screen), ['יום רביעי']);
  assert.equal(screen.heading, 'פרק צד');
  await context.close();
});

test('an app left open moves on to the next day by itself, unless another date was chosen', async () => {
  const { page, context } = await open({ now: '2026-10-23T17:50:00+03:00' }); // Friday
  assert.deepEqual(crowned(await readScreen(page)), ['יום שישי']);
  const comeBack = async (time) => {
    await page.clock.setFixedTime(new Date(time));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  };
  await comeBack('2026-10-23T18:30:00+03:00'); // from 18:00 the next day is shown
  assert.deepEqual(crowned(await waitForScreen(page, s => s.chips[0]?.name === 'יום שבת')), ['יום שבת']);
  await comeBack('2026-10-25T07:00:00+02:00'); // reopened two days later
  assert.deepEqual(crowned(await waitForScreen(page, s => s.chips[0]?.name === 'יום ראשון')), ['יום ראשון']);

  await prevDay(page); // the user chose a date: leave it alone
  await waitForScreen(page, s => s.chips[0]?.name === 'יום שבת');
  await comeBack('2026-10-26T07:00:00+02:00');
  await page.waitForTimeout(500);
  assert.equal((await readScreen(page)).chips[0].name, 'יום שבת');
  await backToToday(page).click();
  await waitForScreen(page, s => s.chips[0]?.name === 'יום שני');
  await context.close();
});

test('the location choice is remembered', async () => {
  const { page, context } = await open({ now: '2027-06-12T09:00:00+03:00' }); // 7 Sivan: Shavuot II abroad
  await readScreen(page);
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  await waitForScreen(page, s => s.chips.length === 2);
  await page.reload();
  const screen = await waitForScreen(page, s => s.chips.length > 0);
  assert.deepEqual(chipNames(screen), ['יום שבת', 'שני של שבועות (חו"ל)']);
  assert.equal(await page.getByRole('button', { name: 'בחו"ל' }).getAttribute('aria-pressed'), 'true');
  await context.close();
});

const placeButton = (page, name) => page.locator('header').getByRole('button', { name, exact: true });
const placeState = async (page) => ({
  israel: await placeButton(page, 'בארץ').getAttribute('aria-pressed'),
  abroad: await placeButton(page, 'בחו"ל').getAttribute('aria-pressed'),
  note: await page.getByText('נבחר לפי אזור הזמן של המכשיר').count(),
  saved: await page.evaluate(() => localStorage.getItem('shir-shel-yom-diaspora')),
});

test('the first opening chooses the place by the time zone, says so once, and saves it', async () => {
  // Thu 29 Apr 2027: an ordinary day in Israel, the 8th day of Pesach abroad
  for (const [timezoneId, now, israel, crown, heading] of [
    ['Asia/Jerusalem', '2027-04-29T09:00:00+03:00', true, 'יום חמישי', 'פרק פא'],
    ['America/New_York', '2027-04-29T09:00:00-04:00', false, 'אחרון של פסח (חו"ל)', 'פרק קלח'],
  ]) {
    const { page, context } = await open({ timezoneId, now });
    let screen = await readScreen(page);
    assert.deepEqual(crowned(screen), [crown], timezoneId);
    assert.equal(screen.heading, heading, timezoneId);
    const chosen = { israel: String(israel), abroad: String(!israel), saved: israel ? '0' : '1' };
    assert.deepEqual(await placeState(page), { ...chosen, note: 1 }, timezoneId);
    await nextDay(page); // the note is about the place, and stays while the days are looked through
    assert.equal((await placeState(page)).note, 1);
    await page.reload(); // the next opening has nothing to explain
    screen = await readScreen(page);
    assert.deepEqual(crowned(screen), [crown], timezoneId);
    assert.deepEqual(await placeState(page), { ...chosen, note: 0 }, timezoneId);
    await context.close();
  }
});

test('the note about the place goes once the switch is used, also to confirm the choice', async () => {
  for (const pressed of ['בארץ', 'בחו"ל']) {
    const { page, context } = await open({ now: '2027-04-29T09:00:00+03:00' });
    await readScreen(page);
    await placeButton(page, pressed).click();
    const israel = pressed === 'בארץ';
    assert.deepEqual(await placeState(page), { israel: String(israel), abroad: String(!israel), note: 0, saved: israel ? '0' : '1' });
    await context.close();
  }
});

test('a place that was saved wins over the time zone, with nothing said', async () => {
  for (const [timezoneId, saved, crown] of [['America/New_York', '0', 'יום חמישי'], ['Asia/Jerusalem', '1', 'אחרון של פסח (חו"ל)']]) {
    const { page, context } = await open({ timezoneId, now: '2027-04-29T12:00:00+00:00', saved: { 'shir-shel-yom-diaspora': saved } });
    assert.deepEqual(crowned(await readScreen(page)), [crown], timezoneId);
    const state = await placeState(page);
    assert.deepEqual([state.note, state.saved], [0, saved], timezoneId);
    await context.close();
  }
});

test('when the time zone cannot be read, or nothing can be saved, the app still opens, on "בארץ"', async () => {
  const { page, context, errors } = await open({
    timezoneId: 'America/New_York', now: '2027-04-29T09:00:00-04:00',
    init: () => {
      Intl.DateTimeFormat.prototype.resolvedOptions = () => { throw new Error('no time zone'); };
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
    },
  });
  assert.deepEqual(crowned(await readScreen(page)), ['יום חמישי']);
  assert.equal(await placeButton(page, 'בארץ').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  await context.close();
});

const ruling = (page) => page.locator('[data-testid=ruling]');
const HEADER_CONTROLS = ['מצב כהה', 'יום קודם', 'יום הבא', 'בארץ', 'בחו"ל'];

test('every control of the header and of the ruling is there, large enough, and nothing covers it, on phones and desktops (real styles)', async () => {
  const [morning, evening, chanukah] = ['2026-09-10T09:00:00+03:00', '2026-09-10T19:00:00+03:00', '2026-12-10T09:00:00+02:00'];
  const otherPsalm = page => clickChip(page, 'דחנוכה');
  for (const width of [320, 360, 390, 768, 1280]) {
    // [now, what is done, the way back that turns up]
    for (const [now, step, wayBack] of [
      [morning, nextDay, 'חזרה להיום'], [evening, prevDay, 'לשיר של מחר'], [evening, nextDay, 'לשיר של מחר'], [chanukah, otherPsalm, 'חזרה לפרק קד'],
    ]) {
      const { page, context } = await open({ now, realStyles: true, width });
      await readScreen(page);
      for (const move of [null, step]) {
        if (move) await move(page);
        const { names, problems } = await page.evaluate(() => {
          const names = [], problems = [];
          if (document.documentElement.scrollWidth > innerWidth) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
          for (const el of document.querySelectorAll('header button, [data-testid=ruling] button')) {
            const box = el.getBoundingClientRect();
            const name = el.getAttribute('aria-label') || el.textContent.trim();
            names.push(name);
            if (el.scrollWidth > el.clientWidth) problems.push(`${name} does not fit`);
            if (box.left < 0 || box.right > innerWidth) problems.push(`${name} is off screen`);
            // what a finger hits, not the size of the box: the tap area of a button inside a line of text is taller than the line
            const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
            for (const [dx, dy] of [[0, 0], [-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5]]) {
              const hit = document.elementFromPoint(x + dx, y + dy);
              if (!(hit === el || el.contains(hit))) problems.push(`${name}: a tap ${dx},${dy} from its middle hits ${hit?.textContent.trim().slice(0, 30) || hit?.tagName}`);
            }
          }
          return { names, problems };
        });
        const where = `${width}px, ${now}, ${move ? 'after the step' : 'on opening'}`;
        assert.deepEqual(names.sort(), [...HEADER_CONTROLS, 'לוח הכללים', ...(move ? [wayBack] : [])].sort(), where);
        assert.deepEqual(problems, [], where);
      }
      await context.close();
    }
  }
});

test('with larger text nothing in the header or around the ruling runs into anything else, and every button is the one under the finger (real styles)', async () => {
  const sizes = {
    // the browser's own text size: everything written in rem grows
    browser: percent => { document.documentElement.style.fontSize = `${percent}%`; },
    // the phone's text size: only the letters grow
    phone: percent => {
      const style = document.getElementById('text-size') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'text-size' }));
      style.textContent = `* { text-size-adjust: ${percent}% !important; }`;
    },
  };
  for (const width of [320, 390]) {
    for (const [how, setSize] of Object.entries(sizes)) {
      const { page, context } = await open({ now: '2026-12-10T09:00:00+02:00', realStyles: true, width, isMobile: how === 'phone' }); // three psalms
      await readScreen(page);
      const lineHeight = () => ruling(page).locator('button').last().evaluate(button => button.getBoundingClientRect().height);
      const normal = await lineHeight();
      for (const psalm of ['ראש חודש', 'דחנוכה']) { // the ruled one, with its principle, and another one, with the way back
        await clickChip(page, psalm);
        for (const percent of [125, 150, 200]) {
          await page.evaluate(setSize, percent);
          await page.evaluate(() => window.scrollTo(0, 0));
          const problems = await page.evaluate(() => {
            const problems = [], pieces = [];
            const add = (name, el, { left, right }, middle, height) => pieces.push({ name, el, left, right, top: middle - height / 2, bottom: middle + height / 2 });
            const ruling = document.querySelector('[data-testid=ruling]');
            const parts = [document.querySelector('header'), ...document.querySelectorAll('[data-testid=psalm-chip]'), ruling, document.querySelector('main h2')];
            for (const part of parts) {
              const texts = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
              while (texts.nextNode()) {
                const range = document.createRange();
                range.selectNodeContents(texts.currentNode);
                const el = texts.currentNode.parentElement;
                // the letters themselves, about 0.7 of their size, without the empty part of the line
                for (const line of range.getClientRects()) add(texts.currentNode.data.trim(), el, line, line.top + line.height / 2, parseFloat(getComputedStyle(el).fontSize) * 0.7);
              }
              for (const icon of part.querySelectorAll('svg')) {
                const box = icon.getBoundingClientRect();
                if (box.width) add(`the icon of ${icon.closest('button, h1, [data-testid]').textContent.trim() || 'the theme'}`, icon, box, box.top + box.height / 2, box.height - 4);
              }
            }
            pieces.forEach((a, i) => pieces.slice(i + 1).forEach(b => {
              if (a.el === b.el) return;
              if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) problems.push(`${a.name} runs into ${b.name}`);
            }));
            for (const button of document.querySelectorAll('header button, [data-testid=ruling] button')) {
              button.scrollIntoView({ block: 'center' });
              const range = document.createRange();
              range.selectNodeContents(button);
              for (const line of range.getClientRects()) {
                for (const height of [0.1, 0.5, 0.9]) {
                  const hit = document.elementFromPoint(line.left + line.width / 2, line.top + line.height * height);
                  if (!(hit === button || button.contains(hit))) problems.push(`a tap on ${button.textContent.trim() || 'the theme'} hits ${hit?.textContent.trim().slice(0, 30)}`);
                }
              }
            }
            return [...new Set(problems)];
          });
          assert.deepEqual(problems, [], `${width}px, ${percent}% by the ${how}, ${psalm}`);
          assert.ok(await lineHeight() > normal * 1.2, `${how}: the text did grow`);
        }
        await page.evaluate(setSize, 100);
      }
      await context.close();
    }
  }
});

const rulingText = (page) => ruling(page).locator('svg + span, button, p').allTextContents();
const chipStyles = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid=psalm-chip]')].map(chip =>
  [chip.textContent.trim(), { background: getComputedStyle(chip).backgroundColor, crown: chip.querySelector('svg') && getComputedStyle(chip.querySelector('svg')).stroke }])));

test('the ruling is put into words, with the principle only where one of the printed principles decided', async () => {
  const SAYS = 'פסיקת הגר"א ליום זה';
  for (const [now, chips, principle] of [
    ['2026-10-25', 1, null], // an ordinary Sunday
    ['2026-11-11', 2, 'שיר של ראש חודש דוחה כל שיר אחר.'], // Rosh Chodesh on a weekday
    ['2026-12-10', 3, 'שיר של ראש חודש דוחה כל שיר אחר.'], // ...and in Chanukah
    ['2027-02-06', 1, null], // an ordinary Shabbat
    ['2026-12-05', 2, 'שיר של שבת דוחה שיר של יום טוב ושל חנוכה.'], // Shabbat Chanukah
    ['2026-09-26', 2, 'שיר של שבת דוחה שיר של יום טוב ושל חנוכה.'], // the first day of Sukkot on Shabbat
    ['2026-12-08', 2, null], // Chanukah on a weekday
    ['2026-09-29', 2, null], // Chol HaMoed on a weekday
    ['2027-03-23', 2, null], // Purim
    ['2027-03-24', 2, null], // Shushan Purim
    ['2025-03-15', 2, null], // Shushan Purim on Shabbat
  ]) {
    const { page, context } = await open({ now: `${now}T09:00:00+02:00` });
    const screen = await readScreen(page);
    assert.equal(screen.chips.length, chips, now);
    assert.deepEqual(await rulingText(page), [SAYS, 'לוח הכללים', ...(principle ? [principle] : [])], now);
    assert.equal(await ruling(page).locator('svg').count(), 1); // the crown is in front of its meaning
    await context.close();
  }
});

test('another psalm of the day: a neutral chip, a gold crown on the ruled one, and a line that leads back', async () => {
  for (const colorScheme of ['light', 'dark']) {
    const { page, context } = await open({ now: '2026-12-10T09:00:00+02:00', realStyles: true, colorScheme }); // 30 Kislev 5787
    await readScreen(page);
    const settled = () => page.waitForFunction(() => document.getAnimations().length === 0);
    const before = await chipStyles(page);
    await clickChip(page, 'דחנוכה');
    await waitForScreen(page, s => s.heading === 'פרק ל' && s.verses.length > 0);
    await settled();
    assert.deepEqual(await rulingText(page), ['פסיקת הגר"א ליום זה היא פרק קד', 'חזרה לפרק קד', 'לוח הכללים']);
    const other = await chipStyles(page);
    assert.equal(other['ראש חודש'].crown, before['ראש חודש'].crown, colorScheme); // the crown does not fade
    assert.notEqual(other["ו' דחנוכה"].background, before['ראש חודש'].background, colorScheme); // not the gold of the ruled one
    assert.notEqual(other["ו' דחנוכה"].background, before["ו' דחנוכה"].background, colorScheme); // and not an unselected one

    await page.getByRole('button', { name: 'חזרה לפרק קד' }).focus();
    await page.keyboard.press('Enter');
    const screen = await waitForScreen(page, s => s.heading === 'פרק קד' && s.verses.length > 0);
    assert.deepEqual(screen.chips.filter(c => c.active).map(c => c.name), ['ראש חודש']);
    assert.equal((await rulingText(page))[0], 'פסיקת הגר"א ליום זה');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /ראש חודש/); // the focus is on the ruled chip
    await context.close();
  }
});

test('when the weekday psalm is the ruled psalm too, the line does not call it another psalm', async () => {
  const { page, context } = await open({ now: '2026-10-01T09:00:00+03:00' }); // Thursday 20 Tishrei: 81 on both counts
  await readScreen(page);
  await clickChip(page, 'יום חמישי');
  const screen = await waitForScreen(page, s => s.chips[0].active);
  assert.equal(screen.heading, 'פרק פא');
  assert.deepEqual(await rulingText(page), ['פסיקת הגר"א ליום זה', 'לוח הכללים']);
  await context.close();
});

test('the crown stands out enough on every chip and beside the line, in both themes', async () => {
  for (const colorScheme of ['light', 'dark']) {
    const { page, context } = await open({ now: '2026-12-10T09:00:00+02:00', realStyles: true, colorScheme });
    await readScreen(page);
    for (const chosen of ['ראש חודש', 'יום חמישי']) {
      await clickChip(page, chosen);
      await page.waitForFunction(() => document.getAnimations().length === 0);
      const ratios = await page.evaluate(() => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
        const luminance = () => [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
          .map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const paint = color => { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); };
        return [...document.querySelectorAll('main svg')].map(svg => {
          const behind = [];
          for (let el = svg.parentElement; el; el = el.parentElement) behind.unshift(getComputedStyle(el).backgroundColor);
          behind.forEach(paint);
          const back = luminance();
          paint(getComputedStyle(svg).stroke);
          const [light, dark] = [back, luminance()].sort((a, b) => b - a);
          return (light + 0.05) / (dark + 0.05);
        });
      });
      assert.equal(ratios.length, 2, `${colorScheme}: the crown of the chip and of the line`);
      for (const ratio of ratios) assert.ok(ratio >= 3, `${colorScheme}, ${chosen}: ${ratio.toFixed(2)}:1`);
    }
    await context.close();
  }
});

test('the first verse starts no lower than before the header and the ruling were put into words', async () => {
  // [now, steps back or forward, how low the first verse was with the header of before]
  for (const [now, step, limit] of [
    ['2026-11-13T09:00:00+02:00', null, 457], ['2026-11-13T19:00:00+02:00', prevDay, 457], ['2026-11-11T09:00:00+02:00', null, 457],
    ['2026-12-05T09:00:00+02:00', nextDay, 457], ['2026-12-05T09:00:00+02:00', null, 457], ['2026-12-10T09:00:00+02:00', prevDay, 457],
    ['2026-12-10T09:00:00+02:00', null, 507],
  ]) {
    for (const width of [320, 390]) {
      const { page, context } = await open({ now, realStyles: true, width }); // a first opening: the note about the place is there too
      await readScreen(page);
      if (step) await step(page);
      await waitForScreen(page, s => s.verses.length > 0);
      await page.waitForFunction(() => document.getAnimations().length === 0);
      const top = await page.evaluate(() => document.querySelector('[data-testid=verse]').getBoundingClientRect().top + window.scrollY);
      assert.ok(top <= limit, `${width}px, ${now}: the first verse starts at ${top}px`);
      await context.close();
    }
  }
});

test('the rules table closes with Escape', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await page.getByRole('button', { name: 'לוח הכללים', exact: true }).click();
  await page.getByRole('heading', { name: /שיר של יום לפי מנהג/ }).waitFor();
  assert.ok(await page.evaluate(() => document.body.classList.contains('modal-open')));
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: /שיר של יום לפי מנהג/ }).waitFor({ state: 'detached' });
  assert.ok(!(await page.evaluate(() => document.body.classList.contains('modal-open'))));
  await context.close();
});

test('the rules table is a real dialog: focus goes in, stays in and comes back', async () => {
  const { page, context, errors } = await open({ now: '2026-10-25T09:00:00+02:00', realStyles: true });
  await readScreen(page);
  const dialog = page.getByRole('dialog', { name: /שיר של יום לפי מנהג/ });
  const focusIsIn = () => page.evaluate(() => !!document.querySelector('dialog').contains(document.activeElement));
  const closers = {
    escape: () => page.keyboard.press('Escape'),
    button: () => dialog.getByRole('button', { name: 'סגור' }).click(),
    backdrop: () => page.mouse.click(5, 5),
  };
  // from the line under the chips, and from the footer
  const openers = [page.getByRole('button', { name: 'לוח הכללים', exact: true }), page.locator('footer').getByRole('button', { name: /לוח הכללים/ })];
  for (const [opener, how, close] of openers.flatMap(opener => Object.entries(closers).map(closer => [opener, ...closer]))) {
    await opener.focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    assert.deepEqual(await dialog.boundingBox(), { x: 0, y: 0, width: 400, height: 900 });
    assert.ok(await focusIsIn(), `${how}: focus did not go in`);
    for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab']) {
      await page.keyboard.press(key);
      // from the dialog's ends the focus may pass through the browser's own controls (then <body> has it)
      assert.ok(await focusIsIn() || await page.evaluate(() => document.activeElement === document.body), `${how}: ${key} reached the page behind`);
    }
    await dialog.getByText('יום כיפור').click(); // a tap on the table itself does not close it
    assert.equal(await dialog.count(), 1);
    await close();
    await dialog.waitFor({ state: 'detached' });
    assert.ok(await opener.evaluate(el => el === document.activeElement), `${how}: the focus did not come back`);
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('modal-open'))), how);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('the installed app opens offline with the last psalm it showed', async () => {
  const { page, context, setOffline } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow' });
  await readScreen(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now the service worker sees, and keeps, everything the page loads
  await readScreen(page);
  const needed = ['babel', 'react-dom', 'tailwind', 'Psalms.24'];
  await waitForCache(page, urls => needed.every(part => urls.some(u => u.includes(part))), needed.join());
  setOffline(true);
  await page.goto(page.url() + '?fbclid=shared-link');
  const screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  assert.equal(screen.heading, 'פרק כד');
  assert.equal(screen.verses.length, VERSE_COUNTS[24]);
  await context.close();
});

test('a text answer without verses is an error, not an empty psalm', async () => {
  let answer = 'json-error';
  const { page, context } = await open({ now: '2026-12-06T08:00:00+02:00' }); // Chanukah, day 2
  await readScreen(page);
  await context.route(/sefaria\.org/, route => answer === 'ok' ? route.fallback()
    : route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { 'json-error': { error: 'Too many requests' }, empty: { he: [] }, blank: { he: ['', ''] }, text: { he: '' } }[answer] }));
  for (answer of ['json-error', 'empty', 'blank', 'text']) {
    await page.reload();
    const screen = await waitForScreen(page, s => s.error !== '' || s.verses.length > 0);
    assert.match(screen.error, TEXT_ERROR, answer);
    assert.deepEqual(crowned(screen), ["ב' דחנוכה"], answer); // the day itself is right
    assert.equal(screen.heading, 'פרק ל', answer);
  }
  answer = 'ok';
  await page.getByRole('button', { name: 'נסו שוב' }).click();
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.deepEqual(crowned(screen), ["ב' דחנוכה"]);
  await context.close();
});

test('Hebrew date picks: the last choice wins, even when an earlier text is slow', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday 14 Cheshvan 5787
    delay: url => (/Psalms\.(92|81)\?/.test(url) ? 1500 : 0), // 20 Cheshvan is Shabbat (92), 25 Cheshvan a Thursday (81)
  });
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await applyDate(page); // slow
  await hebrewSelect(page, 0).selectOption('22');
  await applyDate(page); // Monday (48)
  await page.waitForTimeout(2000);
  let screen = await readScreen(page);
  assert.equal(screen.hebrewSelects[0].label, 'כ״ב');
  assert.ok(screen.hebrewDate.startsWith('כ״ב'), screen.hebrewDate);
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 48 ')));

  await hebrewSelect(page, 0).selectOption('25');
  await applyDate(page); // slow, and then the user goes back to today
  await backToToday(page).click();
  await page.waitForTimeout(2000);
  screen = await readScreen(page);
  assert.ok(screen.hebrewDate.startsWith('י״ד'), screen.hebrewDate);
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 24 ')));
  // and "today" still follows the clock
  await page.clock.setFixedTime(new Date('2026-10-26T07:00:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await waitForScreen(page, s => crowned(s)[0] === 'יום שני');
  await context.close();
});

test('a Hebrew date picked without a connection is shown at once, and its text loads when the connection returns', async () => {
  const { page, context, setOffline } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  setOffline(true);
  await context.setOffline(true);
  await hebrewSelect(page, 1).selectOption('Nisan');
  await applyDate(page);
  // 14 Nisan 5787 is a Wednesday (today, 14 Cheshvan, is a Sunday)
  const isShown = s => isHebrewDate(s, 'י״ד', 'תשפ״ז') && s.chips[0]?.name === 'יום רביעי';
  let screen = await waitForScreen(page, s => isShown(s) && s.error !== '');
  assert.equal(screen.hebrewSelects[1].label, 'ניסן');
  assert.deepEqual(crowned(screen), ['יום רביעי']);
  assert.equal(screen.heading, 'פרק צד');
  assert.match(screen.error, TEXT_ERROR);
  assert.equal(await applyEnabled(page), false);
  setOffline(false);
  await context.setOffline(false); // 'online'
  screen = await waitForScreen(page, s => isShown(s) && s.verses.length > 0);
  assert.equal(screen.error, '');
  await context.close();
});

test("after a day's text fails to load, the pickers show that day, and it and the date before it can be chosen again", async () => {
  let failing = false;
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fail: url => (failing ? 'abort' : false) });
  const shows = (day) => waitForScreen(page, s => isHebrewDate(s, day, 'תשפ״ז') && !s.error && s.verses.length > 0);
  await shows('י״ד');
  failing = true;
  await nextDay(page);
  const screen = await waitForScreen(page, s => s.error);
  failing = false;
  assert.ok(isHebrewDate(screen, 'ט״ו', 'תשפ״ז'), screen.hebrewDate);
  assert.equal(screen.hebrewSelects[0].label, 'ט״ו');
  assert.equal(await applyEnabled(page), false);

  await hebrewSelect(page, 0).selectOption('14'); // the date before
  await applyDate(page);
  await shows('י״ד');
  await hebrewSelect(page, 0).selectOption('15'); // the very date whose text failed
  await applyDate(page);
  await shows('ט״ו');
  await context.close();
});

test('the Hebrew pickers show the date from the first moment, even when nothing can be loaded', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fail: url => (/hebcal|sefaria/.test(url) ? 'hang' : false) });
  await page.waitForSelector('main');
  assert.equal((await glance(page)).loadingText, true); // the text is still on its way
  const labels = await page.locator('footer select').evaluateAll(all => all.map(s => s.selectedOptions[0].textContent));
  assert.deepEqual(labels, ['י״ד', 'חשוון', 'ה׳ תשפ״ז']);
  assert.equal(await applyEnabled(page), false);
  assert.equal(await page.locator('footer option[value=""]').count(), 0);
  await context.close();
});

test('a 30th picked in another month that has one stays the 30th', async () => {
  const { page, context } = await open({ now: '2026-12-09T09:00:00+02:00', fail: url => (url.includes('hebcal.com') ? 'json-error' : false) }); // 29 Kislev 5787
  await readScreen(page);
  await nextDay(page); // 30 Kislev
  await waitForScreen(page, s => isHebrewDate(s, 'ל׳', 'תשפ״ז') && s.verses.length > 0);
  await hebrewSelect(page, 1).selectOption("Sh'vat"); // also has a 30th
  await applyDate(page);
  const screen = await waitForScreen(page, s => isHebrewDate(s, 'ל׳', 'תשפ״ז') && s.hebrewSelects[1].label === 'שבט' && s.verses.length > 0);
  assert.deepEqual(crowned(screen), ['ראש חודש']);
  await context.close();
});

test('a late failure for a date already left does not disturb the next one', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday
    delay: url => (url.includes('Psalms.48') ? 800 : url.includes('Psalms.82') ? 2500 : 0),
    fail: url => (url.includes('Psalms.48') ? 'abort' : false),
  });
  await readScreen(page);
  await nextDay(page); // Monday: fails late
  await nextDay(page); // Tuesday: slow but fine
  await page.waitForTimeout(1500);
  assert.deepEqual(await glance(page), { loadingText: true, error: '' });
  const screen = await waitForScreen(page, s => s.verses.length > 0 && s.chips[0].name === 'יום שלישי');
  assert.equal(screen.error, '');
  await context.close();
});

test('a late failure of a psalm text already left does not disturb the next one', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday: psalm 24 fails late
    delay: url => (url.includes('Psalms.24') ? 800 : url.includes('Psalms.48') ? 2500 : 0),
    fail: url => (url.includes('Psalms.24') ? 'abort' : false),
  });
  await page.getByText('טוען פסוקים').waitFor(); // Sunday's psalm is on its way
  await nextDay(page); // Monday: psalm 48 is slow but fine
  await page.waitForTimeout(1500);
  assert.deepEqual(await glance(page), { loadingText: true, error: '' });
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(screen.heading, 'פרק מח');
  assert.equal(screen.error, '');
  await context.close();
});

test('the minute timer moves on to the next day at 18:00 by itself', async () => {
  const { page, context } = await open({ now: '2026-10-23T17:59:30+03:00', fakeTimers: true }); // Friday
  assert.deepEqual(crowned(await readScreen(page)), ['יום שישי']);
  await page.clock.fastForward('01:00');
  await waitForScreen(page, s => crowned(s)[0] === 'יום שבת');
  await context.close();
});

test('clearing the Gregorian date field keeps the current date', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await showGregorian(page);
  await page.locator('footer input[type=date]').fill('');
  await nextDay(page);
  const screen = await waitForScreen(page, s => s.gregorianInput === '2026-10-26' && s.verses.length > 0 && s.chips[0].name === 'יום שני');
  assert.deepEqual(crowned(screen), ['יום שני']);
  await context.close();
});

test('if the app cannot start, a message with a retry link replaces the blank page', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fail: url => (url.includes('/gra-logic.js') ? '404' : false) });
  assert.match(await page.locator('#root').innerText(), /טוען/);
  assert.equal(await page.locator('#root a').getAttribute('href'), './');
  assert.equal(await page.locator('.boot-failed').isVisible(), false); // not announced while the app may still start
  await page.locator('.boot-failed').waitFor({ state: 'visible', timeout: 15000 });
  await context.close();
});

test('after losing the connection, the app retries by itself when it returns', async () => {
  const { page, context, setOffline } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  setOffline(true);
  await context.setOffline(true);
  await nextDay(page);
  const offline = await waitForScreen(page, s => s.error !== '');
  assert.deepEqual(crowned(offline), ['יום שני']); // the day is known without a connection; only its text is missing
  assert.equal(offline.heading, 'פרק מח');
  assert.equal(offline.verses.length, 0);
  setOffline(false);
  await context.setOffline(false); // fires 'online'
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.deepEqual(crowned(screen), ['יום שני']);
  await context.close();
});

test('service worker: server errors and other files of the site do not replace the saved app', async () => {
  let textFails = false;
  const { page, context, setOffline } = await open({
    now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow',
    fail: url => (textFails && url.includes('sefaria') ? '500' : false),
  });
  await readScreen(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await readScreen(page);
  await waitForCache(page, urls => urls.some(u => u.includes('Psalms.24')), 'the text');

  textFails = true; // a server error is answered from the saved copy
  await page.reload();
  let screen = await readScreen(page);
  assert.equal(screen.error, '');
  assert.deepEqual(crowned(screen), ['יום ראשון']);

  const appUrl = page.url();
  await page.goto(appUrl + 'manifest.json'); // opening another file of the site...
  setOffline(true);
  await page.goto(appUrl); // ...does not replace the app page saved for offline use
  screen = await readScreen(page);
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  await context.close();
});

test('service worker: the app opens offline right after installing', async () => {
  const { page, context, setOffline } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow' });
  await readScreen(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await waitForCache(page, urls => ['react@', 'react-dom@', 'babel', 'tailwind', 'gra-logic.js'].every(part => urls.some(u => u.includes(part))), 'precache');
  setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: 'שיר של יום' }).waitFor(); // React rendered the app, not a blank page
  const screen = await readScreen(page);
  assert.ok(screen.error !== '' || screen.verses.length > 0);
  assert.equal(screen.heading, 'פרק כד'); // the day is there either way
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  await context.close();
});

// The texts that are saved for the days to come, as in "Psalms.94.1-15"
const savedTexts = (urls) => urls.filter(u => u.startsWith(`${TEXTS_CACHE} `)).map(u => u.match(/Psalms\.[^?]+/)[0]);
const allTexts = logic.PSALM_TEXTS.map(chapter => `Psalms.${chapter}`);
const waitForAllTexts = (page) => waitForCache(page, urls => savedTexts(urls).length === allTexts.length, 'every text');
const comeBackAt = async (page, time) => {
  await page.clock.setFixedTime(new Date(time));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
};

test('a new morning without a connection: after one visit the day before, the whole psalm is there', async () => {
  const { page, context, errors, setOffline } = await open({ now: '2026-12-09T09:00:00+02:00', serviceWorkers: 'allow' }); // 29 Kislev 5787
  await readScreen(page);
  assert.deepEqual(savedTexts(await waitForAllTexts(page)).sort(), [...allTexts].sort());
  setOffline(true);
  await page.clock.setFixedTime(new Date('2026-12-10T07:00:00+02:00'));
  await page.goto(page.url());
  let screen = await readScreen(page);
  assert.ok(isHebrewDate(screen, 'ל׳', 'תשפ״ז'), screen.hebrewDate);
  assert.deepEqual(chipNames(screen), ['יום חמישי', 'ראש חודש', "ו' דחנוכה"]);
  assert.deepEqual(crowned(screen), ['ראש חודש']);
  assert.equal(screen.error, '');
  assert.equal(screen.heading, 'פרק קד');
  assert.deepEqual(screen.verses.at(-1), { num: 'לה', text: `תהלים 104 פסוק ${VERSE_COUNTS[104]}` });
  // the other psalms of the day, and another date, open too
  await clickChip(page, "ו' דחנוכה");
  screen = await waitForScreen(page, s => s.heading === 'פרק ל' && s.verses.length > 0);
  assert.equal(screen.verses.length, VERSE_COUNTS[30]);
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  await hebrewSelect(page, 0).selectOption('22');
  await hebrewSelect(page, 1).selectOption('Nisan');
  await applyDate(page);
  screen = await waitForScreen(page, s => crowned(s)[0] === 'אחרון של פסח (חו"ל)' && s.verses.length > 0);
  assert.equal(screen.verses.length, VERSE_COUNTS[138]);
  assert.deepEqual(errors, []);
  await context.close();
});

test('without a connection the day changes correctly over the end of a month and of a year', async () => {
  // Thu 10 Sep 2026 = 28 Elul 5786
  const { page, context, setOffline } = await open({ now: '2026-09-10T09:00:00+03:00', serviceWorkers: 'allow' });
  await readScreen(page);
  await waitForAllTexts(page);
  setOffline(true);
  const days = [
    ['2026-09-12T08:00:00+03:00', ['א׳', 'תשפ״ז'], 'יום שבת', 'פרק צב'], // the first day of a Hebrew year
    ['2026-09-13T08:00:00+03:00', ['ב׳', 'תשפ״ז'], 'ראש השנה', 'פרק פא'],
    ['2026-10-01T08:00:00+03:00', ['כ׳', 'תשפ״ז'], 'ה\' דחוה"מ סוכות', 'פרק פא'], // a new civil month
    ['2026-12-31T08:00:00+02:00', ['כ״א', 'תשפ״ז'], 'יום חמישי', 'פרק פא'],
    ['2027-01-01T08:00:00+02:00', ['כ״ב', 'תשפ״ז'], 'יום שישי', 'פרק צג'], // a new civil year
  ];
  for (const reopened of [false, true]) {
    for (const [time, date, crown, heading] of days) {
      await comeBackAt(page, time);
      if (reopened) await page.reload();
      const screen = await waitForScreen(page, s => isHebrewDate(s, ...date) && s.verses.length > 0);
      assert.deepEqual(crowned(screen), [crown], time);
      assert.equal(screen.heading, heading, time);
      assert.equal(screen.error, '', time);
    }
  }
  await context.close();
});

test('service worker: a saved text is shown at once and refreshed for the next time, and only by an answer with verses', async () => {
  let version = 'first', wait = 0, hang = false, answered = 0;
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow' });
  await context.route(/Psalms\.24\?/, async route => {
    if (hang) return;
    const he = { first: ['first'], second: ['second'], empty: [], blank: [''], none: undefined }[version];
    const status = version === 'broken' ? 500 : 200;
    if (wait) await new Promise(done => setTimeout(done, wait));
    await route.fulfill({ status, headers: { 'access-control-allow-origin': '*' }, json: { he } });
    answered++;
  });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await waitForAllTexts(page);
  const shownText = async () => {
    const before = answered;
    await page.reload();
    const screen = await waitForScreen(page, s => s.verses.length > 0);
    for (let tries = 0; !hang && answered === before && tries < 50; tries++) await page.waitForTimeout(100);
    await page.waitForTimeout(200); // the answer is being saved (or not)
    return screen.verses.map(v => v.text).join();
  };
  assert.equal(await shownText(), 'first');
  version = 'second';
  assert.equal(await shownText(), 'first'); // the saved one, at once...
  assert.equal(await shownText(), 'second'); // ...and the new one the next time
  for (version of ['empty', 'blank', 'none', 'broken']) {
    assert.equal(await shownText(), 'second', version);
    assert.equal(await shownText(), 'second', version);
  }
  hang = true; // a server that never answers does not delay the saved text
  const start = Date.now();
  assert.equal(await shownText(), 'second');
  assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
  await context.close();
});

test('service worker: an answer to an older request that arrives late does not replace a newer one', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow' });
  await readScreen(page);
  await waitForAllTexts(page);
  let requests = 0;
  await context.route(/Psalms\.48\?/, async route => {
    const number = ++requests;
    if (number === 1) await new Promise(done => setTimeout(done, 1200));
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { he: [`answer ${number}`] } });
  });
  const url = 'https://www.sefaria.org/api/texts/Psalms.48?context=0&he=1';
  const saved = () => page.evaluate(async ([name, url]) => (await (await (await caches.open(name)).match(url)).json()).he[0], [TEXTS_CACHE, url]);
  await page.evaluate(url => fetch(url), url);
  await page.waitForTimeout(100);
  await page.evaluate(url => fetch(url), url);
  await page.waitForTimeout(600);
  assert.equal(await saved(), 'answer 2');
  await page.waitForTimeout(1200); // the first answer is here
  assert.equal(requests, 2);
  assert.equal(await saved(), 'answer 2');
  await context.close();
});

test('the other texts are saved quietly: one at a time, stopping at the first failure, going on when the connection returns', async () => {
  let failing = true, open_ = 0, most = 0;
  const { page, context, apiRequests, errors } = await open({
    now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow',
    fail: url => (failing && url.includes('Psalms.82') ? 'abort' : false),
  });
  await context.route(/sefaria/, async route => {
    most = Math.max(most, ++open_);
    await new Promise(done => setTimeout(done, 20));
    await route.fallback();
    open_--;
  });
  const before = await readScreen(page);
  await waitForCache(page, urls => savedTexts(urls).length === 2, 'the texts before the failure');
  await page.waitForTimeout(1000);
  assert.deepEqual(savedTexts(await cachedUrls(page)), ['Psalms.24', 'Psalms.48']); // stopped at the third
  assert.equal(apiRequests.filter(u => u.includes('Psalms.82')).length, 1);
  assert.deepEqual(await readScreen(page), before); // and the reader sees none of it
  await nextDay(page); // showing another day does not start it again
  await waitForScreen(page, s => s.heading === 'פרק מח' && s.verses.length > 0);
  await backToToday(page).click();
  await waitForScreen(page, s => s.heading === before.heading && s.verses.length > 0);
  await page.waitForTimeout(300);
  assert.equal(apiRequests.filter(u => u.includes('Psalms.82')).length, 1);
  assert.equal(await page.locator('[role=alert]').count(), 0);

  failing = false;
  await context.setOffline(true);
  await context.setOffline(false); // 'online'
  await waitForAllTexts(page);
  assert.equal(most, 1);
  // everything is saved: opening the app again asks only for the text it shows
  const count = apiRequests.length;
  await page.reload();
  await readScreen(page);
  await page.waitForTimeout(800);
  assert.deepEqual(apiRequests.slice(count).map(u => u.match(/Psalms\.[^?]+/)[0]), ['Psalms.24']);
  assert.deepEqual(await readScreen(page), before);
  assert.deepEqual(errors, []);
  await context.close();
});

test('the other texts wait while the reader is waiting for a text', async () => {
  let slow = false;
  const { page, context, apiRequests } = await open({
    now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow',
    delay: url => (slow && url.includes('Psalms.93') ? 1500 : 60),
  });
  await readScreen(page);
  await waitForCache(page, urls => savedTexts(urls).length > 0, 'a first text');
  slow = true;
  await showGregorian(page);
  await page.locator('footer input[type=date]').fill('2026-10-30'); // Friday, whose text is not saved yet
  await applyDate(page);
  await page.waitForTimeout(400);
  assert.equal((await glance(page)).loadingText, true);
  const count = apiRequests.length;
  await page.waitForTimeout(600);
  assert.equal(apiRequests.length, count);
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(screen.heading, 'פרק צג');
  await waitForAllTexts(page); // and then they go on
  await context.close();
});

test('service worker: moving up from the previous version keeps the texts that were saved, and only them', async () => {
  const { page, context, setOffline } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow', fail: url => (url.includes('sefaria') ? 'abort' : false) });
  await page.goto(page.url() + 'manifest.json'); // same origin, without the app
  await page.evaluate(async () => {
    for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
    for (const name of await caches.keys()) await caches.delete(name);
    const old = await caches.open('shir-shel-yom-cache-v5');
    const text = (chapter, he) => old.put(`https://www.sefaria.org/api/texts/Psalms.${chapter}?context=0&he=1`,
      new Response(JSON.stringify({ he }), { headers: { 'content-type': 'application/json', vary: 'Origin' } }));
    await text(24, ['saved 24']);
    await text('94.16-23', ['saved 94']);
    await text(48, []); // the old version also kept answers without verses
    await old.put('https://www.hebcal.com/converter?cfg=json&date=2026-10-25&g2h=1', new Response('{}'));
    await (await caches.open('smartlearn-cache-v1')).put('/other', new Response('other'));
  });
  await page.goto(page.url().replace('manifest.json', ''));
  const urls = await waitForCache(page, urls => !urls.some(u => u.startsWith('shir-shel-yom-cache-v5')), 'v5 removed');
  assert.deepEqual(savedTexts(urls).sort(), ['Psalms.24', 'Psalms.94.16-23']);
  assert.ok(!urls.some(u => u.includes('hebcal')));
  assert.ok(urls.some(u => u.startsWith('smartlearn-cache-v1 ')));
  setOffline(true);
  await page.reload();
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.deepEqual(screen.verses.map(v => v.text), ['saved 24']);
  await context.close();
});

test('service worker: the calendar requests of an older page that is still open keep working', async () => {
  const { page, context, setOffline } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow' });
  await readScreen(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const ask = () => page.evaluate(async () => {
    const [events, date] = await Promise.all(['hebcal?v=1&cfg=json&maj=on&min=on&mod=on&nx=on&year=2026&month=12&c=off&geo=none&i=on', 'converter?cfg=json&date=2026-12-06&g2h=1']
      .map(async path => (await fetch(`https://www.hebcal.com/${path}`)).json()));
    return [events.items.length > 0, date.hm, date.hd];
  });
  assert.deepEqual(await ask(), [true, 'Kislev', 26]);
  setOffline(true);
  assert.deepEqual(await ask(), [true, 'Kislev', 26]);
  await context.close();
});

test('while a text loads the chips, the heading, the focus and the scroll position stay', async () => {
  const { page, context } = await open({
    now: '2026-12-10T09:00:00+02:00', realStyles: true, // 30 Kislev 5787: three psalms
    delay: url => (url.includes('Psalms.30') ? 1000 : 0),
  });
  await readScreen(page);
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const chip = page.locator('[data-testid=psalm-chip]', { hasText: 'דחנוכה' });
  const tall = await height();
  await page.evaluate(() => window.scrollTo(0, 150));
  await chip.focus();
  await page.keyboard.press('Enter');
  await page.getByText('טוען פסוקים').waitFor();
  assert.equal(await page.locator('[data-testid=psalm-chip]').count(), 3);
  assert.equal(await page.locator('main h2').innerText(), 'פרק ל');
  assert.equal(await page.locator('[data-testid=verse]').count(), 0); // the text that was here belongs to another psalm
  assert.ok(await height() >= tall - 60, `the page shrank from ${tall} to ${await height()}`);
  assert.equal(await page.evaluate(() => window.scrollY), 150);
  await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(await chip.evaluate(el => el === document.activeElement), true);
  assert.equal(await page.evaluate(() => window.scrollY), 150);
  await context.close();
});

test('the day arrows stay under the finger: a week of steps without scrolling, on narrow and wide screens', async () => {
  for (const width of [320, 390, 1280]) {
    // Tuesday 28 Kislev 5787: one to three chips, long psalms and short ones
    const { page, context } = await open({ now: '2026-12-08T09:00:00+02:00', realStyles: true, width, delay: url => (url.includes('sefaria') ? 150 : 0) });
    await readScreen(page);
    const arrows = { next: page.getByRole('button', { name: 'יום הבא' }), prev: page.getByRole('button', { name: 'יום קודם' }) };
    const place = async () => JSON.stringify([await arrows.prev.boundingBox(), await arrows.next.boundingBox()]);
    const [prev, next, date] = [await arrows.prev.boundingBox(), await arrows.next.boundingBox(), await page.locator('header .font-serif').boundingBox()];
    for (const box of [prev, next]) assert.ok(box.width >= 48 && box.height >= 48, `${width}px: ${JSON.stringify(box)}`);
    assert.ok(prev.x >= date.x + date.width && next.x + next.width <= date.x, `${width}px: the previous day is on the right, the next on the left`);
    assert.equal(await arrows.next.innerText(), 'יום הבא'); // the words are on screen, not only in a tooltip
    const before = await place();
    for (let step = 0; step < 7; step++) {
      await page.mouse.click(next.x + next.width / 2, next.y + next.height / 2); // the same spot each time
      assert.equal(await place(), before, `${width}px, while day ${step + 1} loads`);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await readScreen(page);
      assert.equal(await place(), before, `${width}px, day ${step + 1}`);
    }
    let screen = await waitForScreen(page, s => s.verses.length > 0);
    assert.ok(isHebrewDate(screen, 'ה׳', 'תשפ״ז'), screen.hebrewDate); // 5 Tevet
    // quick steps, before the texts arrive, with the keyboard: the focus stays on the arrow
    await arrows.prev.focus();
    for (let step = 0; step < 7; step++) await page.keyboard.press('Enter');
    screen = await waitForScreen(page, s => isHebrewDate(s, 'כ״ח', 'תשפ״ז') && s.verses.length > 0);
    assert.equal(screen.heading, 'פרק ל');
    assert.equal(await arrows.prev.evaluate(el => el === document.activeElement), true);
    await context.close();
  }
});

test('the first and the last date the app can show stop the arrows, and nothing breaks', async () => {
  const { page, context, errors } = await open({ now: '9999-12-31T09:00:00+02:00' });
  let screen = await readScreen(page);
  assert.ok(screen.hebrewDate.startsWith('כ״ח'), screen.hebrewDate);
  await nextDay(page);
  await page.waitForTimeout(200);
  assert.equal((await readScreen(page)).hebrewDate, screen.hebrewDate);
  await hebrewSelect(page, 0).selectOption('29'); // the next day too cannot be shown
  assert.equal(await applyEnabled(page), false);
  assert.deepEqual(errors, []);
  await context.close();
});

// What the header says about the date shown: the civil date, the word beside it and the way back
const dateState = (page) => page.evaluate(() => {
  const header = document.querySelector('header');
  const line = [...header.querySelectorAll('p')].map(p => p.textContent).find(text => /^יום .* \d{4}$/.test(text));
  return {
    line,
    word: header.querySelector('[data-testid=relative-day]')?.textContent || '',
    back: [...header.querySelectorAll('button')].map(b => b.textContent.trim()).find(text => text === 'חזרה להיום' || text === 'לשיר של מחר') || '',
    evening: header.textContent.includes('מ-18:00 מוצג השיר של מחר בבוקר'),
    pill: header.querySelector('.font-serif').className,
  };
});
const statedAs = async (page, word, back, evening = false) => {
  const state = await dateState(page);
  assert.deepEqual({ word: state.word, back: state.back, evening: state.evening }, { word, back, evening });
  return state;
};

test('the header names the weekday and the civil date, and marks a date that is not today, with the way back', async () => {
  const { page, context, errors } = await open({ now: '2027-04-22T09:00:00+03:00' });
  await readScreen(page);
  const today = await statedAs(page, '', '');
  assert.equal(today.line, 'יום חמישי, 22 באפריל 2027');
  assert.equal(await page.getByRole('button', { name: 'הצג את היום' }).count(), 0); // nothing that does nothing

  await nextDay(page);
  const tomorrow = await statedAs(page, 'מחר', 'חזרה להיום');
  assert.equal(tomorrow.line, 'יום שישי, 23 באפריל 2027');
  assert.notEqual(tomorrow.pill, today.pill); // the date itself looks different too
  await nextDay(page);
  await statedAs(page, 'לא היום', 'חזרה להיום');
  await backToToday(page).focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await dateState(page), today);
  assert.match(await page.evaluate(() => document.activeElement.textContent), /22 באפריל 2027/); // the focus is on the date
  await prevDay(page);
  await statedAs(page, 'אתמול', 'חזרה להיום');
  await nextDay(page); // back on today with the arrow
  await statedAs(page, '', '');

  await hebrewSelect(page, 2).selectOption('5788');
  await applyDate(page);
  await waitForScreen(page, s => isHebrewDate(s, 'ט״ו', 'תשפ״ח'));
  await statedAs(page, 'לא היום', 'חזרה להיום');
  await page.reload(); // opening again starts from today
  await readScreen(page);
  await statedAs(page, '', '');
  assert.deepEqual(errors, []);
  await context.close();
});

test('from 18:00 the words stay true: tomorrow is announced, and the civil today is "היום"', async () => {
  const { page, context } = await open({ now: '2027-04-22T18:05:00+03:00' }); // Thursday evening
  await readScreen(page);
  const evening = await statedAs(page, '', '', true);
  assert.equal(evening.line, 'יום שישי, 23 באפריל 2027');
  await prevDay(page);
  assert.equal((await statedAs(page, 'היום', 'לשיר של מחר')).line, 'יום חמישי, 22 באפריל 2027');
  await prevDay(page);
  await statedAs(page, 'אתמול', 'לשיר של מחר');
  await page.getByRole('button', { name: 'לשיר של מחר' }).click();
  assert.deepEqual(await dateState(page), evening);
  await nextDay(page);
  await statedAs(page, 'לא היום', 'לשיר של מחר');
  // after midnight the evening's psalm is simply today's
  await page.getByRole('button', { name: 'לשיר של מחר' }).click();
  await comeBackAt(page, '2027-04-23T00:01:00+03:00');
  await page.waitForFunction(() => !document.querySelector('header').textContent.includes('מ-18:00'));
  assert.equal((await statedAs(page, '', '')).line, 'יום שישי, 23 באפריל 2027');
  await context.close();
});

test('the mark turns up by itself when 18:00 or midnight passes, and when the app comes back days later', async () => {
  const { page, context } = await open({ now: '2027-04-22T17:58:30+03:00', fakeTimers: true }); // Thursday
  await readScreen(page);
  await nextDay(page); // Friday, looked up on Thursday afternoon
  await statedAs(page, 'מחר', 'חזרה להיום');
  const wait = async (time, word) => {
    await page.clock.fastForward(time);
    await page.waitForFunction(word => (document.querySelector('[data-testid=relative-day]')?.textContent || '') === word, word);
  };
  await wait('02:00', ''); // 18:00: Friday is what the app shows by itself now
  await statedAs(page, '', '', true);
  await prevDay(page); // Thursday, and it is still Thursday
  await statedAs(page, 'היום', 'לשיר של מחר');
  await wait('06:01:00', 'אתמול'); // midnight
  await statedAs(page, 'אתמול', 'חזרה להיום');
  await page.clock.fastForward(3 * 24 * 60 * 60 * 1000); // the app was in the background for days
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => document.querySelector('[data-testid=relative-day]')?.textContent === 'לא היום');
  const state = await statedAs(page, 'לא היום', 'חזרה להיום');
  assert.equal(state.line, 'יום חמישי, 22 באפריל 2027'); // the date that was picked stays
  await context.close();
});

test('a change of day or psalm is announced once, and the first screen is not', async () => {
  const { page, context } = await open({ now: '2026-12-09T09:00:00+02:00', delay: url => (url.includes('sefaria') ? 300 : 0) }); // 29 Kislev 5787
  const status = page.locator('[role=status]');
  assert.equal(await status.count(), 1);
  await page.evaluate(() => {
    window.said = [];
    new MutationObserver(() => window.said.push(document.querySelector('[role=status]').textContent))
      .observe(document.querySelector('[role=status]'), { childList: true, characterData: true, subtree: true });
  });
  await readScreen(page);
  assert.equal(await status.textContent(), '');
  await nextDay(page);
  await waitForScreen(page, s => s.verses.length > 0 && s.heading === 'פרק קד');
  await clickChip(page, 'דחנוכה');
  await waitForScreen(page, s => s.verses.length > 0 && s.heading === 'פרק ל');
  assert.deepEqual(await page.evaluate(() => window.said), ['ל׳ כסלו, ראש חודש, פרק קד', "ל׳ כסלו, ו' דחנוכה, פרק ל"]);
  await context.close();
});

test('after "נסו שוב" the keyboard focus stays by the text', async () => {
  let failing = true;
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fail: url => (failing && url.includes('sefaria') ? 'abort' : false) });
  await waitForScreen(page, s => s.error !== '');
  await page.getByRole('button', { name: 'נסו שוב' }).focus();
  failing = false;
  await page.keyboard.press('Enter');
  await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'פרק כד');
  await context.close();
});

test('when the day changes by itself, the new psalm is shown from its beginning', async () => {
  const { page, context } = await open({ now: '2026-10-25T17:59:00+02:00', realStyles: true }); // Sunday
  await readScreen(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const end = await page.evaluate(() => window.scrollY);
  assert.ok(end > 200, `the page is long enough to scroll: ${end}px`);
  await comeBackAt(page, '2026-10-25T17:59:30+02:00'); // still the same day: nothing moves
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.scrollY), end);
  await comeBackAt(page, '2026-10-25T18:00:00+02:00');
  await waitForScreen(page, s => crowned(s)[0] === 'יום שני' && s.verses.length > 0);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await context.close();
});

test('service worker: old Gra caches are removed, other apps on the site are left alone', async () => {
  const { page, context } = await open({ serviceWorkers: 'allow' });
  await page.goto(page.url() + 'manifest.json'); // same origin, before the new worker exists
  await page.evaluate(async () => {
    await (await caches.open('shir-shel-yom-cache-v2')).put('/old', new Response('old'));
    await (await caches.open('smartlearn-cache-v1')).put('/other', new Response('other'));
    localStorage.setItem('smartlearn-settings', 'kept');
  });
  await page.goto(page.url().replace('manifest.json', ''));
  await page.evaluate(() => navigator.serviceWorker.ready);
  const urls = await waitForCache(page, urls => !urls.some(u => u.startsWith('shir-shel-yom-cache-v2')), 'v2 removed');
  assert.ok(urls.some(u => u.startsWith('smartlearn-cache-v1 ')));
  assert.ok(urls.some(u => u.startsWith('shir-shel-yom-cache-v6 ')));
  assert.equal(await page.evaluate(() => localStorage.getItem('smartlearn-settings')), 'kept');
  await context.close();
});

test('weak reception: servers that never answer are waited for once, and then the saved copies are used', async () => {
  let hangs = () => false;
  const { page, context, errors } = await open({ now: '2026-10-25T09:00:00+02:00', serviceWorkers: 'allow', fail: url => (hangs(url) ? 'hang' : false) });
  await readScreen(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await readScreen(page);
  const needed = ['babel', 'react-dom', 'tailwind', 'Psalms.24'];
  await waitForCache(page, urls => needed.every(part => urls.some(u => u.includes(part))), needed.join());
  // Only the text; then everything, the page itself included.
  for (const which of [url => /sefaria/.test(url), () => true]) {
    hangs = which;
    const start = Date.now();
    await page.goto(page.url(), { waitUntil: 'commit' });
    await page.waitForSelector('main');
    const screen = await readScreen(page);
    const seconds = (Date.now() - start) / 1000;
    assert.equal(screen.heading, 'פרק כד');
    assert.equal(screen.verses.length, VERSE_COUNTS[24]);
    assert.ok(seconds < 8, `${seconds} s`);
    // A quick answer ends the "slow" minute, so the next round starts by waiting again.
    hangs = () => false;
    await page.reload();
    await readScreen(page);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('a server that never answers, with nothing saved: an error with a retry button, not an endless wait', async () => {
  let hang = true;
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fakeTimers: true, fail: url => (hang && /hebcal|sefaria/.test(url) ? 'hang' : false) });
  await page.getByText('טוען פסוקים').waitFor();
  await page.clock.runFor(16000);
  let screen = await waitForScreen(page, s => s.error !== '');
  assert.match(screen.error, TEXT_ERROR);
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  hang = false;
  await page.getByRole('button', { name: 'נסו שוב' }).click();
  screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  await context.close();
});

test('an answer that arrives after the error is still shown', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fakeTimers: true, delay: url => (url.includes('sefaria') ? 2500 : 0) });
  await page.getByText('טוען פסוקים').waitFor();
  await page.clock.runFor(16000);
  assert.match((await waitForScreen(page, s => s.error !== '')).error, TEXT_ERROR);
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(screen.error, '');
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  await context.close();
});

test('leaving the app while it loads, and coming back later, is not an error', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fakeTimers: true, delay: () => 1000 });
  await page.getByText('טוען פסוקים').waitFor();
  await page.clock.fastForward(10 * 60 * 1000); // like a phone that froze the page: timers fire once, late
  const screen = await readScreen(page); // waits until nothing is loading
  assert.equal(screen.error, '');
  assert.equal(screen.heading, 'פרק כד');
  assert.equal(screen.verses.length, VERSE_COUNTS[24]);
  await context.close();
});

test('back on today after looking at another day: the app follows today again', async () => {
  const { page, context } = await open({ now: '2026-10-25T08:00:00+02:00', fakeTimers: true });
  await readScreen(page);
  await nextDay(page);
  await waitForScreen(page, s => crowned(s)[0] === 'יום שני');
  // Still on the other day: it stays there.
  await page.clock.fastForward(2 * 60 * 1000);
  assert.deepEqual(crowned(await readScreen(page)), ['יום שני']);
  await prevDay(page);
  await waitForScreen(page, s => crowned(s)[0] === 'יום ראשון');
  await page.clock.fastForward(23 * 60 * 60 * 1000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const screen = await waitForScreen(page, s => crowned(s)[0] === 'יום שני');
  assert.equal(screen.heading, 'פרק מח');
  await context.close();
});

test('while the next day\'s text is loading, the previous day\'s text is not shown under the new heading', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday (24) loads normally; Monday's psalm 48 is slow
    delay: url => (url.includes('Psalms.48') ? 1500 : 0),
  });
  await readScreen(page);
  const sampling = page.evaluate(() => new Promise(resolve => {
    const seen = [];
    const timer = setInterval(() => {
      const heading = document.querySelector('main h2')?.textContent;
      const verse = document.querySelector('[data-testid=verse] p')?.textContent;
      if (heading && verse) seen.push([heading, verse]);
    }, 10);
    setTimeout(() => { clearInterval(timer); resolve(seen); }, 2500);
  }));
  await nextDay(page);
  for (const [heading, verse] of await sampling) {
    assert.equal(heading === 'פרק כד', verse.startsWith('תהלים 24 '), `${heading} shown with "${verse}"`);
  }
  const screen = await readScreen(page);
  assert.equal(screen.heading, 'פרק מח');
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 48 ')));
  await context.close();
});

test('an error for the new date is shown at once, not hidden behind the old day\'s loading text', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // Sunday's psalm 24 is slow; Monday's text fails
    delay: url => (url.includes('Psalms.24') ? 2500 : 0),
    fail: url => (url.includes('Psalms.48') ? 'abort' : false),
  });
  await page.getByText('טוען פסוקים').waitFor(); // Sunday's psalm is on its way
  await nextDay(page);
  await page.waitForTimeout(800);
  const now = await glance(page);
  assert.equal(now.loadingText, false);
  assert.match(now.error, TEXT_ERROR);
  await context.close();
});

test('the date, the ruling and the chapter are on screen before any text has arrived', async () => {
  const { page, context } = await open({ now: '2026-12-10T09:00:00+02:00', delay: url => (url.includes('sefaria') ? 1500 : 0) }); // 30 Kislev 5787
  await page.waitForSelector('main');
  const early = await page.evaluate(() => ({
    date: document.querySelector('header .font-serif').textContent,
    chips: [...document.querySelectorAll('[data-testid=psalm-chip]')].map(c => c.textContent),
    crowned: document.querySelector('[data-testid=gra-default]').closest('button').textContent,
    heading: document.querySelector('main h2').textContent,
    verses: document.querySelectorAll('[data-testid=verse]').length,
  }));
  assert.deepEqual(early, { date: 'ל׳ כִּסְלֵו תשפ״ז', chips: ['יום חמישי', 'ראש חודש', "ו' דחנוכה"], crowned: 'ראש חודש', heading: 'פרק קד', verses: 0 });
  assert.equal((await glance(page)).loadingText, true);
  const screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(screen.verses.length, VERSE_COUNTS[104]);
  await context.close();
});

test('the message about a text that did not load goes once another date is shown', async () => {
  let failing = false;
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fail: () => (failing ? 'abort' : false) });
  await waitForScreen(page, s => s.verses.length > 0);
  failing = true;
  await nextDay(page);
  await waitForScreen(page, s => s.error !== '');
  failing = false;
  await hebrewSelect(page, 0).selectOption('17');
  await applyDate(page);
  const screen = await waitForScreen(page, s => s.verses.length > 0 && s.error === '');
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['י״ז', 'חשוון', 'ה׳ תשפ״ז']);
  assert.equal(await page.locator('[role=alert]').count(), 0);
  await context.close();
});

test('"today" while the text of a picked date is on its way puts the pickers back, and that text never shows', async () => {
  const { page, context } = await open({
    now: '2026-10-25T09:00:00+02:00', // today: 14 Cheshvan 5787
    delay: url => (url.includes('Psalms.92') ? 1500 : 0), // 20 Cheshvan is Shabbat
  });
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await applyDate(page);
  await backToToday(page).click();
  await page.waitForTimeout(2000);
  const screen = await readScreen(page);
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['י״ד', 'חשוון', 'ה׳ תשפ״ז']);
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 24 ')));
  await context.close();
});

test('a Hebrew date chosen but not shown does not stop "today" from following the clock', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await page.clock.setFixedTime(new Date('2026-10-26T07:00:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const screen = await waitForScreen(page, s => crowned(s)[0] === 'יום שני');
  assert.equal(screen.hebrewSelects[0].label, 'כ׳'); // and the choice waits for "הצג"
  assert.equal(await applyEnabled(page), true);
  await context.close();
});

test('moving from the 30th to a month of 29 days lands on its last day', async () => {
  const { page, context } = await open({ now: '2026-12-10T09:00:00+02:00' }); // 30 Kislev 5787
  let screen = await readScreen(page);
  assert.equal(screen.hebrewSelects[0].label, 'ל׳');
  await hebrewSelect(page, 1).selectOption('Tevet'); // Tevet has 29 days
  await applyDate(page);
  screen = await waitForScreen(page, s => isHebrewDate(s, 'כ״ט', 'תשפ״ז'));
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['כ״ט', 'טבת', 'ה׳ תשפ״ז']);
  await context.close();
});

test('the year picker shows years outside its usual list', async () => {
  const { page, context } = await open({ now: '2089-09-04T09:00:00+03:00' }); // 29 Elul 5849, the last year listed
  await readScreen(page);
  await nextDay(page);
  const screen = await waitForScreen(page, s => isHebrewDate(s, 'א׳', 'תת״נ'));
  assert.equal(screen.hebrewSelects[2].label, 'ה׳ תת״נ');
  await context.close();
});

test('the Hebrew pickers work while a text is loading and after it failed', async () => {
  let failure = 'hang';
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', fail: url => (url.includes('sefaria') ? failure : false) });
  await page.getByText('טוען פסוקים').waitFor();
  for (let i = 0; i < 3; i++) assert.equal(await hebrewSelect(page, i).isEnabled(), true);
  await hebrewSelect(page, 0).selectOption('15');
  failure = 'abort';
  await applyDate(page); // Monday, whose text fails
  await waitForScreen(page, s => s.error !== '' && isHebrewDate(s, 'ט״ו', 'תשפ״ז'));
  for (let i = 0; i < 3; i++) assert.equal(await hebrewSelect(page, i).isEnabled(), true);
  await hebrewSelect(page, 0).selectOption('16');
  failure = false;
  await applyDate(page);
  await waitForScreen(page, s => isHebrewDate(s, 'ט״ז', 'תשפ״ז') && s.verses.length > 0);
  await context.close();
});

test('when a psalm text fails, the other psalms of the day can still be chosen', async () => {
  // Rosh Chodesh Kislev 5787 (Wed 11 Nov 2026): the weekday psalm's text fails
  const { page, context } = await open({ now: '2026-11-11T09:00:00+02:00', fail: url => (url.includes('Psalms.94') ? 'abort' : false) });
  await readScreen(page);
  await clickChip(page, 'יום רביעי');
  let screen = await waitForScreen(page, s => s.error !== '');
  assert.deepEqual(chipNames(screen), ['יום רביעי', 'ראש חודש']);
  assert.equal(screen.verses.length, 0);
  await clickChip(page, 'ראש חודש');
  screen = await waitForScreen(page, s => s.verses.length > 0);
  assert.equal(screen.heading, 'פרק קד');
  assert.equal(screen.error, '');
  await context.close();
});

test('typing a year in the Gregorian field does not load the years on the way', async () => {
  const { page, context, apiRequests } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await showGregorian(page);
  const requestsBefore = apiRequests.length;
  const isStillToday = async () => {
    const screen = await readScreen(page);
    assert.ok(isHebrewDate(screen, 'י״ד', 'תשפ״ז'), screen.hebrewDate);
    assert.equal(apiRequests.length, requestsBefore, apiRequests.join('\n'));
  };
  await page.locator('footer input[type=date]').fill('0202-10-25');
  await page.waitForTimeout(500);
  await isStillToday();
  assert.equal(await applyEnabled(page), false);
  await applyButton(page).click({ force: true }); // pressing the dimmed button does nothing
  await page.waitForTimeout(500);
  await isStillToday();
  await context.close();
});

test('Sukkot abroad when the festival starts on Shabbat', async () => {
  // 5787: 15 Tishrei is Shabbat 26 Sep 2026, Hoshana Raba is Friday 2 Oct
  const { page, context } = await open({ now: '2026-09-27T09:00:00+03:00' });
  await readScreen(page);
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  let screen = await waitForScreen(page, s => crowned(s)[0] === 'ב\' של סוכות (חו"ל)');
  assert.equal(screen.heading, 'פרק עו'); // the first day's psalm, pushed from Shabbat
  const days = [['א\' דחוה"מ סוכות', 'פרק כט'], ['ב\' דחוה"מ סוכות', 'פרק נ'], ['ג\' דחוה"מ סוכות', 'פרק צד'],
    ['ד\' דחוה"מ סוכות', 'פרק פא'], ['הושענא רבה', 'פרק פב']];
  for (const [chip, heading] of days) {
    await nextDay(page);
    screen = await waitForScreen(page, s => crowned(s)[0] === chip && s.verses.length > 0);
    assert.equal(screen.heading, heading, chip);
  }
  await context.close();
});

test('Sukkot abroad: all of Psalm 94 on one day', async () => {
  // 5787 abroad: 19 Tishrei (Wed 30 Sep 2026)
  const { page, context } = await open({ now: '2026-09-30T09:00:00+03:00' });
  await readScreen(page);
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  const screen = await waitForScreen(page, s => crowned(s)[0] === 'ג\' דחוה"מ סוכות' && s.verses.length > 0);
  assert.equal(screen.heading, 'פרק צד');
  assert.equal(screen.verses.length, VERSE_COUNTS[94]);
  assert.equal(screen.verses[0].num, 'א');
  await context.close();
});

test('the 8th day of Pesach abroad', async () => {
  // 5787: Pesach VIII is Thursday 29 Apr 2027
  const { page, context } = await open({ now: '2027-04-29T09:00:00+03:00' });
  let screen = await readScreen(page);
  assert.deepEqual(chipNames(screen), ['יום חמישי']); // an ordinary day in Israel
  await page.getByRole('button', { name: 'בחו"ל' }).click();
  screen = await waitForScreen(page, s => crowned(s)[0] === 'אחרון של פסח (חו"ל)' && s.verses.length > 0);
  assert.equal(screen.heading, 'פרק קלח');
  assert.equal(screen.verses.length, VERSE_COUNTS[138]);
  await context.close();
});

test('choosing a Hebrew date changes nothing until "הצג" is pressed', async () => {
  const { page, context, apiRequests } = await open({ now: '2026-10-25T09:00:00+02:00' }); // Sunday 14 Cheshvan 5787
  let screen = await readScreen(page);
  assert.equal(await applyEnabled(page), false);
  const requestsBefore = apiRequests.length;
  await applyButton(page).click({ force: true }); // the dimmed button does nothing
  await page.waitForTimeout(300);
  assert.equal(apiRequests.length, requestsBefore);

  await hebrewSelect(page, 0).selectOption('20');
  await hebrewSelect(page, 1).selectOption('Kislev');
  await hebrewSelect(page, 2).selectOption('5788');
  await page.waitForTimeout(500);
  screen = await readScreen(page);
  assert.equal(apiRequests.length, requestsBefore); // nothing was loaded
  assert.ok(isHebrewDate(screen, 'י״ד', 'תשפ״ז'), screen.hebrewDate); // still showing today
  assert.deepEqual(crowned(screen), ['יום ראשון']);
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['כ׳', 'כסלו', 'ה׳ תשפ״ח']);
  assert.equal(await applyEnabled(page), true);

  await applyDate(page);
  screen = await waitForScreen(page, s => isHebrewDate(s, 'כ׳', 'תשפ״ח') && s.verses.length > 0);
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['כ׳', 'כסלו', 'ה׳ תשפ״ח']);
  assert.equal(await applyEnabled(page), false);

  // choosing the date that is already shown leaves nothing to show
  await hebrewSelect(page, 0).selectOption('21');
  assert.equal(await applyEnabled(page), true);
  await hebrewSelect(page, 0).selectOption('20');
  assert.equal(await applyEnabled(page), false);
  await context.close();
});

test('showing a chosen date goes back to the top of the page', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' }); // 14 Cheshvan 5787
  await readScreen(page);
  const scrollToBottom = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const waitForTop = () => page.waitForFunction(() => window.scrollY === 0, null, { timeout: 3000 });

  await scrollToBottom();
  assert.ok(await page.evaluate(() => window.scrollY) > 0, 'the page is long enough to scroll');
  await hebrewSelect(page, 0).selectOption('20');
  await applyDate(page);
  await waitForScreen(page, s => isHebrewDate(s, 'כ׳', 'תשפ״ז') && s.verses.length > 0);
  await waitForTop();

  await showGregorian(page);
  await page.locator('footer input[type=date]').fill('2026-12-01');
  await scrollToBottom();
  assert.ok(await page.evaluate(() => window.scrollY) > 0);
  await applyDate(page);
  await waitForTop();
  await context.close();
});

test('the arrows move from the date shown and drop a date chosen but not shown', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' }); // 14 Cheshvan 5787
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await nextDay(page);
  const screen = await waitForScreen(page, s => isHebrewDate(s, 'ט״ו', 'תשפ״ז') && s.verses.length > 0);
  assert.equal(screen.hebrewSelects[0].label, 'ט״ו');
  assert.equal(await applyEnabled(page), false);
  await context.close();
});

test('a Gregorian date is shown only when "הצג" is pressed', async () => {
  const { page, context, apiRequests } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await showGregorian(page);
  const requestsBefore = apiRequests.length;
  await page.locator('footer input[type=date]').fill('2026-12-06'); // Chanukah, day 2
  await page.waitForTimeout(500);
  assert.equal(apiRequests.length, requestsBefore);
  assert.deepEqual(crowned(await readScreen(page)), ['יום ראשון']);
  await applyDate(page);
  const screen = await waitForScreen(page, s => crowned(s)[0] === "ב' דחנוכה" && s.verses.length > 0);
  assert.equal(screen.gregorianInput, '2026-12-06');
  assert.equal(await applyEnabled(page), false);
  await context.close();
});

const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains('dark'));
const themeColor = (page) => page.evaluate(() => document.querySelector('meta[name="theme-color"]').content);

test('the page can be zoomed', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  assert.doesNotMatch(await page.locator('meta[name=viewport]').getAttribute('content'), /maximum-scale|user-scalable/);
  await context.close();
});

test('dark mode follows the device, and the choice made in the app is remembered', async () => {
  let { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', colorScheme: 'dark' });
  await readScreen(page);
  assert.equal(await isDark(page), true);
  assert.equal(await themeColor(page), '#1c1917');

  const toggle = page.getByRole('button', { name: 'מצב כהה', exact: true });
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await toggle.click();
  assert.equal(await isDark(page), false);
  assert.equal(await themeColor(page), '#f5f5f4');
  await page.reload();
  await readScreen(page);
  assert.equal(await isDark(page), false); // the choice wins over the device setting
  await context.close();

  ({ page, context } = await open({ now: '2026-10-25T09:00:00+02:00', colorScheme: 'light' }));
  await readScreen(page);
  assert.equal(await isDark(page), false);
  await page.emulateMedia({ colorScheme: 'dark' }); // no choice made: follows the device as it changes
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await context.close();
});

test('dark mode is on before the app has even started', async () => {
  // the app never starts here, so only the early script in <head> can have set it
  const { page, context } = await open({ colorScheme: 'dark', fail: url => (url.includes('/gra-logic.js') ? '404' : false) });
  assert.equal(await isDark(page), true);
  assert.equal(await themeColor(page), '#1c1917');
  await context.close();
});

test('changing only the year can be shown', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' }); // 14 Cheshvan 5787
  await readScreen(page);
  await hebrewSelect(page, 2).selectOption('5788');
  assert.equal(await applyEnabled(page), true);
  await applyDate(page);
  await waitForScreen(page, s => isHebrewDate(s, 'י״ד', 'תשפ״ח') && s.verses.length > 0);
  await context.close();
});

test('a date that was shown with "הצג" stays when the clock passes 18:00', async () => {
  const { page, context } = await open({ now: '2026-10-23T17:59:00+03:00', fakeTimers: true }); // Friday
  await readScreen(page);
  await showGregorian(page);
  await page.locator('footer input[type=date]').fill('2026-12-06');
  await applyDate(page);
  await waitForScreen(page, s => crowned(s)[0] === "ב' דחנוכה" && s.verses.length > 0);
  await page.clock.fastForward('02:00');
  await page.waitForTimeout(500);
  assert.deepEqual(crowned(await readScreen(page)), ["ב' דחנוכה"]);
  await context.close();
});

test("while a chosen date's text loads, the page and the pickers already show the date", async () => {
  // 20 Cheshvan 5787 = Shabbat 31 Oct 2026; its text is slow
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', delay: url => (url.includes('Psalms.92') ? 1500 : 0) });
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await applyDate(page);
  await page.waitForTimeout(300);
  assert.equal((await glance(page)).loadingText, true);
  assert.equal(await hebrewSelect(page, 0).evaluate(s => s.selectedOptions[0].textContent), 'כ׳');
  assert.match(await page.locator('header .font-serif').innerText(), /^כ׳ /);
  assert.equal(await page.locator('main h2').innerText(), 'פרק צב');
  await waitForScreen(page, s => isHebrewDate(s, 'כ׳', 'תשפ״ז') && s.verses.length > 0);
  await context.close();
});

test('Adar keeps the month that was chosen when the year changes back and forth', async () => {
  const { page, context } = await open({ now: '2027-03-23T09:00:00+02:00' }); // Purim, 14 Adar II 5787
  await readScreen(page);
  await hebrewSelect(page, 2).selectOption('5788'); // a regular year: Adar
  assert.equal(await hebrewSelect(page, 1).evaluate(s => s.selectedOptions[0].textContent), 'אדר');
  await hebrewSelect(page, 2).selectOption('5787'); // back: still Adar II, nothing to show
  assert.equal(await hebrewSelect(page, 1).evaluate(s => s.selectedOptions[0].textContent), "אדר ב'");
  assert.equal(await applyEnabled(page), false);

  await hebrewSelect(page, 2).selectOption('5788');
  await hebrewSelect(page, 1).selectOption('Adar'); // chosen in a regular year...
  await hebrewSelect(page, 2).selectOption('5790'); // ...and moved to a leap year: Adar I
  assert.equal(await hebrewSelect(page, 1).evaluate(s => s.selectedOptions[0].textContent), "אדר א'");
  await applyDate(page);
  await waitForScreen(page, s => isHebrewDate(s, 'י״ד', 'תש״צ') && s.verses.length > 0);
  await showGregorian(page);
  assert.equal((await readScreen(page)).gregorianInput, '2030-02-17'); // 14 Adar I 5790, a month before Purim
  await context.close();
});

test('a Hebrew choice does not light "הצג" in the Gregorian view', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await showGregorian(page);
  assert.equal(await applyEnabled(page), false);
  await context.close();
});

test('choosing a date and then the shown date again leaves nothing pending, even after the day changes', async () => {
  const { page, context } = await open({ now: '2026-10-23T17:58:00+03:00', fakeTimers: true }); // Friday 12 Cheshvan
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('15');
  await hebrewSelect(page, 0).selectOption('12');
  assert.equal(await applyEnabled(page), false);
  await page.clock.fastForward('03:00'); // 18:01: Shabbat 13 Cheshvan is shown
  const screen = await waitForScreen(page, s => isHebrewDate(s, 'י״ג', 'תשפ״ז') && s.verses.length > 0);
  assert.equal(screen.hebrewSelects[0].label, 'י״ג');
  assert.equal(await applyEnabled(page), false);
  await context.close();
});

test('changing the pickers while the shown date is still loading keeps the newer choice', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', delay: url => (url.includes('Psalms.92') ? 1200 : 0) }); // 20 Cheshvan is Shabbat
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await applyDate(page);
  await hebrewSelect(page, 1).selectOption('Kislev');
  await page.waitForTimeout(2000);
  const screen = await readScreen(page);
  assert.ok(screen.hebrewDate.startsWith('כ׳ חֶשְׁוָן'), screen.hebrewDate); // the newer choice waits for "הצג"
  assert.ok(screen.verses.every(v => v.text.startsWith('תהלים 92 ')));
  assert.deepEqual(screen.hebrewSelects.map(s => s.label), ['כ׳', 'כסלו', 'ה׳ תשפ״ז']);
  assert.equal(await applyEnabled(page), true);
  await context.close();
});

test('"הצג" keeps the keyboard focus after showing the date', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('20');
  await applyButton(page).focus();
  await page.keyboard.press('Enter');
  await waitForScreen(page, s => isHebrewDate(s, 'כ׳', 'תשפ״ז') && s.verses.length > 0);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'הצג את התאריך שנבחר');
  await context.close();
});

test('choosing the 30th of a 29-day month that is already shown keeps following today', async () => {
  const { page, context } = await open({ now: '2027-01-08T09:00:00+02:00' }); // 29 Tevet 5787
  await readScreen(page);
  await hebrewSelect(page, 0).selectOption('30');
  await applyDate(page);
  await page.waitForTimeout(500);
  assert.equal((await readScreen(page)).hebrewSelects[0].label, 'כ״ט');
  await page.clock.setFixedTime(new Date('2027-01-09T07:00:00+02:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await waitForScreen(page, s => isHebrewDate(s, 'א׳', 'תשפ״ז') && s.verses.length > 0); // 1 Sh'vat
  await context.close();
});

test('a cleared Gregorian date field shows the current date again when left', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00' });
  await readScreen(page);
  await showGregorian(page);
  await page.locator('footer input[type=date]').fill('');
  await page.locator('h1').click();
  assert.equal(await page.locator('footer input[type=date]').inputValue(), '2026-10-25');
  await context.close();
});

test('switching the theme back to the device setting follows the device again', async () => {
  const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', colorScheme: 'light' });
  await readScreen(page);
  const toggle = page.getByRole('button', { name: 'מצב כהה', exact: true });
  await toggle.click(); // dark, unlike the device: remembered
  assert.equal(await page.evaluate(() => localStorage.getItem('shir-shel-yom-theme')), 'dark');
  await toggle.click(); // light, like the device: nothing to remember
  assert.equal(await page.evaluate(() => localStorage.getItem('shir-shel-yom-theme')), null);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await context.close();
});

// The page with this link behind "קנה לי קפה!" ('' = none), whatever link it has now
const withCoffee = (url) => (html) => {
  const changed = html.replace(/const COFFEE_URL = '[^']*';/, `const COFFEE_URL = '${url}';`);
  assert.ok(changed.includes(`const COFFEE_URL = '${url}';`));
  return changed;
};

test('the coffee button opens the bit link on a phone and shows a QR code on a computer, and without a link there is no button', async () => {
  const url = 'https://www.bitpay.co.il/app/me/example';
  const phone = await open({ edit: withCoffee(url), userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile Safari/537.36' });
  const button = phone.page.getByRole('link', { name: 'קנה לי קפה!' });
  await button.waitFor();
  assert.equal(await button.getAttribute('href'), url);
  assert.equal(await phone.page.getByText('קנה לי קפה!').count(), 1);
  await phone.context.close();
  const { page, context } = await open({ edit: withCoffee(url) });
  const code = page.getByRole('img', { name: 'קוד QR לתשלום ב-bit' });
  await page.getByText('קנה לי קפה!').click();
  await code.waitFor();
  assert.equal(await page.getByRole('link', { name: 'קנה לי קפה!' }).count(), 0);
  await context.close();
  const none = await open({ edit: withCoffee('') });
  await readScreen(none.page);
  assert.equal(await none.page.getByText('קנה לי קפה!').count(), 0);
  await none.context.close();
});

test('every footer control can be reached on phones, tablets and desktops (real styles)', async () => {
  for (const width of [320, 360, 768, 1024, 1440]) {
    for (const mode of ['hebrew', 'gregorian']) {
      const { page, context } = await open({ now: '2026-10-25T09:00:00+02:00', realStyles: true, width, edit: withCoffee('https://www.bitpay.co.il/app/me/example') });
      await readScreen(page);
      if (mode === 'gregorian') {
        await showGregorian(page);
        await page.locator('footer input[type=date]').fill('2026-12-06');
      } else {
        await hebrewSelect(page, 0).selectOption('20');
      }
      const problems = await page.evaluate(() => {
        const found = [];
        if (document.documentElement.scrollWidth > innerWidth) found.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
        for (const el of document.querySelectorAll('footer button, footer select, footer input, footer a')) {
          el.scrollIntoView({ block: 'center' });
          const box = el.getBoundingClientRect();
          const name = el.getAttribute('aria-label') || el.title || el.textContent.trim();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (box.left < 0 || box.right > innerWidth) found.push(`${name} is off screen`);
          else if (!(hit === el || el.contains(hit))) found.push(`${name} is covered by ${hit?.textContent.trim() || hit?.tagName}`);
        }
        return found;
      });
      assert.deepEqual(problems, [], `${width}px, ${mode}`);
      await context.close();
    }
  }
});
