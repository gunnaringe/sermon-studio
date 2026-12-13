// Browser tests of the web UI against the real server and ffmpeg (see run.sh).
import { test, expect } from '@playwright/test';
import { editPage, recordingPage } from './pages.js';
import fs from 'node:fs';
import path from 'node:path';

const DATA = process.env.DATA;
const shots = path.join(import.meta.dirname, '..', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

// forget drops the saved sermon of a folder from its recording.json, and its draft.json; what is known about
// the recording and the outputs stays.
function forget(folder) {
  fs.rmSync(path.join(DATA, 'root', folder, 'draft.json'), { force: true });
  const file = path.join(DATA, 'root', folder, 'recording.json');
  if (!fs.existsSync(file)) return;
  const st = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...st, saved: null, savedAt: undefined }));
}

// sermonOf is a folder's sermon as the API gives it: saved (recording.json) and adjusted (draft.json).
function sermonOf(folder) {
  const read = (name) => {
    const file = path.join(DATA, 'root', folder, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  };
  return { ...read('recording.json'), adjusted: read('draft.json').sermon ?? null };
}

// openEditor opens a date folder and waits until the waveform is ready. The
// saved sections and cuts of an earlier test are forgotten, unless keep is set,
// and the section the editor starts an uncut recording with is removed: the tests make their own.
async function openEditor(page, folder, { timeout = 60_000, keep = false } = {}) {
  if (!keep) forget(folder);
  await page.goto(editPage(folder));
  await expect(page.locator('#waveform')).toBeVisible({ timeout });
  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout });
  if (!keep) await clearProposed(page, timeout);
}

// sectionHint is the line under the Sections buttons; it is set once the waveform is ready.
const sectionHint = (page) => page.locator('.section-hint');
async function clearProposed(page, timeout = 60_000) {
  await expect(sectionHint(page)).not.toHaveText('', { timeout });
  if ((await sectionHint(page).textContent()).startsWith('The sermon is set to')) {
    await page.locator('.section').getByRole('button', { name: 'Remove' }).click();
    await expect(sectionHint(page)).toContainText('Drag on the waveform to select the sermon');
    await page.evaluate(() => window.scrollTo(0, 0)); // the click scrolled; the waveform must be on screen for the mouse
  }
}

const editor = (page, fn, arg) => page.evaluate(fn, arg);
const setFade = (page, key, seconds) => editor(page, ([k, v]) => window.__editor.setFade(k, v), [key, seconds]);
const fadeKnob = (page, key) => page.getByRole('slider', { name: key === 'fadeIn' ? 'Fade in (s)' : 'Fade out (s)' });
const currentTime = (page) => editor(page, () => window.__editor.ws.getCurrentTime());
const sections = (page) => editor(page, () => window.__editor.sections);
// selection is the only section, or null.
const selection = async (page) => {
  const list = await sections(page);
  expect(list.length).toBeLessThanOrEqual(1);
  return list[0] || null;
};

test('the recordings page shows the years and the recordings with their status', async ({ page }) => {
  await page.goto('c/first-church/');
  await expect(page.locator('button.year-head', { hasText: '2026' })).toHaveAttribute('aria-expanded', 'true'); // the newest year is open
  const row = page.locator('.year tr', { hasText: '2026-10-04' });
  await expect(row).toContainText('to do');
  await row.locator('button.sermon-name').click(); // not the middle of the row: earlier tests may have put labels there
  await expect(row.locator('xpath=following-sibling::tr[1]').getByRole('link', { name: 'Open in the editor' })).toBeVisible();
  await row.getByRole('button', { name: 'Show details' }).click();
  await expect(page.locator('tr.detail-row')).toHaveCount(0);
});

test('cut on the waveform: drag, fields, keys, playback', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await expect(page.locator('#minimap')).toBeVisible();
  // The raw WAV was converted to FLAC before the waveform was made.
  await expect(page.locator('.input-file')).toContainText('2026-10-04_raw.flac');

  // Dragging on the waveform selects; the fields follow.
  const box = await page.locator('#waveform').boundingBox();
  const x = (t) => box.x + (t / 100) * box.width;
  await page.mouse.move(x(30), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x(50), box.y + box.height / 2, { steps: 8 });
  await page.mouse.move(x(70), box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  let sel = await selection(page);
  expect(sel.start).toBeGreaterThan(27);
  expect(sel.start).toBeLessThan(33);
  expect(sel.end).toBeGreaterThan(67);
  expect(sel.end).toBeLessThan(73);
  // It is as long as the drag: the end is at the pointer, not some pixels past it.
  expect(Math.abs(sel.end - sel.start - 40)).toBeLessThan(0.2);
  await expect(page.getByLabel('Section from')).toHaveValue(/^0:[23]\d\.\d\d$/);

  // Typing in the fields moves the selection.
  await page.getByLabel('Section from').fill('0:21');
  await page.getByLabel('Section from').press('Enter');
  await page.getByLabel('Section to').fill('79.5');
  await page.getByLabel('Section to').press('Enter');
  sel = await selection(page);
  expect(sel.start).toBeCloseTo(21, 2);
  expect(sel.end).toBeCloseTo(79.5, 2);
  await expect(page.getByText('Length 0:58.5', { exact: true })).toBeVisible();
  await page.getByLabel('Section to').fill('nonsense');
  await page.getByLabel('Section to').press('Enter');
  await expect(page.getByLabel('Section to')).toHaveClass(/invalid/);
  expect((await selection(page)).end).toBeCloseTo(79.5, 2);

  // Keys: ] jumps to silence edges, s/e mark at the playhead...
  await page.locator('h1').click(); // focus out of the fields
  await page.keyboard.press(']');
  expect(await currentTime(page)).toBeCloseTo(19, 0);
  await page.keyboard.press(']');
  expect(await currentTime(page)).toBeCloseTo(21, 0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('s');
  expect((await selection(page)).start).toBeCloseTo(22, 0);
  // ...but not while typing in a field.
  await page.getByLabel('Section from').focus();
  const before = await currentTime(page);
  await page.keyboard.press(']');
  expect(await currentTime(page)).toBe(before);

  // Headless Chromium plays and seeks the MP3 preview.
  await page.locator('h1').click();
  await editor(page, () => window.__editor.ws.setTime(50));
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__editor.ws.getCurrentTime() > 50.5, null, { timeout: 10_000 });
  await page.keyboard.press(' ');
  await page.screenshot({ path: path.join(shots, 'editor.png'), fullPage: true });
});

test('scroll zooms at the mouse, sideways moves along; settings can make it need ctrl', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  const box = await page.locator('#waveform').boundingBox();
  const mx = box.x + box.width * 0.6, my = box.y + box.height / 2;
  const zoom = async () => +(await page.getByLabel('Zoom').inputValue());
  const scroll = () => editor(page, () => window.__editor.ws.getScroll());
  const timeAt = (cx) => editor(page, (cx) => {
    const ws = window.__editor.ws, b = ws.getWrapper().getBoundingClientRect();
    return ((cx - b.left) / b.width) * ws.getDuration();
  }, cx);

  // A plain scroll up zooms in, keeping the time under the mouse.
  await page.mouse.move(mx, my);
  const under = await timeAt(mx);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
  await expect.poll(zoom).toBeGreaterThan(25);
  expect(await timeAt(mx)).toBeCloseTo(under, 0);
  expect(await scroll()).toBeGreaterThan(0);

  // Sideways scrolling moves along the waveform without zooming.
  const z = await zoom(), left = await scroll();
  await page.mouse.wheel(-200, 0);
  await expect.poll(scroll).toBeLessThan(left);
  expect(await zoom()).toBe(z);

  // Scroll down zooms back out.
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 100);
  await expect.poll(zoom).toBe(0);

  // With the setting, a plain scroll leaves the zoom alone; ctrl+scroll zooms.
  await page.goto('settings/waveform');
  await page.getByLabel(/holding Ctrl/).check();
  await openEditor(page, '2026/2026-10-04');
  await page.getByRole('button', { name: 'Keys…' }).click(); // the Keys list says so
  await expect(page.getByRole('dialog', { name: 'Keys' })).toContainText('+scroll zooms at the mouse');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.scrollTo(0, 0)); // the click scrolled; the mouse must be over the waveform again
  await page.mouse.move(mx, my);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(200);
  expect(await zoom()).toBe(0);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await expect.poll(zoom).toBeGreaterThan(0);
});

test('cut parts out of the sermon: button, fields, shift-drag, checked and removed', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  const cuts = () => editor(page, () => window.__editor.cuts);
  // Navigation and cutting are separate groups; cutting needs the sermon first.
  await expect(page.locator('.group', { hasText: 'Navigate' }).getByRole('button', { name: 'silence ▶' })).toBeVisible();
  await expect(page.locator('.group', { hasText: 'Sections' }).getByRole('button', { name: 'Set start' })).toBeVisible();
  const cutOut = page.locator('.group', { hasText: 'Cut out' });
  await expect(cutOut.getByRole('button', { name: 'Cut out here' })).toBeDisabled();

  await editor(page, () => window.__editor.addSection(10, 90));
  await expect(cutOut.getByRole('button', { name: 'Cut out here' })).toBeEnabled();
  await expect(page.getByText('Length 1:20.0', { exact: true })).toBeVisible();

  // The button starts a cut at the playhead, which follows the playhead until the button ends it there.
  await editor(page, () => window.__editor.ws.setTime(30));
  await cutOut.getByRole('button', { name: 'Cut out here' }).click();
  await expect(cutOut.getByRole('button', { name: 'End the cut here' })).toBeVisible();
  await expect(cutOut).toContainText('Play or move the playhead to where the cut ends');
  expect(await cuts()).toEqual([]); // not a cut until it is ended
  await editor(page, () => window.__editor.ws.setTime(40));
  await page.locator('section.step').nth(1).screenshot({ path: path.join(shots, 'cut-open.png') });
  await cutOut.getByRole('button', { name: 'End the cut here' }).click();
  expect((await cuts())[0].start).toBeCloseTo(30, 1);
  expect((await cuts())[0].end).toBeCloseTo(40, 1);
  await expect(cutOut.getByRole('button', { name: 'Cut out here' })).toBeVisible();
  await expect(page.getByText('Length 1:10.0 (1 cut)')).toBeVisible();
  await page.getByLabel('Cut 1 to').fill('0:45');
  await page.getByLabel('Cut 1 to').press('Enter');
  expect((await cuts())[0].end).toBeCloseTo(45, 2);

  // c does the same; Escape lets an open cut go.
  await editor(page, () => window.__editor.ws.setTime(80));
  await page.locator('body').press('c');
  await editor(page, () => window.__editor.ws.setTime(84));
  await page.locator('body').press('Escape');
  await expect(cutOut.getByRole('button', { name: 'Cut out here' })).toBeVisible();
  expect(await cuts()).toHaveLength(1);

  // Shift-drag on the waveform draws another one; the list stays in time order.
  const box = await page.locator('#waveform').boundingBox();
  const x = (t) => box.x + (t / 100) * box.width;
  await page.keyboard.down('Shift');
  await page.mouse.move(x(60), box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x(65), box.y + box.height / 2, { steps: 6 });
  await page.mouse.move(x(70), box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.getByLabel('Cut 2 from')).toBeVisible();
  const both = await cuts();
  expect(both).toHaveLength(2);
  expect(both[1].start).toBeGreaterThan(57);
  expect(both[1].end).toBeLessThan(73);
  // The section is untouched.
  expect(await selection(page)).toEqual({ start: 10, end: 90 });

  // Playback jumps over a cut.
  await editor(page, () => window.__editor.ws.setTime(28));
  await page.locator('h1').click();
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__editor.ws.getCurrentTime() > 45.2, null, { timeout: 15_000 });
  await page.keyboard.press(' ');

  // A cut outside the sermon is allowed, with a warning by it that it does nothing; Save is not blocked.
  await editor(page, () => window.__editor.addCut(92, 95));
  await expect(page.locator('.cut.outside')).toHaveCount(1);
  await expect(page.locator('.cut.outside .cut-warn')).toContainText('does not have any effect as it is not in an included section');
  await expect(page.locator('.error')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  // One that sticks out of the sermon is partly in it.
  await editor(page, () => window.__editor.addCut(85, 93));
  await expect(page.locator('.cut.partly .cut-warn')).toContainText('is only partially part of a section');
  await page.locator('.cut.partly').getByRole('button', { name: 'Remove' }).click();
  // A label on a section and on a cut: kept with the edit.
  await page.getByLabel('Section label').fill('Main part');
  await page.getByLabel('Cut 1 label').fill('Song');
  await expect.poll(() => {
    const st = sermonOf('2026/2026-10-04');
    const set = st.adjusted || st.saved;
    return [set.sections[0].label, set.cuts[0].label];
  }, { timeout: 10_000 }).toEqual(['Main part', 'Song']);
  await page.screenshot({ path: path.join(shots, 'cuts-warnings.png'), fullPage: true });
  await page.locator('.cut.outside').getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.cut')).toHaveCount(2);
  await page.screenshot({ path: path.join(shots, 'cuts.png'), fullPage: true });

  await page.locator('.cut').first().getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.cut')).toHaveCount(1);
  expect(await cuts()).toHaveLength(1);
});

