// node --test test/
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {DAY, HOUR, dayOf, formatDay, levelOf, streakAt, testsOn, visibleDays, weekdayOf}
    from '../helpers/days.js';
import {THEMES, colorOf} from '../helpers/drawing.js';

const at = text => Date.parse(text);
const friday = dayOf(at('2027-01-01T12:00:00Z'));
const streak = (length, lastTest, hourOffset = 0) =>
    ({streak: {length, lastTest: lastTest && at(lastTest), hourOffset}, activity: null});

test('a day is the UTC day, wherever the computer is', () => {
    assert.equal(formatDay(friday, {dateStyle: 'short'}), formatDay(dayOf(at('2027-01-01T00:00:00Z')), {dateStyle: 'short'}));
    assert.equal(dayOf(at('2027-01-01T00:00:00Z')), dayOf(at('2027-01-01T23:59:59Z')));
    assert.equal(formatDay(friday, {year: 'numeric'}), '2027');
    assert.equal(formatDay(friday, {day: 'numeric'}), '1');
    assert.equal(weekdayOf(friday), 5);
});

test('the last days end with today', () => {
    assert.deepEqual(visibleDays(friday, 3, false, 1), [friday - 2, friday - 1, friday]);
});

test('a week is always whole and starts on the chosen day', () => {
    for (let weekStart = 0; weekStart < 7; weekStart++) {
        const days = visibleDays(friday, 3, true, weekStart);
        assert.equal(days.length, 7);
        assert.equal(weekdayOf(days[0]), weekStart);
        assert.ok(days.includes(friday));
    }
});

test('tests are found by day, and days outside of the data have none', () => {
    const activity = {lastDay: friday - 1, counts: [5, 0, 7]};
    assert.equal(testsOn(activity, friday - 1), 7);
    assert.equal(testsOn(activity, friday - 3), 5);
    assert.equal(testsOn(activity, friday - 4), 0);
    assert.equal(testsOn(activity, friday), 0);
});

test('a streak lasts until the end of the day after the last test', () => {
    const typing = streak(12, '2026-12-31T08:00:00Z');
    assert.deepEqual(streakAt(at('2026-12-31T20:00:00Z'), typing),
        {length: 12, doneToday: true, endsAt: at('2027-01-02T00:00:00Z')});
    assert.deepEqual(streakAt(at('2027-01-01T23:59:00Z'), typing),
        {length: 12, doneToday: false, endsAt: at('2027-01-02T00:00:00Z')});
    assert.deepEqual(streakAt(at('2027-01-02T00:00:00Z'), typing),
        {length: 0, doneToday: false, endsAt: null});
});

test('the hour offset moves the end of the day', () => {
    const typing = streak(3, '2026-12-31T08:00:00Z', -5);
    assert.equal(streakAt(at('2026-12-31T20:00:00Z'), typing).endsAt, at('2027-01-01T19:00:00Z'));
    assert.equal(streakAt(at('2026-12-31T18:59:00Z'), typing).doneToday, true);
    assert.equal(streakAt(at('2026-12-31T19:01:00Z'), typing).doneToday, false);
});

test('it agrees with the way Monkeytype decides', () => {
    // isToday and isYesterday from monkeytype/packages/util/src/date-and-time.ts
    const start = (time, offset) => time - (time - offset) % DAY;
    for (let i = 0; i < 20000; i++) {
        const offset = Math.floor(Math.random() * 47 - 22) / 2;
        const now = at('2027-01-01T00:00:00Z') + Math.floor(Math.random() * 30 * DAY);
        const lastTest = now - Math.floor(Math.random() * 3 * DAY);
        const isToday = start(now, offset * HOUR) === start(lastTest, offset * HOUR);
        const isYesterday = start(now - DAY, offset * HOUR) === start(lastTest, offset * HOUR);
        const result = streakAt(now, {streak: {length: 9, lastTest, hourOffset: offset}});
        assert.equal(result.doneToday, isToday);
        assert.equal(result.length, isToday || isYesterday ? 9 : 0);
    }
});

test('public activity says whether today is done, a length alone does not', () => {
    const activity = {lastDay: friday, counts: [4, 2, 0]};
    const typing = {streak: {length: 2, lastTest: null, hourOffset: 0}, activity};
    assert.equal(streakAt(friday * DAY + HOUR, typing).doneToday, false);
    activity.counts[2] = 1;
    assert.equal(streakAt(friday * DAY + HOUR, typing).doneToday, true);
    assert.deepEqual(streakAt(friday * DAY, streak(2, null)),
        {length: 2, doneToday: null, endsAt: null});
});

test('levels', () => {
    assert.deepEqual([0, 1, 2, 3, 5, 6, 10, 11, 99].map(count => levelOf(count, 0)),
        [0, 1, 1, 2, 2, 3, 3, 4, 4]);
    assert.deepEqual([0, 1, 4, 7, 9, 10, 50].map(count => levelOf(count, 10)),
        [0, 1, 2, 3, 3, 4, 4]);
    assert.equal(levelOf(1, 1), 4);
});

// What the eye gets when a color lies on a background
const over = ([r, g, b, a], back) => [r, g, b].map((part, i) => 255 * (part * a + back[i] * (1 - a)));
const distance = (a, b) => Math.hypot(...a.map((part, i) => part - b[i]));

test('every step of every theme can be told from the one before', () => {
    const accent = [0.21, 0.52, 0.89];
    const places = {
        'black bar': {text: [1, 1, 1], back: [0, 0, 0]},
        'dark popup': {text: [1, 1, 1], back: [0.21, 0.21, 0.22]},
        'light popup': {text: [0.13, 0.13, 0.14], back: [0.98, 0.98, 0.98]},
    };
    for (const [place, {text, back}] of Object.entries(places)) {
        for (const [theme, {name}] of THEMES.entries()) {
            const steps = [0, 1, 4, 8, 20].map(count =>
                over(colorOf(count, {theme, graded: true, goal: 0, accent, text}), back));
            for (let i = 1; i < steps.length; i++) {
                const d = distance(steps[i], steps[i - 1]);
                assert.ok(d > 32, `${name}, ${place}, step ${i}: ${Math.round(d)}`);
            }
        }
    }
});

test('every theme gives every day a visible color', () => {
    const accent = [0.2, 0.5, 0.9];
    for (const theme of THEMES.keys()) {
        for (const graded of [true, false]) {
            for (const text of [[1, 1, 1], [0, 0, 0]]) {
                for (const count of [0, 1, 4, 8, 20]) {
                    const color = colorOf(count, {theme, graded, goal: 0, accent, text});
                    assert.equal(color.length, 4);
                    assert.ok(color.every(part => part >= 0 && part <= 1), `${theme} ${count} ${color}`);
                }
            }
        }
    }
});
