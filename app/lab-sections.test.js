const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const GIFTS = require("./breath-gifts.js");
const JOURNAL = require("./journal.js");
const MOOD = require("./mood-shift.js");
const JOURNEY = require("./journey.js");
const SHARE = require("./share.js");

test("the twelve breath gifts are free and share a Lab path", () => {
  assert.equal(GIFTS.GIFTS.length, 10);
  GIFTS.GIFTS.forEach(g => {
    assert.equal(GIFTS.bySlug(g.slug).title, g.title);
    assert.ok(g.rounds >= 1 && g.phases.length >= 2);
    const url = GIFTS.giftUrl(g.slug, "Nisarga E.");
    assert.match(url, /^https:\/\/fasciapp\.app\/lab\/breathing\/gifts\//);
    assert.equal(/\.pdf|payhip|spotify|youtube/i.test(url), false);
  });
  assert.equal(GIFTS.giftNote(""), "A breath gift for you");
  assert.equal(GIFTS.giftNote("Nisarga E."), "A breath gift from Nisarga E.");
  assert.equal(GIFTS.giftNote("a@b.c"), "A breath gift for you");
  assert.equal(GIFTS.bySlug("4-8-sleep").title, "Extended Exhale · 4-8");
  assert.equal(GIFTS.bySlug("gentle-2-4").path, "Breathe through the nose");
  assert.equal(GIFTS.bySlug("coherent-55"), null);
  assert.equal(GIFTS.bySlug("physiological-sigh"), null);
  assert.equal(GIFTS.fullPractice("coherent-55"), "coherent");
  assert.equal(GIFTS.fullPractice("physiological-sigh"), "longer");
  assert.equal(GIFTS.GIFTS.some(g => /Physiological Sigh|Coherent Breathing/.test(g.title)), false);
  assert.deepEqual(GIFTS.bySlug("grounding-3").phases, [["In through the nose", 3000], ["Out through the nose", 3000]]);
  assert.equal(GIFTS.bySlug("grounding-3").title, "3-3 Grounding Breath");
  GIFTS.GIFTS.forEach(g => {
    const html = GIFTS.cardHtml(g);
    assert.match(html, /giftArt/);
    assert.match(html, /breathUseTag/);
    assert.match(html, new RegExp('data-motif="' + g.slug + '"'));
    assert.match(html, /data-pulse/);
  });
  assert.match(GIFTS.cardHtml(GIFTS.bySlug("4-6-calming")), /giftWave/);
  assert.match(GIFTS.cardHtml(GIFTS.bySlug("4-7-8")), /#9C8FD6/);
  assert.match(GIFTS.cardHtml(GIFTS.bySlug("alternate-nostril")), /data-pulse="left"/);
  assert.match(GIFTS.cardHtml(GIFTS.bySlug("alternate-nostril")), /data-pulse="right"/);
  assert.match(GIFTS.cardHtml(GIFTS.bySlug("grounding-3")), /<line /);
  assert.equal(GIFTS.bySlug("4-7-8").phases[2][0], "Out through the mouth");
  assert.equal(GIFTS.phaseTarget("Hold", 1.18), 1.18);
  assert.equal(GIFTS.phaseTarget("Out through the nose", 1), 0.72);
  assert.equal(GIFTS.easeInOut(0), 0);
  assert.equal(GIFTS.easeInOut(1), 1);
  GIFTS.GIFTS.forEach(g => assert.match(g.path, /nose/));
  assert.equal(JOURNAL.tagOf("anxious"), "Anxious");
  assert.equal(JOURNAL.tagOf("evening"), "Evening wind-down");
  assert.match(JOURNAL.promptFor(JOURNAL.localDay(new Date(2026, 10, 27))), /./);
  assert.ok(GIFTS.pack("pack-restless-evening").gifts.includes("4-8-sleep"));
  assert.ok(GIFTS.pack("pack-restless-evening").gifts.includes("grounding-3"));
  assert.equal(GIFTS.pack("pack-restless-evening").gifts.includes("coherent-55"), false);
});

test("mood shift stays gentle and rotates", () => {
  assert.equal(MOOD.MOODS.length, 6);
  assert.match(MOOD.NOTE, /isn’t a diagnosis or a treatment/);
  MOOD.MOODS.forEach(m => {
    assert.equal(m.practices.length, 3);
    assert.equal(m.cards.length, 5);
    m.cards.forEach(c => {
      assert.equal(/cure|treat your|diagnosis/i.test(c.text), false);
      if (c.by) assert.match(c.by, /FasciApp \(original\)|traditional proverb/);
    });
  });
  assert.equal(MOOD.cardAt("anxious", 0).text, MOOD.mood("anxious").cards[0].text);
  assert.equal(MOOD.cardAt("anxious", 5).text, MOOD.mood("anxious").cards[0].text);
  assert.equal(MOOD.isEvening(new Date(2026, 10, 27, 19, 59)), false);
  assert.equal(MOOD.isEvening(new Date(2026, 10, 27, 20, 0)), true);
});

test("the journey price follows the landing config and day 1 stays free", () => {
  assert.equal(JOURNEY.CHECKOUT_URL, "https://payhip.com/b/jCza7");
  assert.equal(JOURNEY.DAY1_VIDEO, "iWBourJ41kU");
  assert.equal(JOURNEY.DAYS.length, 21);
  assert.equal(JOURNEY.DAYS[0].free, true);
  assert.equal(JOURNEY.DAYS[0].title, "Meeting Your Breath");
  assert.equal(JOURNEY.DAYS[20].free, false);
  assert.match(JOURNEY.priceLine(Date.parse("2026-11-27T12:00:00Z")), /€24\.90/);
  assert.match(JOURNEY.priceLine(Date.parse("2026-11-27T12:00:00Z")), /30 November/);
  assert.match(JOURNEY.priceLine(Date.parse("2100-01-01T00:00:00Z")), /€49/);
  assert.equal(JOURNEY.isJourneyProduct([{ product_key: "jCza7" }]), true);
  assert.equal(JOURNEY.isJourneyProduct([{ product_name: "Breathe for Stress and Sleep" }]), true);
  assert.equal(JOURNEY.isJourneyProduct([{ product_key: "other" }]), false);
  assert.deepEqual(JOURNEY.stats([1, 2, 4]), { day: 3, streak: 1 });
  assert.deepEqual(JOURNEY.stats([1, 2, 3]), { day: 4, streak: 3 });
});

test("new Lab paths redirect and the build does not add My space", () => {
  assert.equal(SHARE.redirectTarget("/lab/breathing/gifts"), "/app/?lab=breathing&item=gifts");
  assert.equal(SHARE.redirectTarget("/lab/breathing/gifts/4-8-sleep"), "/app/?lab=breathing&item=gifts&gift=4-8-sleep");
  assert.equal(SHARE.redirectTarget("/lab/journey"), "/app/?lab=journey");
  assert.equal(SHARE.redirectTarget("/lab/journey/buddy/abc12345"), "/app/?lab=journey&buddy=abc12345");
  assert.equal(SHARE.redirectTarget("/lab/mood/anxious"), "/app/?lab=mood&feel=anxious");
  assert.equal(SHARE.redirectTarget("/lab/books/feel-to-heal"), "/app/?lab=books&item=feel-to-heal");
  const page = fs.readFileSync(path.join(__dirname, "../404.html"), "utf8");
  assert.match(page, /item=gifts/);
  assert.match(page, /lab=journey/);
  const plus = fs.readFileSync(path.join(__dirname, "lab-plus.js"), "utf8");
  assert.equal(/My space|Client space|recommend to client/i.test(plus), false);
  assert.match(plus, /data-journal/);
  assert.match(plus, /section === "journal"/);
  assert.match(plus, /mood, body, day/);
  assert.equal(/onHome|getElementById\("map"\)|labJourney/.test(plus), false);
  assert.equal(/journalTile/.test(plus), false);
  assert.equal(/Breath Buddy|buddyInvite|Invite a breath buddy/.test(plus), false);
  assert.match(plus, /plusPrice/);
  assert.match(plus, /priceLine/);
  assert.match(plus, /card moodHome/);
});

test("the Lab home grid ends with the journey, then online courses, in one matte wash", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const plus = fs.readFileSync(path.join(__dirname, "lab-plus.js"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  const block = app.slice(app.indexOf("const LAB_TILES=["), app.indexOf("function labGroupOf"));
  const keys = [...block.matchAll(/\{k:"([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(keys, ["breathing", "listen", "watch", "live", "books", "courses"]);
  const on = plus.slice(plus.indexOf("function onLab"), plus.indexOf("function openGifts"));
  assert.ok(on.indexOf("afterbegin") < on.indexOf("beforebegin"));
  assert.match(on, /data-mood/);
  assert.match(on, /data-journey/);
  assert.match(on, /21-day Breath Journey/);
  assert.match(on, /21 gentle days/);
  assert.match(on, /esc\(price\)/);
  assert.match(on, /Mood Shift/);
  assert.match(on, /How do you feel right now\?/);
  assert.match(on, /\[data-lt="courses"\]/);
  assert.equal(on.includes("labFeature"), false);
  assert.match(css, /#labTiles > \.ltile\{background:linear-gradient\(165deg, var\(--tb1, var\(--tb\)\) 0%, var\(--tb2, var\(--tb\)\) 100%\);color:#F3EDE4\}/);
  assert.match(css, /\.ltile\{[^}]*background:var\(--tb\)/);
  const washes = [...block.matchAll(/wash:"(#[0-9a-f]{6})"/g)].map(m => m[1]);
  const washBefore = marker => {
    const at = on.indexOf(marker);
    return on.slice(on.lastIndexOf("--tb1:", at), at).match(/--tb1:(#[0-9a-f]{6})/)[1];
  };
  const order = [washBefore("data-mood>"), ...washes.slice(0, -1), washBefore("data-journey>"), washes[washes.length - 1]];
  assert.deepEqual(order, ["#214650", "#29604c", "#55614c", "#6f5634", "#77404d", "#613c67", "#3e3465", "#3b5368"]);
  assert.equal(new Set(order).size, order.length);
  assert.match(block, /t:"Breathe Now"/);
});

test("the map banner offers Breathe Now and opens that Lab section", () => {
  const news = fs.readFileSync(path.join(__dirname, "news.js"), "utf8");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const index = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(news, /id: "breath-gifts-map-2026-11-29"/);
  assert.match(news, /label: "Free in the Fascia Lab"/);
  assert.match(news, /title: "Breathe Now"/);
  assert.match(news, /text: "Short, gentle breathing practices for calm and better sleep\."/);
  assert.match(news, /button: "Try one"/);
  assert.match(news, /tab: "learn", section: "breathing"/);
  assert.equal(news.includes("Your calendar and clients in one place"), false);
  assert.match(app, /n\.section&&g\.dataset\.tab==="learn"\)labPend=\{section:String\(n\.section\)\}/);
  assert.match(app, /class="newsX" aria-label="Dismiss"/);
  assert.match(index, /id="quoteBan"/);
  assert.match(index, /Show quote 1 of 8, Christina/);
});