test('several sections: drag to add, gaps left out, overlaps merge, keys, removed', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  const box = await page.locator('#waveform').boundingBox();
  const x = (t) => box.x + (t / 100) * box.width;
  const drag = async (from, to) => {
    await page.mouse.move(x(from), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x((from + to) / 2), box.y + box.height / 2, { steps: 6 });
    await page.mouse.move(x(to), box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
  };

  // Each drag on an empty part adds a section; the list is in time order.
  await drag(50, 70);
  await drag(10, 30);
  await expect(page.getByLabel('Section 2 from')).toBeVisible();
  let list = await sections(page);
  expect(list).toHaveLength(2);
  expect(list[0].start).toBeCloseTo(10, 0);
  expect(list[1].start).toBeCloseTo(50, 0);
  await page.getByLabel('Section 1 from').fill('10');
  await page.getByLabel('Section 1 from').press('Enter');
  await page.getByLabel('Section 1 to').fill('30');
  await page.getByLabel('Section 1 to').press('Enter');
  await page.getByLabel('Section 2 from').fill('50');
  await page.getByLabel('Section 2 from').press('Enter');
  await page.getByLabel('Section 2 to').fill('70');
  await page.getByLabel('Section 2 to').press('Enter');
  await expect(page.getByText('Length 0:40.0 (2 sections)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();

  // A cut in a section counts; the run check sees the gap as left out.
  await editor(page, () => window.__editor.addCut(60, 65));
  await expect(page.getByText('Length 0:35.0 (2 sections and 1 cut)')).toBeVisible();

  // Playing the sermon jumps over the gap between the sections.
  await editor(page, () => window.__editor.ws.setTime(29));
  await page.locator('h1').click();
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__editor.ws.getCurrentTime() > 50.2, null, { timeout: 15_000 });
  await page.keyboard.press(' ');

  // Between sections, s starts the next one at the playhead and e ends the one before.
  await editor(page, () => window.__editor.ws.setTime(40));
  await page.keyboard.press('s');
  await editor(page, () => window.__editor.ws.setTime(35));
  await page.keyboard.press('e');
  expect(await sections(page)).toEqual([{ start: 10, end: 35 }, { start: 40, end: 70 }]);

  // Sections that come to overlap become one.
  await page.getByLabel('Section 1 to').fill('45');
  await page.getByLabel('Section 1 to').press('Enter');
  expect(await sections(page)).toEqual([{ start: 10, end: 70 }]);
  await expect(page.getByLabel('Section from')).toHaveValue('0:10.00');

  // Removing the last section leaves nothing selected, and nothing to run.
  await page.locator('.section').getByRole('button', { name: 'Remove' }).click();
  expect(await sections(page)).toEqual([]);
  await expect(page.getByText('Drag on the waveform to select the sermon, or')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
});

test('the adjustments are kept as you go (draft.json); Save makes them the saved version, Revert goes back', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  const read = () => sermonOf('2026/2026-10-04');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(page.getByText('Nothing is saved yet.')).toBeVisible();

  // Adjusting is kept as you go, but nothing is saved yet.
  await editor(page, () => { window.__editor.addSection(12, 88); window.__editor.addCut(30, 40); window.__editor.addCut(60, 66); });
  await setFade(page, 'fadeIn', 2);
  await expect(page.getByText('Changes kept.')).toBeVisible();
  await expect.poll(() => read().adjusted?.fadeIn).toBe(2);
  expect(read()).toMatchObject({
    saved: null,
    adjusted: { sections: [{ start: 12, end: 88 }], cuts: [{ start: 30, end: 40 }, { start: 60, end: 66 }], fadeIn: 2, fadeOut: 0 },
  });

  // Another visit brings the adjustments back: the section, both cuts and the fade.
  await openEditor(page, '2026/2026-10-04', { keep: true });
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.cuts.length === 2, null, { timeout: 30_000 });
  expect(await selection(page)).toEqual({ start: 12, end: 88 });
  await expect(page.getByLabel('Cut 2 to')).toHaveValue('1:06.00');
  await expect(fadeKnob(page, 'fadeIn')).toHaveAttribute('aria-valuenow', '2');
  await expect(page.getByText('Length 1:00.0 (2 cuts)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Revert…' })).toBeDisabled(); // nothing to go back to yet

  // Save makes it the saved version (with no format chosen, it makes no files).
  for (const label of ['FLAC', 'MP3', 'Opus']) await pick(page, label).click();
  await expect(page.getByText('Save keeps the edit.')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  expect(read()).toMatchObject({ adjusted: null, saved: { sections: [{ start: 12, end: 88 }], fadeIn: 2 } });
  expect(read().savedAt).toBeTruthy();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(page.getByText('Saved, and everything chosen is up to date.')).toBeVisible();

  // Adjust again: the saved version stays as it was, next to the adjustments.
  await page.locator('.cut').first().getByRole('button', { name: 'Remove' }).click();
  await setFade(page, 'fadeIn', 0);
  await expect.poll(() => read().adjusted?.cuts.length).toBe(1);
  expect(read().saved.cuts).toHaveLength(2);
  await expect(page.locator('.save-bar')).toContainText('Adjusted, not saved');
  await page.screenshot({ path: path.join(shots, 'version.png'), fullPage: true });

  // Revert asks first, then everything is back as it was saved.
  await page.getByRole('button', { name: 'Revert…' }).click();
  await expect(page.getByRole('dialog')).toContainText('Your adjustments are discarded');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  expect(await editor(page, () => window.__editor.cuts.length)).toBe(1);
  await page.getByRole('button', { name: 'Revert…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Revert' }).click();
  await expect(page.getByLabel('Cut 2 to')).toHaveValue('1:06.00');
  expect(await editor(page, () => window.__editor.cuts.length)).toBe(2);
  await expect(fadeKnob(page, 'fadeIn')).toHaveAttribute('aria-valuenow', '2');
  expect(read().adjusted).toBeNull();
  await expect(page.getByRole('button', { name: 'Revert…' })).toBeDisabled();
});

test('opening a sermon saved before its sound was kept is not an adjustment', async ({ page }) => {
  const folder = '2026/2026-10-04';
  forget(folder);
  const file = path.join(DATA, 'root', folder, 'recording.json');
  const st = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  fs.writeFileSync(file, JSON.stringify({ ...st, saved: { sections: [{ start: 12, end: 88 }], cuts: [], fadeIn: 0, fadeOut: 0 }, savedAt: '2026-10-01T10:00:00Z' }));
  await openEditor(page, folder, { keep: true });
  await expect(page.locator('.save-bar')).toContainText('Saved');
  await page.waitForTimeout(1500); // longer than the page waits before it keeps a change
  await expect(page.locator('.save-bar')).not.toContainText('Adjusted, not saved');
  await expect(page.getByRole('button', { name: 'Revert…' })).toBeDisabled();
  expect(sermonOf(folder).adjusted).toBeNull();

  // Saved, nothing adjusted and no file out of date: Edit is folded and says what the edit is; its heading opens it.
  await page.route('**/api/folder?*', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    await route.fulfill({ response: res, json: { ...json, outputs: (json.outputs || []).map((o) => ({ ...o, stale: false })) } });
  });
  await page.evaluate(() => localStorage.setItem('editorOpen', '[]')); // as a browser, not as the tests
  await page.reload();
  const edit = page.locator('section[aria-labelledby=step-edit]');
  await expect(edit.locator('.fold-summary')).toContainText('0:12 to 1:28', { timeout: 60_000 });
  await expect(page.locator('#waveform')).toBeHidden();
  await page.screenshot({ path: path.join(shots, 'editor-edit-folded.png'), fullPage: true });
  await edit.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('#waveform')).toBeVisible();
  await expect(edit.locator('.fold-summary')).toBeHidden();
});

test('a recording not cut yet starts with the sermon set to all of it but the silence at the ends', async ({ page }) => {
  const folder = '2026/2026-06-14'; // a minute: silence, speech from 3 to 56 s, silence
  const read = () => sermonOf(folder);
  forget(folder);
  await page.goto(editPage(folder));
  await expect(page.locator('#waveform')).toBeVisible({ timeout: 60_000 });
  await expect(sectionHint(page)).toContainText('The sermon is set to the recording without the silence at its start and end.', { timeout: 60_000 });
  const start = await selection(page);
  expect(start.start).toBeGreaterThan(2.5);
  expect(start.start).toBeLessThan(3.6);
  expect(start.end).toBeGreaterThan(55.4);
  expect(start.end).toBeLessThan(56.5);
  await expect(page.getByText('Nothing is saved yet.')).toBeVisible();
  await expect(page.getByText('Save keeps the edit, makes: FLAC, MP3, Opus.')).toBeVisible();

  // It is only a start: nothing is kept until something is changed.
  await page.waitForTimeout(1500);
  expect(read().adjusted ?? null).toBeNull();
  await page.getByLabel('Section from').fill('5');
  await page.getByLabel('Section from').press('Enter');
  await expect(page.getByText('Changes kept.')).toBeVisible();
  await expect(sectionHint(page)).toContainText('Drag on an empty part of the waveform');
  expect(read().adjusted.sections[0].start).toBe(5);

  // Opened again, uncut: Save right away saves the start the page made.
  forget(folder);
  await page.reload();
  await expect(sectionHint(page)).toContainText('The sermon is set to', { timeout: 60_000 });
  for (const label of ['FLAC', 'MP3', 'Opus']) await pick(page, label).click();
  await expect(page.getByText('Save keeps the edit.')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
  expect(read().saved.sections[0].start).toBe(start.start);
  await expect(sectionHint(page)).toContainText('Drag on an empty part of the waveform');

  // With a saved version there is no start to make: it is what was saved.
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.sections.length === 1, null, { timeout: 60_000 });
  expect(await selection(page)).toEqual(start);
  await expect(sectionHint(page)).toContainText('Drag on an empty part of the waveform');
});

// pill is a format's pill on the Output; pick is its button.
const pill = (page, label) => page.locator(`.pill[data-format=${label.toLowerCase()}]`);
const pick = (page, label) => pill(page, label).locator('button.pick');

test('the steps seldom changed are folded: the heading opens one, a line says what is set', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await page.evaluate(() => localStorage.removeItem('editorOpen')); // as a browser that has not opened any
  await page.reload();
  const step = (id) => page.locator(`section[aria-labelledby=step-${id}]`);
  await expect(step('processing').locator('.fold-summary')).toContainText(/^(Mono|Stereo) · /, { timeout: 60_000 });
  await expect(step('processing').getByRole('button', { name: 'Hear a sample' })).toBeHidden();
  await expect(step('metadata').locator('input[name=title]')).toBeHidden();
  await expect(step('delete').getByRole('button', { name: 'Delete recording…' })).toBeHidden();
  // Edit is open while nothing is saved; its heading folds it, for this visit.
  await expect(page.locator('#waveform')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Output' })).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'editor-folded.png'), fullPage: true });
  // Open one: it stays open after a reload; the summary is gone while it is open.
  await step('metadata').getByRole('button', { name: 'Metadata added to the file' }).click();
  await expect(step('metadata').locator('input[name=title]')).toBeVisible();
  await expect(step('metadata').locator('.fold-summary')).toBeHidden();
  await page.reload();
  await expect(step('metadata').locator('input[name=title]')).toBeVisible({ timeout: 60_000 });
  await expect(step('processing').getByRole('button', { name: 'Hear a sample' })).toBeHidden();
  await step('metadata').getByRole('button', { name: 'Metadata added to the file' }).click();
  await expect(step('metadata').locator('input[name=title]')).toBeHidden();
});

