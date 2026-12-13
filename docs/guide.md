# Using Sermon Studio

What each part does, in the order you meet it. Settings for the server are in [running.md](running.md); what the files are is in [outputs.md](outputs.md).

The pictures show a real speech: President Kennedy's inaugural address (1961), 14 minutes, uploaded as a WAV.

## Contents

1. [The recordings page](#the-recordings-page)
2. [Uploading](#uploading)
3. [Cutting: sections and cuts](#cutting-sections-and-cuts)
4. [Saving and the files](#saving-and-the-files)
5. [Shares: sending recordings, downloading sermons](#shares)
6. [Settings, tags, language and theme](#tags)
7. [Intro and outro clips](#intro-and-outro-clips)
8. [Transcripts](#transcripts)

## The recordings page

![The recordings page](img/01-recordings.png)

Every recording of the church, by year; the newest year is open. *to do* means not cut yet, *done* means
saved with files. The search finds names, dates and labels.

![A recording opened in the list: play, download, labels](img/10-recording-details.png)

## Uploading

![The upload form](img/02-upload.png)

Drop a file on the top of the page or choose one; the date is taken from the file name or the file. The
upload goes straight into its date folder and opens in the editor.

![The editor: the whole service as a waveform, the sermon set to all of it but the silence at the ends](img/03-editor.png)

## Cutting: sections and cuts

![Two sections kept, a cough cut out of the second](img/04-sections-and-cuts.png)

Sections are what to keep; what is between them is left out. A cut takes a part out of a section (a cough, a song).
Each can have a label, which shows on the waveform.

![A cut outside every section has no effect, and says so](img/06-cut-warning.png)

## Saving and the files

![Output: choose the formats; Save is in the bar at the bottom](img/07-output.png)

![The bar at the bottom of the window: what Save does, Revert and Save](img/07-save-bar.png)

![Processing, followed live](img/08-processing.png)

![Done](img/09-done.png)


## In detail

- **Recordings** (the one page, the church's address): the upload, a search field, **Newly imported** (arrived in the last 7 days, newest
  first, with when; folded at first), then the years, each folded open on its own (the newest at first; the browser remembers). A row opens the
  recording's details in place. **Labels** are your own tags on a recording ("Easter", "guest speaker": up to 10, 30 characters; added with the + button, Enter or a comma, or picked from the labels already in use;
  removed with the × on the pill, kept as `labels` in `recording.json`, not written into the files). The search matches name, date and labels
  in every year at once (all words must match); a label on a row searches for it. A sermon's details have its player and
  what it plays (*Plays: MP3 · with intro and outro*), and **Download**, which opens its files: each format with its size, or *Make* for one not made yet (from the saved version); one made from another cut or sound than the saved version says *out of date* and has *Make again*. While the server makes the files, the menu says so instead: *being made* or *waiting* (for other runs), with a bar under it; a file being made again can still be downloaded, marked *being updated*. MP3 and Opus are made from the FLAC while it is of the saved version, which is quick.
  **Share link** shares the address of one recording (the device's share sheet, or the clipboard),
  `…/recordings/<date>-<name>`, which opens the page with its year and row open and scrolled to, for those who can log in.
- **Editor:** the whole service as a waveform with a minimap overview, like Audacity or
  ocenaudio. The controls are in three groups. **Navigate:** play, jump between silences
  (grey on the waveform), zoom (slider, `+`/`-`, or scroll over the waveform: zooms at the
  mouse; shift+scroll moves along; *Settings › Waveform* can make it need ctrl/cmd). **Sections:** the parts of the recording that make the sermon. A recording
  not cut yet opens with the sermon set to all of it but the silence at its start and end (only a start: nothing
  is kept until something is changed); drag the edges to adjust, set the start and end at the playhead, or drag on
  the waveform to select another part;
  *Hear start*, *Hear end* and *Hear the whole sermon* (in Navigate) check the cut as it will be published. The from/to fields follow the
  selection and can be typed in (`h:mm:ss`, `mm:ss` or seconds, with decimals if needed).
  The sermon can be **several sections** (below). **Cut out:** parts of the sermon that should
  not be published, such as a cough, a song in the middle or something sensitive (below).
  Keys: `space` play, `s`/`e` start/end at the playhead (of the section there, or the next/previous one), `c` start or end a cut, `x` split,
  `[`/`]` previous/next silence, ←/→ 1 s (shift 0.1 s), `p` play the sermon, `ctrl+z` undo; *Keys…* under the waveform (or `?`)
  lists them all.
- **On a phone:** every page fits the screen. Drag a finger along the waveform to select (up and
  down still scrolls the page); the section edges are wider to grab; cut with *Cut out here* and *End the cut here*, and
  zoom with the slider under the waveform (always shown, a row of its own) or its buttons.
- **The page** has five parts: **Input file** (one line with the recording's name, size, length and whether it is
  stereo or mono in effect, which opens to its format, how it came and its metadata; and *Download original*), **Edit** (the
  waveform, sections, cuts and fades), **Metadata added to the file** (title, artist, album), **Processing**, **Intro and
  outro** (for a church with its own folder), **Output** and **Danger zone**.
  The steps set once fold: Metadata, Processing, Intro and outro and Danger zone open from their heading, with a line under a
  folded one saying what is set (the browser remembers which are open). Edit is open while there is something to do in it
  (nothing saved yet, adjustments not saved, or a file out of date) and folded otherwise.
  Under them, a **bar** sticks to the bottom of the window: whether the edit is saved (hover it to see both versions),
  what Save will do, **Undo** and **Redo** (also `ctrl+z` and `ctrl+shift+z`; they cover the sections, cuts, labels,
  pauses and fades, not the processing and the tags, whose fields have their own undo; the steps are kept in the
  browser, so they are still there after a reload), **Revert…** and **Save**.
- **Saved version:** the sections, the cuts and the fades are kept in `draft.json` in the date
  folder (it follows a rename) as you change them: these are the *adjustments*, and they are back
  the next time the sermon is opened. **Save** (in the bar) makes them the *saved version*,
  which stays as it is while you adjust further, and makes the files; **Revert…** (after a
  confirmation) throws the adjustments away and goes back to it. The saved version is in `recording.json`.
- **Several sections:** drag on an empty part of the waveform to add another section; the parts
  between sections are left out, as if cut. Use whichever feels natural: one section with cuts,
  or several sections (or both). Sections that come to overlap become one; sections that only touch stay two.
  *Remove* drops one. **Split here** (or `x`) splits the section at the playhead into two that touch: label each,
  move the edge apart to leave a part out, or put a pause between them.
- **Pause:** a section (but the last) and a cut each have a *Pause* field: seconds of silence (0 to 30) put into the sermon where
  the section ends, or where the cut is. It shows on the waveform and in the length, and is part of what makes the
  files out of date.
- **Fades:** the sermon fades in from its start and out to its end. Drag the round knob at the start of the first section
  (or the end of the last) along the waveform; the arrow keys move a focused knob by half a second (`shift`: a tenth). A fade can be
  up to 30 seconds or half the sermon.
- **Selecting:** click a section or cut on the waveform, or use its row, to select it: its row and its
  region are marked. `Delete` removes it, `,`/`.` move its edge nearest the playhead by 0.1 s (shift 0.01 s), `Escape`
  lets go. A double-click zooms to it. Between two sections, *Hear join* plays the last 3 s of the first and the first 3 s
  of the next, as it will sound.
- **Cutting parts out:** with the sermon selected, press *Cut out here* (or `c`) where a cut starts: the cut, shown
  in red, follows the playhead as you listen on or move it, and *End the cut here* (`c` again) ends it there;
  `Escape` lets it go. Or hold shift and drag on the waveform. Adjust a cut by
  dragging its edges, typing its times, or *Set start* / *Set end* at the playhead. A cut outside
  the sections is allowed (what is outside is left out anyway) but does nothing, and a warning by it says so (also when it is only
  partly in a section). Every section and cut can have a **label** ("Intro", "Song"), shown on the waveform and kept
  with the edit; labels change nothing in the files. *Hear join* plays 3 s either side of a cut as it will sound. In Navigate,
  **Skip what is left out** next to Play (on by default) makes playback jump over the cuts and the gaps between sections,
  and wait out the pauses, as the sermon will be published; off, the recording plays as it is, so the parts in between can be heard too. The outputs are made from
  what is left, joined with a 15 ms fade on each side so the join does not click; the length
  shown is that of the sections after the cuts.
- **Metadata added to the file:** title, artist and album, from the church's defaults (Settings), for this recording; a field you
  empty is left out of the files. Save keeps them with the sermon, so a change to the defaults later does not change them;
  **Use the church's tags** takes the defaults as they are now. Renamed, a tag that is what the church's template made for the
  old date and name follows the new one.
- **The church's defaults are what a recording starts with.** Save keeps them with the sermon: the processing, the tags, the
  intro and outro (the clips they are) and the pause at each join. A default changed later only reaches recordings saved after
  it; **Use the defaults** (processing) and **Use the church's tags** take today's defaults into one recording.
- **Processing:** how the sermon is made into files, kept with the sermon (with the saved version; *Revert* brings them back too).
  *Channels* (**Mono** or **Stereo**; stereo for a recording that is mono in effect shows a warning, with *Use mono*). *Clean up*,
  before the noise: **Low cut** (off, rumble at 80 Hz, strong rumble at 120 Hz: takes out traffic, ventilation and handling
  noise under the voice) and **Remove clicks** (off, light, normal, strong: short clicks and crackle, as from a loose cable or a
  wireless microphone; it makes the files slower to make, about 1.5 minutes an hour). **Advanced** has the exact values: the
  low cut's frequency (20–300 Hz) and 24 dB per octave instead of 12, the click threshold (1–20, lower finds more, but also
  takes some speech for clicks) and window (10–100 ms, longer for longer crackle); values no choice has show as *Custom*. *Noise*: **Noise reduction**, **Off**,
  **Standard** (its strength in dB, 0 = off) or **Speech** (a model trained to keep speech: it takes out more of what is not
  speech, such as a fan or hum, but can also take out singing and make the voice thin, so listen to a sample first), and
  **Keep room sound** (how much of the room's own sound, such as its reverb, is kept: less reduction or more room sound sounds more natural); with Speech, 80 % or more shows a note, since at 100 % it takes nothing out). A sermon recorded very
  quietly (its loud parts at -30 dB or lower, where -12 to -6 is usual) shows a warning above the noise choices: it is raised to
  the target loudness, and its hiss with it, so raise the recording level at the mixer; Standard at 20 to 30 dB helps such a
  recording. Speech works on speech at a normal level, so a sermon quieter than -30 LUFS is raised to it before Speech
  (otherwise it would take the voice for noise and turn it down too).
  *Levels*: **Leveling** (off, gentle, normal, strong), **Compression** (off, light, normal, strong) and **Quieter pauses**
  (off, light, normal, strong: the sound between words is turned down, at most 10, 20 or 30 dB, so the hiss there is heard
  less; too strong can cut off the ends of soft words, so listen to a sample). *Loudness*: the target
  (LUFS) and the true-peak ceiling. *Encoding*: the MP3 and Opus bitrates. **Hear a sample** makes 30 seconds from the playhead with
  the settings, to listen to before the whole sermon is made (cuts, pauses and fades are not applied). A recording starts with
  the church's defaults (**Settings → Processing**: the same choices, loudness and bitrates for mono and for stereo, and the fade
  lengths); once changed, the processing is the recording's own, in its `recording.json`. **Use the defaults** brings the
  church's back (undo takes that back), and **Make these the defaults** makes this recording's processing and fades the church's
  (recordings that have their own keep it). A line says whether the recording is the same as the defaults.
- **Intro and outro:** a clip before and after the sermon, such as a jingle and a closing word. Each can be the **church's
  default**, **None**, one of the church's clips, or **this sermon's own** (*Upload for this sermon only…*: kept with the
  recording, in its `clips/` folder; **Add to the church's clips** makes it one of the church's). A new sermon starts with the
  church's defaults; one saved before there were clips has none. The choice is kept with the sermon, like the cut (undo covers
  it). The clips are not noise-reduced or leveled, only brought to the sermon's loudness, with a short pause at each join; the
  line under them tells the length with them. **Hear the intro join** (and the outro join) plays the end of the intro, the
  pause and the start of the sermon, made as the files will be. With an intro or outro, Save makes two versions of each format: with them (the
  usual files) and the **sermon only** (`<date>_sermon.mp3` ...). If a clip the sermon chose has been deleted, it says so, and
  the files cannot be made until another (or none) is chosen.
- **Output:** a pill per format (FLAC, MP3, Opus), one under the other: click to choose it,
  green when the file is there (play and download it from the recordings list). `recording.json` keeps what each file was made from (sections, cuts,
  fades, sound, tags, bitrate), so a file made from other settings than the page shows says
  *out of date*; files made from the recordings list count too. The choice is the recording's own, kept with
  the saved version: it starts with the church's formats (**Settings → Processing → Formats**, all three unless changed;
  MP3 and Opus are made from the FLAC, so they add little to a run, and a share can give any of them), or with those it has
  for a recording saved before; a file whose format is no longer chosen says *will be deleted*.
  **Save** saves the edit, and the server then keeps the files up to date by itself: it makes the chosen formats that
  are missing or out of date and deletes the files of those not chosen (never the recording), asking first when it
  deletes a file. The edit is saved even if the files cannot be made right then. The run is followed live and keeps
  going if the browser is closed; with other runs going on it waits for them. Saving again during the run starts it
  again from the new version. Cancelling leaves nothing half-written; a run that fails says why and is tried again on
  the next Save. When the studio starts, it makes the files of every saved recording that are missing or out of date
  (also those a restart stopped), newest first.
- **Status** on the recordings page, worked out from what is there: *to do* (not cut yet), *done*
  (a saved version, or files made), and next to it *no files* or *files out of date* (made from
  another cut than the saved one) when Save has more to do, and *not saved* when the editor has changes that were
  neither saved nor reverted; *converting*, *preparing*, *processing* (its files are being made) and *waiting* (for
  other runs first) while the server works on it, following it as it goes. The transcript says itself when it is of an
  earlier cut: it does not make the files out of date.
- **Work going on:** while the server works for the church, a line on top of the recordings page says what it is
  doing (*Making MP3 and Opus of 2026-11-15*) and how many tasks are going on and waiting; it opens to the list:
  runs making files (with their step and how far they are), recordings waiting for one, recordings being converted or
  prepared, and transcripts (with how many are made before them). Each name links to its recording. It is hidden when
  there is nothing to do.
- **Newly imported:** a recording that arrived (upload, inbox, share) in the last 7 days is also listed
  on top of the first page, with when it came. It folds open and shut like a year and is shut at first; the import time is kept in its `recording.json`.
- **Upload** (at the top of the recordings page): drop or pick the recording and its date (suggested from the file name or the file's
  date); it goes straight into the date folder (`<year>/<date>/`, see `--layout`), under the name it has.
  Uploads are sent in chunks, so they pass proxies that limit request size (Cloudflare: 100 MB)
  and continue after a dropped connection. No inbox needed.
- **Names:** a recording can have a name (upload form, optional), e.g. for two sermons a day. Its folder is
  `<year>/<date> <name>` and the files made `<date> <name>.flac`, `<date> <name>.mp3`... A recording without
  a name, uploaded or from the inbox, on a date that has one already gets the next number: `<date> 2`,
  `<date> 3`... (up to 20 a day). The pencil beside the title of a sermon's page (**Rename…**) changes its date or name (the folder and
  the files named after it, also in `original/`; files already made keep their tags). The recording keeps the
  name it arrived with: `R_20261115-101010.wav` is `original/R_20261115-101010.flac` once converted. A name the studio uses for its own files (`<date>.flac`, `<date>_sermon.mp3`), or none, is
  `<date>_raw.<ext>`.
- **Delete and the trash:** **Danger zone** at the end of a recording's edit page. *Delete recording…* (after a confirmation) moves
  its whole folder, with its files and the original, into the church's trash; nothing is removed yet. **Settings → Trash** lists what is there, how long it has
  left (30 days, `--trash-days`), and has *Restore* (back where it was, unless that date has a recording again) and
  *Delete now* (for good, after a confirmation). After the time, the server removes it by itself. A recording that is
  being processed cannot be deleted.
- **Delete original:** once files have been made, *Delete original…* (in the Danger zone) deletes the original recording for good, not into the trash, to free its space; the waveform and preview
  made from it go too. The files made are kept and can still be downloaded and shared, but the sermon can no longer be
  edited or regenerated: the edit page says when the original was deleted, the recordings page says *Original deleted*,
  and formats not made yet cannot be made.
- **The church's logo** (**Settings → Church**) is shown in the header instead of Sermon Studio's, in a square: use a
  square one, like an app icon. Another shape is shrunk to fit, and Settings says so.
- **Inbox** (with `--inbox`): recordings that arrive by other means go into their date folder
  by themselves (see below); there is no inbox page. The recordings list shows a "converting" or
  "preparing" tag while a recording is made ready.

**Recordings may be any common audio or video file**: WAV, AIFF, FLAC, MP3, M4A/AAC, Ogg, Opus,
WMA, CAF (Apple's Core Audio Format, from GarageBand or Logic), or a video (MP4, MOV, MKV, WebM). As soon as one arrives (upload, inbox, share, or opening a
folder that has one):
- **WAV and AIFF are converted to FLAC**, verified identical by MD5 of the audio, and then the
  original is removed;
- **a video's sound is copied out**, unchanged, into `.mka` (Matroska audio), verified packet for
  packet, and then the video is removed;
- **FLAC and compressed audio are kept as they are**: FLAC would only make an MP3 bigger. So is a
  CAF, which may hold either lossless or compressed audio.

Right after, the server prepares the waveform and the listening preview, so cutting can start
at once.

## Shares

![Making a share in Settings](img/13-share-made.png)

![The public upload page: no login, just the code](img/15-public-code.png)

With `--share-listen`, people without a login can send recordings to a church's inbox, or download a
finished sermon, on a separate, public share page, with a code. A share is one or the other.

### Sending recordings

People without a login send recordings to a church's inbox with a code. **Shares** in the studio (the share icon in the
header, next to the gear) lists them, and **New upload share** makes one: a name, the file
types (all supported audio, or some of them), the max file size, and optionally how many files, how much
in all and an expiry. The code (`XXXX-XXXX-XXXX-XXXX`, 80 bits) and a link with it (`<share-url>#code=...`)
are shown once, each with a button that copies it, and the link also as a QR code to point a phone at (the share page takes the code
out of the address bar, and offers *Copy link* to save the link with it and come back without typing it); the church keeps only a hash,
in `<church>/shares.json`, with the uploads made (name, size, address, time). A share can be paused:
its code is refused at once, also mid-upload (after a confirmation, if someone is uploading), until you
resume it, so the same code works again. A paused share, or one that has ended (expired, used up, full),
can be removed, with its list of uploads; its code then works no more, and the files it brought stay.
**Remove ended** removes all the ended ones at once, not the paused ones.

A share can have a **description**, a note for the church only (who it is for, what to remember); it
is shown in the list and never on the share page. **Edit…** on a share changes its name, description,
expiry and what it allows, keeping its code, counts and log: an upload share's file types and limits, a
download share's formats and transcript (its recording and version stay; another
recording needs another share). A share that had ended opens again when the change allows more; a
download going on of a format no longer given stops.

The share icon shows how many uploads and downloads are going on now (an upload counts while chunks
arrive), checked every 30 seconds. The list has two folds: **Open** (open and paused shares) and **Ended** (expired, used up or full),
folded. An ended share is removed automatically some days after it ended: 30 unless you choose 7, 90,
365 or never (**Remove ended shares after**, kept per church in `church.json`). It ended at its expiry,
or at the upload or download that used it up; a paused share is never removed automatically. Each
ended one says when it goes. The files it brought, and the sermon a download share gave, stay.

The upload page asks for the code, or takes it from the link and removes it from the address bar
(it is in the fragment, so it never reaches the server's or a proxy's logs). Files go in 16 MB
chunks, so they pass Cloudflare, and continue after a dropped connection, a reload or a restart.
While files are being sent the page keeps the screen on (a phone that locks stops the upload), and
closing the page asks first.
They are written as `Innboks/.share-<id>.partial`, checked to be the type they claim, and renamed
when complete (never over a file: `name (2).wav`); then they are ingested like any inbox file.
Half-written files (stopped uploads, here or in the studio, and encodes cut off by a crash) are
removed once they have sat untouched for a day; the server looks every hour.

### Downloading a sermon

![Share for download, on a finished sermon](img/20-share-download.png)

![The share page with a download code](img/21-public-download.png)

**Share for download…** on a finished sermon (in its row on the recordings page) makes a code that lets
someone without a login download it (only a saved sermon is shared): **Recording**, or **Recording and transcript**
(when it has one); all formats, also ones made later, unless **Limit formats** leaves some out; a name, and an expiry: in
30 days unless changed (**Never** keeps it open until it is paused or removed). There is no limit on the number of
downloads; the count is shown. A share makes nothing: Save in the editor makes the files, and the dialog says which
are not made yet. While a run is making a file the share gives, the share page says it is *being prepared*. The
transcript is given as text and as captions (WebVTT), and is not counted as a download. The code and the link are shown once, as for uploads,
and the share is listed under **Shares** with its downloads (file, size, address, time); it is
paused, resumed and removed the same way. The sermon's row lists its own download shares too, under
**Shared for download**, where they can be paused and removed as well. For a sermon made with an intro or outro,
**Version** chooses whether the share gives the files with them or the **sermon only**.

The share page shows the sermon's title and a button per file. A press counts one download and starts
it from an address that works for 6 hours without the code, so the browser can download it and continue
a download that broke; pressing again for the same file, from the same address, in that time counts
nothing. **▶ Listen** plays the sermon on the page (MP3 when the share gives it, else Opus or FLAC). Listening is
not counted as a download and is not in the share's log, but it needs a code that can still be used. With the
transcript, the page shows its text under **Transcript**, in a box that scrolls, counted and logged as little as
listening. While the sermon plays, the sentence being heard is marked and kept in view, and pressing a sentence plays
from there; it allows for the intro, and does not follow when the transcript is of an earlier cut than the file
(then it is only text, until the transcript is made again). A share follows its sermon when it is renamed or given another date, and gives the files as they
are now, also after a new Save. While the sermon is in the trash the page says it is no longer available;
restored, it works again.

### Where to run it

Run the share page on its own host, with no login in front of it, and keep the studio behind its
login ([access](access.md)). The page serves only itself and `api/share/*`: nothing of the studio and nothing to list; the only
files it sends are the files of a download share, to its code. Every request carries the code; wrong
codes and requests are limited per address (an IPv6 address counts as its /64) and in all (flags above), and an upload is refused when the
disk would get within 1 GB of full.

## Tags

![Settings](img/12-settings.png)

Every output (FLAC, MP3, Opus) gets title, artist, album and date tags. The **Settings** overlay (the gear in the header; closes with ✕, Esc or a click outside) sets
the defaults of the selected church, as templates: the title starts as `{yyyy}-{mm}-{dd}`. Placeholders:
`{yyyy}` `{yy}` `{mm}` `{dd}` `{date}` (2026-10-04) `{weekday}` and `{name}` (the sermon's name, empty
if it has none); an unknown one is refused. They are filled in from the date folder's name
(`2026-10-04` or `2026-10-04 Name`). The sermon's page shows the result and lets you change it for
one run; a field you empty is left out. Saved in the church's `church.json` (with
`--root` alone the settings last until restart).

## Intro and outro clips

**Settings → Intro and outro** has the church's clips: **Upload clip…** (any audio a recording can be, up to 5 minutes and
90 MB; it is converted and checked, and a silent file or one that is not audio says so), a player, **Rename…** and **Replace…**
(new audio for the same clip: sermons made with the old say so on the recordings page). The **default intro** and **default
outro** are what new sermons start with, and so is the **pause at each join** (0.5 s to begin with): Save keeps them with the
sermon. **Replace…** is the exception: a sermon that uses the clip uses its new audio when its files are made again.

