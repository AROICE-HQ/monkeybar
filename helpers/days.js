// Dates and streaks, without anything from GNOME, so that tests can run it anywhere.
//
// Monkeytype counts days in UTC. A day is a whole number here: days since 1 January 1970, UTC.

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** The day a moment belongs to. A streak can start its day some hours later: hourOffset. */
export function dayOf(time, hourOffset = 0) {
    return Math.floor((time - hourOffset * HOUR) / DAY);
}

/** 0 is Sunday. 1 January 1970 was a Thursday. */
export function weekdayOf(day) {
    return (day + 4) % 7;
}

export function isFirstOfMonth(day) {
    return new Date(day * DAY).getUTCDate() === 1;
}

export function formatDay(day, options) {
    return new Date(day * DAY).toLocaleDateString(undefined, {timeZone: 'UTC', ...options});
}

/** The days in the top bar: the last `count` ones, or all seven of this week. */
export function visibleDays(today, count, wholeWeek, weekStart) {
    const first = wholeWeek
        ? today - (weekdayOf(today) - weekStart + 7) % 7
        : today - count + 1;
    return Array.from({length: wholeWeek ? 7 : count}, (_, i) => first + i);
}

/** How many tests were done on a day. `activity.counts` ends with the day `activity.lastDay`. */
export function testsOn(activity, day) {
    const {counts, lastDay} = activity;
    return counts[counts.length - 1 - (lastDay - day)] ?? 0;
}

function lastActiveDay({counts, lastDay}) {
    const index = counts.findLastIndex(count => count > 0);
    return index < 0 ? null : lastDay - (counts.length - 1 - index);
}

/**
 * What is true about the streak right now.
 *
 * Monkeytype keeps a streak until the end of the day after the last test, and reports the old
 * number until the next test, so an ended streak has to be noticed here.
 *
 * `doneToday` and `endsAt` are null when nobody can know: without an ApeKey and without
 * public activity, Monkeytype only tells the length.
 */
export function streakAt(now, {streak, activity}) {
    let lastDay = null;
    if (streak.lastTest)
        lastDay = dayOf(streak.lastTest, streak.hourOffset);
    else if (activity)
        lastDay = lastActiveDay(activity);

    if (lastDay === null)
        return {length: streak.length, doneToday: null, endsAt: null};

    const today = dayOf(now, streak.hourOffset);
    if (!streak.length || lastDay < today - 1)
        return {length: 0, doneToday: false, endsAt: null};

    return {
        length: streak.length,
        doneToday: lastDay >= today,
        endsAt: (lastDay + 2) * DAY + streak.hourOffset * HOUR,
    };
}

/** From 0 (no test) to 4. With a goal, 4 means the goal is reached. */
export function levelOf(count, goal) {
    if (count <= 0)
        return 0;
    if (goal > 0)
        return Math.min(4, 1 + Math.floor(3 * count / goal));
    if (count > 10)
        return 4;
    if (count > 5)
        return 3;
    return count > 2 ? 2 : 1;
}