test('the page: Input file, Edit, Metadata, Processing, Intro and outro, Output, Delete', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await expect(page.locator('section.step > h2')).toHaveText(['Input file', 'Edit', 'Metadata added to the file', 'Processing', 'Intro and outro', 'Output', 'Danger zone']);

  // Input file: the recording, where it came from, its channels, a download.
  const input = page.locator('.input-file');
  await expect(input).toContainText('FLAC · 48 kHz · 24-bit · 2 channels');
  await expect(input).toContainText('converted from the original WAV (2026-10-04_raw.wav');
  await expect(input).toContainText('Mono (both channels are the same)', { timeout: 30_000 });
  await expect(input).toContainText('1:40');
  await expect(input.getByRole('link', { name: 'Download original' })).toHaveAttribute('href', /download=1/);

  // Processing has Mono and Stereo to choose between; stereo warns on this mono-in-effect recording.
  const mono = page.getByRole('button', { name: 'Mono', exact: true });
  const stereo = page.getByRole('button', { name: 'Stereo', exact: true });
  await expect(mono).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/stereo gives the same sound in bigger files/)).toBeHidden();
  await stereo.click();
  await expect(stereo).toHaveAttribute('aria-pressed', 'true');
  await expect(mono).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('⚠ The recording is mono (both channels are the same): stereo gives the same sound in bigger files. Choose mono.')).toBeVisible();
  await expect(page.getByLabel('Target loudness (LUFS)')).toHaveValue('-16'); // the stereo default
  await page.locator('section.step').nth(2).screenshot({ path: path.join(shots, 'edit-metadata.png') });
  await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-processing.png') });
  // Use mono in the warning goes back to mono, and its loudness.
  await page.getByRole('button', { name: 'Use mono' }).click();
  await expect(mono).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/stereo gives the same sound in bigger files/)).toBeHidden();
  await expect(page.getByLabel('Target loudness (LUFS)')).toHaveValue('-19');

  // Output: a pill per format, all chosen, none made yet.
  await editor(page, () => window.__editor.addSection(21, 79));
  for (const label of ['FLAC', 'MP3', 'Opus']) {
    await expect(pick(page, label)).toHaveAttribute('aria-pressed', 'true');
    await expect(pill(page, label)).toContainText('will be made');
  }
  await pick(page, 'FLAC').click();
  await expect(pick(page, 'FLAC')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Save keeps the edit, makes: MP3, Opus.')).toBeVisible();
  await page.locator('section.step').first().screenshot({ path: path.join(shots, 'edit-input.png') });
  await page.locator('section.step').last().screenshot({ path: path.join(shots, 'edit-output-new.png') });
  // The choice is this recording's own: not remembered, here or for other folders.
  await page.reload();
  await expect(pick(page, 'FLAC')).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
});

test('Save makes the chosen formats, and only what is missing or out of date', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await page.getByLabel('Section from').fill('0:21');
  await page.getByLabel('Section from').press('Enter');
  await page.getByLabel('Section to').fill('1:19');
  await page.getByLabel('Section to').press('Enter');
  await pick(page, 'FLAC').click();
  await pick(page, 'Opus').click();
  await setFade(page, 'fadeIn', 1);
  // Save keeps the edit, then makes the files; it asks nothing when it deletes nothing.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 60_000 });
  await expect(pill(page, 'MP3')).toHaveClass(/exists/);
  await expect(pill(page, 'MP3')).toContainText('up to date');
  await expect(pill(page, 'FLAC')).toContainText('not made');
  await expect(page.getByText('Saved, and everything chosen is up to date.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  // The files are downloaded from the folder list, not here.
  await expect(page.locator('section.step').last().getByRole('link', { name: 'Download' })).toHaveCount(0);
  await expect(page.locator('.input-file')).toContainText('2026-10-04_raw.flac'); // moved into original/ by the run
  await page.screenshot({ path: path.join(shots, 'done.png'), fullPage: true });

  const files = fs.readdirSync(path.join(DATA, 'root/2026/2026-10-04')).sort();
  expect(files).toEqual(['2026-10-04.mp3', 'original', 'recording.json']); // the state is kept, the recording is in original/
  expect(fs.readdirSync(path.join(DATA, 'root/2026/2026-10-04/original'))).toEqual(['2026-10-04_raw.flac']);
  const state = JSON.parse(fs.readFileSync(path.join(DATA, 'root/2026/2026-10-04/recording.json'), 'utf8'));
  expect(Object.keys(state.outputs)).toEqual(['mp3']);
  expect(state.convertedFrom.name).toBe('2026-10-04_raw.wav');

  // A change to the edit makes the MP3 out of date; choosing Opus adds it.
  await setFade(page, 'fadeIn', 2);
  await expect(pill(page, 'MP3')).toContainText('out of date, will be made again');
  await pick(page, 'Opus').click();
  await expect(page.getByText('Save keeps the edit, makes: MP3, Opus.')).toBeVisible();
  await page.locator('section.step').last().screenshot({ path: path.join(shots, 'edit-output-stale.png') });
  // Back as it was made: up to date again. The formats are part of the edit: Opus too goes back.
  await setFade(page, 'fadeIn', 1);
  await expect(pill(page, 'MP3')).toContainText('up to date');
  await expect.poll(() => sermonOf('2026/2026-10-04').adjusted).not.toBeNull();
  await pick(page, 'Opus').click();
  await expect.poll(() => sermonOf('2026/2026-10-04').adjusted).toBeNull(); // kept: the same as saved, so no draft

  // After a reload the formats kept with it are chosen; the fade and the finished run stay.
  await page.reload();
  await expect(pick(page, 'FLAC')).toHaveAttribute('aria-pressed', 'false');
  await expect(fadeKnob(page, 'fadeIn')).toHaveAttribute('aria-valuenow', '1');
  await expect(pill(page, 'MP3')).toHaveClass(/exists/);
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible();
});

test('a run can be cancelled', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await page.getByLabel('Section from').fill('0:01');
  await page.getByLabel('Section from').press('Enter');
  await expect(pill(page, 'MP3')).toContainText('out of date, will be made again');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  // While it runs it says that it goes on without the page.
  // (Of the section around it: the panel is drawn again on every event from the run.)
  const job = page.locator('section.job');
  await expect(job.locator('.background-note')).toContainText('background job');
  await job.screenshot({ path: path.join(shots, 'run-progress.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cancelled' })).toBeVisible({ timeout: 30_000 });
  const left = fs.readdirSync(path.join(DATA, 'root/2026/2026-10-04')).filter((f) => f.includes('.partial') || f.startsWith('.'));
  expect(left).toEqual([]);
});

test('Save during a run starts it again from the new version, and the page follows the new run', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => window.__editor.addSection(5, 95));
  await setFade(page, 'fadeIn', 3);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('section.job .background-note')).toContainText('background job');
  await setFade(page, 'fadeIn', 4);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 90_000 });
  await expect(pill(page, 'MP3')).toContainText('up to date');
  await expect(page.getByText('Saved, and everything chosen is up to date.')).toBeVisible();
  expect(sermonOf('2026/2026-10-04').saved.fadeIn).toBe(4);
});

test('a format that is not chosen any more is deleted by Save, after asking', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04', { keep: true });
  // The sermon's files decide what is chosen, not the choice in another folder.
  await expect(pick(page, 'MP3')).toHaveAttribute('aria-pressed', 'true');
  await expect(pick(page, 'FLAC')).toHaveAttribute('aria-pressed', 'false');
  await pick(page, 'MP3').click();
  await expect(pill(page, 'MP3')).toContainText('will be deleted');
  await expect(page.getByText('Save deletes: MP3.')).toBeVisible();
  await page.locator('section.step').last().screenshot({ path: path.join(shots, 'edit-output-delete.png') });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('their files are deleted');
  await expect(dialog).toContainText('2026-10-04.mp3');
  await page.screenshot({ path: path.join(shots, 'dialog.png') });
  await dialog.getByRole('button', { name: 'Save and delete' }).click();
  await expect(pill(page, 'MP3')).toContainText('not made');
  const dir = path.join(DATA, 'root/2026/2026-10-04');
  expect(fs.existsSync(path.join(dir, '2026-10-04.mp3'))).toBe(false);
  expect(fs.existsSync(path.join(dir, 'original/2026-10-04_raw.flac'))).toBe(true); // the recording is never touched
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'recording.json'), 'utf8')).outputs).toEqual({});
});

test('upload straight into a new date folder, in chunks', async ({ page }) => {
  await page.goto('c/first-church/');
  await page.evaluate(() => localStorage.setItem('uploadChunk', String(64 * 1024))); // several chunks
  await page.locator('input[type=file]').setInputFiles({
    name: 'Gudstjeneste 2026-09-27.flac',
    mimeType: 'audio/flac',
    buffer: fs.readFileSync(path.join(DATA, 'upload.flac')),
  });
  await expect(page.getByLabel('Date')).toHaveValue('2026-09-27');
  await expect(page.getByText('from the name')).toBeVisible();
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2026-09-27\/edit$/);
  await expect(page.locator('#waveform')).toBeVisible({ timeout: 30_000 });
  const dir = path.join(DATA, 'root/2026/2026-09-27');
  expect(fs.readdirSync(dir).filter((f) => f !== 'recording.json')).toEqual(['original']); // kept there from the start
  expect(fs.readdirSync(path.join(dir, 'original'))).toEqual(['Gudstjeneste 2026-09-27.flac']); // the name it was sent with
  expect(fs.readFileSync(path.join(dir, 'original', 'Gudstjeneste 2026-09-27.flac')).equals(fs.readFileSync(path.join(DATA, 'upload.flac')))).toBe(true);
  // It is on top of the first page, among the new ones, and opens there.
  await page.locator('a.brand').click();
  // Folded at first, like a year that is not the newest; opened, it stays open.
  const recent = page.locator('section.recent');
  const head = recent.getByRole('button', { name: /Newly imported/ });
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(recent.locator('tr')).toHaveCount(0);
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  const row = recent.locator('tr', { hasText: '2026-09-27' });
  await expect(row).toContainText('arrived today');
  await row.getByRole('button', { name: '2026-09-27', exact: true }).click();
  await expect(recent.getByRole('link', { name: 'Open in the editor' })).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'folders-new.png') });
  await page.reload();
  await expect(recent.locator('tr', { hasText: '2026-09-27' })).toBeVisible();
});

test('inbox: a recording lands in its date folder by itself', async ({ page }) => {
  await page.goto('c/first-church/');
  await expect(page.getByRole('link', { name: 'Inbox' })).toHaveCount(0);
  fs.copyFileSync(path.join(DATA, 'upload.flac'), path.join(DATA, 'inbox', 'Gudstjeneste 2026-09-20.flac'));
  // The server takes it once it has been quiet for a while; the list is read on load.
  await expect(async () => {
    await page.reload();
    await expect(page.locator('.year').getByRole('button', { name: '2026-09-20', exact: true })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.locator('.year').getByRole('button', { name: '2026-09-20', exact: true }).click();
  await page.getByRole('link', { name: 'Open in the editor' }).click();
  await expect(page.locator('#waveform')).toBeVisible({ timeout: 30_000 });
  expect(fs.readdirSync(path.join(DATA, 'root/2026/2026-09-20/original'))).toEqual(['Gudstjeneste 2026-09-20.flac']);
  expect(fs.readdirSync(path.join(DATA, 'inbox'))).toEqual([]);
});

test('a 90-minute recording stays responsive', async ({ page }) => {
  test.setTimeout(300_000);
  const started = Date.now();
  await openEditor(page, '2026/2026-08-30', { timeout: 240_000 });
  console.log(`analysis + first render: ${((Date.now() - started) / 1000).toFixed(1)} s`);
  expect(await editor(page, () => window.__editor.ws.getDuration())).toBeCloseTo(5400, 0);

  // Zoom all the way in, seek near the end, select, and play: each step quick.
  const timed = async (label, fn) => {
    const t0 = Date.now();
    await fn();
    const ms = Date.now() - t0;
    console.log(`${label}: ${ms} ms`);
    expect(ms, label).toBeLessThan(3000);
  };
  await page.locator('h1').click();
  await timed('zoom in fully', async () => {
    for (let i = 0; i < 10; i++) await page.keyboard.press('+');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  });
  await timed('seek to 1:20:00', async () => {
    await editor(page, () => window.__editor.ws.setTime(4800));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  });
  await timed('select 1:00:00 to 1:25:00', async () => {
    await page.getByLabel('Section from').fill('1:00:00');
    await page.getByLabel('Section from').press('Enter');
    await page.getByLabel('Section to').fill('1:25:00');
    await page.getByLabel('Section to').press('Enter');
  });
  expect((await selection(page)).start).toBeCloseTo(3600, 1);
  await page.locator('h1').click();
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__editor.ws.getCurrentTime() > 4800.5, null, { timeout: 15_000 });
  await page.keyboard.press(' ');
  await page.screenshot({ path: path.join(shots, 'long.png') });
});

test('churches: add one, folders are separate, the choice is remembered', async ({ page }) => {
  await page.goto('c/first-church/');
  await expect(page.locator('#church')).toHaveValue('first-church');
  await expect(page.locator('button.year-head', { hasText: '2026' })).toBeVisible();
  await page.locator('#church').selectOption('+');
  await page.getByRole('dialog').getByLabel('Name of the new church').fill('Second church');
  await page.getByRole('dialog').getByRole('button', { name: 'Add church' }).click();
  await expect(page.locator('#church')).toHaveValue('second-church');
  await expect(page.getByText('No recordings here yet.')).toBeVisible();
  await page.reload();
  await expect(page.locator('#church')).toHaveValue('second-church');
  await expect(page).toHaveURL(/\/c\/second-church\/$/);
  await page.locator('#church').selectOption('first-church');
  await expect(page).toHaveURL(/\/c\/first-church\/$/);
  await expect(page.locator('button.year-head', { hasText: '2026' })).toBeVisible();
  // A link names its church: it opens that church, whatever this browser used last.
  await page.goto('c/second-church');
  await expect(page.locator('#church')).toHaveValue('second-church');
  await expect(page.getByText('No recordings here yet.')).toBeVisible();
  await page.goto('c/first-church');
  await expect(page.locator('#church')).toHaveValue('first-church');
});

test('settings: default tags are saved and used on the sermon page', async ({ page }) => {
  await page.goto('settings');
  await expect(page.locator('input[name=title]')).toHaveValue('{yyyy}-{mm}-{dd}');
  await page.locator('input[name=title]').fill('{nope}');
  await expect(page.getByText('unknown placeholder {nope}')).toBeVisible();
  await expect(page.locator('button[name=save-tags]')).toBeDisabled();
  await page.locator('input[name=title]').fill('{date} {name}');
  await page.locator('input[name=artist]').fill('Norkirken Melhus');
  const tagsPanel = page.locator('.tags', { has: page.locator('button[name=save-tags]') });
  await expect(tagsPanel).toContainText('→ Norkirken Melhus');
  await page.locator('button[name=save-tags]').click();
  await expect(tagsPanel.getByText('Saved.')).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'settings.png') });

  forget('2026/2026-10-04'); // a recording not saved yet takes the defaults (a saved one keeps its own)
  await page.goto(editPage('2026/2026-10-04'));
  await expect(page.locator('input[name=title]')).toHaveValue('2026-10-04');
  await expect(page.locator('input[name=artist]')).toHaveValue('Norkirken Melhus');
});

