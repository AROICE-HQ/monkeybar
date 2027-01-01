import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Soup from 'gi://Soup?version=3.0';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {THEMES, paintDay} from './helpers/drawing.js';
import {ServiceError, fetchTyping} from './helpers/monkeytypeService.js';

const REFRESH_SECONDS = [900, 1800, 3600, 7200, 14400, 21600, 43200, 86400];
const POPUP_WEEKS = [13, 26, 53];
const RIGHT_CLICK_ACTIONS = ['homepage', 'profile'];

// Tests per day in the preview
const SAMPLE = [0, 1, 3, 5, 8, 12, 4];

export default class MonkeyBarPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        window.set_default_size(640, 760);
        window.add(this._createGeneralPage(this.getSettings()));
        window.add(this._createAppearancePage(this.getSettings()));
    }

    _createGeneralPage(settings) {
        const page = new Adw.PreferencesPage({
            title: _('General'),
            icon_name: 'preferences-system-symbolic',
        });
        page.add(this._createAccountGroup(settings));

        const reminder = addGroup(page, _('Streak Reminder'),
            _('Needs an ApeKey, or public activity on your Monkeytype profile.'));
        reminder.add(switchRow(settings, 'enable-streak-notifications', _('Remind me'),
            _('Once a day, if there was no test yet')));
        reminder.add(spinRow(settings, 'notification-hours-before', 1, 24,
            _('Hours before the streak ends')));

        const behavior = addGroup(page, _('Behavior'));
        behavior.add(choiceRow(settings.get_int('refresh-interval'), REFRESH_SECONDS,
            [_('15 minutes'), _('30 minutes'), _('1 hour'), _('2 hours'), _('4 hours'),
                _('6 hours'), _('12 hours'), _('24 hours')],
            value => settings.set_int('refresh-interval', value),
            _('Look for new tests every'), _('Opening the popup always does')));
        behavior.add(choiceRow(settings.get_string('right-click-action'), RIGHT_CLICK_ACTIONS,
            [_('Monkeytype'), _('My profile')],
            value => settings.set_string('right-click-action', value),
            _('Right click opens')));

        const shortcuts = addGroup(page, _('Keyboard Shortcuts'));
        shortcuts.add(shortcutRow(settings, 'shortcut-refresh', _('Refresh')));
        shortcuts.add(shortcutRow(settings, 'shortcut-open-monkeytype', _('Same as right click')));
        shortcuts.add(shortcutRow(settings, 'shortcut-open-profile', _('My profile')));

        const about = addGroup(page, _('About'),
            _('Version %s. Not affiliated with Monkeytype.')
                .replace('%s', this.metadata['version-name']));
        about.add(linkRow(_('Website and guide'), 'https://monkeybar.aroice.in'));
        about.add(linkRow(_('Report a problem'), `${this.metadata.url}/issues`));
        about.add(linkRow(_('Support the work'), 'https://github.com/sponsors/aryan-techie'));
        return page;
    }

    _createAccountGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Account'),
            description: _('The username is enough if your Monkeytype profile shows your activity. For everything else, add an ApeKey.'),
        });

        const username = new Adw.EntryRow({
            title: _('Monkeytype username'),
            text: settings.get_string('monkeytype-username'),
            show_apply_button: true,
        });
        const apeKey = new Adw.PasswordEntryRow({
            title: _('ApeKey (optional)'),
            text: settings.get_string('monkeytype-apekey'),
            show_apply_button: true,
        });
        const status = new Adw.ActionRow({title: _('Connection')});

        const session = new Soup.Session({timeout: 20, user_agent: 'MonkeyBar for GNOME'});
        let cancellable = null;
        const check = async () => {
            cancellable?.cancel();
            cancellable = new Gio.Cancellable();
            const own = cancellable;
            status.subtitle = _('Checking…');
            const text = await describeAccount(session, own, username.text.trim(), apeKey.text.trim());
            if (!own.is_cancelled())
                status.subtitle = text;
        };
        group.connect('unrealize', () => cancellable?.cancel());

        username.connect('apply', () => {
            settings.set_string('monkeytype-username', username.text.trim());
            check();
        });
        apeKey.connect('apply', () => {
            settings.set_string('monkeytype-apekey', apeKey.text.trim());
            check();
        });
        check();

        group.add(username);
        group.add(apeKey);
        group.add(status);
        group.add(linkRow(_('Get an ApeKey'), 'https://monkeytype.com/account-settings?tab=apeKeys'));
        return group;
    }

    _createAppearancePage(settings) {
        const page = new Adw.PreferencesPage({
            title: _('Appearance'),
            icon_name: 'applications-graphics-symbolic',
        });

        const color = addGroup(page, _('Color'));
        color.add(createPreview(settings));
        color.add(enumRow(settings, 'theme-name', THEMES.map(({name}) => name), _('Theme')));
        color.add(enumRow(settings, 'color-mode', [_('One color that fades'), _('Four steps')],
            _('More tests are shown as')));
        color.add(spinRow(settings, 'daily-goal', 0, 500, _('Daily goal'),
            _('Tests that give a day its full color, 0 for no goal')));

        const bar = addGroup(page, _('Top Bar'));
        bar.add(enumRow(settings, 'panel-style', [_('Squares'), _('Dots'), _('Bars')], _('Style')));
        bar.add(switchRow(settings, 'show-streak', _('Show the streak')));
        bar.add(switchRow(settings, 'highlight-current-day', _('Outline today')));
        const days = spinRow(settings, 'days-to-show', 1, 14, _('Days'));
        settings.bind('show-current-week-only', days, 'sensitive',
            Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN);
        bar.add(days);
        bar.add(switchRow(settings, 'show-current-week-only', _('This week instead of the last days')));
        bar.add(enumRow(settings, 'week-start-day', [_('Sunday'), _('Monday'), _('Tuesday'),
            _('Wednesday'), _('Thursday'), _('Friday'), _('Saturday')], _('Week starts on')));
        bar.add(enumRow(settings, 'panel-position', [_('Left'), _('Center'), _('Right')],
            _('Position')));
        bar.add(spinRow(settings, 'panel-index', 0, 20, _('Place within that position'),
            _('0 is the leftmost')));

        const popup = addGroup(page, _('Popup'));
        popup.add(choiceRow(settings.get_int('popup-weeks'), POPUP_WEEKS,
            [_('3 months'), _('6 months'), _('1 year')],
            value => settings.set_int('popup-weeks', value),
            _('Activity')));
        return page;
    }
}

