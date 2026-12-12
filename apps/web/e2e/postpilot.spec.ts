import { expect, test } from '@playwright/test';

test('Full E2E flow: Login -> Generate -> Approve -> Publish -> Published', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByText('Sign in to PostPilot')).toBeVisible();
  await page.getByRole('button', { name: 'Fill demo login' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  // Ensure deterministic 0% failure rate for the smoke publish check
  await page.request.patch('/api/settings/mock', {
    data: { forceFail: false, failureRate: 0 },
  });

  // Navigate to Create Post
  await page.getByRole('link', { name: 'New Post' }).first().click();
  await expect(page.getByRole('heading', { name: 'Create Post' })).toBeVisible();

  await page.getByPlaceholder(/Launch of our autumn/i).fill('Playwright E2E Espresso Tasting');
  await page.getByPlaceholder(/Remote workers/i).fill('Coffee enthusiasts');
  await page.getByRole('button', { name: 'Generate Content' }).click();

  // Wait for real LLM generation + compliance validation
  await expect(page.getByRole('button', { name: 'Submit for Approval' })).toBeVisible({
    timeout: 45_000,
  });

  await page.getByRole('button', { name: 'Submit for Approval' }).click();
  await page.getByRole('link', { name: 'Review & Publish' }).click();

  const main = page.locator('main');
  await expect(main.getByText('Pending Approval', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(main.getByText('Approved', { exact: true })).toBeVisible();

  await main.getByRole('button', { name: 'Queue Immediate Publish' }).click();
  await page.getByRole('button', { name: 'Publish Now', exact: true }).last().click();

  // Wait for BullMQ worker to process jobs to Published
  await expect(main.getByText('Published', { exact: true }).first()).toBeVisible({
    timeout: 20_000,
  });

  // Also verify Content Calendar bonus route loads cleanly
  await page.getByRole('button', { name: 'Content Calendar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Content Calendar' })).toBeVisible();

  // Restore default 0.3 simulated failure rate
  await page.request.patch('/api/settings/mock', {
    data: { forceFail: false, failureRate: 0.3 },
  });
});