test('two sermons the same day: the second gets 2, then a name', async ({ page }) => {
  await page.goto('c/first-church/');
  await page.screenshot({ path: path.join(shots, 'folders-upload.png') });
  await page.locator('input[type=file]').setInputFiles(path.join(DATA, 'upload.flac'));
  await page.locator('input[name=date]').fill('2026-11-01');
  await page.screenshot({ path: path.join(shots, 'folders-upload-chosen.png') });
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2026-11-01\/edit$/);

  await page.goto('c/first-church/');
  await page.locator('input[type=file]').setInputFiles(path.join(DATA, 'upload.flac'));
  await page.locator('input[name=date]').fill('2026-11-01');
  await page.getByRole('button', { name: 'Upload' }).click(); // no name: the date has one, so it is 2026-11-01 2
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2026-11-01-2\/edit$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2026-11-01 2');

  await expect(page.locator('#waveform')).toBeVisible({ timeout: 30_000 }); // prepared: it can be renamed
  await page.getByRole('button', { name: 'Rename…' }).click();
  await page.getByRole('dialog').screenshot({ path: path.join(shots, 'rename-dialog.png') });
  await page.locator('input[aria-label=Name]').fill('Aften');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2026-11-01 Aften', { timeout: 10_000 });
  expect(fs.readdirSync(path.join(DATA, 'root/2026/2026-11-01 Aften/original'))).toContain('upload.flac'); // the recording keeps its name
});

test('a sermon can be given a name on upload', async ({ page }) => {
  await page.goto('c/first-church/');
  await page.locator('input[type=file]').setInputFiles(path.join(DATA, 'upload.flac'));
  await page.locator('input[name=date]').fill('2026-12-06');
  await page.locator('input[aria-label=Name]').fill('Engangs');
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2026-12-06-engangs\/edit$/);
});

