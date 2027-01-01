import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

import {gettext as _, ngettext} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {HOUR, MINUTE, formatDay, isFirstOfMonth, testsOn, weekdayOf} from './days.js';
import {Shape, paintDay} from './drawing.js';

const DIM = 180; // opacity of less important text, out of 255
const CELL = 10;
const PITCH = CELL + 2;
const MONTHS_HEIGHT = 16;

const PROBLEMS = {
    'no-user': () => _('Add your Monkeytype username in the settings to begin.'),
    'not-found': () => _('Monkeytype has no user with this name.'),
    'bad-key': () => _('Monkeytype did not accept the ApeKey. Is it switched on there?'),
    'busy': () => _('Monkeytype asked for a pause. MonkeyBar tries again later.'),
    'offline': () => _('Monkeytype could not be reached.'),
    'server': () => _('Monkeytype has a problem. MonkeyBar tries again later.'),
};

export function testsText(count) {
    return ngettext('%s test', '%s tests', count).replace('%s', count.toLocaleString());
}

export function streakText(length) {
    return ngettext('%s day streak', '%s day streak', length).replace('%s', length.toLocaleString());
}

function durationText(ms) {
    const minutes = Math.max(1, Math.floor(ms / MINUTE));
    if (minutes < 60)
        return _('%s min').replace('%s', minutes);
    const hours = Math.floor(minutes / 60);
    return minutes % 60
        ? _('%s h %s min').replace('%s', hours).replace('%s', minutes % 60)
        : _('%s h').replace('%s', hours);
}

/** One sentence about today. Also used by the reminder and by screen readers. */
export function todayText({now, streak, testsToday, goal}) {
    if (testsToday > 0 && goal > 0) {
        return _('%s of %s tests today')
            .replace('%s', testsToday.toLocaleString()).replace('%s', goal.toLocaleString());
    }
    if (testsToday > 0)
        return _('%s today').replace('%s', testsText(testsToday));
    if (streak.doneToday)
        return _('Done for today');
    if (streak.endsAt)
        return _('No test yet today, %s left').replace('%s', durationText(streak.endsAt - now));
    return streak.length ? '' : _('One test starts a new streak');
}

const Heatmap = GObject.registerClass({
    Signals: {'selected': {}},
}, class MonkeyBarHeatmap extends St.DrawingArea {
    _init() {
        super._init({reactive: true, x_align: Clutter.ActorAlign.CENTER});
        this.selected = null;
        this.connect('motion-event', (_actor, event) => this._pointAt(...event.get_coords()));
        this.connect('leave-event', () => this._select(null));
    }

    show(activity, {today, weeks, weekStart, look}) {
        this._activity = activity;
        this._today = today;
        this._look = {...look, shape: look.shape === Shape.BARS ? Shape.SQUARES : look.shape};
        const thisWeek = today - (weekdayOf(today) - weekStart + 7) % 7;
        this._first = thisWeek - 7 * (weeks - 1);
        this._weeks = weeks;
        this._width = weeks * PITCH - 2;
        this._months = this._findMonths();
        this.style = `width: ${this._width}px; height: ${MONTHS_HEIGHT + 7 * PITCH - 2}px;`;
        this.queue_repaint();
    }

    get total() {
        let total = 0;
        for (let day = this._first; day <= this._today; day++)
            total += testsOn(this._activity, day);
        return total;
    }

    /** Moves the selection with the keyboard. */
    step(days) {
        this._select(Math.max(this._first,
            Math.min(this._today, (this.selected ?? this._today + 1) + days)));
    }

    clear() {
        this._select(null);
    }

    _pointAt(stageX, stageY) {
        const [, x, y] = this.transform_stage_point(stageX, stageY);
        const scale = this.width / this._width;
        const week = Math.floor(x / scale / PITCH);
        const row = Math.floor((y / scale - MONTHS_HEIGHT) / PITCH);
        const day = this._first + week * 7 + row;
        const inside = week >= 0 && week < this._weeks && row >= 0 && row < 7;
        this._select(inside && day <= this._today ? day : null);
        return Clutter.EVENT_PROPAGATE;
    }

    _select(day) {
        if (this.selected === day)
            return;
        this.selected = day;
        this.queue_repaint();
        this.emit('selected');
    }

    vfunc_repaint() {
        const cr = this.get_context();
        const scale = this.get_surface_size()[0] / this._width;
        cr.scale(scale, scale);

        for (let day = this._first; day <= this._today; day++) {
            const week = Math.floor((day - this._first) / 7);
            paintDay(cr, week * PITCH, MONTHS_HEIGHT + (day - this._first) % 7 * PITCH, CELL,
                testsOn(this._activity, day), this._look, day === this.selected);
        }
        this._paintMonths(cr);
        cr.$dispose();
    }

    /** The weeks that hold the first day of a month, with its name. */
    _findMonths() {
        const months = [];
        for (let day = this._first; day <= this._today; day++) {
            if (!isFirstOfMonth(day))
                continue;
            months.push({
                week: Math.floor((day - this._first) / 7),
                name: formatDay(day, {month: 'short'}),
            });
        }
        return months;
    }

    _paintMonths(cr) {
        const font = this.get_theme_node().get_font().copy();
        font.set_absolute_size(10 * Pango.SCALE);
        cr.setSourceRGBA(...this._look.text, 0.6);

        for (const {week, name} of this._months) {
            const layout = PangoCairo.create_layout(cr);
            layout.set_font_description(font);
            layout.set_text(name, -1);
            if (week * PITCH + layout.get_pixel_size()[0] <= this._width) {
                cr.moveTo(week * PITCH, 0);
                PangoCairo.show_layout(cr, layout);
            }
        }
    }
});

