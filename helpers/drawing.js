// The colors, and the one function that paints a day. The top bar, the popup and the preview
// in the settings all use it, so they always look the same.

import {levelOf} from './days.js';

// In the order of the theme-name setting. `ramp` goes from few tests to many and gets lighter,
// because the top bar is dark. On a light one it is used backwards.
export const THEMES = [
    {name: 'Monkeytype', main: '#f0c730', ramp: ['#5c4b0d', '#8a7111', '#b69312', '#e2b714']},
    {name: 'GitHub Green', main: '#10983d', ramp: ['#0e4a26', '#0f6b30', '#10983d', '#27d545']},
    {name: 'Halloween', main: '#fe9600', ramp: ['#631c03', '#bd561d', '#fa7a18', '#fddf68']},
    {name: 'Teal', main: '#66cdaa', ramp: ['#1d4a3c', '#2f7a62', '#4aa587', '#76eec6']},
    {name: '@left_pad', main: '#dddddd', ramp: ['#808080', '#a5a5a5', '#cfcfcf', '#ffffff']},
    {name: 'Dracula', main: '#bd93f9', ramp: ['#4d5a94', '#7285cc', '#bd93f9', '#ff79c6']},
    {name: 'Blue', main: '#416895', ramp: ['#27466b', '#33639a', '#4784c6', '#6aaef5']},
    {name: 'Panda', main: '#19f9d8', ramp: ['#3a6f9c', '#6fc1ff', '#19f9d8', '#ff4b82']},
    {name: 'Sunny', main: '#dab600', ramp: ['#5e5300', '#998700', '#dab600', '#f8ed62']},
    {name: 'Pink', main: '#a74aa8', ramp: ['#752a73', '#a74aa8', '#d065d2', '#f0a3e9']},
    {name: 'Solarized Dark', main: '#b58900', ramp: ['#268bd2', '#2aa198', '#b58900', '#d33682']},
    {name: 'Solarized Light', main: '#dc322f', ramp: ['#b58900', '#cb4b16', '#dc322f', '#6c71c4']},
    {name: 'System accent', main: null, ramp: null},
];

export const Shape = {SQUARES: 0, DOTS: 1, BARS: 2};

const TESTS_FOR_FULL_COLOR = 10;

function parse(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

/**
 * @param {number} count tests on that day
 * @param {object} look
 * @param {number} look.theme index in THEMES
 * @param {boolean} look.graded four separate colors instead of one that fades
 * @param {number} look.goal tests per day, 0 for none
 * @param {number[]} look.accent the accent color of the system: red, green, blue from 0 to 1
 * @param {number[]} look.text the color of the text around it, in the same form
 * @returns {number[]} red, green, blue and alpha from 0 to 1
 */
export function colorOf(count, {theme, graded, goal, accent, text}) {
    if (count <= 0)
        return [...text, 0.16];

    const {main, ramp} = THEMES[theme] ?? THEMES[0];
    const level = levelOf(count, goal);

    if (!graded)
        return [...main ? parse(main) : accent, 0.25 + 0.75 * fullness(count, goal)];
    if (!ramp)
        return [...accent, 0.1 + 0.225 * level];

    const onLight = text[0] + text[1] + text[2] < 1.5;
    return [...parse(onLight ? ramp[4 - level] : ramp[level - 1]), 1];
}

function fullness(count, goal) {
    return Math.min(1, count / (goal || TESTS_FOR_FULL_COLOR));
}

function roundedRectangle(cr, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    cr.newSubPath();
    cr.arc(x + width - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + width - r, y + height - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + height - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, 3 * Math.PI / 2);
    cr.closePath();
}

/** Paints one day into the square at x, y. */
export function paintDay(cr, x, y, size, count, look, outlined = false) {
    let top = y;
    let height = size;
    if (look.shape === Shape.BARS) {
        height = count > 0 ? Math.max(3, Math.round(size * fullness(count, look.goal))) : 2;
        top = y + size - height;
    }
    const radius = look.shape === Shape.DOTS ? size / 2 : size * 0.22;

    cr.setSourceRGBA(...colorOf(count, look));
    roundedRectangle(cr, x, top, size, height, radius);
    cr.fill();

    if (outlined) {
        cr.setSourceRGBA(...look.text, 0.75);
        cr.setLineWidth(1.5);
        roundedRectangle(cr, x + 0.75, y + 0.75, size - 1.5, size - 1.5, radius);
        cr.stroke();
    }
}