test('settings: an overlay over the page, closed by the cross, Esc or a click outside', async ({ page }) => {
  await page.goto('c/first-church');
  await expect(page.locator('.year').getByRole('button', { name: '2026-10-04', exact: true })).toBeVisible();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeVisible();
  await expect(page).toHaveURL(/\/c\/first-church\/$/); // still on the page it was opened over
  await page.screenshot({ path: path.join(shots, 'settings-overlay.png') });
  await dialog.getByRole('button', { name: 'Close settings' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.mouse.click(5, 300); // the backdrop
  await expect(dialog).toBeHidden();
  await expect(page.locator('.year').getByRole('button', { name: '2026-10-04', exact: true })).toBeVisible();

  // The address opens it over the recordings; closing goes back to them.
  await page.goto('c/first-church/settings');
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close settings' }).click();
  await expect(page).toHaveURL(/\/c\/first-church\/$/);
  await expect(dialog).toBeHidden();
});

test('settings: on a wide screen the groups are a list beside the one chosen; on a narrow one they fold, and this browser remembers which', async ({ page }) => {
  await page.goto('settings');
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeVisible(); // Recordings is open at first
  await expect(dialog.getByRole('heading', { name: 'Settings' })).toBeFocused(); // not the close button
  await expect(page.locator('select[name=language]')).toBeHidden();
  await expect(page.locator('details.settings-group > summary')).toHaveText([
    'RecordingsIntro and outro, default tags', 'ProcessingNoise reduction, loudness, formats and transcripts', 'ChurchName, logo and storage',
    /^Trash(Empty|\d+ recordings?)$/, 'This browserLanguage, theme and waveform']);
  // Wide: one group at a time; the name of the open one does not fold it.
  await dialog.screenshot({ path: path.join(shots, 'settings-panes.png') });
  await dialog.getByRole('heading', { name: 'Recordings', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeVisible();
  await dialog.getByRole('heading', { name: 'This browser' }).click();
  await expect(page.locator('select[name=language]')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeHidden();
  await expect(page.locator('details.settings-group[open]')).toHaveCount(1);
  // The list stays where it is while the group scrolls.
  await dialog.getByRole('heading', { name: 'Processing', exact: true }).click();
  const before = await dialog.getByRole('heading', { name: 'Church', exact: true }).boundingBox();
  await page.locator('.settings .panes').evaluate((el) => { el.scrollTop = 400; });
  expect((await dialog.getByRole('heading', { name: 'Church', exact: true }).boundingBox()).y).toBe(before.y);
  // A placeholder's button puts it in the title.
  await dialog.getByRole('heading', { name: 'Recordings', exact: true }).click();
  const title = page.locator('.tags input[name=title]');
  const was = await title.inputValue();
  await title.focus();
  await page.locator('.placeholders button', { hasText: '{weekday}' }).click();
  await expect(title).toHaveValue(/\{weekday\}/);
  await title.fill(was);

  // Narrow: they fold open and shut under each other, and this browser remembers which.
  await page.setViewportSize({ width: 800, height: 900 });
  await dialog.getByRole('heading', { name: 'Recordings', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeHidden();
  await dialog.screenshot({ path: path.join(shots, 'settings-groups.png') });
  await dialog.getByRole('heading', { name: 'Recordings', exact: true }).click();
  await dialog.getByRole('heading', { name: 'This browser' }).click();
  await expect(page.locator('select[name=language]')).toBeVisible();
  // The toggle event that keeps it comes a moment after the group opens.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('settingsOpen'))).toContain('browser');
  await page.reload();
  await expect(page.locator('select[name=language]')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Default tags' })).toBeVisible();
  await dialog.screenshot({ path: path.join(shots, 'settings-groups-open.png') });
  await page.goto('settings/processing');
  await expect(page.locator('select[name=compression]')).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('settingsOpen'));
});

test('shares: their own overlay from the header icon, with the number of uploads and downloads going on', async ({ page }) => {
  await page.goto('c/first-church');
  const icon = page.locator('header [data-nav=shares]');
  await expect(icon).toBeVisible();
  await expect(icon.locator('.count')).toBeHidden(); // nothing going on
  const dialog = page.getByRole('dialog', { name: 'Shares' });
  await icon.click();
  await expect(dialog.getByRole('button', { name: 'New upload share' })).toBeVisible();
  await expect(page).toHaveURL(/\/c\/first-church\/$/); // still on the page it was opened over
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close shares' }).click();
  await expect(dialog).toBeHidden();
  // Its address opens it too; closing goes back to the recordings.
  await page.goto('c/first-church/shares');
  await expect(dialog.getByRole('button', { name: 'New upload share' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/c\/first-church\/$/);

  // An upload going on shows on the icon.
  await page.route('**/api/shares/active*', (route) => route.fulfill({ json: { active: 2 } }));
  await page.reload();
  await expect(icon.locator('.count')).toHaveText('2');
  await expect(icon).toHaveAttribute('title', 'Shares: 2 uploads or downloads going on');
  await page.locator('header').screenshot({ path: path.join(shots, 'header-shares-count.png') });
});

// footerAtBottom checks that the footer sits at the bottom of the window on a page with little on it.
async function footerAtBottom(page) {
  const gap = await page.evaluate(() => innerHeight - document.querySelector('footer').getBoundingClientRect().bottom);
  expect(Math.abs(gap)).toBeLessThan(2);
}

test('about: from the footer, over the page; the footer is at the bottom of a short page', async ({ page }) => {
  await page.goto('c/no-such-church');
  await expect(page.getByText('No such church: no-such-church')).toBeVisible();
  await footerAtBottom(page);
  await page.screenshot({ path: path.join(shots, 'footer-short-page.png') });
  await page.goto('http://localhost:8081/');
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await footerAtBottom(page);
  await expect(page.locator('footer a')).toHaveCount(1); // the share page is for people outside: no about

  await page.goto('c/first-church');
  const dialog = page.getByRole('dialog', { name: 'About Sermon Studio' });
  await page.locator('footer').getByRole('link', { name: 'About' }).click();
  await expect(dialog.getByText('I made Sermon Studio for my own church.')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'contact@sermon-studio.app' })).toHaveAttribute('href', 'mailto:contact@sermon-studio.app');
  const signature = dialog.getByRole('link', { name: 'Gunnar Inge Gjøvik Sortland' });
  await expect(signature).toHaveAttribute('href', 'https://gunnaringe.sort.land');
  await expect(signature).toHaveCSS('text-decoration-line', 'none');
  expect(await page.evaluate(async () => (await document.fonts.load('1rem signature', 'Gunnar')).length)).toBe(1); // the handwriting, loaded
  await expect(dialog.getByRole('link', { name: 'User guide' })).toHaveAttribute('href', /docs\/guide\.md$/);
  await expect(page).toHaveURL(/\/c\/first-church\/$/); // still on the page it was opened over
  await dialog.screenshot({ path: path.join(shots, 'about.png') });
  await signature.hover();
  await dialog.screenshot({ path: path.join(shots, 'about-hover.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await dialog.screenshot({ path: path.join(shots, 'about-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await dialog.getByRole('button', { name: 'Close about' }).click();
  await expect(dialog).toBeHidden();
  // Its address opens it too, and closing goes back to the recordings.
  await page.goto('about');
  await expect(page).toHaveURL(/\/c\/first-church\/about$/);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/c\/first-church\/$/);
});

test('addresses: the church comes first; a recording has its name; old ones go to the recordings', async ({ page }) => {
  await page.goto('');
  await expect(page).toHaveURL(/\/c\/first-church\/$/);
  await page.goto('recordings/2026-10-04/edit');
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2026-10-04\/edit$/);
  await expect(page.getByRole('heading', { name: '2026-10-04' })).toBeVisible();
  await page.goto('shares');
  await expect(page).toHaveURL(/\/c\/first-church\/shares$/);
  await page.goto('#/first-church/folder/2026/2026-10-04'); // from before the paths
  await expect(page).toHaveURL(/\/c\/first-church\/$/);
  await expect(page.locator('button.year-head', { hasText: '2026' })).toBeVisible();
  // Links in the page are followed without loading it again, and Back goes back.
  await page.evaluate(() => { window.__same = true; });
  await page.locator('.year').getByRole('button', { name: '2026-10-04', exact: true }).click();
  await page.getByRole('link', { name: 'Open in the editor' }).click();
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2026-10-04\/edit$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/c\/first-church\/$/);
  await expect(page.locator('button.year-head', { hasText: '2026' })).toBeVisible();
  expect(await page.evaluate(() => window.__same)).toBe(true);
  await page.goto('c/no-such-church/recordings/x/edit');
  await expect(page.getByText('No such church: no-such-church')).toBeVisible();
});

test('header: log out is an icon and asks first', async ({ page }) => {
  // With the login (--oidc-issuer), the session says where to log out.
  await page.route('**/api/session', (r) => r.fulfill({ json: { logoutUrl: 'auth/logout', user: 'Kari Nordmann' } }));
  await page.goto('c/first-church/');
  let posted = false;
  await page.route('**/auth/logout', (r) => { posted = r.request().method() === 'POST'; r.fulfill({ body: 'logged out' }); });
  const out = page.locator('#logout button');
  await out.click();
  await expect(out).toHaveText('Log out?');
  await page.locator('header').screenshot({ path: path.join(shots, 'header-logout.png') });
  await page.locator('main').click(); // elsewhere: closes it
  await expect(page.getByText('Log out?')).toBeHidden();
  expect(posted).toBe(false);
  await out.click();
  await out.click();
  await expect(page.getByText('logged out')).toBeVisible();
  expect(posted).toBe(true);
});

test('settings: rename the church; the dropdown follows', async ({ page }) => {
  await page.goto('settings/church');
  await page.locator('input[name=church]').fill('Norkirken Melhus');
  await page.locator('button[name=save-church]').click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await expect(page.locator('#church option:checked')).toHaveText('Norkirken Melhus');
  await page.reload();
  await expect(page.locator('input[name=church]')).toHaveValue('Norkirken Melhus');
});

test('settings: a church logo replaces the app logo in the header', async ({ page }) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#b00020"/></svg>';
  await page.goto('settings/church');
  const brand = page.locator('header .brand img');
  await expect(brand).toHaveAttribute('src', 'icons/logo.svg');
  await page.locator('input[name=logo]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(brand).toHaveAttribute('src', /api\/logo\?tenant=.*&v=/);
  await expect(page.locator('.logo-row img')).toBeVisible();
  await expect(page.getByText('This logo is wide')).toHaveCount(0); // square: no warning
  const wide = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#b00020"/></svg>';
  await page.locator('input[name=logo]').setInputFiles({ name: 'wide.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(wide) });
  await expect(page.getByText('This logo is wide, so it is small in the header.')).toBeVisible();
  await page.locator('.logo-row').screenshot({ path: path.join(shots, 'settings-logo-wide.png') });
  const box = await brand.boundingBox();
  expect([box.width, box.height]).toEqual([28, 28]); // a square in the header, whatever the shape
  await page.locator('input[name=logo]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.getByText('This logo is wide')).toHaveCount(0);
  await page.locator('input[name=logo]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(page.getByText('must be a PNG, JPEG, WebP or SVG')).toBeVisible();
  await page.locator('header').screenshot({ path: path.join(shots, 'header-logo.png') });
  await page.reload(); // kept
  await expect(brand).toHaveAttribute('src', /api\/logo/);
  await page.getByRole('button', { name: 'Remove' }).first().click();
  await expect(brand).toHaveAttribute('src', 'icons/logo.svg');
});

test('header: with one church there is no dropdown, only its name', async ({ page }) => {
  await page.route('**/api/tenants', (r) => r.fulfill({ json: {
    tenants: [{ id: 'first-church', name: 'Norkirken Melhus' }], default: 'first-church', canAdd: false, shares: false } }));
  await page.goto('c/first-church/');
  await expect(page.locator('#church-name')).toHaveText('Norkirken Melhus');
  await expect(page.locator('#church')).toBeHidden();
  await page.locator('header').screenshot({ path: path.join(shots, 'header-one-church.png') });
});

test('header: several churches: a quiet dropdown', async ({ page }) => {
  await page.goto('c/first-church/');
  await expect(page.locator('#church')).toBeVisible();
  await expect(page.locator('#church-name')).toBeHidden();
  await page.locator('#church').hover();
  await page.locator('header').screenshot({ path: path.join(shots, 'header-dropdown.png') });
});

test('shares: make a code in the studio, send a recording with the link', async ({ page, context }) => {
  await page.goto('shares'); // the old address leads to the shares
  await expect(page).toHaveURL(/\/c\/first-church\/shares$/);
  await expect(page.getByRole('heading', { name: 'Shares' })).toBeInViewport();
  await page.getByRole('button', { name: 'New upload share' }).click(); // the form is a dialog of its own
  await page.getByRole('dialog', { name: 'New upload share' }).screenshot({ path: path.join(shots, 'share-new.png'), animations: 'disabled' });
  await page.locator('input[name=label]').fill('Sound desk');
  await page.locator('input[name=maxUploads]').fill('3');
  await page.locator('input[name=expiresTime]').fill('12:00');
  await page.getByRole('button', { name: 'Make share' }).click();
  await expect(page.getByText('Pick a day for the expiry, or no time.')).toBeVisible();
  await page.getByRole('button', { name: 'In a week' }).click(); // a quick pick: a day, and no time
  const week = new Date();
  week.setDate(week.getDate() + 7);
  await expect(page.locator('input[name=expires]')).toHaveValue(week.toLocaleDateString('sv-SE'));
  await expect(page.locator('input[name=expiresTime]')).toHaveValue('');
  await page.locator('input[name=expires]').fill('2099-12-31');
  // The phone's share menu, which the test browser has not: what it is given is kept.
  await page.evaluate(() => { navigator.share = async (data) => { window.shared = data; }; });
  await page.getByRole('button', { name: 'Make share' }).click();
  const dialog = page.getByRole('dialog');
  const link = await dialog.locator('.share-made').getAttribute('data-link');
  expect(link).toMatch(/^http:\/\/localhost:8081\/#code=[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  await expect(dialog.getByRole('img', { name: 'QR code of the link' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Share made' }).screenshot({ path: path.join(shots, 'share-made.png'), animations: 'disabled' });
  // Share sends the link with a text that has the code.
  await dialog.getByRole('button', { name: 'Share', exact: true }).click();
  expect(await page.evaluate(() => window.shared)).toEqual({ title: 'Send recordings', url: link,
    text: `Use this link to send recordings. It works until 2099-12-31 23:59. Or open localhost:8081 and enter the code ${link.split('=')[1]}.` });
  // Holding the code copies it; Copy link copies the link.
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const code = dialog.locator('.share-code');
  await code.hover();
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(dialog.getByText('Code copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await code.textContent());
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByText('Link copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.share', { hasText: 'Sound desk' })).toContainText('open');
  await page.locator('#shares').screenshot({ path: path.join(shots, 'shares.png') });

  // The church's own logo, if it has one, is shown once the code is in (and not before).
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#b00020"/></svg>';
  expect((await page.request.put('api/logo?tenant=first-church', { data: svg, headers: { 'Content-Type': 'image/svg+xml' } })).ok()).toBe(true);
  const entry = await context.newPage();
  await entry.goto('http://localhost:8081/');
  await expect(entry.locator('header .brand img')).toHaveAttribute('src', 'icons/logo.svg');
  await entry.close();

  // The link fills in the code, which then leaves the address bar.
  const up = await context.newPage();
  await up.goto(link);
  await expect(up.getByRole('heading', { name: 'Sound desk' })).toBeVisible();
  expect(up.url()).not.toContain('code');
  await expect(up.locator('header .brand img')).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => up.locator('header .brand img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await up.screenshot({ path: path.join(shots, 'share-upload-logo.png') });
  // Copy link gives the link with the code back, to save.
  await up.getByRole('button', { name: 'Copy link' }).click();
  await expect(up.getByText('Link copied.')).toBeVisible();
  expect(await up.evaluate(() => navigator.clipboard.readText())).toBe(link);
  expect((await page.request.delete('api/logo?tenant=first-church')).ok()).toBe(true);
  await expect(up.locator('.chip', { hasText: '3 more files' })).toBeVisible();
  await expect(up.locator('.chip', { hasText: 'until 2099-12-31 23:59' })).toBeVisible();
  // The church once, in the header: not again in the card.
  const church = await up.locator('#heading').textContent();
  expect(church).not.toBe('Sermon Studio');
  await expect(up.locator('main')).not.toContainText(church);
  // While a file is sent, the screen is kept on and closing the page asks first; after, neither.
  await up.evaluate(() => {
    const lock = Object.assign(new EventTarget(), { release() { window.locks.released++; this.dispatchEvent(new Event('release')); return Promise.resolve(); } });
    window.locks = { requested: 0, released: 0 };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { window.locks.requested++; return lock; } } });
  });
  const leaving = () => up.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  expect(await leaving()).toBe(false);
  let go;
  const held = new Promise((resolve) => { go = resolve; });
  await up.route('**/api/share/uploads/*?offset=*', async (r) => { await held; await r.continue(); });
  await up.locator('input[type=file]').setInputFiles({
    name: 'Gudstjeneste 2026-09-13.flac', mimeType: 'audio/flac',
    buffer: fs.readFileSync(path.join(DATA, 'upload.flac')),
  });
  await expect(up.getByText('Uploading…')).toBeVisible();
  await expect.poll(() => up.evaluate(() => window.locks)).toEqual({ requested: 1, released: 0 });
  expect(await leaving()).toBe(true);
  go();
  await expect(up.getByText('Received. Thank you!')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => up.evaluate(() => window.locks)).toEqual({ requested: 1, released: 1 });
  expect(await leaving()).toBe(false);
  await up.unroute('**/api/share/uploads/*?offset=*');
  await expect(up.getByText('2 more files')).toBeVisible();
  await up.screenshot({ path: path.join(shots, 'share-upload.png') });
  const raw = path.join(DATA, 'root', '2026', '2026-09-13', 'original', 'Gudstjeneste 2026-09-13.flac');
  await expect.poll(() => fs.existsSync(raw), { timeout: 30_000 }).toBe(true);
  expect(fs.readFileSync(raw).equals(fs.readFileSync(path.join(DATA, 'upload.flac')))).toBe(true);

  // The studio lists the upload.
  await page.reload();
  await expect(page.locator('.share', { hasText: 'Sound desk' })).toContainText('1 file received');

  // A wrong code is refused.
  const other = await context.newPage();
  await other.goto('http://localhost:8081/');
  await other.getByLabel('Code').fill('AAAA-BBBB-CCCC-DDDD');
  await other.getByRole('button', { name: 'Continue' }).click();
  await expect(other.getByRole('alert')).toContainText('unknown code');

  // Paused: the code does not work until the share is resumed.
  const desk = page.locator('.share', { hasText: 'Sound desk' });
  await desk.getByRole('button', { name: 'Pause' }).click();
  await expect(desk).toContainText('paused');
  await page.screenshot({ path: path.join(shots, 'share-paused.png') });
  await up.reload();
  await expect(up.getByRole('alert')).toContainText('paused');
  await desk.getByRole('button', { name: 'Resume' }).click();
  await expect(desk).toContainText('open');
  await up.goto('about:blank'); // the page forgot the refused code; the same one works again
  await up.goto(link);
  await expect(up.getByText('2 more files')).toBeVisible();
  await desk.getByRole('button', { name: 'Pause' }).click();
  await expect(desk).toContainText('paused');

  // Removing the ended ones leaves a paused share; it can be removed alone.
  await expect(page.getByRole('button', { name: /ended/ })).toHaveCount(0);
  await desk.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('dialog', { name: 'Remove share' }).getByRole('button', { name: 'Remove' }).click();
  await expect(desk).toHaveCount(0);
  await up.reload();
  await expect(up.getByRole('alert')).toContainText('unknown code');
});

test('download shares: share a finished sermon from its row, download it on the share page', async ({ page, context }) => {
  // A finished sermon of its own (the files only need to be there), so the other tests' runs do not matter.
  const folder = '2025/2025-12-24 Christmas';
  const dir = path.join(DATA, 'root', folder);
  fs.mkdirSync(dir, { recursive: true });
  const mp3 = Buffer.from('ID3 a stand-in for the MP3 file');
  fs.writeFileSync(path.join(dir, '2025-12-24 Christmas.mp3'), mp3);
  fs.writeFileSync(path.join(dir, '2025-12-24 Christmas.flac'), Buffer.from('fLaC a stand-in for the FLAC file'));
  // Only a saved sermon is shared.
  fs.writeFileSync(path.join(dir, 'recording.json'), JSON.stringify({ saved: { sections: [{ start: 10, end: 90 }], cuts: [], fadeIn: 0, fadeOut: 0 }, savedAt: '2025-12-24T12:00:00Z' }));

  await page.goto(recordingPage(folder, 'first-church'));
  const detail = page.locator('tr.detail-row');
  await expect(detail.locator('.recording-shares')).toBeEmpty(); // none yet
  await detail.getByRole('button', { name: 'Share for download…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share for download' });
  await expect(dialog.locator('input[name=label]')).toHaveValue('2025-12-24 Christmas');
  // All formats by default, also the Opus once it is made. Limited to the MP3 here.
  const what = dialog.locator('.share-what');
  await expect(what).toContainText('Ready: FLAC, MP3');
  await expect(what).toContainText('Not made yet: Opus. Shared once made (from the Download menu).');
  await dialog.locator('summary', { hasText: 'Limit formats' }).click();
  for (const f of ['FLAC', 'Opus']) await dialog.getByLabel(f).uncheck();
  await expect(what).toHaveText('✓ Ready: MP3');
  await dialog.locator('input[name=label]').fill('For Anna');
  // It ends by itself in 30 days unless changed; there is no limit on the number of downloads.
  await expect(dialog.locator('input[name=maxDownloads]')).toHaveCount(0);
  const month = new Date();
  month.setDate(month.getDate() + 30);
  const day = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  await expect(dialog.locator('input[name=expires]')).toHaveValue(day(month));
  await expect(dialog.locator('input[name=expiresTime]')).toHaveValue('');
  await dialog.locator('input[name=expires]').fill('');
  await dialog.locator('input[name=expiresTime]').fill('12:00'); // a time, but no day
  await dialog.getByRole('button', { name: 'Make share' }).click();
  await page.getByRole('dialog', { name: 'Something went wrong' }).getByRole('button', { name: 'OK' }).click();
  await expect(dialog.locator('input[name=label]')).toHaveValue('For Anna'); // the form again, as it was
  await dialog.locator('input[name=expiresTime]').fill('');
  await dialog.locator('input[name=expires]').fill('2099-12-31');
  await page.screenshot({ path: path.join(shots, 'share-download-dialog.png') });
  await dialog.getByRole('button', { name: 'Make share' }).click();
  const made = page.getByRole('dialog', { name: 'Share made' });
  const link = await made.locator('.share-made').getAttribute('data-link');
  expect(link).toMatch(/^http:\/\/localhost:8081\/#code=[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  await made.getByRole('button', { name: 'OK' }).click();
  // The sermon's row lists its own shares.
  const own = detail.locator('.recording-shares');
  await expect(own).toContainText('Shared for download');
  await expect(own.locator('.share', { hasText: 'For Anna' })).toContainText('open');
  await detail.screenshot({ path: path.join(shots, 'recording-shares.png') });

  // The link opens the sermon; a press downloads the file, and counts one.
  const down = await context.newPage();
  await down.goto(link);
  await expect(down.locator('.card-kicker')).toHaveText('Download a sermon');
  await expect(down.locator('.chip')).toHaveText(['until 2099-12-31 23:59']);
  await expect(down.getByRole('link', { name: 'Made with Sermon Studio' })).toHaveAttribute('href', 'https://sermon-studio.app');
  // On a phone, the footer is one line.
  await down.setViewportSize({ width: 360, height: 740 });
  const foot = await down.locator('footer').boundingBox();
  const pill = await down.locator('footer a').first().boundingBox();
  expect(foot.height - pill.height).toBeLessThan(30);
  await down.screenshot({ path: path.join(shots, 'phone-share-download.png') });
  await down.setViewportSize({ width: 1280, height: 800 });
  await expect(down.getByRole('button', { name: /^Download FLAC/ })).toHaveCount(0);
  await expect(down.getByRole('button', { name: '▶ Listen' })).toBeVisible(); // every share has the player
  const [file] = await Promise.all([down.waitForEvent('download'), down.getByRole('button', { name: /^Download MP3/ }).click()]);
  expect(file.suggestedFilename()).toBe('2025-12-24 Christmas.mp3');
  expect(fs.readFileSync(await file.path()).equals(mp3)).toBe(true);
  await expect(down.getByText('The download has started.')).toBeVisible();
  await expect(down.locator('.chip')).toHaveText(['until 2099-12-31 23:59']);
  await down.screenshot({ path: path.join(shots, 'share-download.png') });

  // Expired: under Ended in the studio, removed automatically after the days the church chose.
  const anna = (await (await page.request.get('api/shares')).json()).shares.find((x) => x.label === 'For Anna');
  const soon = new Date(Date.now() + 4000).toISOString();
  expect((await page.request.put('api/shares/' + anna.id, { data: { label: 'For Anna', formats: ['mp3'], expires: soon } })).status()).toBe(200);
  await page.waitForTimeout(4500);
  await page.goto('c/first-church/shares');
  const endedGroup = page.locator('details.share-group.ended');
  await expect(endedGroup.locator('> summary')).toHaveText(/^Ended \(\d+\)$/);
  await endedGroup.locator('> summary').click();
  const row = endedGroup.locator('.share', { hasText: 'For Anna' });
  await expect(row).toContainText('Download of 2025-12-24 Christmas');
  await expect(row).toContainText('expired');
  await expect(row).toContainText('1 download ·');
  await expect(row).toContainText(/Removed automatically on \d{4}-\d{2}-\d{2}\./);
  await row.locator('summary', { hasText: 'Downloads' }).click();
  await expect(row.locator('table')).toContainText('2025-12-24 Christmas.mp3');
  await page.locator('#shares details.share-group').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: path.join(shots, 'shares-groups.png') });
  await page.locator('select[name=ended-days]').selectOption({ label: 'never' });
  await expect(endedGroup).toContainText('Ended shares are kept until you remove them.');
  await expect(row).not.toContainText('Removed automatically');
  await page.locator('select[name=ended-days]').selectOption({ label: '30 days' });
  await expect(row).toContainText('Removed automatically');

  // The sermon's row: no open ones, the ended one folded.
  await page.goto(recordingPage(folder, 'first-church'));
  await page.reload(); // the row was drawn before the download
  await expect(own.locator('details.share-group.ended > summary')).toHaveText('Ended (1)');
  await expect(own.locator('details.share-group')).toHaveCount(1);

  // Edit…: a later expiry, the FLAC too, and a description only the church sees. The code stays, and works again.
  await page.goto('c/first-church/shares');
  await endedGroup.locator('> summary').click();
  await row.getByRole('button', { name: 'Edit…' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit share' });
  await expect(edit.locator('input[name=label]')).toHaveValue('For Anna');
  await expect(edit.locator('input[name=maxDownloads]')).toHaveCount(0);
  await edit.locator('input[name=expires]').fill('2099-12-31');
  await edit.locator('input[name=expiresTime]').fill('');
  await edit.locator('textarea[name=description]').fill('Anna at the care home.\nAsk her son first.');
  await edit.getByLabel('FLAC').check();
  await page.screenshot({ path: path.join(shots, 'share-edit.png') });
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  const reopened = page.locator('details.share-group:not(.ended) .share', { hasText: 'For Anna' });
  await expect(reopened).toContainText('Anna at the care home.');
  await expect(reopened).toContainText('FLAC MP3 · until 2099-12-31 23:59');
  await down.reload();
  await expect(down.locator('.chip')).toHaveText(['until 2099-12-31 23:59']);
  await expect(down.getByRole('button', { name: /^Download FLAC/ })).toBeVisible();
  await expect(down.locator('main')).not.toContainText('care home');

  // The player plays the sermon on the page, and listening is not counted.
  const free = await (await page.request.post('api/shares', { data: { kind: 'download', recording: folder, formats: ['mp3'], label: 'Lytt' } })).json();
  const listen = await context.newPage();
  await listen.goto('http://localhost:8081/#code=' + free.code);
  await expect(listen.getByRole('button', { name: '▶ Listen' })).toBeVisible();
  await listen.screenshot({ path: path.join(shots, 'share-listen-button.png') });
  await listen.getByRole('button', { name: '▶ Listen' }).click();
  await expect(listen.getByLabel('The sermon')).toHaveAttribute('src', /^api\/share\/downloads\//);
  await listen.screenshot({ path: path.join(shots, 'share-listen.png') });
  const played = await listen.request.get(await listen.getByLabel('The sermon').evaluate((a) => a.src), { headers: { Range: 'bytes=0-' } });
  expect(played.headers()['content-disposition']).toMatch(/^inline/);
  const listed = await (await page.request.get('api/shares')).json();
  expect(listed.shares.find((x) => x.label === 'Lytt').count).toBe(0);
  fs.rmSync(dir, { recursive: true, maxRetries: 10 }); // the studio may still write its files record there
});

test('a recording being imported shows that, not what is left to do', async ({ page }) => {
  // The server's list, with the first recording shown as being converted.
  await page.route('**/api/recordings*', async (route) => {
    const res = await route.fetch();
    const data = await res.json();
    Object.assign(data.recordings[0], { converting: true, saved: false, outputs: [] });
    await route.fulfill({ response: res, json: data });
  });
  await page.goto('c/first-church/');
  const row = page.locator('.year tr.row').first();
  await expect(row).toContainText('converting');
  await expect(row).not.toContainText('to do');
  await expect(row.locator('.badge')).toHaveCount(1);
});

test('the recording keeps the name it arrived with: in the conversion note and in original/', async ({ page }) => {
  // A 3 s WAV, 8 kHz mono: a recorder's file.
  const n = 8000 * 3;
  const wavFile = Buffer.alloc(44 + n * 2);
  wavFile.write('RIFF', 0); wavFile.writeUInt32LE(36 + n * 2, 4); wavFile.write('WAVEfmt ', 8);
  wavFile.writeUInt32LE(16, 16); wavFile.writeUInt16LE(1, 20); wavFile.writeUInt16LE(1, 22);
  wavFile.writeUInt32LE(8000, 24); wavFile.writeUInt32LE(16000, 28); wavFile.writeUInt16LE(2, 32); wavFile.writeUInt16LE(16, 34);
  wavFile.write('data', 36); wavFile.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wavFile.writeInt16LE(Math.round(8000 * Math.sin(i / 8)), 44 + i * 2);

  await page.goto('c/first-church/');
  await page.locator('input[type=file]').setInputFiles({ name: 'R_20270101-101010.wav', mimeType: 'audio/wav', buffer: wavFile });
  await page.locator('input[name=date]').fill('2027-01-01');
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page).toHaveURL(/\/c\/first-church\/recordings\/2027-01-01\/edit$/);
  await expect(page.locator('#waveform')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.input-file')).toContainText('converted from the original WAV (R_20270101-101010.wav', { timeout: 30_000 });

  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout: 30_000 });
  await page.evaluate(() => window.__editor.addSection(0.2, 2.8));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible({ timeout: 60_000 });
  const folder = path.join(DATA, 'root/2027/2027-01-01');
  expect(fs.readdirSync(path.join(folder, 'original'))).toEqual(['R_20270101-101010.flac']);
  await expect(page.locator('.input-file')).toContainText('R_20270101-101010.flac');
  await expect(page.locator('.input-file').getByRole('link', { name: 'Download original' })).toHaveAttribute('href', /R_20270101-101010\.flac/);
  expect(JSON.parse(fs.readFileSync(path.join(folder, 'recording.json'), 'utf8')).sourceName).toBe('R_20270101-101010.wav');
});

test('undo and redo: buttons and keys, back to no section, kept, a field keeps its own undo', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  const read = () => sermonOf('2026/2026-10-04');
  const history = () => editor(page, () => window.__editor.history);
  const undoButton = page.getByRole('button', { name: 'Undo', exact: true });
  const redoButton = page.getByRole('button', { name: 'Redo', exact: true });
  const base = (await history()).undo; // removing the start the editor made is a step already

  await editor(page, () => window.__editor.addSection(10, 90));
  expect(await history()).toEqual({ undo: base + 1, redo: 0 });
  await editor(page, () => { window.__editor.addCut(30, 40); window.__editor.setFade('fadeIn', 2); });
  expect(await history()).toEqual({ undo: base + 2, redo: 0 }); // changes that come together are one step
  await expect(redoButton).toBeDisabled();

  // ctrl+z takes the cut and the fade away, ctrl+shift+z brings them back.
  await page.locator('body').press('Control+z');
  expect(await editor(page, () => window.__editor.cuts)).toEqual([]);
  expect(await editor(page, () => window.__editor.fades)).toEqual({ fadeIn: 0, fadeOut: 0 });
  await expect(redoButton).toBeEnabled();
  await page.locator('body').press('Control+Shift+z');
  expect(await editor(page, () => window.__editor.cuts)).toEqual([{ start: 30, end: 40 }]);
  await expect(fadeKnob(page, 'fadeIn')).toHaveAttribute('aria-valuenow', '2');

  // The buttons do the same, back to no section at all, and forward again.
  await undoButton.click();
  await undoButton.click();
  expect(await sections(page)).toEqual([]);
  await redoButton.click();
  expect(await sections(page)).toEqual([{ start: 10, end: 90 }]);
  expect(await editor(page, () => window.__editor.cuts)).toEqual([]);
  await expect.poll(() => read().adjusted?.cuts.length, { timeout: 5000 }).toBe(0); // what undo and redo put back is kept

  // A new change after an undo drops what could be redone.
  await editor(page, () => window.__editor.addCut(50, 55));
  expect((await history()).redo).toBe(0);
  await expect(redoButton).toBeDisabled();

  // In a field, ctrl+z is the field's own undo, not the edit's.
  const label = page.getByLabel('Section label');
  await label.fill('Preken');
  await label.press('Control+z');
  expect(await editor(page, () => window.__editor.cuts)).toEqual([{ start: 50, end: 55 }]);

  // The steps outlive a reload (kept in this browser), as long as they lead to the edit that is kept.
  await expect.poll(() => read().adjusted?.cuts.length, { timeout: 5000 }).toBe(1);
  const steps = (await history()).undo;
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.cuts.length === 1, null, { timeout: 30_000 });
  await expect.poll(() => history()).toEqual({ undo: steps, redo: 0 });
  await expect(undoButton).toBeEnabled();
  await page.locator('.save-bar').screenshot({ path: path.join(shots, 'undo-after-reload.png') });
  await undoButton.click();
  expect(await editor(page, () => window.__editor.cuts)).toEqual([]);

  // Changed elsewhere (another browser, another computer), the steps no longer lead to it: they are dropped.
  await expect.poll(() => read().adjusted?.cuts.length, { timeout: 5000 }).toBe(0);
  const draft = path.join(DATA, 'root/2026/2026-10-04/draft.json');
  const d = JSON.parse(fs.readFileSync(draft, 'utf8'));
  fs.writeFileSync(draft, JSON.stringify({ ...d, sermon: { ...d.sermon, cuts: [{ start: 70, end: 75 }] } }));
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.cuts.length === 1, null, { timeout: 30_000 });
  expect(await history()).toEqual({ undo: 0, redo: 0 });
  await expect(undoButton).toBeDisabled();
});

test('a section or cut is selected by a click or its row; double-click zooms; Delete, comma and period; Hear join between sections', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => { window.__editor.addSection(10, 30); window.__editor.addSection(50, 70); window.__editor.addCut(55, 60); });
  // at is the point on the waveform at t seconds, where it is now: focusing a field scrolls the page.
  const at = async (t) => {
    await page.locator('#waveform').scrollIntoViewIfNeeded();
    const box = await page.locator('#waveform').boundingBox();
    return [box.x + (t / 100) * box.width, box.y + box.height / 2];
  };
  const click = async (t) => page.mouse.click(...(await at(t)));
  const selected = () => editor(page, () => window.__editor.selected);

  // A click on a section selects it, and marks its row.
  await click(20);
  expect(await selected()).toEqual({ kind: 'section', start: 10, end: 30 });
  await expect(page.locator('.section.selected')).toHaveCount(1);
  await expect(page.locator('.section').first()).toHaveClass(/selected/);
  await click(57.5);
  expect(await selected()).toMatchObject({ kind: 'cut' });
  await expect(page.locator('.cut.selected')).toHaveCount(1);
  await expect(page.locator('.section.selected')).toHaveCount(0);

  // Using a row selects its section.
  await page.getByLabel('Section 2 from').focus();
  expect(await selected()).toEqual({ kind: 'section', start: 50, end: 70 });
  await page.getByLabel('Section 2 from').blur();

  // Comma and period move the edge nearest the playhead by 0.1 s.
  await editor(page, () => window.__editor.ws.setTime(69));
  await page.locator('body').press('.');
  await page.locator('body').press('.');
  expect((await selected()).end).toBeCloseTo(70.2, 5);
  await page.locator('body').press(',');
  expect((await selected()).end).toBeCloseTo(70.1, 5);

  // Escape lets go; Delete then does nothing. Selected again, Delete removes it.
  await page.locator('body').press('Escape');
  await expect(page.locator('.section.selected')).toHaveCount(0);
  await page.locator('body').press('Delete');
  expect((await sections(page)).length).toBe(2);
  await click(57.5);
  await page.locator('body').press('Delete');
  expect(await editor(page, () => window.__editor.cuts)).toEqual([]);
  expect(await selected()).toBeNull();

  // Hear join plays over the gap between the two sections.
  await page.locator('.section').first().getByRole('button', { name: 'Hear join' }).click();
  await page.waitForFunction(() => window.__editor.ws.getCurrentTime() > 50.2, null, { timeout: 15_000 });
  expect(await page.locator('.section').last().getByRole('button', { name: 'Hear join' }).count()).toBe(0); // the last has no next
  await editor(page, () => window.__editor.ws.pause());

  // A double-click zooms to a section.
  await page.mouse.dblclick(...(await at(20)));
  await expect.poll(() => page.getByRole('slider', { name: 'Zoom' }).inputValue().then(Number)).toBeGreaterThan(20);
  const view = await editor(page, () => { const ws = window.__editor.ws, w = ws.getWrapper(); return { left: ws.getScroll() / (w.scrollWidth / ws.getDuration()) }; });
  expect(view.left).toBeGreaterThan(8);
  expect(view.left).toBeLessThan(10.5);
  expect(await selected()).toEqual({ kind: 'section', start: 10, end: 30 });
});

test('the keys are listed in a dialog: Keys… or ?', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await page.getByRole('button', { name: 'Keys…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Keys' });
  await expect(dialog).toContainText('Undo or redo');
  await expect(dialog).toContainText('Start a cut at the playhead; again: end it there');
  await dialog.screenshot({ path: path.join(shots, 'keys.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.locator('body').press('?');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(dialog).toBeHidden();
});

test('split a section, put in a pause, and choose what Play plays', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => window.__editor.addSection(10, 90));
  await editor(page, () => window.__editor.ws.setTime(50));
  await page.getByRole('button', { name: 'Split here' }).click();
  expect(await sections(page)).toEqual([{ start: 10, end: 50 }, { start: 50, end: 90 }]); // two that touch stay two
  await expect(page.getByLabel('Section 1 to')).toHaveValue('0:50.00');
  await expect(page.getByLabel('Section 2 from')).toHaveValue('0:50.00');
  // Splitting where there is no section (or at its edge) does nothing.
  await editor(page, () => window.__editor.ws.setTime(95));
  await page.getByRole('button', { name: 'Split here' }).click();
  expect((await sections(page)).length).toBe(2);

  // A pause after the first section: in the length, on the waveform, and kept. The last section has none.
  await expect(page.getByLabel('Section 2 pause')).toHaveCount(0);
  await page.getByLabel('Section 1 pause').fill('2');
  await expect(page.getByText('Length 1:22.0 (2 sections and 1 pause)')).toBeVisible();
  await page.addStyleTag({ content: 'header { position: static !important; }' });
  await page.locator('section.step').nth(1).screenshot({ path: path.join(shots, 'edit-split-pause.png') });
  await expect.poll(() => editor(page, () => window.__editor.regions.getRegions().filter((r) => r.id.startsWith('pause-')).map((r) => r.start))).toEqual([50]);
  await expect.poll(() => {
    const st = sermonOf('2026/2026-10-04');
    const set = st.adjusted || st.saved;
    return set && JSON.stringify(set.sections.map((x) => [x.start, x.end, x.pause || 0]));
  }, { timeout: 15_000 }).toBe(JSON.stringify([[10, 50, 2], [50, 90, 0]]));
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout: 60_000 });
  await expect(page.getByLabel('Section 1 pause')).toHaveValue('2');
  expect((await sections(page)).length).toBe(2);

  // What will be published is the default: playback waits out the pause. The recording plays on.
  const playing = () => editor(page, () => window.__editor.ws.isPlaying());
  const skip = page.getByRole('checkbox', { name: 'Skip what is left out' });
  await expect(skip).toBeChecked();
  await editor(page, () => window.__editor.ws.setTime(49.4));
  await page.locator('h1').click();
  await page.keyboard.press(' ');
  await expect.poll(playing, { timeout: 5000 }).toBe(true);
  await expect.poll(playing, { timeout: 5000 }).toBe(false); // the pause
  await expect.poll(playing, { timeout: 5000 }).toBe(true); // and on
  await page.keyboard.press(' ');

  await skip.uncheck();
  await page.locator('h1').click(); // space on the box would tick it again
  expect(await page.evaluate(() => localStorage.getItem('playMode'))).toBe('recording');
  await editor(page, () => window.__editor.ws.setTime(49.4));
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__editor.ws.getCurrentTime() > 51, null, { timeout: 8000 });
  expect(await playing()).toBe(true); // no pause
  await page.keyboard.press(' ');
  await page.evaluate(() => localStorage.removeItem('playMode'));
});

test('fades are set with the knobs on the waveform: drag, keys, kept', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await expect(fadeKnob(page, 'fadeIn')).toBeHidden(); // nothing to fade before there is a sermon
  await editor(page, () => window.__editor.addSection(10, 90));
  const inKnob = fadeKnob(page, 'fadeIn'), outKnob = fadeKnob(page, 'fadeOut');
  await expect(inKnob).toBeVisible();
  await expect(inKnob).toHaveAttribute('aria-valuenow', '0');

  // Drag the fade-in knob to the right: the fade follows (a tenth of a second at a time), the sections stay.
  const box = await inKnob.boundingBox();
  const wave = await page.locator('#waveform').boundingBox();
  const perSecond = wave.width / 100; // the recording is 100 s
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 3 * perSecond, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const fadeIn = Number(await inKnob.getAttribute('aria-valuenow'));
  expect(fadeIn).toBeGreaterThan(2.5);
  expect(fadeIn).toBeLessThan(3.5);
  expect(await sections(page)).toEqual([{ start: 10, end: 90 }]);

  // The keys move a knob by half a second (a tenth with shift); the fade out is dragged from the right.
  await inKnob.focus();
  await page.keyboard.press('ArrowRight');
  await expect(inKnob).toHaveAttribute('aria-valuenow', String(Math.round((fadeIn + 0.5) * 10) / 10));
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(inKnob).toHaveAttribute('aria-valuenow', String(Math.round((fadeIn + 0.4) * 10) / 10));
  const outBox = await outKnob.boundingBox();
  await page.mouse.move(outBox.x + outBox.width / 2, outBox.y + outBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(outBox.x + outBox.width / 2 - 5 * perSecond, outBox.y + outBox.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(Number(await outKnob.getAttribute('aria-valuenow'))).toBeGreaterThan(4.5);
  await page.screenshot({ path: path.join(shots, 'edit-fades.png') });

  // Kept as you go, and back after a reload. A fade cannot be longer than half the sermon.
  const want = await editor(page, () => window.__editor.fades);
  await expect.poll(() => {
    const st = sermonOf('2026/2026-10-04');
    const set = st.adjusted || st.saved;
    return set && [set.fadeIn, set.fadeOut];
  }, { timeout: 15_000 }).toEqual([want.fadeIn, want.fadeOut]);
  await setFade(page, 'fadeIn', 500);
  expect((await editor(page, () => window.__editor.fades)).fadeIn).toBeLessThanOrEqual(40);
  await setFade(page, 'fadeIn', want.fadeIn);
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout: 60_000 });
  await expect(fadeKnob(page, 'fadeIn')).toHaveAttribute('aria-valuenow', String(want.fadeIn));
  await expect(fadeKnob(page, 'fadeOut')).toHaveAttribute('aria-valuenow', String(want.fadeOut));
});


test('tags: the sermon keeps its own once typed; the church\'s come back with a button', async ({ page }) => {
  const folder = '2026/2026-10-04';
  await openEditor(page, folder);
  await editor(page, () => window.__editor.addSection(21, 79));
  const step = page.locator('section[aria-labelledby=step-metadata]');
  const title = step.locator('input[name=title]');
  if (!(await title.isVisible())) await step.getByRole('button', { name: 'Metadata added to the file' }).click();
  const churchTitle = await title.inputValue();
  const back = step.getByRole('button', { name: "Use the church's tags" });
  await expect(back).toBeDisabled();
  // Not typed: the edit has no tags of its own, so Save takes the church's as they are then.
  await expect.poll(() => sermonOf(folder).adjusted?.sections?.length, { timeout: 15_000 }).toBe(1);
  expect(sermonOf(folder).adjusted.tags).toBeUndefined();
  await title.fill('Påskemorgen');
  await expect(back).toBeEnabled();
  await expect.poll(() => sermonOf(folder).adjusted?.tags?.title, { timeout: 15_000 }).toBe('Påskemorgen');
  await step.evaluate((el) => el.scrollIntoView({ block: 'center' })); // clear of the header and the bar at the bottom
  await step.screenshot({ path: path.join(shots, 'edit-tags.png') });
  await back.click();
  await expect(title).toHaveValue(churchTitle);
  await expect.poll(() => sermonOf(folder).adjusted?.tags, { timeout: 15_000 }).toBeUndefined();
});

test('processing: the church\'s defaults in Settings; a recording goes back to them or makes its own the defaults', async ({ page }) => {
  const reset = () => page.request.put('api/processing', { data: { processing: null } });
  try {
    // Settings: the defaults a recording starts with.
    await page.goto('settings/processing');
    const settings = page.locator('#processing');
    await expect(page.getByRole('heading', { name: 'Processing' })).toBeVisible();
    await expect(settings).toBeVisible();
    await settings.locator('select[name=compression]').selectOption('strong');
    await settings.locator('select[name=expander]').selectOption('light');
    await settings.locator('input[name=fadeIn]').fill('2');
    await settings.getByLabel('Opus bitrate Stereo').fill('80k');
    await settings.locator('select[name=lowCutChoice]').selectOption('80');
    // The formats a recording makes: all three until changed, one at least.
    await expect(settings.locator('input[name=format-mp3]')).toBeChecked();
    await settings.locator('input[name=format-flac]').uncheck();
    await settings.locator('input[name=format-opus]').uncheck();
    await settings.locator('input[name=format-mp3]').click(); // the last one stays
    await expect(settings.locator('input[name=format-mp3]')).toBeChecked();
    await settings.getByRole('button', { name: 'Save' }).click();
    await expect(settings.getByText('Saved.')).toBeVisible();
    await page.getByRole('heading', { name: 'Processing' }).scrollIntoViewIfNeeded();
    await settings.screenshot({ path: path.join(shots, 'settings-processing.png') });
    const defaults = async () => (await (await page.request.get('api/config')).json()).defaults;
    expect((await defaults()).processing).toMatchObject({ compression: 'strong', expander: 'light', fadeIn: 2, lowCut: 80, declick: 0, stereoLevels: { opusBitrate: '80k' },
      formats: { flac: false, mp3: true, opus: false } });
    expect((await defaults()).start).toMatchObject({ flac: false, mp3: true, opus: false }); // a new recording starts with them

    // A recording without its own processing starts with them.
    await openEditor(page, '2026/2026-10-04');
    await editor(page, () => window.__editor.addSection(10, 90));
    const proc = page.locator('.panel.processing');
    await expect(page.locator('select[name=compression]')).toHaveValue('strong');
    await expect(page.locator('select[name=lowCutChoice]')).toHaveValue('80');
    expect((await editor(page, () => window.__editor.fades)).fadeIn).toBe(2);
    await expect(proc.getByText("The same as the church's defaults.", { exact: true })).toBeVisible();
    await expect(proc.getByRole('button', { name: 'Use the defaults' })).toBeDisabled();

    // Changed here, it is this recording's own; Use the defaults brings them back, and undo takes that back.
    await page.locator('select[name=leveling]').selectOption('strong');
    await expect(proc.getByText("Not the same as the church's defaults.", { exact: true })).toBeVisible();
    await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-processing-defaults.png') });
    await proc.getByRole('button', { name: 'Use the defaults' }).click();
    await expect(page.locator('select[name=leveling]')).toHaveValue('normal');
    await expect(proc.getByText("The same as the church's defaults.", { exact: true })).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(page.locator('select[name=leveling]')).toHaveValue('strong');

    // Make these the defaults: the next recording starts with them.
    await proc.getByRole('button', { name: 'Make these the defaults' }).click();
    await page.getByRole('dialog', { name: 'Make these the defaults' }).getByRole('button', { name: 'Make them the defaults' }).click();
    await expect(proc.getByText("The same as the church's defaults.", { exact: true })).toBeVisible();
    expect((await defaults()).processing).toMatchObject({ leveling: 'strong', compression: 'strong', stereoLevels: { opusBitrate: '80k' } });
    await openEditor(page, '2026/2026-06-14');
    await expect(page.locator('select[name=leveling]')).toHaveValue('strong');

    // Back to the built-in values in Settings.
    await page.goto('settings/processing');
    await settings.getByRole('button', { name: 'Use the built-in values' }).click();
    await expect(settings.locator('select[name=leveling]')).toHaveValue('normal');
    expect((await defaults()).processing).toEqual((await defaults()).builtin);
  } finally {
    await reset();
  }
});

test('processing: the choices are kept with the sermon, and a sample can be heard', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => window.__editor.addSection(10, 90));
  await page.locator('select[name=leveling]').selectOption('gentle');
  await page.locator('select[name=compression]').selectOption('normal');
  await page.locator('select[name=expander]').selectOption('strong');
  await page.locator('input[name=roomSound]').fill('40');
  await page.locator('input[name=noiseReduction]').fill('8');
  await page.locator('input[name=targetLufs]').fill('-17');
  const sound = () => {
    const st = sermonOf('2026/2026-10-04');
    return (st.adjusted || st.saved)?.sound;
  };
  await expect.poll(sound, { timeout: 15_000 }).toMatchObject({ leveling: 'gentle', compression: 'normal', expander: 'strong', roomSound: 40, noiseReduction: 8, targetLufs: -17, stereo: false });

  // Back after a reload, from the sermon rather than from what was last used.
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout: 60_000 });
  await expect(page.locator('select[name=leveling]')).toHaveValue('gentle');
  await expect(page.locator('select[name=compression]')).toHaveValue('normal');
  await expect(page.locator('select[name=expander]')).toHaveValue('strong');
  await expect(page.locator('input[name=roomSound]')).toHaveValue('40');
  await expect(page.locator('input[name=targetLufs]')).toHaveValue('-17');

  // A sample, with these settings, from the playhead.
  await editor(page, () => window.__editor.ws.setTime(30));
  await page.getByRole('button', { name: 'Hear a sample' }).click();
  const player = page.getByLabel('The sample');
  await expect(player).toBeVisible({ timeout: 60_000 });
  await expect(player).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => player.evaluate((a) => a.duration), { timeout: 15_000 }).toBeGreaterThan(20);
  await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-processing-sample.png') });

  // A setting the server does not take is said so; the numbers must be filled in.
  await page.locator('input[name=targetLufs]').fill('');
  await expect(page.getByText('Fill in all numbers.')).toBeVisible();
  await page.locator('input[name=targetLufs]').fill('-19');
  await page.locator('select[name=leveling]').selectOption('normal');
  await page.locator('select[name=compression]').selectOption('off');
  await page.locator('input[name=roomSound]').fill('0');
  await page.locator('input[name=noiseReduction]').fill('6');
});