**Archive** takes a clip out of the choices for new sermons, but keeps it: sermons that use it can still be made again with it.
Archived clips are under **Archived**, with **Restore** and **Delete…**. Deleting one that sermons chose warns how many: their
files stay as they are, but they cannot be regenerated until another clip is chosen. The default intro or outro cannot be
archived or deleted; choose another default (or none) first.

On the recordings page, a sermon made with clips says which (**Made with: intro …**), whether the intro or outro has changed
since, and **Download** offers the files **with intro and outro** or the **sermon only**.

## Transcripts

With speech models on the server, **Settings → Processing → Transcripts** sets the language of the church's sermons; the
transcript is then made after the files of each sermon, and the sermon's details on the recordings page show it. Its
**Download** opens its files: the **text**, and the **captions** (WebVTT, with the times); the trash icon deletes it
(after a confirmation). Read it before you publish it: names and Bible references can come
out wrong. Its text follows the sermon's player above it: the sentence being heard is marked and kept in view, and
pressing a sentence plays from there, which makes listening along to check it easy (not when the transcript is of
another cut than the file played). A transcript made from an earlier cut, or with an older model, says so and offers
**Make again** (the ↻ beside the trash icon); it is never made again by itself, and is not offered when nothing has changed (it would come out the
same). Another model or language is chosen in the editor. Setting up the models: [transcripts](transcripts.md).

