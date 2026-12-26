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
2. In MongoDB Atlas, open your cluster's **Connect → Drivers** page and copy the connection string for Node.js. Give your database user access to a development database and add your development machine's public IP to the Atlas IP access list. Inventory and order changes use transactions. [Atlas connection setup](https://www.mongodb.com/docs/atlas/driver-connection/)
3. Copy `server/.env.example` to `server/.env` if you need to create it. Set `MONGODB_URI` to the Atlas connection string with the development database name in its path. Set `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD_HASH`. Generate a random secret with `openssl rand -hex 32` and generate the bcrypt hash with `npm run hash-admin-password`. When Cloudinary credentials are blank, development uploads are saved in `server/.uploads/`. Upload images through Cloudinary for the deployed store.
4. Run `npm run dev` from the repository root to start the API, storefront, and admin together. Open the storefront at `http://localhost:5173` and the admin at `http://localhost:5174`. The development frontends proxy `/api` to port 4000. Press `Ctrl+C` to stop the apps this command started. Use `npm run dev:api`, `npm run dev:storefront`, or `npm run dev:admin` to run an app by itself.
5. Sign in to the admin and publish products with photos, prices, fit and care notes, and stock for each size and colour. Use **Our story** to publish the homepage heading, story text, and an optional image; these are saved in MongoDB and shown on the storefront.

Restart `npm run dev` after saving a new `MONGODB_URI`. Confirm MongoDB is connected by running `curl -fsS http://localhost:4000/api/health` and checking that `ok` is `true`.

The API loads configuration from `server/.env` when started with a root npm script. Set `STOREFRONT_URL=http://localhost:4000` to test the built storefront on the API origin, then run `npm run build:all` and `npm run start:api`. Open `/` for the shop and `/admin` for the back office.

## Catalog and search

Public collections live at `/shop` and `/collections/{jackets,pants,caps,perfume}`. Shoppers can search names, descriptions, material, colours and SKUs, filter by size and stock, and sort by recency or price. Product slugs stay stable after a name change. Existing D&K order and customer references remain valid.

Public pages are rendered on the server. Product pages include canonical URLs, social cards and Product JSON-LD with the current INR price and availability. Published products and active collections appear in `/sitemap.xml`, linked from `/robots.txt`. Filtered results, account, checkout, tracking and admin pages are marked `noindex`. On Render, canonical links and the sitemap use the Web Service URL by default. Set `SEO_SITE_URL` to your custom HTTPS origin when that domain serves the server-rendered storefront. Verify that origin in Google Search Console and submit its `/sitemap.xml`. [Google’s sitemap instructions](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)

## Payments and fulfilment

D2 ships to Indian addresses and uses a configurable flat `SHIPPING_FEE` in INR. The API rechecks prices and stock at checkout. Orders keep price and product snapshots, and cancellation or payment expiration releases reserved stock inside a database transaction.

Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` together to enable Stripe card checkout. Use test keys first, and forward local Stripe events with `stripe listen --forward-to localhost:4000/api/webhooks/stripe`. In Stripe Dashboard, register `https://<store-origin>/api/webhooks/stripe` and subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. UPI is optional and requires Stripe account eligibility. Set `STRIPE_UPI_ENABLED=true` only after confirming support. Set `STRIPE_UPI_API_VERSION` if Stripe provides an account-specific API version.

Paid online orders can enter fulfilment. Admins can approve eligible customer cancellations before shipping, and Stripe refunds must succeed before D2 closes those orders. If Stripe reports a pending refund, retry the cancellation review after confirming the refund in Stripe. COD orders can be cancelled before shipping from the admin order screen. Add a carrier reference before marking an order shipped.

## Deploy to Render

### Prepare the GitHub branch

From the repository root, use Node.js 24 and run the same install and build commands Render will use. Generate an admin password hash with the interactive command below. For a dashboard-managed Web Service, generate its `JWT_SECRET` with the last command. The Blueprint can generate that value for you.

```bash
npm run install:all
npm run build:all
npm test
npm run hash-admin-password
openssl rand -hex 32
```

Commit the reviewed changes and push the branch connected to Render. For `main`, run `git push origin main`.

### Configure the Web Service

Update your existing **Web Service → Settings** using the values below. For a new deployment, you can select **New → Blueprint** and connect the GitHub branch containing `render.yaml`. Review the resources and compute plan before applying the Blueprint. [Render Blueprints](https://render.com/docs/infrastructure-as-code)

| Render setting | Value |
| --- | --- |
| Service type and runtime | Web Service, Node |
| Root Directory | Leave blank to use the repository root |
| Build Command | `npm run install:all && npm run build:all` |
| Start Command | `npm run start:api` |
| Health Check Path | `/api/health` |

The build uses the npm lockfiles for all three directories. `npm run start:api` starts `server/src/index.js` and binds to `0.0.0.0` using Render's `PORT`. The storefront is at `/`, the admin at `/admin` and the API at `/api`. They all share the Web Service URL. [Render monorepo support](https://render.com/docs/monorepo-support) and [web service settings](https://render.com/docs/web-services)

Existing Render services with Root Directory `server`, Build Command `yarn` and Start Command `node server.js` can deploy the same branch. The server's Yarn install builds both browser apps on Render, and `server/server.js` starts the same API. Use the settings in the table for new services.

Use the [Render environment template](server/.env.render.example) when filling in the Web Service's Environment tab.

1. Set `NODE_ENV=production`, `NODE_VERSION=24.24.0`, `SKIP_INSTALL_DEPS=true` and `VITE_API_URL=/api`. The explicit build command handles dependency installation. Enter `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH`. Add the three `CLOUDINARY_*` values for product and story uploads, and set `SUPPORT_EMAIL` for customer enquiries. Keep local `.env` files out of Git. [Render environment variables](https://render.com/docs/configure-environment-variables) and [Node runtime settings](https://render.com/docs/environment-variables#nodejs)
2. Use a production MongoDB Atlas connection string with the database name in the path, such as `mongodb+srv://<user>:<encoded-password>@<cluster>/d2_store?retryWrites=true&w=majority`. Give the database user access to D2 and add the Render service's outbound IP ranges to the Atlas IP access list. Configure database backups. Publish your catalog to the database selected by `MONGODB_URI`. [Atlas connection setup](https://www.mongodb.com/docs/atlas/driver-connection/) and [Render outbound IPs](https://render.com/docs/outbound-ip-addresses)
3. Leave `STOREFRONT_URL` unset to use Render's HTTPS service URL. When your Web Service uses a custom domain, set `STOREFRONT_URL` and `SEO_SITE_URL` to that HTTPS origin. Set `SHIPPING_FEE`, `PRIVACY_POLICY_URL` and `SHIPPING_RETURNS_URL` for your store. For online payments, configure the Stripe keys together and register the public HTTPS webhook from the payments section. [Render custom domains](https://render.com/docs/custom-domains)
4. Choose **Save, rebuild, and deploy** after entering the environment values. The deploy log should show `npm run start:api` and `D2 store listening on port` followed by Render's assigned port. [Render deployment options](https://render.com/docs/configure-environment-variables#in-the-render-dashboard)

### Verify the deployment

Replace the example origin with your Web Service URL.

```bash
D2_URL=https://your-d2-service.onrender.com
curl -fsS "$D2_URL/api/health"
curl -fsS "$D2_URL/api/store-config"
curl -fsS "$D2_URL/api/story"
curl -fsS "$D2_URL/api/products?sort=featured&page=1&limit=4"
curl -fsS -o /dev/null "$D2_URL/"
curl -fsS -o /dev/null "$D2_URL/admin"
curl -fsS "$D2_URL/sitemap.xml"
```

Confirm the health response reports `"ok": true`. Sign in to `/admin` and try an image upload and a cash-on-delivery order. If you enable Stripe, test checkout, webhooks and refunds with test keys. Review the instance plan before launch. Free Web Services can spin down when idle. [Render Free service limits](https://render.com/docs/free)

### Redeploy from the terminal

On macOS, use the Render CLI after configuring the Web Service. Replace `srv-YOUR-SERVICE-ID` with the ID from the Render Dashboard. A Git push can also trigger a deploy when auto-deploy is enabled. [Render CLI](https://render.com/docs/cli) and [Render auto-deploys](https://render.com/docs/deploys#automatic-deploys)

```bash
brew install render
render login
render deploys create srv-YOUR-SERVICE-ID --wait
```

### Connect a separate Render Static Site

If your frontend's `/api/products`, `/api/story` or `/api/store-config` requests return 404, check which service is receiving them. The root Blueprint serves all three endpoints on the same host as the storefront. A separate Static Site sends `/api` requests to its own host unless you configure the Web Service URL. [Render Static Sites](https://render.com/docs/static-sites)

1. Open `https://YOUR-WEB-SERVICE.onrender.com/api/health` and confirm it returns `"ok": true`. Use the Node Web Service created from the root Blueprint.
2. Set `VITE_API_URL=https://YOUR-WEB-SERVICE.onrender.com/api` in the **Static Site** environment. Set its Root Directory to `frontend`, Build Command to `npm ci && npm run build:static`, and Publish Directory to `dist`. Redeploy to include the URL in the browser bundle. [Render static Vite builds](https://render.com/tutorials/web-service-vs-static-site/static-sites)
3. Set `STOREFRONT_URL=https://YOUR-STATIC-SITE.onrender.com` on the **Web Service** and redeploy it. Use the exact HTTPS origin so browser requests are allowed and checkout returns to the public storefront.
4. Add a Static Site **Rewrite** from `/*` to `/index.html` so direct links to products, collections and checkout load the React app. Submit the Web Service's `/sitemap.xml` in Search Console. Both deployments point crawlers to the server-rendered product URLs. [Render rewrites](https://render.com/docs/redirects-rewrites)

### Deploy the admin as a Render Static Site

On the admin Static Site, set Root Directory to `backend`, Build Command to `npm ci && npm run build`, and Publish Directory to `dist`. This build serves the admin at the root of its domain. Set `VITE_API_URL` to the Web Service's public HTTPS URL followed by `/api`, then rebuild. [Render static builds](https://render.com/docs/static-sites) and [Vite build paths](https://vite.dev/guide/build.html#public-base-path)

Set `ADMIN_URL` on the API Web Service to the admin Static Site's exact HTTPS origin and redeploy the API to allow admin requests. When the Web Service hosts the admin at `/admin`, its root `npm run build:all` command sets the appropriate asset path.

## Verification

`npm run build:all` builds both frontends and the storefront server renderer. `npm test` runs the API checks. Set `D2_TEST_MONGODB_URI` to a dedicated MongoDB test instance that supports transactions to run the integration suite after building. The suite uses its own temporary database and synthetic payment events.

## Campaign imagery

The streetwear hero was generated with built-in ImageGen. The same artwork is available in [desktop](frontend/public/images/d2-streetwear.jpg) and [small](frontend/public/images/d2-streetwear-small.jpg) sizes.

```text
Use case: photorealistic-natural. Asset type: full-bleed fashion storefront hero background with HTML lettering and navigation overlaid later. Wide horizontal 2:1 cinematic editorial photograph in a moody industrial streetwear boutique. A rugged black steel clothing rail is clearly visible in the right half, carrying a black varsity bomber with unbranded ivory piping, a washed charcoal jacket, a cream overshirt, and faded black and tan denim on wood hangers. A plain black cap sits on a low concrete plinth at the far right. Raw board-formed concrete walls and a little deep-green foliage at the far left, with muted blacks, cement grays and off-white highlights. Concentrate the clothing rack in the right 50% of the composition and keep its strongest details around center-right so it crops gracefully on smaller screens. The left 48% is genuinely dark, uncluttered negative space with subtle wall and plant texture for high-contrast white headline text. Leave the upper band in quiet shadow for an overlaid bar. Real fabric, slightly grainy editorial film photography, defined side lighting on garments. Edge-to-edge image, no people, text, typography, logos, watermarks, graphics, website elements or borders.
```

The earlier courtyard campaign also used built-in ImageGen and was saved in two JPEG sizes.

> Use case: photorealistic-natural. Asset type: D2 clothing storefront hero. Luxury indie fashion campaign photograph, horizontal 3:2. Two contemporary South Asian fashion models, a dark-haired woman in a long cocoa oversized trench and a man in a stone cotton overshirt with cream trousers, standing apart in an architectural warm beige concrete courtyard. Editorial full-body framing, both faces and clothing inside the middle 70% so mobile cropping works, strong late-afternoon daylight and diagonal shadows, restrained warm monochrome, striking but wearable styling, realistic fabric grain, 35mm film color. No text, logos, watermarks or graphics.
