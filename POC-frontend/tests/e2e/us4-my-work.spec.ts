import { expect, test } from '@playwright/test';
import { requireAccount, seedProject, seedTask, signIn } from './helpers';

// quickstart.md US4 steps 1–2: take an available task; a second session taking it at the
// same time is told it is no longer available.
test.describe('US4 — my work', () => {
  requireAccount('admin');

  test('take a task; the second session gets "no longer available"', async ({ browser }) => {
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await signIn(a, 'admin');
    await signIn(b, 'admin');
    const project = await seedProject(a);
    const task = await seedTask(a, project.id, { title: `Up for grabs ${project.key}`, allowSelfAssignment: true });

    await a.goto('/my/available');
    await b.goto('/my/available');
    const rowA = a.getByRole('row').filter({ hasText: task.key });
    const rowB = b.getByRole('row').filter({ hasText: task.key });
    await expect(rowA).toBeVisible();
    await expect(rowB).toBeVisible();

    await rowA.getByRole('button', { name: 'Take task' }).click();
    await expect(a.getByText(`You took ${task.key}`)).toBeVisible();
    await rowB.getByRole('button', { name: 'Take task' }).click();
    await expect(b.getByText('This task is no longer available.')).toBeVisible();

    await a.goto('/my/tasks');
    await expect(a.getByRole('row').filter({ hasText: task.key })).toBeVisible();
  });
});
