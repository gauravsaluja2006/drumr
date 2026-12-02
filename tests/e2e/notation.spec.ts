import { expect, test } from '@playwright/test';
import { openApp } from './fixtures/app';

test('notation: N shows the staff, played hits are written out with a legend, N hides it', async ({
  page,
}) => {
  await openApp(page);
  const toggle = page.getByRole('button', { name: /Notation/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('region', { name: 'Notation' })).toHaveCount(0);

  await page.keyboard.press('n');
  const staff = page.getByRole('region', { name: 'Notation' });
  await expect(staff).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(staff.getByTestId('notation-legend')).toContainText('Play to write it out');

  // Kick and hi-hat on 1, hi-hat, snare and hi-hat on 2 (eighths at 120 BPM).
  await page.keyboard.press('z');
  await page.keyboard.press('v');
  await page.waitForTimeout(250);
  await page.keyboard.press('v');
  await page.waitForTimeout(250);
  await page.keyboard.press('x');
  await page.keyboard.press('v');

  await expect(staff.getByTestId('notation-staff')).toHaveAttribute('data-hits', '5');
  const legend = staff.getByTestId('notation-legend');
  await expect(legend).toContainText('Kick');
  await expect(legend).toContainText('Snare');
  await expect(legend).toContainText('HH Closed');
  await expect(staff.getByTestId('notation-mode')).toHaveText('Live · bars 1–2');

  // Stays on across a reload, then N hides it.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Notation' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByRole('region', { name: 'Notation' })).toHaveCount(0);
});

test('notation: a playing loop is written as the loop, not scrolled', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('n');
  await page.keyboard.press('l');
  await page.keyboard.press('z');
  await page.waitForTimeout(500);
  await page.keyboard.press('x');
  await page.waitForTimeout(500);
  await page.keyboard.press('l'); // close: ~1 s, half a bar at 120 BPM → written as 1 bar
  const staff = page.getByRole('region', { name: 'Notation' });
  await expect(staff.getByTestId('notation-mode')).toHaveText('Loop · 1 bar');
  await expect(staff.getByTestId('notation-staff')).toHaveAttribute('data-hits', '2');
  await page.waitForTimeout(1_200); // a pass later the loop is still the two hits
  await expect(staff.getByTestId('notation-staff')).toHaveAttribute('data-hits', '2');
});
