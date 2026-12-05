# Homepage reviews — rev 23

Before: four hard-coded testimonials (Sarah K., Ahmed R., Priya M., Tanvir H.) under the heading
"Real reviews from real customers". They were not from the database and were invented.

After: `src/components/CustomerReviews.tsx` reads only approved rows from `product_reviews`
(`is_approved = true`), newest first, at most 6. No name, email or user id is shown. If there are no
approved reviews, or the query fails, the section renders nothing.

Mapping and clamping logic: `src/lib/public-reviews.ts` (tested in `src/test/customer-reviews.test.ts`).
The obsolete fake-layout test and its snapshot were removed, because they only locked the invented content.

Live check (read-only): `product_reviews` has 0 rows, so the section is hidden on the live site
until real reviews are approved. Product-page reviews already use the same approved-only read path.

Open: the `product_reviews` table and its RLS policy are not created by any repo migration
(baseline gap). The anon read path is not verified against a live RLS policy.
