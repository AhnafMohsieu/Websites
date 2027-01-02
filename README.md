<div align="center">
  <a href="https://ahnafmohsieu.github.io/Websites/">
    <img src="docs/github-banner.svg" alt="Websites — Archived WordPress and WooCommerce Storefronts" width="100%" />
  </a>

  <br />
  <br />

  <p>
    <a href="https://ahnafmohsieu.github.io/Websites/">
      <img src="https://img.shields.io/badge/OPEN_LIVE_HUB-054944?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Live Hub" />
    </a>
    <a href="https://ahnafmohsieu.github.io/Portfolio/hub/">
      <img src="https://img.shields.io/badge/ALL_PROJECTS-0E5A6B?style=for-the-badge&logo=githubpages&logoColor=white" alt="All Projects" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/LICENSE-ALL_RIGHTS_RESERVED-334155?style=for-the-badge" alt="License" />
    </a>
  </p>

  <p>
    Three WordPress &amp; WooCommerce storefronts built for Bangladeshi retail, preserved as browsable static captures with a client-side <strong>Demo Cart</strong> (bKash, Nagad, Rocket &amp; COD).
  </p>
</div>

---

## Live Storefront Previews

<table>
  <tr>
    <td width="33.3%" align="center" valign="top">
      <a href="https://ahnafmohsieu.github.io/Websites/nori/">
        <img src="shots/nori.jpg" alt="NoriBD seafood e-commerce storefront" width="100%" />
      </a>
      <br />
      <strong><a href="https://ahnafmohsieu.github.io/Websites/nori/">NoriBD</a></strong><br />
      <sub>Seafood E-Commerce · 45 pages · 22 products</sub>
    </td>
    <td width="33.3%" align="center" valign="top">
      <a href="https://ahnafmohsieu.github.io/Websites/bangubhozon/">
        <img src="shots/bangubhozon.jpg" alt="Bangu Bhozon multi-category retail storefront" width="100%" />
      </a>
      <br />
      <strong><a href="https://ahnafmohsieu.github.io/Websites/bangubhozon/">Bangu Bhozon</a></strong><br />
      <sub>Multi-Category Retail · 83 pages · 60 products</sub>
    </td>
    <td width="33.3%" align="center" valign="top">
      <a href="https://ahnafmohsieu.github.io/Websites/cafe-neptune/">
        <img src="shots/cafe-neptune.jpg" alt="Cafe Neptune takeaway ordering storefront" width="100%" />
      </a>
      <br />
      <strong><a href="https://ahnafmohsieu.github.io/Websites/cafe-neptune/">Cafe Neptune</a></strong><br />
      <sub>Takeaway Ordering · 81 pages · 55 products</sub>
    </td>
  </tr>
</table>

