/*
 * Static-archive behaviour + client-side demo cart for WooCommerce captures.
 *
 * The storefronts are static HTML snapshots of running WordPress installs,
 * so PHP/MySQL endpoints do not exist on GitHub Pages. This script:
 *   1. Rebases root-relative plugin URLs into /Websites/<site>/
 *   2. Keeps the dismissible static-archive bar working
 *   3. Provides a per-store localStorage demo cart + simulated BD checkout
 *      (bKash, Nagad, Rocket, Cash on Delivery) — clearly marked as demo only
 *   4. Intercepts search/contact/comment/account forms cleanly
 */
(function () {
  "use strict";

  var NOTE_KEY = "archive-note-dismissed";
  var ADD_SELECTOR = [
    ".single_add_to_cart_button",
    ".add_to_cart_button",
    "button[name='add-to-cart']",
    "a[href*='add-to-cart=']",
    ".wc-block-components-product-button__button",
  ].join(",");
  var WISH_SELECTOR = [
    ".tinvwl_add_to_wishlist_button",
    ".add_to_wishlist",
    "a[href*='add-to-wishlist=']",
  ].join(",");
  var CART_OPEN_SELECTOR = [
    "a.cart-contents",
    ".header-cart a",
    ".wc-mini-cart a",
    ".shopping-cart a",
    "a[href$='/cart/']",
    "a[href$='/cart']",
    "a[href*='/cart/?']",
    "a[href$='/checkout/']",
    "a[href$='/checkout']",
  ].join(",");

  var note = document.getElementById("mirror-note");

  // ---------- Path rebasing ----------
  var script = document.querySelector('script[src*="archive-note.js"]');
  var repoPath = script
    ? new URL(script.src, location.href).pathname.replace(/archive-note\.js(?:\?.*)?$/, "")
    : null;
  var siteSlug = "";
  var siteRoot = null;
  if (repoPath && location.pathname.indexOf(repoPath) === 0) {
    siteSlug = location.pathname.slice(repoPath.length).split("/")[0] || "";
    if (siteSlug) siteRoot = repoPath + siteSlug + "/";
  }
  var STORE_LABEL = {
    nori: "NoriBD",
    bangubhozon: "Bangu Bhozon",
    "cafe-neptune": "Cafe Neptune",
  }[siteSlug] || "Store Demo";
  var CART_KEY = "ws-demo-cart:" + (siteSlug || "default");

  function rebase(value) {
    if (!siteRoot || !value || value.charAt(0) !== "/" || value.indexOf("//") === 0) return null;
    if (value.indexOf(repoPath) === 0) return null;
    return siteRoot + value.slice(1);
  }

  var ATTRS = ["src", "href", "data-src", "poster"];
  function sweep() {
    if (!siteRoot) return;
    document.querySelectorAll('[src^="/"], [href^="/"], [data-src^="/"], [poster^="/"]').forEach(function (el) {
      ATTRS.forEach(function (attr) {
        var fixed = rebase(el.getAttribute(attr));
        if (fixed) el.setAttribute(attr, fixed);
      });
    });
  }

  if (siteRoot) {
    var queued = false;
    var schedule = function () {
      if (queued) return;
      queued = true;
      setTimeout(function () {
        queued = false;
        sweep();
      }, 0);
    };
    if (window.MutationObserver) {
      new MutationObserver(schedule).observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ATTRS,
      });
    }
    document.addEventListener(
      "error",
      function (event) {
        var el = event.target;
        if (!el || !el.tagName || el.dataset.archiveRebased) return;
        if (el.tagName !== "IMG" && el.tagName !== "SOURCE") return;
        var fixed = rebase(el.getAttribute("src"));
        if (!fixed) return;
        el.dataset.archiveRebased = "1";
        el.setAttribute("src", fixed);
      },
      true
    );
  }

  // ---------- Archive banner ----------
  function dismiss() {
    try { localStorage.setItem(NOTE_KEY, "1"); } catch (e) {}
    if (note) note.remove();
    note = null;
  }

  var remembered = false;
  try { remembered = localStorage.getItem(NOTE_KEY) === "1"; } catch (e) {}
  if (remembered) dismiss();

  document.addEventListener("click", function (event) {
    var btn = event.target.closest && event.target.closest("#mirror-note button");
    if (btn) dismiss();
  }, true);

  function announce(message, isOk) {
    if (note) {
      var text = note.querySelector("span");
      if (text) {
        if (!note.dataset.originalText) note.dataset.originalText = text.textContent;
        text.textContent = message;
        note.style.background = isOk ? "#0E5A6B" : "#9A3B26";
        clearTimeout(note._timer);
        note._timer = setTimeout(function () {
          if (!note) return;
          text.textContent = note.dataset.originalText;
          note.style.background = "#14110F";
        }, 4200);
        return;
      }
    }
    showToast(message);
  }

  // ---------- Demo Cart helpers ----------
  var memoryCart = [];
  function loadCart() {
    try {
      var raw = localStorage.getItem(CART_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        memoryCart = parsed;
        return parsed;
      }
    } catch (e) {}
    return memoryCart.slice();
  }

  function saveCart(items) {
    memoryCart = items.slice();
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (e) {}
    renderBadge(items);
  }

  function fmtBDT(n) {
    var num = Math.round(Number(n) || 0);
    return "\u09F3" + num.toLocaleString("en-US");
  }

  function parsePrice(str) {
    if (!str) return 0;
    var m = String(str).replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
    return m ? parseFloat(m[1]) : 0;
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function extractItem(control) {
    var card = control.closest("li.product, .product, .wc-block-grid__product, article, .summary, .product-card, .e-loop-item") || document;
    var isSingle = control.classList.contains("single_add_to_cart_button") || control.closest("form.cart");

    var name = "";
    if (isSingle) {
      var h1 = document.querySelector("h1.product_title, h1");
      if (h1) name = h1.textContent.trim();
    }
    if (!name) {
      var titleEl = card.querySelector(".woocommerce-loop-product__title, .product-title, .wd-entities-title, h2, h3, h4");
      if (titleEl) name = titleEl.textContent.trim();
    }
    if (!name) {
      var aria = control.getAttribute("aria-label") || "";
      name = aria.replace(/^Add\s+[“"']?|[”"']?\s+to your cart$/gi, "").trim();
    }
    if (!name) name = document.title.split("–")[0].split("|")[0].split("-")[0].trim() || "Demo Item";

    // Price: pick selected variation price if visible, else first price inside card/summary
    var priceEl = null;
    if (isSingle) {
      priceEl = document.querySelector(".woocommerce-variation-price .woocommerce-Price-amount, .summary .price ins .woocommerce-Price-amount, .summary .price .woocommerce-Price-amount");
    }
    if (!priceEl) {
      priceEl = card.querySelector("ins .woocommerce-Price-amount, .price .woocommerce-Price-amount, .woocommerce-Price-amount, .amount");
    }
    var price = priceEl ? parsePrice(priceEl.textContent) : 0;

    var imgEl = isSingle
      ? document.querySelector(".woocommerce-product-gallery__image img, img.attachment-woocommerce_single, img.wp-post-image, .single-product-image img")
      : card.querySelector("img.attachment-woocommerce_thumbnail, img.product-loop-image, img");
    var rawImg = imgEl
      ? (imgEl.getAttribute("data-src") || imgEl.getAttribute("data-lazy-src") || imgEl.currentSrc || imgEl.src || "")
      : "";
    if (/^data:image\//i.test(rawImg)) rawImg = "";
    var img = "";
    if (rawImg) {
      try { img = new URL(rawImg, location.href).href; } catch (e) { img = rawImg; }
    }

    var qtyInput = isSingle ? document.querySelector("form.cart input.qty") : null;
    var qty = qtyInput ? Math.max(1, parseInt(qtyInput.value, 10) || 1) : Math.max(1, parseInt(control.getAttribute("data-quantity"), 10) || 1);

    var id = control.getAttribute("data-product_id") || control.getAttribute("value") || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48);
    var url = location.href;
    var linkEl = !isSingle ? card.querySelector("a[href*='/product/']") : null;
    if (linkEl && linkEl.href) url = linkEl.href;

    return { id: String(id), name: name, price: price, qty: qty, img: img, url: url };
  }

  function addItem(item) {
    var items = loadCart();
    var existing = items.find(function (x) { return x.id === item.id; });
    if (existing) {
      existing.qty = Math.min(99, existing.qty + item.qty);
      if (!existing.price && item.price) existing.price = item.price;
      if (!existing.img && item.img) existing.img = item.img;
    } else {
      items.push(item);
    }
    saveCart(items);
    showToast("Added to demo cart: " + item.name);
    if (drawerOpen) renderDrawer();
  }

  function updateQty(id, delta) {
    var items = loadCart();
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        items[i].qty += delta;
        if (items[i].qty <= 0) items.splice(i, 1);
        break;
      }
    }
    saveCart(items);
    renderDrawer();
  }

  function removeItem(id) {
    var items = loadCart().filter(function (x) { return x.id !== id; });
    saveCart(items);
    renderDrawer();
  }

  // ---------- UI injection (scoped wsc-* classes) ----------
  var style = document.createElement("style");
  style.textContent = [
    ".wsc-fab{position:fixed;right:18px;bottom:18px;z-index:2147483000;background:#14202B;color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:11px 18px;font:600 13.5px/1.1 system-ui,-apple-system,Segoe UI,sans-serif;display:flex;align-items:center;gap:8px;cursor:pointer;box-shadow:0 10px 26px rgba(20,32,43,.28)}",
    ".wsc-fab:hover{background:#0E5A6B}",
    ".wsc-fab-count{background:#0E5A6B;color:#fff;border-radius:999px;padding:2px 8px;font-size:12px;font-variant-numeric:tabular-nums}",
    ".wsc-toast{position:fixed;left:50%;bottom:74px;transform:translateX(-50%);z-index:2147483005;background:#14202B;color:#fff;padding:10px 16px;border-radius:6px;font:500 13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.22);max-width:90vw;text-align:center;opacity:0;pointer-events:none;transition:opacity 180ms ease}",
    ".wsc-toast.is-on{opacity:1}",
    ".wsc-backdrop{position:fixed;inset:0;background:rgba(20,32,43,.45);z-index:2147483010;display:none;justify-content:flex-end}",
    ".wsc-backdrop.is-open{display:flex}",
    ".wsc-drawer,.wsc-drawer *{box-sizing:border-box}",
    ".wsc-drawer{width:min(420px,100vw);height:100%;background:#fff;color:#14202B;display:flex;flex-direction:column;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:-12px 0 36px rgba(0,0,0,.2)}",
    ".wsc-head{padding:16px 18px;border-bottom:1px solid #D5DCE3;display:flex;justify-content:space-between;align-items:center;gap:12px}",
    ".wsc-head h3{margin:0;font-size:16px;font-weight:700;color:#14202B}",
    ".wsc-demo-pill{display:inline-block;margin-top:3px;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#0E5A6B;background:#E8F1F3;padding:2px 7px;border-radius:3px}",
    ".wsc-close{background:#F4F6F8;color:#14202B;border:1px solid #D5DCE3;border-radius:4px;padding:5px 10px;cursor:pointer;font-weight:700}",
    ".wsc-body{flex:1;overflow:auto;padding:16px 18px}",
    ".wsc-empty{color:#4F5D6B;text-align:center;padding:36px 12px}",
    ".wsc-item{display:grid;grid-template-columns:56px 1fr auto;gap:12px;align-items:start;padding:12px 0;border-bottom:1px solid #EBEEF2}",
    ".wsc-item img{width:56px;height:56px;object-fit:cover;border-radius:4px;background:#F4F6F8;border:1px solid #EBEEF2}",
    ".wsc-item-name{font-weight:600;font-size:13.5px;color:#14202B;margin:0 0 3px}",
    ".wsc-item-price{font-size:12.5px;color:#4F5D6B;font-variant-numeric:tabular-nums}",
    ".wsc-qty{display:flex;align-items:center;gap:6px;margin-top:6px}",
    ".wsc-qty button{width:24px;height:24px;border:1px solid #D5DCE3;background:#F4F6F8;color:#14202B;border-radius:3px;cursor:pointer;font-weight:700;padding:0;line-height:1}",
    ".wsc-rm{background:none;border:0;color:#9A3B26;cursor:pointer;font-size:12px;padding:2px 4px;text-decoration:underline}",
    ".wsc-foot{border-top:1px solid #D5DCE3;padding:14px 18px;background:#F4F6F8}",
    ".wsc-row{display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:5px;font-variant-numeric:tabular-nums}",
    ".wsc-row.total{font-weight:700;font-size:15px;padding-top:6px;margin-top:6px;border-top:1px solid #D5DCE3}",
    ".wsc-field{display:block;margin:10px 0 6px;font-size:12.5px;font-weight:600;color:#14202B}",
    ".wsc-input,.wsc-select{width:100%;padding:8px 10px;border:1px solid #D5DCE3;border-radius:4px;font:13.5px system-ui,-apple-system,Segoe UI,sans-serif;background:#fff;color:#14202B}",
    ".wsc-pay-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:6px 0 10px}",
    ".wsc-pay-opt{border:1px solid #D5DCE3;background:#fff;color:#14202B;border-radius:4px;padding:7px 8px;font-size:12.5px;font-weight:600;cursor:pointer;text-align:center}",
    ".wsc-pay-opt.is-active{border-color:#0E5A6B;background:#E8F1F3;color:#0E5A6B}",
    ".wsc-btn{width:100%;padding:10px 14px;border:0;border-radius:4px;background:#0E5A6B;color:#fff;font:600 14px system-ui,-apple-system,Segoe UI,sans-serif;cursor:pointer;margin-top:8px}",
    ".wsc-btn:hover{background:#093F4B}",
    ".wsc-btn--ghost{background:#fff;color:#14202B;border:1px solid #D5DCE3}",
    ".wsc-btn--ghost:hover{background:#EBEEF2}",
    ".wsc-receipt{background:#E8F1F3;border-left:3px solid #0E5A6B;padding:14px;border-radius:4px;margin:10px 0}",
    ".wsc-receipt h4{margin:0 0 6px;color:#0E5A6B;font-size:15px}",
    ".wsc-note-sm{font-size:11.5px;color:#4F5D6B;margin:8px 0 0;line-height:1.4}",
  ].join("");
  document.head.appendChild(style);

  var toastEl = document.createElement("div");
  toastEl.className = "wsc-toast";
  toastEl.setAttribute("role", "status");
  toastEl.setAttribute("aria-live", "polite");
  document.body.appendChild(toastEl);

  var toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-on"); }, 2800);
  }

  var fab = document.createElement("button");
  fab.type = "button";
  fab.className = "wsc-fab";
  fab.setAttribute("aria-label", "Open demo cart");
  fab.innerHTML = '<span>Demo Cart</span><span class="wsc-fab-count" id="wsc-count">0</span>';
  document.body.appendChild(fab);

  var backdrop = document.createElement("div");
  backdrop.className = "wsc-backdrop";
  backdrop.innerHTML = [
    '<aside class="wsc-drawer" role="dialog" aria-modal="true" aria-label="Demo shopping cart">',
    '  <div class="wsc-head">',
    '    <div><h3 id="wsc-title">' + esc(STORE_LABEL) + ' Cart</h3><span class="wsc-demo-pill">Demo checkout only</span></div>',
    '    <button type="button" class="wsc-close" id="wsc-close" aria-label="Close cart">&times;</button>',
    '  </div>',
    '  <div class="wsc-body" id="wsc-body"></div>',
    '  <div class="wsc-foot" id="wsc-foot"></div>',
    '</aside>',
  ].join("");
  document.body.appendChild(backdrop);

  var drawerOpen = false;
  var viewMode = "cart"; // cart | checkout | receipt
  var selectedPay = "bKash";
  var deliveryZone = "dhaka";
  var customerName = "";
  var customerPhone = "";
  var lastReceipt = null;

  function captureCustomerInputs() {
    var n = document.getElementById("wsc-name");
    var ph = document.getElementById("wsc-phone");
    if (n) customerName = n.value;
    if (ph) customerPhone = ph.value;
  }

  function renderBadge(items) {
    var count = items.reduce(function (s, x) { return s + (x.qty || 0); }, 0);
    var el = document.getElementById("wsc-count");
    if (el) el.textContent = String(count);
    // Sync theme cart badges if present
    document.querySelectorAll(".cart-contents .count, .header-cart-count").forEach(function (b) {
      b.textContent = String(count);
    });
  }

  function totals(items) {
    var sub = items.reduce(function (s, x) { return s + (Number(x.price) || 0) * (x.qty || 0); }, 0);
    var fee = items.length ? (deliveryZone === "dhaka" ? 60 : 120) : 0;
    return { sub: sub, fee: fee, grand: sub + fee };
  }

  function renderDrawer() {
    var body = document.getElementById("wsc-body");
    var foot = document.getElementById("wsc-foot");
    var items = loadCart();

    if (viewMode === "receipt" && lastReceipt) {
      body.innerHTML =
        '<div class="wsc-receipt">' +
        '<h4>Demo order placed: ' + esc(lastReceipt.code) + '</h4>' +
        '<p style="margin:0 0 6px"><strong>Payment method:</strong> ' + esc(lastReceipt.pay) + '<br>' +
        '<strong>Customer:</strong> ' + esc(lastReceipt.name) + '<br>' +
        '<strong>Total:</strong> ' + fmtBDT(lastReceipt.total) + ' (' + lastReceipt.count + ' item' + (lastReceipt.count === 1 ? '' : 's') + ')</p>' +
        '<p class="wsc-note-sm">No real payment was charged and no order was transmitted. This simulates the storefront checkout flow client-side.</p>' +
        '</div>';
      foot.innerHTML = '<button type="button" class="wsc-btn" id="wsc-done">Continue browsing</button>';
      return;
    }

    if (!items.length) {
      body.innerHTML = '<div class="wsc-empty"><p style="margin:0 0 8px;font-weight:600;color:#14202B">Your demo cart is empty.</p><p style="margin:0">Click <strong>Add to cart</strong> on any product to try the checkout flow.</p></div>';
      foot.innerHTML = '<p class="wsc-note-sm" style="margin:0">Stored locally in your browser. No backend or real orders.</p>';
      return;
    }

    var t = totals(items);
    if (viewMode === "checkout") {
      var payOpts = ["bKash", "Nagad", "Rocket", "Cash on Delivery"].map(function (m) {
        return '<button type="button" class="wsc-pay-opt' + (selectedPay === m ? ' is-active' : '') + '" data-pay="' + m + '">' + m + '</button>';
      }).join("");
      body.innerHTML =
        '<form id="wsc-checkout-form">' +
        '<label class="wsc-field" for="wsc-name">Full name</label>' +
        '<input class="wsc-input" id="wsc-name" required value="' + esc(customerName) + '" placeholder="e.g. Demo Customer">' +
        '<label class="wsc-field" for="wsc-phone">Phone (demo)</label>' +
        '<input class="wsc-input" id="wsc-phone" required value="' + esc(customerPhone) + '" placeholder="01700-000000">' +
        '<label class="wsc-field" for="wsc-zone">Delivery area</label>' +
        '<select class="wsc-select" id="wsc-zone">' +
        '<option value="dhaka"' + (deliveryZone === "dhaka" ? " selected" : "") + '>Inside Dhaka (' + fmtBDT(60) + ')</option>' +
        '<option value="outside"' + (deliveryZone === "outside" ? " selected" : "") + '>Outside Dhaka (' + fmtBDT(120) + ')</option>' +
        '</select>' +
        '<span class="wsc-field">Payment method</span>' +
        '<div class="wsc-pay-grid">' + payOpts + '</div>' +
        '<p class="wsc-note-sm">Demo simulation only — no payment gateway is called and no data leaves your browser.</p>' +
        '</form>';
      foot.innerHTML =
        '<div class="wsc-row"><span>Subtotal</span><span>' + fmtBDT(t.sub) + '</span></div>' +
        '<div class="wsc-row"><span>Delivery</span><span>' + fmtBDT(t.fee) + '</span></div>' +
        '<div class="wsc-row total"><span>Total</span><span>' + fmtBDT(t.grand) + '</span></div>' +
        '<button type="submit" form="wsc-checkout-form" class="wsc-btn">Place demo order (' + esc(selectedPay) + ')</button>' +
        '<button type="button" class="wsc-btn wsc-btn--ghost" id="wsc-back">Back to cart</button>';
      return;
    }

    body.innerHTML = items.map(function (item) {
      var imgTag = item.img
        ? '<img src="' + esc(item.img) + '" alt="">'
        : '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="">';
      var priceStr = item.price ? fmtBDT(item.price) : "Demo item";
      return (
        '<div class="wsc-item">' +
        imgTag +
        '<div>' +
        '<p class="wsc-item-name">' + esc(item.name) + '</p>' +
        '<div class="wsc-item-price">' + priceStr + '</div>' +
        '<div class="wsc-qty">' +
        '<button type="button" data-dec="' + esc(item.id) + '" aria-label="Decrease quantity">&minus;</button>' +
        '<span>' + item.qty + '</span>' +
        '<button type="button" data-inc="' + esc(item.id) + '" aria-label="Increase quantity">+</button>' +
        '</div>' +
        '</div>' +
        '<button type="button" class="wsc-rm" data-rm="' + esc(item.id) + '">Remove</button>' +
        '</div>'
      );
    }).join("");

    foot.innerHTML =
      '<div class="wsc-row"><span>Subtotal</span><span>' + fmtBDT(t.sub) + '</span></div>' +
      '<div class="wsc-row"><span>Est. delivery (Dhaka)</span><span>' + fmtBDT(t.fee) + '</span></div>' +
      '<div class="wsc-row total"><span>Total</span><span>' + fmtBDT(t.grand) + '</span></div>' +
      '<button type="button" class="wsc-btn" id="wsc-go-checkout">Demo checkout</button>' +
      '<button type="button" class="wsc-btn wsc-btn--ghost" id="wsc-clear">Clear cart</button>' +
      '<p class="wsc-note-sm">Static site archive — cart runs locally in your browser.</p>';
  }

  function openDrawer(mode) {
    viewMode = mode || "cart";
    drawerOpen = true;
    backdrop.classList.add("is-open");
    renderDrawer();
  }

  function closeDrawer() {
    drawerOpen = false;
    backdrop.classList.remove("is-open");
  }

  fab.addEventListener("click", function () { openDrawer("cart"); });
  backdrop.addEventListener("click", function (e) {
    if (e.target === backdrop || e.target.id === "wsc-close" || e.target.id === "wsc-done") {
      closeDrawer();
      return;
    }
    if (e.target.id === "wsc-go-checkout") { viewMode = "checkout"; renderDrawer(); return; }
    if (e.target.id === "wsc-back") { viewMode = "cart"; renderDrawer(); return; }
    if (e.target.id === "wsc-clear") { saveCart([]); renderDrawer(); return; }
    if (e.target.dataset && e.target.dataset.inc) { updateQty(e.target.dataset.inc, 1); return; }
    if (e.target.dataset && e.target.dataset.dec) { updateQty(e.target.dataset.dec, -1); return; }
    if (e.target.dataset && e.target.dataset.rm) { removeItem(e.target.dataset.rm); return; }
    if (e.target.dataset && e.target.dataset.pay) { captureCustomerInputs(); selectedPay = e.target.dataset.pay; renderDrawer(); return; }
  });

  backdrop.addEventListener("change", function (e) {
    if (e.target && e.target.id === "wsc-zone") {
      captureCustomerInputs();
      deliveryZone = e.target.value;
      renderDrawer();
    }
  });

  backdrop.addEventListener("submit", function (e) {
    if (e.target && e.target.id === "wsc-checkout-form") {
      e.preventDefault();
      e.stopPropagation();
      var items = loadCart();
      var t = totals(items);
      var count = items.reduce(function (s, x) { return s + (x.qty || 0); }, 0);
      var nameEl = document.getElementById("wsc-name");
      captureCustomerInputs();
      lastReceipt = {
        code: "DEMO-" + Math.floor(1000 + Math.random() * 9000),
        name: (nameEl && nameEl.value.trim()) || "Demo Customer",
        pay: selectedPay,
        total: t.grand,
        count: count,
      };
      customerName = "";
      customerPhone = "";
      saveCart([]);
      viewMode = "receipt";
      renderDrawer();
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && drawerOpen) closeDrawer();
  });

  // Intercept Add to Cart, Wishlist, and Cart/Checkout links
  document.addEventListener("click", function (event) {
    if (event.target.closest && event.target.closest(".wsc-drawer, .wsc-fab")) return;

    var addBtn = event.target.closest && event.target.closest(ADD_SELECTOR);
    if (addBtn) {
      event.preventDefault();
      event.stopPropagation();
      addItem(extractItem(addBtn));
      return;
    }

    var wishBtn = event.target.closest && event.target.closest(WISH_SELECTOR);
    if (wishBtn) {
      event.preventDefault();
      event.stopPropagation();
      announce("Wishlist requires a live WordPress account. Use the Demo Cart button to test ordering.", false);
      return;
    }

    var cartLink = event.target.closest && event.target.closest(CART_OPEN_SELECTOR);
    if (cartLink) {
      event.preventDefault();
      event.stopPropagation();
      openDrawer(cartLink.getAttribute("href").indexOf("checkout") > -1 ? "checkout" : "cart");
    }
  }, true);

  // Intercept form submits (excluding demo checkout form inside drawer)
  document.addEventListener("submit", function (event) {
    var form = event.target;
    if (!form || !form.classList) return;
    if (form.id === "wsc-checkout-form") return;

    if (form.classList.contains("cart")) {
      event.preventDefault();
      event.stopPropagation();
      var btn = form.querySelector(ADD_SELECTOR) || form;
      addItem(extractItem(btn));
      return;
    }

    var message = "Static archive \u2014 this form needs the WordPress server, so it cannot submit.";
    if (form.matches('[role="search"], .search-form, .woocommerce-product-search')) {
      message = "Static archive \u2014 search needs the WordPress server. Browse by shop or category instead.";
    } else if (form.classList.contains("wpcf7-form") || form.classList.contains("um-form")) {
      message = "Static archive \u2014 this form cannot send. Email hello@websites.com instead.";
    } else if (form.id === "commentform" || /wp-comments-post/.test(form.getAttribute("action") || "")) {
      message = "Static archive \u2014 comments cannot be posted here.";
    }

    event.preventDefault();
    event.stopPropagation();
    announce(message, false);
  }, true);

  window.addEventListener("load", function () {
    setTimeout(function () {
      document.querySelectorAll(".loading").forEach(function (el) {
        el.classList.remove("loading");
      });
    }, 1200);
  });

  renderBadge(loadCart());
  sweep();
  [400, 1200, 2500].forEach(function (delay) {
    setTimeout(sweep, delay);
  });
})();
