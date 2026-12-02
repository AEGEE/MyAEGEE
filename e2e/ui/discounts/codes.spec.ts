import { forbidden, ok, unprocessable } from '../support/factories/base.ts';
import { integration, managedCode, type CodeArchiveInput } from '../support/factories/discounts.ts';
import { dialog, toast } from '../support/shell.ts';
import { test, expect } from '../support/test.ts';

const route = '/discounts/integrations/7/codes';
const list = 'GET discounts /integrations/:id/codes';
const change = 'PATCH discounts /integrations/:id/codes';
const partner = integration({ id: 7 });
const counts = { free: 50, archived: 1, expired: 1, claimed: 1 };
const row = managedCode({ id: 3, expires_at: '2027-07-01T10:00:00.000Z' });
// Old service versions can write claims without a claimed_at timestamp.
const used = { ...managedCode({ id: 4, value: 'USED', state: 'claimed', expires_at: '2020-07-01T10:00:00.000Z' }), claimed: true };
const expired = managedCode({ id: 5, value: 'EXPIRED', state: 'expired', expires_at: '2020-07-01T10:00:00.000Z' });

test.describe('managing codes', () => {
    test.use({ session: 'superadmin', timezoneId: 'Europe/Amsterdam' });

    test('shows counts, filters, sorts, and pages through the integration’s codes', async ({ api, page }) => {
        api.json('GET discounts /integrations/:id', ok(partner));
        api.on(list, ({ query }) => {
            const state = query.get('state');
            const rowsByState = { expired: [expired], claimed: [used], free: [row] };
            const rows = rowsByState[state as keyof typeof rowsByState] ?? [row];
            return { json: {
                ...ok(query.get('page') === '2' || state === 'archived' ? [] : rows),
                meta: { counts, page: Number(query.get('page')), total_pages: state ? 1 : 2 }
            } };
        });

        await page.goto(route);
        await expect(page.getByRole('heading', { name: 'Codes for Flixbus' })).toBeVisible();
        await expect(page.getByText('Free: 50')).toBeVisible();
        await expect(page.getByText('Expired: 1')).toBeVisible();
        await expect(page.getByText('Claimed: 1')).toBeVisible();
        await expect(page.getByText('Archived: 1')).toBeVisible();
        await expect(page.getByText(/12:00.*Europe\/Amsterdam/)).toBeVisible();
        await page.getByRole('button', { name: 'Next page' }).click();
        await expect(page.getByText('Page 2 of 2')).toBeVisible();
        await page.getByRole('button', { name: 'Previous page' }).click();
        await expect(page.getByText('RIDE-3')).toBeVisible();
        await page.getByLabel('Sort by').selectOption('expires_at');
        await page.getByLabel('State').selectOption('expired');
        await expect(page.getByRole('button', { name: 'Archive code EXPIRED' })).toBeVisible();
        await page.getByLabel('State').selectOption('claimed');
        await expect(page.getByText('USED')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Archive code USED' })).toHaveCount(0);
        await page.getByLabel('State').selectOption('archived');
        await expect(page.getByText('No codes match.')).toBeVisible();
        expect(api.callsTo(list).map(({ query }) => Object.fromEntries(query))).toContainEqual({ page: '1', sort: 'expires_at', state: 'expired' });
    });

    test('archives and restores a code, and refuses a batch with missing values', async ({ api, page }) => {
        let archived = false;
        api.json('GET discounts /integrations/:id', ok(partner));
        api.on(list, () => ({ json: {
            ...ok([{ ...row, state: archived ? 'archived' : 'free', archived_at: archived ? '2027-06-01T10:00:00.000Z' : null }]), meta: { counts, page: 1, total_pages: 1 }
        } }));
        api.on(change, ({ body }) => {
            const input = body as CodeArchiveInput;
            if ('values' in input) return { status: 422, json: unprocessable('Codes not found: UNKNOWN.') };
            archived = input.archived;
            return { json: ok({ count: 1 }) };
        });

        await page.goto(route);
        await page.getByRole('button', { name: 'Archive code RIDE-3' }).click();
        await page.getByRole('button', { name: 'Unarchive code RIDE-3' }).click();
        await expect(page.getByRole('button', { name: 'Archive code RIDE-3' })).toBeEnabled();
        await page.getByLabel('Code values').fill('RIDE-3\nUNKNOWN');
        await page.getByRole('button', { name: 'Archive by value', exact: true }).click();
        await expect(toast(page, 'Could not change code archive status: Codes not found: UNKNOWN.')).toBeVisible();
        await expect(page.getByLabel('Code values')).toHaveValue('RIDE-3\nUNKNOWN');
        expect(api.callsTo(change).map(({ body }) => body)).toEqual([
            { id: 3, archived: true }, { id: 3, archived: false }, { values: ['RIDE-3', 'UNKNOWN'], archived: true }
        ]);
    });

    test('returns to the previous page when archiving the last row of the current page', async ({ api, page }) => {
        let archived = false;
        api.json('GET discounts /integrations/:id', ok(partner));
        api.on(list, ({ query }) => ({ json: {
            ...ok(archived ? [] : [row]), meta: { counts, page: Number(query.get('page')), total_pages: archived ? 1 : 2 }
        } }));
        api.on(change, () => {
            archived = true;
            return { json: ok({ count: 1 }) };
        });

        await page.goto(route);
        await page.getByRole('button', { name: 'Next page' }).click();
        await expect(page.getByText('Page 2 of 2')).toBeVisible();
        await page.getByRole('button', { name: 'Archive code RIDE-3' }).click();
        await expect(page.getByText('Page 1 of 1')).toBeVisible();
        await expect(page.getByText('No codes match.')).toBeVisible();
        expect(api.callsTo(change).map(({ body }) => body)).toEqual([{ id: 3, archived: true }]);
        expect(api.callsTo(list).map(({ query }) => query.get('page'))).toEqual(['1', '2', '2', '1']);
    });

    test('archives and restores pasted values and confirms archiving all unclaimed codes', async ({ api, page }) => {
        api.json('GET discounts /integrations/:id', ok(partner));
        api.json(list, { ...ok([row]), meta: { counts, page: 1, total_pages: 1 } });
        api.on(change, ({ body }) => ({ json: ok({ count: 'all_unclaimed' in (body as CodeArchiveInput) ? 2 : 1 }) }));

        await page.goto(route);
        await page.getByLabel('Code values').fill(' RIDE-3  \n\n');
        await page.getByRole('button', { name: 'Archive by value', exact: true }).click();
        await expect(page.getByLabel('Code values')).toHaveValue('');
        await page.getByLabel('Code values').fill('RIDE-3');
        await page.getByRole('button', { name: 'Unarchive by value' }).click();
        await expect(page.getByLabel('Code values')).toHaveValue('');

        const archiveAll = page.getByRole('button', { name: 'Archive all unclaimed' });
        const confirm = dialog(page, 'Archive all unclaimed codes');
        await archiveAll.click();
        await expect(confirm).toContainText('Archive 51 unclaimed codes');
        await confirm.getByRole('button', { name: 'Cancel' }).click();
        await expect(confirm).toBeHidden();
        expect(api.callsTo(change)).toHaveLength(2);
        await archiveAll.click();
        await confirm.getByRole('button', { name: 'Archive all', exact: true }).click();
        await expect(toast(page, '2 code(s) archived.')).toBeVisible();
        expect(api.callsTo(change).map(({ body }) => body)).toEqual([
            { values: ['RIDE-3'], archived: true }, { values: ['RIDE-3'], archived: false }, { all_unclaimed: true, archived: true }
        ]);
    });
});

test('a member who opens the code list directly sees the service refusal', async ({ api, page }) => {
    api.json('GET discounts /integrations/:id', ok(partner));
    api.on(list, { status: 403, json: forbidden('You are not allowed to manage codes.') });

    await page.goto(route);
    await expect(toast(page, 'Could not load codes: You are not allowed to manage codes.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archive all unclaimed' })).toHaveCount(0);
});