## Inbox

- **The inbox is any folder**: a synced folder or a file share. A recording (any of the types
  above) that has stopped changing for 30 s is moved into its date folder under the name it has
  (and converted and prepared there), without anyone opening it. The date is taken from the
  file name, else the recording's tags, else its modification time. If that date already has a
  raw recording, the new one goes in `<date> 2`, `<date> 3`... Hidden files and `*.partial*`
  are ignored, so write under such a name and rename when done if you can.

When a recording is opened the first time, the server prepares its waveform and a small MP3
preview for listening (about 35 s for 90 minutes), kept in `--cache-dir` and kept
when a recording is moved. The preview is
normalized (up to 40 dB of dynamic gain), so even a very quiet recording can be heard while
cutting; the waveform keeps the original levels, where loud music and quieter speech stand
apart. The browser only streams the preview; the cut is always made from the original.

## Language and theme

The interface is in English, Norwegian bokmål and Norwegian nynorsk. It follows the browser's language (Norwegian
`no` is bokmål; anything else is English) until you choose one in **Settings → Appearance**, where the theme is also set:
automatic (the device's light or dark), light or dark. Both are kept in the browser. The public upload page follows the
browser too and has a language choice in its header. Messages from the server are translated where they are known
(`web/static/locales.js`); the tags written into files (like the `{weekday}` name) are not translated. The footer links to
the source on GitHub and to **About**: why Sermon Studio was made, and where to write with a question or just to say hi.