test('processing: speech noise reduction hides the dB, is kept with the sermon, and makes a sample; off too', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => window.__editor.addSection(10, 90));
  const sound = () => {
    const st = sermonOf('2026/2026-10-04');
    return (st.adjusted || st.saved)?.sound;
  };
  await expect(page.locator('input[name=noiseReduction]')).toBeVisible();
  await page.locator('select[name=noiseMethod]').selectOption('speech');
  await expect(page.locator('input[name=noiseReduction]')).toBeHidden();
  await page.locator('input[name=roomSound]').fill('20');
  await expect.poll(sound, { timeout: 15_000 }).toMatchObject({ noiseMethod: 'speech', roomSound: 20 });

  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout: 60_000 });
  await expect(page.locator('select[name=noiseMethod]')).toHaveValue('speech');
  await expect(page.locator('input[name=noiseReduction]')).toBeHidden();

  // The sample runs the speech model through ffmpeg.
  await editor(page, () => window.__editor.ws.setTime(30));
  await page.getByRole('button', { name: 'Hear a sample' }).click();
  const player = page.getByLabel('The sample');
  await expect(player).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => player.evaluate((a) => a.duration), { timeout: 15_000 }).toBeGreaterThan(20);
  await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-noise-speech.png') });

  // Off hides the dB and the room sound, and is kept.
  await page.locator('select[name=noiseMethod]').selectOption('off');
  await expect(page.locator('input[name=noiseReduction]')).toBeHidden();
  await expect(page.locator('input[name=roomSound]')).toBeHidden();
  await expect.poll(sound, { timeout: 15_000 }).toMatchObject({ noiseMethod: 'off' });
  await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-noise-off.png') });

  // Back to the standard one: the dB again, and nothing of the method kept.
  await page.locator('select[name=noiseMethod]').selectOption('');
  await expect(page.locator('input[name=noiseReduction]')).toBeVisible();
  await page.locator('input[name=roomSound]').fill('0');
  await expect.poll(() => sound()?.noiseMethod ?? null, { timeout: 15_000 }).toBeNull();
});

