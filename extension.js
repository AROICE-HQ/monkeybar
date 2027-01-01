import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {HOUR, MINUTE, dayOf, streakAt, testsOn, visibleDays} from './helpers/days.js';
import {paintDay} from './helpers/drawing.js';
import {ServiceError, fetchTyping} from './helpers/monkeytypeService.js';
import {Overview, streakText, todayText} from './helpers/popup.js';

const DAY_SIZE = 14;
const DAY_PITCH = DAY_SIZE + 4;

// After a failed request, and before a reminder, newer data is worth asking for this soon
const RETRY_AFTER = 2 * MINUTE;

const PANEL_BOXES = ['left', 'center', 'right'];

/** Without the sign, because a wrong clock that gets corrected jumps backwards. */
function timeSince(time) {
    return Math.abs(Date.now() - time);
}

/** The days in the top bar. */
const DaysRow = GObject.registerClass(
class MonkeyBarDaysRow extends St.DrawingArea {
    _init() {
        super._init({y_align: Clutter.ActorAlign.CENTER});
        this._days = [];
    }

    show(days) {
        this._days = days;
        this._width = days.length * DAY_PITCH - (DAY_PITCH - DAY_SIZE);
        this.style = `width: ${this._width}px; height: ${DAY_SIZE}px;`;
        this.queue_repaint();
    }

    vfunc_repaint() {
        const cr = this.get_context();
        const scale = this.get_surface_size()[0] / this._width;
        cr.scale(scale, scale);
        this._days.forEach(({count, look, outlined}, i) =>
            paintDay(cr, i * DAY_PITCH, 0, DAY_SIZE, count, look, outlined));
        cr.$dispose();
    }
});

