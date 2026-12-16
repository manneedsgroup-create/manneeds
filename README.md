# ManNeeds

The storefront uses Astro static pages, Supabase for catalog and commerce data, Firebase for customer sign-in, and Vercel Functions for checkout.

## Local development

Use Node.js 24, run `npm ci`, and copy `.env.example` to a local environment file if you need custom integration settings. Start Astro with `npm run astro -- dev --background`. Use `npm run astro -- dev status`, `npm run astro -- dev logs`, or `npm run astro -- dev stop` to manage it. Run `npm run build` to generate the storefront. Astro's dev server does not run the root Vercel Functions.

## Database and deployment

1. Back up the database and verify the schema first. For a new Supabase project, run the legacy bootstrap scripts once in this order: `schema.sql`, `inventory_tables.sql`, `reviews_table.sql`, `customers_auth.sql`, `customer_profiles.sql`, `account_membership_upgrade.sql`, and `reels_table.sql`. Run `products_lab_details_merge.sql` to import lab data. On an existing database, avoid re-running catalog or inventory seed scripts. Ensure the tables, columns, and views in the prerequisite scripts exist.
2. Apply `supabase/migrations/202612060001_commerce_security.sql` in the same rollout as this application. After applying it, do not run the legacy SQL Editor scripts again. Some of them can restore public policies or reseed live data.
3. In Supabase, enable the third-party Firebase Auth integration for the same Firebase project used by the app. Issue the `authenticated` custom role claim from trusted Firebase infrastructure and refresh users' ID tokens after setting it. For staff, add the verified JWT issuer and subject to `public.inventory_staff` via an administrator connection. Staff sign in on `/account` before opening `/inventory`.
4. Set the Vercel variables in `.env.example`. Keep the Supabase service role key and Cashfree secret server-side. Keep the build URL, function URL, and `/sb` rewrite in `vercel.json` pointed at the same Supabase project. Set `CHECKOUT_ORIGIN` to the HTTPS origin registered with Cashfree.
5. Configure Cashfree to send payment-success webhooks to `/api/cashfree-webhook`. Validate COD, online checkout, membership, redirects, retries, and signed webhooks in a sandbox before switching to production. If a payment clears after stock is no longer available, it enters `payment_review` for staff reconciliation.

The migration preserves historical orders, profiles, and reviews. Existing reviews lose verified status because the former submission path did not verify ownership or delivery. Reconfirm historic reviews and membership purchases from trusted records before restoring their public or entitlement status. New memberships are recorded in `harvest_memberships`. Fulfillment staff record delivery in Supabase before customers can leave a verified review.

If an earlier deployment generated `/inventory` with live ledger data, review access logs and cached or previous deployment URLs. The new page loads the ledger only after a staff authorization check. Access to already-published static artifacts must be addressed in Vercel.

## Store admin

The `/admin/` page uses Supabase email and password sign-in. Run
`supabase/migrations/202612060002_staff_admin.sql` after the commerce security
migration. In the Supabase SQL Editor, configure the Auth issuer and assign a
staff role to a user you created in **Authentication → Users**.

```sql
-- Run once. Use the actual Supabase project URL, without the storefront proxy.
select vault.create_secret('https://YOUR-PROJECT.supabase.co', 'staff_supabase_url');

-- Replace the UUID with the staff user's Authentication user ID.
insert into public.store_staff (user_id, role)
values ('00000000-0000-0000-0000-000000000000', 'admin')
on conflict (user_id) do update set role = excluded.role;
```

Assign `seller` for seller accounts. Both roles can edit the shared catalogue
and see aggregate sales figures. Staff roles are assigned in Supabase. Uploaded
primary product photos are public because they appear on the storefront. Use
product photos only. The editor updates existing products and pack prices.
The dashboard aggregates orders created in the last 30 days and sums paid
orders after excluding cancelled orders.