| Storefront | Live Archive | Pages | Catalogue | Archive Weight |
| --- | --- | ---: | --- | ---: |
| **NoriBD** — seafood e-commerce | [`/nori/`](https://ahnafmohsieu.github.io/Websites/nori/) | 45 | 22 products, 6 categories | 65.2 MiB |
| **Bangu Bhozon** — multi-category retail | [`/bangubhozon/`](https://ahnafmohsieu.github.io/Websites/bangubhozon/) | 83 | 60 products, 6 departments | 42.7 MiB |
| **Cafe Neptune** — takeaway ordering | [`/cafe-neptune/`](https://ahnafmohsieu.github.io/Websites/cafe-neptune/) | 81 | 55 products, 5 categories | 17.1 MiB |

<details>
  <summary><strong>Hub Desktop &amp; Mobile Screenshots</strong></summary>
  <p align="center">
    <a href="https://ahnafmohsieu.github.io/Websites/">
      <img src="docs/screenshots/desktop.png" alt="Hub page linking the three archived WordPress storefronts" width="100%" />
    </a>
  </p>
  <p align="center">
    <img src="docs/screenshots/mobile.png" alt="Websites hub on mobile" width="320" />
  </p>
</details>

---

## How the Static Archives Work

Each folder is a full crawl of the running WordPress + MySQL install with every internal URL rewritten to relative paths so the storefronts work reliably on GitHub Pages with zero backend:

- **Real Browsing + Demo Cart:** Navigation, product pages, galleries, and responsive layouts are real. A client-side **Demo Cart** (`localStorage`, scoped per store) simulates cart items, quantities, Dhaka vs. outside-Dhaka delivery fees, and checkout via **bKash, Nagad, Rocket, or COD** (no data leaves the browser and no real payment occurs).
- **Graceful Static Interception:** PHP/MySQL-only endpoints (account actions, live search, wishlist sync, comments, contact forms) are intercepted cleanly with clear UI messages, and `404.html` detects which store you were browsing to offer its homepage.
- **Two Lightweight Runtime Scripts:**
  - `archive-boot.js` (sync in `<head>`) satisfies WooCommerce & wishlist AJAX fragment polls (`?wc-ajax=get_refreshed_fragments`, `?wc-ajax=tinvwl`) locally so zero failed requests fire during parse.
  - `archive-note.js` (end of `<body>`) powers the Demo Cart, form guards, root-relative asset rebasing, and dismissible hub banner (`?v=` stamped via `tools/inject-note.js`).

---

<details>
  <summary><strong>Engineering Guide: Rebuilding an Archive (8-Step Zero-Dependency Pipeline)</strong></summary>

The source installs live in Local by Flywheel. To re-capture one:

1. Start the site's MySQL database and serve `app/public` with PHP's built-in server plus `tools/router.php` (decodes percent-encoded paths and refuses serving outside document root):

   ```bash
   php -S 127.0.0.1:8080 -t app/public router.php
   ```

2. Point `wp-config.php` at the database and block outbound HTTP (prevents single-worker PHP dev server deadlocks; whitelist nothing, not even `127.0.0.1`):

   ```php
   define( 'WP_HTTP_BLOCK_EXTERNAL', true );
   define( 'WP_ACCESSIBLE_HOSTS', 'none.invalid' );
   define( 'DISABLE_WP_CRON', true );
   ```

   If WooCommerce *Coming soon* mode is on, disable it first:

   ```sql
   UPDATE wp_options SET option_value = 'no' WHERE option_name = 'woocommerce_coming_soon';
   ```

3. Crawl with `tools/mirror.js` (zero dependencies):

   ```bash
   node tools/mirror.js --base http://127.0.0.1:8080 --out ../cafe-neptune --label "Cafe Neptune"
   ```

4. Post-process with `tools/polish.js` (strips machine-only links, renames percent-encoded files, fixes depth-aware plugin paths, adds absolute `og:image`/canonical, re-fetches 404 assets; pass `--public` for alternate host).

5. Heal and verify CSS-internal references (fonts/sprites):

   ```bash
   node tools/heal-css.js --dir ../cafe-neptune --base http://127.0.0.1:8080
   node tools/check-css.js ../cafe-neptune
   ```

6. Inject the archive banner, back-link, and Demo Cart / form guard scripts:

   ```bash
   node tools/inject-note.js --dir ../cafe-neptune --root ..
   ```

7. Find and repair dead links (run `fix-links.js` without `--write` first to preview):

   ```bash
   node tools/linkcheck.js ..
   node tools/fix-links.js --dir .. --map product-category/fresh-seafood=product-category/fresh-frozen-fish/ --write
   node tools/linkcheck.js ..
   ```

8. Verify locally (`tools/verify-mirror.js`) and live (`tools/verify-live.js`):

   ```bash
   node tools/verify-live.js . https://ahnafmohsieu.github.io/Websites
   ```

</details>

<details>
  <summary><strong>Restoring a Full Working Shop &amp; Editing Hub</strong></summary>

- **Full PHP/MySQL Restore:** See [`IMPORT.md`](IMPORT.md) for restoring the All-in-One WP Migration archive (database, theme, plugins, media) onto any PHP host.
- **Hub Editing:** `index.html` is hand-written, `styles.css` holds design tokens, and `shots/` holds desktop & mobile thumbnails captured from the archives. Served from `main` / `/ (root)` via GitHub Pages with no build step.

</details>

---

## License

All rights reserved. See [LICENSE](LICENSE). The code and content are published for viewing and evaluation only.