test('processing: a sermon recorded very quietly is warned about, and Speech keeping most of the room sound', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => window.__editor.addSection(21, 79));
  const quiet = page.getByText('This sermon was recorded very quietly');
  await expect(quiet).toBeHidden();
  // The same recording, ten times (20 dB) quieter: as one recorded with the mixer turned down.
  await editor(page, () => {
    const ed = window.__editor;
    ed.peaks = { ...ed.peaks, peaks: ed.peaks.peaks.map((x) => x / 10) };
    ed.showQuietWarning();
  });
  await expect(quiet).toBeVisible();
  await expect(quiet).toContainText('about -40 dB');

  const note = page.getByText('of the room sound');
  await page.locator('select[name=noiseMethod]').selectOption('speech');
  await page.locator('input[name=roomSound]').fill('50');
  await expect(note).toBeHidden();
  await page.locator('input[name=roomSound]').fill('90');
  await expect(note).toHaveText('With Speech, keeping 90 % of the room sound leaves most of the noise in.');
  await page.locator('input[name=roomSound]').fill('100');
  await expect(note).toContainText('takes no noise out');
  await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-quiet-warning.png') });
  await page.locator('select[name=noiseMethod]').selectOption('');
  await expect(note).toBeHidden();
  await page.locator('input[name=roomSound]').fill('0');
});

