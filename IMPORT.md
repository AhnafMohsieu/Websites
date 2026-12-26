# Restoring a site from its `.wpress` export

Each build exists as a single All-in-One WP Migration archive (`.wpress`). The
archives are 355–528 MiB (`cafe-neptune`: 354.6 MiB, `nori`: 433.0 MiB,
`bangubhozon`: 527.6 MiB) and are therefore **not** committed here: GitHub
rejects files above 100 MB. Request the archive from mahinahmed923@gmail.com.

A `.wpress` file is not a website and cannot be opened in a browser. It contains
a database dump plus `wp-content` (theme, plugins, uploads) in that plugin's own
container format. It needs a running WordPress to mean anything.

## What you need

- **WordPress 7.0–7.1** (exports captured from WP 7.0.2 / 7.1.2, AIOWPM 6.77)
- **PHP 8.2+** (exported from PHP 8.2.29 / 8.2.30) and **MySQL 8.4** (or MariaDB 10.6+)
- A fresh, empty WordPress installation
- The All-in-One WP Migration plugin

## Steps

1. **Create the WordPress site.** On any PHP host: use the one-click WordPress
   installer (or Local by Flywheel for local testing).
2. **Sign in** to the new site as an administrator.
3. **Install the importer.** Plugins → Add New → search "All-in-One WP Migration"
   → Install → Activate.
4. **Import.** All-in-One WP Migration → Import → Import From → File. Select the
   `.wpress` archive and confirm the overwrite warning.
5. **Watch the size limit.** Modern free builds of All-in-One WP Migration cap
   web imports at **512 MB**. `bangubhozon` is **527.6 MiB** and exceeds that
   limit (while `nori` at 433.0 MiB and `cafe-neptune` at 354.6 MiB fit once
   PHP's `upload_max_filesize` and `post_max_size` are raised to at least 512M).
   For `bangubhozon`, install the paid **Unlimited Extension** (or extract
   `database.sql` + `wp-content` manually). With the Unlimited Extension, you
   can also restore via WP-CLI after copying the `.wpress` file into
   `wp-content/ai1wm-backups/`:

   ```bash
   wp plugin install all-in-one-wp-migration --activate
   # Copy the .wpress file into wp-content/ai1wm-backups/ first (requires Unlimited Extension):
   wp ai1wm restore bangubhozon.local-20260804-220100-358.wpress --yes
   ```

6. **Re-save permalinks.** Settings → Permalinks → Save. This rewrites the
   `.htaccess`/routing rules for the new host and fixes 404s on inner pages.
7. **Fix the site URL if the dashboard redirects.** The archive stores the old
   `siteurl` (e.g. `http://nori.local`). If you get redirected to a dead host,
   add to `wp-config.php`:

   ```php
   define('WP_HOME', 'https://your-new-host.example');
   define('WP_SITEURL', 'https://your-new-host.example');
   ```

   then update the `siteurl` and `home` rows in `wp_options` and run a search
   replace on the old domain:

   ```bash
   wp search-replace 'http://old-site.local' 'https://your-new-host.example' --all-tables
   ```

8. **Reconnect payments.** The bKash, Nagad, and Rocket credentials (`bangladeshi-payment-gateways`
   plugin) are tied to the original merchant accounts. Open WooCommerce →
   Settings → Payments and re-enter sandbox or live keys before testing checkout.
9. **Test the order flow** end to end: add to cart, checkout, payment callback,
   order confirmation email.

## Why this is not on GitHub Pages

Pages serves static files only. WordPress requires PHP and MySQL at request time,
so the site cannot be built or run there — no configuration changes that. Static
hosting is a good fit for the [portfolio](https://ahnafmohsieu.github.io/Portfolio/),
not for a working shop.