const Indicator = GObject.registerClass(
class MonkeyBarIndicator extends PanelMenu.Button {
    _init(extension, settings) {
        super._init(0.5, 'MonkeyBar');

        this._extension = extension;
        this._settings = settings;
        this._session = new Soup.Session({timeout: 20, user_agent: 'MonkeyBar for GNOME'});
        this._typing = this._loadTyping();
        this._problem = null;
        this._lastTry = 0;

        this._flame = Gio.icon_new_for_string(
            `${extension.path}/icons/monkeybar-streak-symbolic.svg`);
        this._buildPanel();
        this._buildMenu();

        this._settings.connectObject('changed', (_settings, key) => {
            if (key === 'monkeytype-username' || key === 'monkeytype-apekey')
                this.refresh();
            else if (key !== 'last-typing' && key !== 'last-reminder-day')
                this._update();
        }, this);
        this._styleChangedId = this.connect('style-changed', () => this._update());

        // Looks at the clock every minute instead of waiting for hours, because a long timeout
        // stands still while the computer sleeps
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
            this._onMinute();
            return GLib.SOURCE_CONTINUE;
        });

        this._update();
        this.refresh();
    }

    _buildPanel() {
        const box = new St.BoxLayout({style_class: 'monkeybar-panel', reactive: true});
        box.connect('button-press-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_SECONDARY)
                return Clutter.EVENT_PROPAGATE;
            this.openFavorite();
            return Clutter.EVENT_STOP;
        });

        this._streakIcon = new St.Icon({gicon: this._flame, style_class: 'monkeybar-flame'});
        this._streakLabel = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._daysRow = new DaysRow();
        box.add_child(this._streakIcon);
        box.add_child(this._streakLabel);
        box.add_child(this._daysRow);
        this.add_child(box);
    }

    _buildMenu() {
        this._overview = new Overview();
        this._overview.connect('refresh', () => this.refresh());
        this.menu.addMenuItem(this._overview);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._reminderSwitch = new PopupMenu.PopupSwitchMenuItem(_('Streak Reminder'), false);
        this._reminderSwitch.connect('toggled', (_item, state) =>
            this._settings.set_boolean('enable-streak-notifications', state));
        this.menu.addMenuItem(this._reminderSwitch);

        this.menu.addAction(_('Start Typing'), () => this.openMonkeytype());
        this._profileItem = this.menu.addAction(_('My Profile'), () => this.openProfile());
        this.menu.addAction(_('Settings'), () => this._extension.openPreferences());

        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open && timeSince(this._lastTry) > MINUTE)
                this.refresh();
            else if (open)
                this._update();
        });
    }

    /** Everything the panel and the popup show, worked out for this moment. */
    _createView() {
        const now = Date.now();
        const typing = this._typing;
        const color = this.get_theme_node().get_foreground_color();
        // Accent colors came with GNOME 47
        const accent = St.ThemeContext.get_for_stage(global.stage).get_accent_color?.()[0];
        const channels = ({red, green, blue}) => [red / 255, green / 255, blue / 255];

        return {
            now,
            typing,
            problem: this._problem,
            today: dayOf(now),
            streak: typing && streakAt(now, typing),
            testsToday: typing?.activity ? testsOn(typing.activity, dayOf(now)) : 0,
            goal: this._settings.get_int('daily-goal'),
            weeks: this._settings.get_int('popup-weeks'),
            weekStart: this._settings.get_enum('week-start-day'),
            look: {
                shape: this._settings.get_enum('panel-style'),
                theme: this._settings.get_enum('theme-name'),
                graded: this._settings.get_string('color-mode') === 'grade',
                goal: this._settings.get_int('daily-goal'),
                text: channels(color),
                accent: accent ? channels(accent) : [0.21, 0.52, 0.89],
            },
        };
    }

    _update() {
        // No colors before the first style is there. 'style-changed' brings us back.
        if (!this.get_stage())
            return;

        const view = this._createView();
        const {typing, streak, look, today, weekStart} = view;
        const hasDays = Boolean(typing?.activity);

        const showStreak = this._settings.get_boolean('show-streak') || !hasDays;
        this._streakIcon.visible = showStreak;
        this._streakIcon.opacity = streak?.length && streak.doneToday !== false ? 255 : 128;
        this._streakLabel.visible = showStreak && typing !== null;
        this._streakLabel.text = streak?.length.toLocaleString() ?? '';

        this._daysRow.visible = hasDays;
        if (hasDays) {
            const highlight = this._settings.get_boolean('highlight-current-day');
            const days = visibleDays(today, this._settings.get_int('days-to-show'),
                this._settings.get_boolean('show-current-week-only'), weekStart);
            this._daysRow.show(days.map(day => ({
                count: testsOn(typing.activity, day),
                look,
                outlined: highlight && day === today,
            })));
        }

        this.accessible_name = typing
            ? ['MonkeyBar', streakText(streak.length), todayText(view)].filter(text => text).join(', ')
            : 'MonkeyBar';

        this._overview.update(view);
        this._reminderSwitch.visible = typing !== null && streak.doneToday !== null;
        this._reminderSwitch.setToggleState(
            this._settings.get_boolean('enable-streak-notifications'));
        this._profileItem.visible = this._username !== '';
    }

    get _username() {
        return this._settings.get_string('monkeytype-username').trim();
    }

    /** The answer from last time, so that nothing is empty after login or without a network. */
    _loadTyping() {
        try {
            const typing = JSON.parse(this._settings.get_string('last-typing'));
            return typing.username === this._username ? typing : null;
        } catch {
            return null;
        }
    }

    /** Resolves to false if it was stopped, by a newer refresh or because MonkeyBar goes away. */
    async refresh() {
        this._cancellable?.cancel();
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._lastTry = Date.now();

        if (this._typing?.username !== this._username)
            this._typing = null;

        try {
            if (!this._username)
                throw new ServiceError('no-user');
            const typing = await fetchTyping(this._session, cancellable,
                this._username, this._settings.get_string('monkeytype-apekey').trim());
            if (cancellable.is_cancelled())
                return false;
            this._typing = typing;
            this._problem = typing.problem;
            this._settings.set_string('last-typing', JSON.stringify(typing));
        } catch (e) {
            if (cancellable.is_cancelled())
                return false;
            this._problem = e.kind ?? 'server';
            if (!(e instanceof ServiceError))
                console.error(e);
        }

        this._update();
        this._remindIfNeeded();
        return true;
    }

    _onMinute() {
        const interval = this._settings.get_int('refresh-interval') * 1000;
        const wait = this._problem === 'offline' ? RETRY_AFTER : interval;
        if (timeSince(this._lastTry) >= wait) {
            this.refresh();
            return;
        }
        this._update();
        this._remindIfNeeded();
    }

    _remindIfNeeded() {
        if (!this._typing || !this._settings.get_boolean('enable-streak-notifications'))
            return;

        const now = Date.now();
        const {length, doneToday, endsAt} = streakAt(now, this._typing);
        const hours = this._settings.get_int('notification-hours-before');
        if (!length || doneToday !== false || endsAt - now > hours * HOUR)
            return;

        const today = dayOf(now, this._typing.streak.hourOffset);
        if (this._settings.get_int('last-reminder-day') === today)
            return;

        // There may have been a test since the last look
        if (timeSince(this._typing.fetchedAt) > RETRY_AFTER) {
            if (timeSince(this._lastTry) > RETRY_AFTER)
                this.refresh();
            return;
        }

        this._settings.set_int('last-reminder-day', today);
        this._notify(_('Your %s ends soon').replace('%s', streakText(length)),
            todayText(this._createView()));
    }

    _notify(title, body) {
        if (!this._source) {
            this._source = new MessageTray.Source({title: 'MonkeyBar', icon: this._flame});
            this._source.connect('destroy', () => (this._source = null));
            Main.messageTray.add(this._source);
        }
        const notification = new MessageTray.Notification({source: this._source, title, body});
        notification.addAction(_('Start Typing'), () => this.openMonkeytype());
        notification.connect('activated', () => this.openMonkeytype());
        this._source.addNotification(notification);
    }

    async refreshAndTell() {
        if (!await this.refresh())
            return;

        if (this._typing && !this._problem) {
            const view = this._createView();
            Main.notify(streakText(view.streak.length), todayText(view));
        } else {
            this.menu.open();
        }
    }

    openMonkeytype() {
        this._open('https://monkeytype.com');
    }

    openProfile() {
        if (this._username)
            this._open(`https://monkeytype.com/profile/${encodeURIComponent(this._username)}`);
        else
            this._extension.openPreferences();
    }

    openFavorite() {
        if (this._settings.get_string('right-click-action') === 'profile')
            this.openProfile();
        else
            this.openMonkeytype();
    }

    _open(uri) {
        this.menu.close();
        Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(0, -1));
    }

    destroy() {
        // The style changes once more while the parts go away
        this.disconnect(this._styleChangedId);
        GLib.Source.remove(this._timeoutId);
        this._settings.disconnectObject(this);
        this._cancellable?.cancel();
        this._session.abort();
        this._source?.destroy();
        super.destroy();
    }
});

export default class MonkeyBarExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._settings.connectObject(
            'changed::panel-position', () => this._addIndicator(),
            'changed::panel-index', () => this._addIndicator(),
            this);
        this._addIndicator();

        this._addShortcut('shortcut-refresh', () => this._indicator.refreshAndTell());
        this._addShortcut('shortcut-open-monkeytype', () => this._indicator.openFavorite());
        this._addShortcut('shortcut-open-profile', () => this._indicator.openProfile());
    }

    disable() {
        for (const key of ['shortcut-refresh', 'shortcut-open-monkeytype', 'shortcut-open-profile'])
            Main.wm.removeKeybinding(key);

        this._settings.disconnectObject(this);
        this._indicator.destroy();
        this._indicator = null;
        this._settings = null;
    }

    _addIndicator() {
        this._indicator?.destroy();
        this._indicator = new Indicator(this, this._settings);
        Main.panel.addToStatusArea(this.uuid, this._indicator,
            this._settings.get_int('panel-index'),
            PANEL_BOXES[this._settings.get_enum('panel-position')]);
    }

    _addShortcut(key, callback) {
        Main.wm.addKeybinding(key, this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, callback);
    }
}
