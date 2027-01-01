<div align="center">

<img src="monkeybar.png" alt="" width="96">

# MonkeyBar

**You won't forget to type today.** MonkeyBar keeps your [Monkeytype](https://monkeytype.com) streak in the GNOME top bar, and tells you before it ends.

[Install](https://extensions.gnome.org/extension/8831/monkeybar/) · [Try it in your browser](https://monkeybar.aroice.in) · [Changelog](CHANGELOG.md) · [Report a problem](https://github.com/AROICE-HQ/monkeybar/issues)

<img src="images/desktop.jpg" alt="The MonkeyBar popup on a GNOME desktop: a 47 day streak, six months of activity and the best speeds" width="800">

</div>

## What it does

- **Top bar:** your streak and your last days, as squares, dots or bars
- **Popup:** up to a year of activity, your longest streak, your best speeds and your totals
- **Reminder:** one notification before your streak ends, only if you have not typed yet
- **Daily goal:** reach it, and the day gets its full color
- **Looks:** 13 themes, one of which follows the accent color of your system
- **Shortcuts:** refresh, open Monkeytype, open your profile

It works on GNOME 46, 47, 48, 49, 50 and 51.

| Themes | Styles |
|---|---|
| <img src="images/themes.png" alt="The 13 themes in the top bar" width="480"> | <img src="images/styles.png" alt="Squares, dots and bars" width="300"> |

## Install

Get it from [extensions.gnome.org](https://extensions.gnome.org/extension/8831/monkeybar/).

Or download the zip of the [latest release](https://github.com/AROICE-HQ/monkeybar/releases/latest) and run:

```sh
gnome-extensions install --force monkeybar@aroice.in.shell-extension.zip
```

Log out and in again, then run:

```sh
gnome-extensions enable monkeybar@aroice.in
```

## Set up

1. Click MonkeyBar in the top bar and open **Settings**.
2. Enter your Monkeytype username. Your streak and best speeds appear.
3. For your daily activity, do one of these:
   - Edit your profile on Monkeytype and switch on **public activity**.
   - Or create an ApeKey in your [Monkeytype account settings](https://monkeytype.com/account-settings?tab=apeKeys), switch it on there, and paste it into the settings of MonkeyBar. Your activity then stays private.

**Connection** in the settings tells you if it worked.

### Settings

| Setting | Choices | At first |
|---|---|---|
| Remind me | On or off, 1 to 24 hours before the streak ends | Off, 3 hours |
| Look for new tests every | 15 minutes to 24 hours | 30 minutes |
| Right click opens | Monkeytype or your profile | Monkeytype |
| Theme | 13 themes | Monkeytype |
| More tests are shown as | One color that fades, or four steps | One color |
| Daily goal | 0 to 500 tests | No goal |
| Style | Squares, dots or bars | Squares |
| Days | 1 to 14, or this week | 7 days |
| Position | Left, center or right | Right |
| Activity in the popup | 3 months, 6 months or 1 year | 6 months |

### Shortcuts

| Shortcut | What it does |
|---|---|
| <kbd>Super</kbd> <kbd>Shift</kbd> <kbd>R</kbd> | Refresh |
| <kbd>Super</kbd> <kbd>Shift</kbd> <kbd>M</kbd> | Same as a right click |
| <kbd>Super</kbd> <kbd>Shift</kbd> <kbd>P</kbd> | Open your profile |

You can change them or switch them off in the settings.

## If something is wrong

- **No days, only the streak:** your activity is not public and there is no ApeKey. See [Set up](#set-up).
- **"ApeKey is not accepted":** new keys are off at first. Switch the key on in your Monkeytype account settings.
- **The day changes at an odd hour:** Monkeytype counts days in UTC, and MonkeyBar shows the same days as your profile.
- **Something else:** [open an issue](https://github.com/AROICE-HQ/monkeybar/issues) with your GNOME version and the output of this command:

```sh
journalctl -b -g monkeybar
```

## Privacy

MonkeyBar only talks to `api.monkeytype.com`, and it only reads. There are no other servers and no tracking.

Your username, your ApeKey and the last answer from Monkeytype are kept in the GNOME settings on your computer. They are not encrypted, so other programs you run can read them. If you would rather not store a key, use the public activity of your profile.

## Roadmap

These come next, in no fixed order:

- Translations
- Your own colors
- A note when you reach a milestone or a new best speed
- More than one account

Ideas and votes are welcome in the [issues](https://github.com/AROICE-HQ/monkeybar/issues).

## Work on it

| File | What is in it |
|---|---|
| `extension.js` | The top bar button, refreshing and reminders |
| `prefs.js` | The settings window |
| `helpers/monkeytypeService.js` | Requests to Monkeytype |
| `helpers/days.js` | Days and streaks |
| `helpers/drawing.js` | Themes, and how a day is drawn |
| `helpers/popup.js` | The popup |

```sh
node --test test/*.test.js   # unit tests
tools/pack.sh                # makes the zip, needs gnome-extensions
```

To try a change, install the zip as shown above, log out and in again, and look at the log.

## Credits

Made by [Aryan Techie](https://github.com/Aryan-Techie) at [AROICE](https://aroice.in).

- MonkeyBar started from the code of [Weekly Commits](https://github.com/funinkina/weekly-commits) by [Aryan Kushwaha](https://github.com/funinkina), which shows GitHub commits in the top bar.
- [Christian Fehmer](https://github.com/fehmer) added the activity from public profiles.
- [Monkeytype](https://monkeytype.com) is by Jack and its contributors. MonkeyBar is not affiliated with Monkeytype or GNOME.

If MonkeyBar saved your streak, a star helps others find it. You can also [sponsor it](https://github.com/sponsors/aryan-techie), or take something home from the [AROICE shop](https://aroice.in/shop).

[MIT License](LICENSE)