test('processing: clean up with a low cut and click removal, presets or exact values, kept with the sermon', async ({ page }) => {
  await openEditor(page, '2026/2026-10-04');
  await editor(page, () => window.__editor.addSection(10, 90));
  const sound = () => {
    const st = sermonOf('2026/2026-10-04');
    return (st.adjusted || st.saved)?.sound;
  };
  const proc = page.locator('.panel.processing');
  await expect(page.locator('select[name=lowCutChoice]')).toHaveValue('0');
  await expect(page.locator('select[name=declickChoice]')).toHaveValue('0');

  // The simple choices set the exact values under Advanced.
  await page.locator('select[name=lowCutChoice]').selectOption('80');
  await page.locator('select[name=declickChoice]').selectOption('2');
  await proc.getByText('Advanced', { exact: true }).click();
  await expect(page.locator('input[name=lowCut]')).toHaveValue('80');
  await expect(page.locator('input[name=declick]')).toHaveValue('2');
  await expect(page.locator('input[name=declickWindow]')).toBeEnabled();
  await expect.poll(sound, { timeout: 15_000 }).toMatchObject({ lowCut: 80, declick: 2, lowCutSteep: false, declickWindow: 0 });

  // An exact value no choice has is Custom; one that a choice has is that choice again.
  await page.locator('input[name=lowCut]').fill('95');
  await page.locator('input[name=lowCutSteep]').check();
  await page.locator('input[name=declickWindow]').fill('40');
  await expect(page.locator('select[name=lowCutChoice]')).toHaveValue('custom');
  await page.locator('input[name=declick]').fill('1');
  await expect(page.locator('select[name=declickChoice]')).toHaveValue('1');
  await expect.poll(sound, { timeout: 15_000 }).toMatchObject({ lowCut: 95, lowCutSteep: true, declick: 1, declickWindow: 40 });
  await page.locator('section.step').nth(3).screenshot({ path: path.join(shots, 'edit-clean-up.png') });

  // Kept: back after a reload.
  await page.reload();
  await page.waitForFunction(() => window.__editor && window.__editor.ws.getDuration() > 0, null, { timeout: 60_000 });
  await expect(page.locator('select[name=lowCutChoice]')).toHaveValue('custom');
  await expect(page.locator('select[name=declickChoice]')).toHaveValue('1');

  // The sample runs them through ffmpeg.
  await editor(page, () => window.__editor.ws.setTime(30));
  await page.getByRole('button', { name: 'Hear a sample' }).click();
  const player = page.getByLabel('The sample');
  await expect(player).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => player.evaluate((a) => a.duration), { timeout: 15_000 }).toBeGreaterThan(20);

  // Off again: nothing of them does anything, and empty exact values are off.
  await page.locator('select[name=lowCutChoice]').selectOption('0');
  await page.locator('select[name=declickChoice]').selectOption('0');
  await proc.getByText('Advanced', { exact: true }).click();
  await expect(page.locator('input[name=lowCut]')).toHaveValue('');
  await expect(page.locator('input[name=lowCutSteep]')).toBeDisabled();
  await expect(page.locator('input[name=declickWindow]')).toBeDisabled();
  await expect.poll(sound, { timeout: 15_000 }).toMatchObject({ lowCut: 0, declick: 0 });
});

test('one player at a time: one that starts pauses the others, the waveform too', async ({ page }) => {
  await openEditor(page, '2026/2026-06-14');
  // Two more players in the page, with the same sound.
  await page.evaluate(() => {
    const src = window.__editor.ws.getMediaElement().src;
    for (const id of ['p-a', 'p-b']) document.querySelector('main').append(Object.assign(document.createElement('audio'), { id, src, loop: true }));
  });
  const state = () => page.evaluate(() => [window.__editor.ws.isPlaying(), ...['p-a', 'p-b'].map((id) => !document.getElementById(id).paused)]);
  await page.evaluate(() => window.__editor.ws.play());
  await expect.poll(state).toEqual([true, false, false]);
  await page.evaluate(() => document.getElementById('p-a').play());
  await expect.poll(state).toEqual([false, true, false]);
  await page.evaluate(() => document.getElementById('p-b').play());
  await expect.poll(state).toEqual([false, false, true]);
  await page.evaluate(() => window.__editor.ws.play());
  await expect.poll(state).toEqual([true, false, false]);
  await page.evaluate(() => window.__editor.ws.pause());
});