/** The part of the popup that only shows things: streak, activity and personal bests. */
export const Overview = GObject.registerClass({
    Signals: {'refresh': {}},
}, class MonkeyBarOverview extends PopupMenu.PopupBaseMenuItem {
    _init() {
        super._init({activate: false, hover: false});
        // Nothing happens on a click here, so nothing lights up under the pointer
        this.track_hover = false;
        this.add_style_class_name('monkeybar-overview');
        this.label_actor = new St.Label({visible: false});
        this.add_child(this.label_actor);

        const column = new St.BoxLayout({x_expand: true, style_class: 'monkeybar-column'});
        column.layout_manager.orientation = Clutter.Orientation.VERTICAL;
        this.add_child(column);

        this._streak = new St.Label({
            style_class: 'monkeybar-streak',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._longest = new St.Label({
            opacity: DIM,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const refresh = new St.Button({
            style_class: 'icon-button flat',
            icon_name: 'view-refresh-symbolic',
            accessible_name: _('Refresh'),
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        refresh.connect('clicked', () => this.emit('refresh'));
        this._header = new St.BoxLayout({style_class: 'monkeybar-header'});
        this._header.add_child(this._streak);
        this._header.add_child(this._longest);
        this._header.add_child(refresh);

        this._today = new St.Label();
        this._heatmap = new Heatmap();
        this._caption = new St.Label({
            opacity: DIM,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._bests = new St.BoxLayout({style_class: 'monkeybar-bests'});
        this._totals = new St.Label({
            opacity: DIM,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._note = new St.Label({style_class: 'monkeybar-note'});
        this._note.clutter_text.set({
            line_wrap: true,
            ellipsize: Pango.EllipsizeMode.NONE,
        });

        for (const child of [this._header, this._today, this._heatmap, this._caption,
            this._bests, this._totals, this._note])
            column.add_child(child);

        this._heatmap.connect('selected', () => this._updateCaption());
        this.connect('key-press-event', (_actor, event) => this._onKeyPress(event));
        this.connect('key-focus-out', () => this._heatmap.clear());
    }

    /** `view` comes from the indicator, see _createView() there. */
    update(view) {
        const {typing, streak} = view;
        this._view = view;

        this._header.visible = typing !== null;
        this._today.visible = typing !== null;
        this._heatmap.visible = Boolean(typing?.activity);
        this._caption.visible = this._heatmap.visible;
        this._bests.visible = Boolean(typing?.bests.length);
        this._totals.visible = Boolean(typing?.totalTests);

        if (typing) {
            this._streak.text = streakText(streak.length);
            this._longest.text = _('Longest %s').replace('%s', typing.streak.longest.toLocaleString());
            this._today.text = todayText(view);
            this._today.visible = this._today.text !== '';
            this._totals.text = _('%s, %s hours of typing')
                .replace('%s', testsText(typing.totalTests))
                .replace('%s', Math.round(typing.totalSeconds * 1000 / HOUR).toLocaleString());
            this._showBests(typing.bests);
        }
        if (typing?.activity) {
            this._heatmap.show(typing.activity, view);
            this._updateCaption();
        }

        this._note.text = this._noteText(view);
        this._note.visible = this._note.text !== '';
        this.label_actor.text = [this._streak, this._today, this._note]
            .filter(label => typing || label === this._note)
            .map(label => label.text).filter(text => text).join('. ');
    }

    _noteText({typing, problem, now}) {
        if (problem) {
            const age = typing ? now - typing.fetchedAt : 0;
            const text = PROBLEMS[problem]();
            return age > MINUTE
                ? `${text} ${_('These numbers are %s old.').replace('%s', durationText(age))}`
                : text;
        }
        return typing && !typing.activity
            ? _('To see your days here, edit your profile on Monkeytype and switch on “public activity”, or add an ApeKey in the settings.')
            : '';
    }

    _showBests(bests) {
        this._bests.destroy_all_children();
        for (const {seconds, wpm} of bests) {
            const box = new St.BoxLayout({x_expand: true, style_class: 'monkeybar-best'});
            box.layout_manager.orientation = Clutter.Orientation.VERTICAL;
            box.add_child(new St.Label({
                text: _('%s wpm').replace('%s', Math.round(wpm).toLocaleString()),
                style_class: 'monkeybar-number',
                x_align: Clutter.ActorAlign.CENTER,
            }));
            box.add_child(new St.Label({
                text: _('%s seconds').replace('%s', seconds),
                opacity: DIM,
                x_align: Clutter.ActorAlign.CENTER,
            }));
            this._bests.add_child(box);
        }
    }

    _updateCaption() {
        const day = this._heatmap.selected;
        if (day === null) {
            this._caption.text = _('%s in %s weeks')
                .replace('%s', testsText(this._heatmap.total)).replace('%s', this._view.weeks);
            return;
        }
        this._caption.text = _('%s on %s')
            .replace('%s', testsText(testsOn(this._view.typing.activity, day)))
            .replace('%s', formatDay(day, {weekday: 'long', day: 'numeric', month: 'long'}));
        if (this.has_key_focus())
            this.label_actor.text = this._caption.text;
    }

    _onKeyPress(event) {
        const symbol = event.get_key_symbol();
        if (!this._heatmap.visible ||
            (symbol !== Clutter.KEY_Left && symbol !== Clutter.KEY_Right))
            return Clutter.EVENT_PROPAGATE;
        this._heatmap.step(symbol === Clutter.KEY_Left ? -1 : 1);
        return Clutter.EVENT_STOP;
    }
});