async function describeAccount(session, cancellable, username, apeKey) {
    if (!username)
        return _('Add your username to begin');
    try {
        const {activity, problem} = await fetchTyping(session, cancellable, username, apeKey);
        if (problem === 'bad-key')
            return _('The username is right, but the ApeKey is not accepted. Is it switched on?');
        return activity
            ? _('Connected, with your daily activity')
            : _('Connected, but the daily activity is not public. Add an ApeKey, or switch on “public activity” in your Monkeytype profile.');
    } catch (e) {
        if (!(e instanceof ServiceError) && !cancellable.is_cancelled())
            console.error(e);
        if (e.kind === 'not-found')
            return _('Monkeytype has no user with this name');
        return _('Monkeytype could not be reached');
    }
}

function addGroup(page, title, description = null) {
    const group = new Adw.PreferencesGroup({title, description});
    page.add(group);
    return group;
}

function switchRow(settings, key, title, subtitle = '') {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function spinRow(settings, key, lower, upper, title, subtitle = '') {
    const row = new Adw.SpinRow({
        title,
        subtitle,
        adjustment: new Gtk.Adjustment({lower, upper, step_increment: 1, page_increment: 5}),
    });
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

/** A list where each label stands for one of `values`. */
function choiceRow(current, values, labels, onChange, title, subtitle = '') {
    const row = new Adw.ComboRow({
        title,
        subtitle,
        model: Gtk.StringList.new(labels),
        selected: Math.max(0, values.indexOf(current)),
    });
    row.connect('notify::selected', () => onChange(values[row.selected]));
    return row;
}

function enumRow(settings, key, labels, title) {
    return choiceRow(settings.get_enum(key), labels.map((_label, i) => i), labels,
        value => settings.set_enum(key, value), title);
}

function linkRow(title, uri) {
    const row = new Adw.ActionRow({title, activatable: true});
    row.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
    row.connect('activated', () => new Gtk.UriLauncher({uri}).launch(row.get_root(), null, null));
    return row;
}

function createPreview(settings) {
    const size = 22;
    const pitch = 30;
    const area = new Gtk.DrawingArea({
        content_width: SAMPLE.length * pitch - (pitch - size),
        content_height: size,
        halign: Gtk.Align.CENTER,
        margin_top: 18,
        margin_bottom: 18,
    });
    area.set_draw_func((_area, cr) => {
        const {red, green, blue} = area.get_color();
        // The accent color came with libadwaita 1.6
        const accent = Adw.StyleManager.get_default().get_accent_color_rgba?.();
        const look = {
            shape: settings.get_enum('panel-style'),
            theme: settings.get_enum('theme-name'),
            graded: settings.get_string('color-mode') === 'grade',
            goal: settings.get_int('daily-goal'),
            text: [red, green, blue],
            accent: accent ? [accent.red, accent.green, accent.blue] : [0.21, 0.52, 0.89],
        };
        SAMPLE.forEach((count, i) => paintDay(cr, i * pitch, 0, size, count, look));
        cr.$dispose();
    });
    const changedId = settings.connect('changed', () => area.queue_draw());
    area.connect('destroy', () => settings.disconnect(changedId));

    const row = new Adw.PreferencesRow({activatable: false, focusable: false});
    row.set_child(area);
    return row;
}

function shortcutRow(settings, key, title) {
    const row = new Adw.ActionRow({title, activatable: true});
    const label = new Gtk.Label({css_classes: ['dim-label']});
    row.add_suffix(label);

    const update = () => {
        const [, keyval, modifiers] = Gtk.accelerator_parse(settings.get_strv(key)[0] ?? '');
        label.label = keyval ? Gtk.accelerator_get_label(keyval, modifiers) : _('Off');
    };
    settings.connect(`changed::${key}`, update);
    update();

    row.connect('activated', () => askForShortcut(row, title, accelerator =>
        settings.set_strv(key, accelerator ? [accelerator] : [])));
    return row;
}

function askForShortcut(parent, title, onChosen) {
    const dialog = new Adw.AlertDialog({
        heading: title,
        body: _('Press the new shortcut, or Backspace to switch it off.'),
    });
    dialog.add_response('cancel', _('Cancel'));

    const keys = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
    keys.connect('key-pressed', (_keys, keyval, _keycode, state) => {
        const modifiers = state & Gtk.accelerator_get_default_mod_mask();
        if (!modifiers && keyval === Gdk.KEY_Escape)
            return Gdk.EVENT_PROPAGATE;
        if (!modifiers && keyval === Gdk.KEY_BackSpace) {
            onChosen(null);
            dialog.close();
        } else if (modifiers & ~Gdk.ModifierType.SHIFT_MASK &&
            Gtk.accelerator_valid(keyval, modifiers)) {
            onChosen(Gtk.accelerator_name(Gdk.keyval_to_lower(keyval), modifiers));
            dialog.close();
        }
        return Gdk.EVENT_STOP;
    });
    dialog.add_controller(keys);
    dialog.present(parent);
}
