import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {dayOf} from './days.js';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async');

const USERS = 'https://api.monkeytype.com/users';
const TIMED_TESTS = ['15', '30', '60', '120'];

/** Something the user can read about. `kind` is a key of PROBLEMS in popup.js. */
export class ServiceError extends Error {
    constructor(kind) {
        super(`Monkeytype: ${kind}`);
        this.kind = kind;
    }
}

function problemFor(status, withKey) {
    if (status === 429 || status === 479)
        return 'busy';
    if (withKey && status >= 400 && status < 500)
        return 'bad-key';
    return status === 404 ? 'not-found' : 'server';
}

async function get(session, cancellable, path, apeKey = '') {
    const message = Soup.Message.new('GET', `${USERS}/${path}`);
    if (apeKey)
        message.request_headers.append('Authorization', `ApeKey ${apeKey}`);

    let bytes;
    try {
        bytes = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
    } catch (e) {
        if (e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
            throw e;
        throw new ServiceError('offline');
    }

    if (message.status_code !== 200)
        throw new ServiceError(problemFor(message.status_code, apeKey !== ''));

    try {
        return JSON.parse(new TextDecoder().decode(bytes.toArray())).data;
    } catch {
        throw new ServiceError('server');
    }
}

function readActivity(activity) {
    if (!activity?.testsByDays?.length)
        return null;
    return {
        lastDay: dayOf(activity.lastDay),
        counts: activity.testsByDays.map(count => count ?? 0),
    };
}

function readBests(personalBests) {
    return TIMED_TESTS
        .map(seconds => {
            const results = personalBests?.time?.[seconds] ?? [];
            return {seconds, wpm: Math.max(0, ...results.map(result => result.wpm))};
        })
        .filter(({wpm}) => wpm > 0);
}

/**
 * Everything MonkeyBar shows, as plain data that can be stored as JSON.
 *
 * The public profile always works. The ApeKey adds the daily activity if that is not public,
 * and the exact time of the last test. If only the key fails, the public part is still
 * returned, with the reason in `problem`.
 */
export async function fetchTyping(session, cancellable, username, apeKey) {
    const profile = await get(session, cancellable, `${encodeURIComponent(username)}/profile`);
    if (!profile)
        throw new ServiceError('server');

    const typing = {
        username,
        fetchedAt: Date.now(),
        problem: null,
        activity: readActivity(profile.testActivity),
        streak: {
            length: profile.streak ?? 0,
            longest: profile.maxStreak ?? 0,
            lastTest: null,
            hourOffset: 0,
        },
        bests: readBests(profile.personalBests),
        totalTests: profile.typingStats?.completedTests ?? 0,
        totalSeconds: profile.typingStats?.timeTyping ?? 0,
    };

    if (!apeKey)
        return typing;

    try {
        const [activity, streak] = await Promise.all([
            get(session, cancellable, 'currentTestActivity', apeKey),
            get(session, cancellable, 'streak', apeKey),
        ]);
        typing.activity = readActivity(activity) ?? typing.activity;
        if (streak) {
            typing.streak = {
                length: streak.length,
                longest: streak.maxLength,
                lastTest: streak.lastResultTimestamp,
                hourOffset: streak.hourOffset ?? 0,
            };
        }
    } catch (e) {
        if (!(e instanceof ServiceError))
            throw e;
        typing.problem = e.kind;
    }
    return typing;
}
