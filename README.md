# D2 Clothing

D2 is an India-focused clothing storefront, with a React back office and an Express API. MongoDB stores the catalog, customers and orders. Cloudinary hosts product photos, and Stripe Checkout provides optional online payments alongside cash on delivery.

| Path | Purpose |
| --- | --- |
| `frontend` | Customer storefront, server-rendered public pages, catalog, bag, checkout and account |
| `backend` | Product publishing, variant inventory, order search, fulfilment and cancellations |
| `server` | API, storefront hosting, database transactions and payment reconciliation |
| `render.yaml` | Single-origin Render deployment |

## Local setup

1. Use Node.js 24 and install the dependencies with `npm run install:all`.
2. Start a MongoDB replica set, or use a dedicated development database in MongoDB Atlas. Inventory and order changes use transactions. A standalone MongoDB instance cannot run checkout.
3. Copy `server/.env.example` to `server/.env`. Set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD_HASH`. Generate a random secret with `openssl rand -hex 32` and generate the bcrypt hash with `npm run hash-admin-password`. When Cloudinary credentials are blank, development uploads are saved in `server/.uploads/`. Upload images through Cloudinary for the deployed store.
4. Run `npm run dev` from the repository root to start the API, storefront, and admin together. Open the storefront at `http://localhost:5173` and the admin at `http://localhost:5174`. The development frontends proxy `/api` to port 4000. Press `Ctrl+C` to stop the apps this command started. Use `npm run dev:api`, `npm run dev:storefront`, or `npm run dev:admin` to run an app by itself.
5. Sign in to the admin and publish products with photos, prices, fit and care notes, and stock for each size and colour. Use **Our story** to publish the homepage heading, story text, and an optional image; these are saved in MongoDB and shown on the storefront.

For a local MongoDB installation, start a single-node replica set with `mongod --dbpath <data-directory> --replSet rs0 --bind_ip 127.0.0.1`, then run `mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'` once. The example URI points to that replica set.

The API loads configuration from `server/.env` when started with a root npm script. Set `STOREFRONT_URL=http://localhost:4000` to test the built storefront on the API origin, then run `npm run build:all` and `npm run start:api`. Open `/` for the shop and `/admin` for the back office.

## Catalog and search

Public collections live at `/shop` and `/collections/{women,men,unisex,accessories}`. Shoppers can search names, descriptions, material, colours and SKUs, filter by size and stock, and sort by recency or price. Product slugs stay stable after a name change. Existing D&K order and customer references remain valid.

Public pages are rendered on the server. Product pages include canonical URLs, social cards and Product JSON-LD with the current INR price and availability. Published products and active collections appear in `/sitemap.xml`, linked from `/robots.txt`. Filtered results, account, checkout, tracking and admin pages are marked `noindex`. Submit the live sitemap in Google Search Console after the domain is verified. [Google’s ecommerce search documentation](https://developers.google.com/search/docs/specialty/ecommerce)

## Payments and fulfilment

D2 ships to Indian addresses and uses a configurable flat `SHIPPING_FEE` in INR. The API rechecks prices and stock at checkout. Orders keep price and product snapshots, and cancellation or payment expiration releases reserved stock inside a database transaction.

Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` together to enable Stripe card checkout. Use test keys first, and forward local Stripe events with `stripe listen --forward-to localhost:4000/api/webhooks/stripe`. In Stripe Dashboard, register `https://<store-origin>/api/webhooks/stripe` and subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. UPI is optional and requires Stripe account eligibility. Set `STRIPE_UPI_ENABLED=true` only after confirming support. Set `STRIPE_UPI_API_VERSION` if Stripe provides an account-specific API version.

Paid online orders can enter fulfilment. Admins can approve eligible customer cancellations before shipping, and Stripe refunds must succeed before D2 closes those orders. If Stripe reports a pending refund, retry the cancellation review after confirming the refund in Stripe. COD orders can be cancelled before shipping from the admin order screen. Add a carrier reference before marking an order shipped.

## Deploy to Render

Commit and push the repository, then select **New → Blueprint** in Render and connect the branch containing the root `render.yaml`. The Blueprint builds the storefront and admin and serves both from one Node web service. If you create the service in the dashboard, use these settings. [Render Blueprints](https://render.com/docs/infrastructure-as-code)

| Render setting | Value |
| --- | --- |
| Service type and runtime | Web Service, Node |
| Root Directory | Leave blank to use the repository root |
| Build Command | `npm run install:all && npm run build:all` |
| Start Command | `npm run start:api` |
| Health Check Path | `/api/health` |

The server needs the sibling directories to load shared catalog code and serve both builds. It listens on `0.0.0.0` using the `PORT` supplied by Render. The storefront is at `/`, the admin at `/admin` and the API at `/api`. Both browser apps use a relative `/api` URL by default. [Render monorepo support](https://render.com/docs/monorepo-support) and [web service settings](https://render.com/docs/web-services)

1. Set `NODE_ENV=production` and use the Node version pinned in the Blueprint. Enter `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, the three `CLOUDINARY_*` values from the environment example, and `SUPPORT_EMAIL` under the Render service's environment variables. Generate the admin password hash with `npm run hash-admin-password`. The Blueprint generates `JWT_SECRET`. For a manually created service, set a random secret of at least 32 characters. Keep local `.env` files out of Git. [Render environment variables](https://render.com/docs/configure-environment-variables)
2. Use a production MongoDB Atlas connection string and database user with access to the D2 database. Add the Render service's outbound IP ranges to your Atlas IP access list and configure database backups. The storefront's products, stories, customers and orders come from the database that `MONGODB_URI` selects. Publish your catalog to that database before launch. [MongoDB Atlas on Render](https://www.mongodb.com/docs/atlas/reference/partner-integrations/render/) and [Render outbound IPs](https://render.com/docs/outbound-ip-addresses)
3. Set `STOREFRONT_URL` to the exact HTTPS origin after verifying a custom domain. Without this setting, the server uses Render's public service URL. Set `SHIPPING_FEE`, `PRIVACY_POLICY_URL` and `SHIPPING_RETURNS_URL` for your store. For online payments, configure the Stripe keys together and register the public HTTPS webhook from the payments section. [Render custom domains](https://render.com/docs/custom-domains)
4. Check `/api/health`, `/admin`, a published product page and `/sitemap.xml`. Try an image upload, a cash-on-delivery order and, if enabled, a Stripe checkout, webhook and refund in test mode. Review the instance plan before launch. Render's Free web service can spin down when idle. [Render Free service limits](https://render.com/docs/free)

## Verification

`npm run build:all` builds both frontends and the storefront server renderer. `npm test` runs the API checks. Set `D2_TEST_MONGODB_URI` to a local MongoDB replica-set URI to run the integration suite after building. The suite uses its own temporary database and synthetic payment events.

## Campaign imagery

The storefront campaign image was generated with built-in ImageGen. Both JPEG sizes use the same original artwork.

> Use case: photorealistic-natural. Asset type: D2 clothing storefront hero. Luxury indie fashion campaign photograph, horizontal 3:2. Two contemporary South Asian fashion models, a dark-haired woman in a long cocoa oversized trench and a man in a stone cotton overshirt with cream trousers, standing apart in an architectural warm beige concrete courtyard. Editorial full-body framing, both faces and clothing inside the middle 70% so mobile cropping works, strong late-afternoon daylight and diagonal shadows, restrained warm monochrome, striking but wearable styling, realistic fabric grain, 35mm film color. No text, logos, watermarks or graphics.
