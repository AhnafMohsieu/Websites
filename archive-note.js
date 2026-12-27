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

  if (window.__wsDemoCartInit) return;
  window.__wsDemoCartInit = true;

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
  var FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
  function syncNoteOffset() {
    var h = 0;
    if (note && note.isConnected) {
      var rect = note.getBoundingClientRect();
      if (rect && rect.height > 0) h = Math.ceil(rect.height);
    }
    try {
      document.documentElement.style.setProperty("--wsc-note-h", h + "px");
    } catch (e) {}
  }

  function updateNoteCopy() {
    if (!note) return;
    var span = note.querySelector("span");
    if (!span) return;
    if (/cart and checkout are disabled\.?/i.test(span.innerHTML)) {
      span.innerHTML = span.innerHTML.replace(
        /cart and checkout are disabled\.?/i,
        "demo cart runs locally in your browser; checkout is simulated."
      );
    }
  }

  function dismiss() {
    try { localStorage.setItem(NOTE_KEY, "1"); } catch (e) {}
    if (note) note.remove();
    note = null;
    syncNoteOffset();
  }

  var remembered = false;
  try { remembered = localStorage.getItem(NOTE_KEY) === "1"; } catch (e) {}
  if (remembered) dismiss();
  else updateNoteCopy();

  document.addEventListener("click", function (event) {
    var btn = event.target && event.target.closest && event.target.closest("#mirror-note button");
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
  var storageFailed = false;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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

  function sanitizeUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    var trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^data:/i.test(trimmed) || /^javascript:/i.test(trimmed) || /^vbscript:/i.test(trimmed)) return "";
    if (trimmed.charAt(0) === "/" && trimmed.charAt(1) !== "/") return trimmed;
    try {
      var u = new URL(trimmed, location.href);
      if (u.protocol === "https:" || u.protocol === "http:") return u.href;
    } catch (e) {}
    return "";
  }

  function parseStrictQty(val) {
    if (typeof val === "number") {
      if (!isFinite(val) || Math.floor(val) <= 0) return 0;
      return Math.min(99, Math.floor(val));
    }
    if (typeof val === "string" && /^\d+$/.test(val.trim())) {
      var n = parseInt(val.trim(), 10);
      if (n > 0) return Math.min(99, n);
    }
    return 0;
  }

  function clampQtyOrOne(val) {
    var q = parseStrictQty(val);
    return q > 0 ? q : 1;
  }

  function sanitizeItem(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (typeof raw.id !== "string" && typeof raw.id !== "number") return null;
    var id = String(raw.id).trim().slice(0, 120);
    if (!id) return null;
    var qty = parseStrictQty(raw.qty);
    if (!qty) return null;
    var name = typeof raw.name === "string" ? raw.name.trim().slice(0, 200) : "";
    if (!name) name = "Demo Item";
    var variant = typeof raw.variant === "string" ? raw.variant.trim().slice(0, 120) : "";
    var price = typeof raw.price === "number" ? raw.price : (typeof raw.price === "string" && /^\d+(?:\.\d{1,2})?$/.test(raw.price.trim()) ? parseFloat(raw.price.trim()) : 0);
    if (!isFinite(price) || price < 0) price = 0;
    var img = sanitizeUrl(raw.img);
    var url = sanitizeUrl(raw.url);
    var out = { id: id, name: name, price: price, qty: qty, img: img, url: url };
    if (variant) out.variant = variant;
    return out;
  }

  function sanitizeCart(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var clean = sanitizeItem(list[i]);
      if (clean) out.push(clean);
    }
    return out;
  }

  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16);
  }

  function makeSlugId(text) {
    var raw = String(text || "").trim().toLowerCase();
    var ascii = raw.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    if (/[^\x00-\x7F]/.test(raw) || !ascii) {
      return (ascii ? ascii + "-" : "item-") + fnv1a(raw);
    }
    return ascii;
  }

  function loadCart() {
    try {
      var raw = localStorage.getItem(CART_KEY);
      storageFailed = false;
      var parsed = raw ? JSON.parse(raw) : [];
      var clean = sanitizeCart(parsed);
      memoryCart = clean.slice();
      return clean;
    } catch (e) {
      storageFailed = true;
      return sanitizeCart(memoryCart);
    }
  }

  function saveCart(items) {
    var clean = sanitizeCart(items);
    memoryCart = clean.slice();
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(clean));
      storageFailed = false;
    } catch (e) {
      storageFailed = true;
    }
    renderBadge(clean);
  }

  function isHiddenVariation(el) {
    var box = el.closest && el.closest(".woocommerce-variation-price, .woocommerce-variation");
    if (!box) return false;
    if (box.hidden) return true;
    if (box.style && box.style.display === "none") return true;
    try {
      if (window.getComputedStyle && window.getComputedStyle(box).display === "none") return true;
    } catch (e) {}
    return false;
  }

  function firstVisiblePrice(root, selectors, skipHiddenVar) {
    if (!root || !root.querySelectorAll) return null;
    for (var s = 0; s < selectors.length; s++) {
      var nodes = root.querySelectorAll(selectors[s]);
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.closest && el.closest("del")) continue;
        if (skipHiddenVar && isHiddenVariation(el)) continue;
        var val = parsePrice(el.textContent);
        if (val > 0) return val;
      }
    }
    return null;
  }

  function extractItem(control) {
    var card = control.closest("li.product, .product, .wc-block-grid__product, article, .summary, .product-card, .e-loop-item") || document;
    var formEl = control.closest && control.closest("form.cart");
    var isSingle = control.classList.contains("single_add_to_cart_button") || !!formEl;
    if (isSingle && !formEl) formEl = document.querySelector("form.cart");

    var name = "";
    if (isSingle) {
      var h1 = (card && card.querySelector("h1.product_title, h1")) || document.querySelector("h1.product_title, h1");
      if (h1) name = h1.textContent.trim();
    }
    if (!name) {
      var titleEl = card.querySelector(".woocommerce-loop-product__title, .product-title, .wd-entities-title, h2, h3, h4");
      if (titleEl) name = titleEl.textContent.trim();
    }
    if (!name) {
      var aria = control.getAttribute("aria-label") || "";
      name = aria
        .replace(/^(?:Add\s+to\s+cart:\s*|Select\s+options\s+for\s+|Add\s+)/i, "")
        .replace(/\s+to\s+your\s+cart$/i, "")
        .replace(/^[“"'‘]+|[”"'’]+$/g, "")
        .trim();
    }
    if (!name) name = document.title.split("–")[0].split("|")[0].split("-")[0].trim() || "Demo Item";

    // Price priority: selected visible variation price -> sale <ins> -> non-<del> regular price
    var price = null;
    if (isSingle) {
      var singleSelectors = [
        ".woocommerce-variation-price .woocommerce-Price-amount",
        ".price ins .woocommerce-Price-amount",
        ".price .woocommerce-Price-amount",
      ];
      if (formEl) {
        price = firstVisiblePrice(formEl, [".woocommerce-variation-price .woocommerce-Price-amount"], true);
      }
      if (price === null && card !== document) {
        price = firstVisiblePrice(card, singleSelectors, true);
      }
      if (price === null) {
        price = firstVisiblePrice(document, [
          ".woocommerce-variation-price .woocommerce-Price-amount",
          ".summary .price ins .woocommerce-Price-amount",
          ".summary .price .woocommerce-Price-amount",
        ], true);
      }
    }
    if (price === null) {
      price = firstVisiblePrice(card, [
        "ins .woocommerce-Price-amount",
        ".price ins .woocommerce-Price-amount",
        ".price .woocommerce-Price-amount",
        ".woocommerce-Price-amount",
        ".amount",
      ], false);
    }
    if (price === null) price = 0;

    var imgEl = isSingle
      ? document.querySelector(".woocommerce-product-gallery__image img, img.attachment-woocommerce_single, img.wp-post-image, .single-product-image img")
      : card.querySelector("img.attachment-woocommerce_thumbnail, img.product-loop-image, img");
    var rawImg = imgEl
      ? (imgEl.getAttribute("data-src") || imgEl.getAttribute("data-lazy-src") || imgEl.currentSrc || imgEl.src || "")
      : "";
    if (!rawImg || /^data:/i.test(rawImg)) {
      var bgRoot = isSingle ? (card !== document ? card : null) : card;
      var bgEl = bgRoot && bgRoot.querySelector
        ? bgRoot.querySelector(".dummy-img, .product-img-wrap [style*='background-image'], [style*='background-image']")
        : null;
      if (bgEl) {
        var bgStyle = bgEl.getAttribute("style") || "";
        if (!bgStyle && window.getComputedStyle) {
          try { bgStyle = window.getComputedStyle(bgEl).backgroundImage || ""; } catch (e) {}
        }
        var bm = bgStyle.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i);
        if (bm && bm[2]) rawImg = bm[2].trim();
      }
    }
    var img = sanitizeUrl(rawImg);

    var qtyInput = formEl ? formEl.querySelector("input.qty") : null;
    var rawQty = qtyInput ? qtyInput.value : control.getAttribute("data-quantity");
    var qty = clampQtyOrOne(rawQty);
    if (qtyInput) {
      var maxAttr = parseInt(qtyInput.getAttribute("max"), 10);
      if (isFinite(maxAttr) && maxAttr > 0) qty = Math.min(qty, Math.min(99, maxAttr));
    }

    // Real WooCommerce IDs from button or hidden form inputs, plus variation id / selected attributes
    var pidInput = formEl ? formEl.querySelector('input[name="product_id"], input[name="add-to-cart"]') : null;
    var varInput = formEl ? formEl.querySelector('input[name="variation_id"]') : null;
    var baseId = control.getAttribute("data-product_id") || (pidInput && pidInput.value ? pidInput.value.trim() : "") || control.getAttribute("value") || "";
    var varId = varInput && varInput.value && varInput.value.trim() !== "0" ? varInput.value.trim() : "";

    var variantParts = [];
    if (formEl) {
      formEl.querySelectorAll('select[name^="attribute_"]').forEach(function (sel) {
        if (sel.value && sel.value.trim()) {
          var opt = sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
          variantParts.push((opt && opt.textContent ? opt.textContent : sel.value).trim());
        }
      });
    }
    var variant = variantParts.join(", ").slice(0, 120);

    var id = baseId ? String(baseId).trim() : makeSlugId(name);
    if (varId) {
      id += "::" + varId;
    } else if (variant) {
      id += "::" + makeSlugId(variant);
    }

    var url = location.href;
    var linkEl = !isSingle
      ? (card.querySelector("a[href*='/product/'], a[href^='product/']")
        || (card.closest && card.closest("a[href*='/product/'], a[href^='product/']")))
      : null;
    if (linkEl && linkEl.href) url = linkEl.href;

    var item = { id: id.slice(0, 120), name: name.slice(0, 200), price: price, qty: qty, img: img, url: sanitizeUrl(url) };
    if (variant) item.variant = variant;
    return item;
  }

  function addItem(item) {
    var clean = sanitizeItem(item);
    if (!clean) return;
    var items = loadCart();
    var existing = items.find(function (x) { return x.id === clean.id; });
    if (existing) {
      existing.qty = Math.min(99, clampQtyOrOne(existing.qty) + clean.qty);
      if (!existing.price && clean.price) existing.price = clean.price;
      if (!existing.img && clean.img) existing.img = clean.img;
      if (!existing.variant && clean.variant) existing.variant = clean.variant;
    } else {
      items.push(clean);
    }
    saveCart(items);
    showToast("Added to demo cart: " + clean.name + (clean.variant ? " (" + clean.variant + ")" : ""));
    if (drawerOpen) renderDrawer();
  }

  function updateQty(id, delta) {
    var items = loadCart();
    var targetId = String(id);
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === targetId) {
        var next = clampQtyOrOne(items[i].qty) + delta;
        if (next <= 0) {
          items.splice(i, 1);
        } else {
          items[i].qty = Math.min(99, next);
        }
        break;
      }
    }
    saveCart(items);
    renderDrawer();
  }

  function removeItem(id) {
    var targetId = String(id);
    var items = loadCart().filter(function (x) { return x.id !== targetId; });
    saveCart(items);
    renderDrawer();
  }

  // ---------- UI injection (scoped wsc-* classes) ----------
  var style = document.createElement("style");
  style.textContent = [
    ":root{--wsc-note-h:0px}",
    "#mirror-note,.mirror-note{z-index:2147482990 !important}",
    "#callnowbutton,.call-now-button{z-index:999990 !important;bottom:calc(70px + var(--wsc-note-h)) !important}",
    ".whatsapp-float{bottom:calc(16px + var(--wsc-note-h)) !important;z-index:1000002 !important}",
    ".qlwapp__container.qlwapp__container--bottom-left{bottom:var(--wsc-note-h) !important;z-index:1000002 !important}",
    ".qlwapp__container.qlwapp__container--bottom-right{bottom:calc(56px + var(--wsc-note-h)) !important;z-index:1000002 !important}",
    "html body.wsc-drawer-open #callnowbutton,html body.wsc-drawer-open .call-now-button,html body.wsc-drawer-open .whatsapp-float,html body.wsc-drawer-open .qlwapp__container,html body.wsc-drawer-open #qlwapp{display:none !important;opacity:0 !important;pointer-events:none !important;visibility:hidden !important}",
    ".wsc-fab{position:fixed;right:18px;bottom:calc(14px + var(--wsc-note-h));z-index:2147483000;background:#14202B;color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:11px 18px;font:600 13.5px/1.1 system-ui,-apple-system,Segoe UI,sans-serif;display:flex;align-items:center;gap:8px;cursor:pointer;box-shadow:0 10px 26px rgba(20,32,43,.28)}",
    ".wsc-fab:hover{background:#0E5A6B}",
    ".wsc-fab:focus-visible,.wsc-drawer button:focus-visible,.wsc-drawer input:focus-visible,.wsc-drawer select:focus-visible{outline:2px solid #0E5A6B;outline-offset:2px}",
    ".wsc-fab-count{background:#0E5A6B;color:#fff;border-radius:999px;padding:2px 8px;font-size:12px;font-variant-numeric:tabular-nums}",
    ".wsc-toast{position:fixed;left:50%;bottom:calc(68px + var(--wsc-note-h));transform:translateX(-50%);z-index:2147483005;background:#14202B;color:#fff;padding:10px 16px;border-radius:6px;font:500 13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.22);max-width:90vw;text-align:center;opacity:0;pointer-events:none;transition:opacity 180ms ease}",
    ".wsc-toast.is-on{opacity:1}",
    ".wsc-backdrop{position:fixed;inset:0;background:rgba(20,32,43,.45);z-index:2147483010;display:none;justify-content:flex-end}",
    ".wsc-backdrop.is-open{display:flex}",
    ".wsc-drawer,.wsc-drawer *{box-sizing:border-box}",
    ".wsc-drawer{width:min(420px,100vw);height:100vh;height:100dvh;background:#fff;color:#14202B;display:flex;flex-direction:column;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:-12px 0 36px rgba(0,0,0,.2)}",
    ".wsc-head{padding:16px 18px;border-bottom:1px solid #D5DCE3;display:flex;justify-content:space-between;align-items:center;gap:12px}",
    ".wsc-head h3{margin:0;font-size:16px;font-weight:700;color:#14202B}",
    ".wsc-demo-pill{display:inline-block;margin-top:3px;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#0E5A6B;background:#E8F1F3;padding:2px 7px;border-radius:3px}",
    ".wsc-close{background:#F4F6F8;color:#14202B;border:1px solid #D5DCE3;border-radius:4px;min-width:32px;min-height:32px;padding:5px 10px;cursor:pointer;font-weight:700}",
    ".wsc-body{flex:1;overflow:auto;padding:16px 18px}",
    ".wsc-empty{color:#4F5D6B;text-align:center;padding:36px 12px}",
    ".wsc-item{display:grid;grid-template-columns:56px 1fr auto;gap:12px;align-items:start;padding:12px 0;border-bottom:1px solid #EBEEF2}",
    ".wsc-item img{width:56px;height:56px;object-fit:cover;border-radius:4px;background:#F4F6F8;border:1px solid #EBEEF2}",
    ".wsc-item-name{font-weight:600;font-size:13.5px;color:#14202B;margin:0 0 2px}",
    ".wsc-item-var{font-size:12px;color:#4F5D6B;margin:0 0 3px}",
    ".wsc-item-price{font-size:12.5px;color:#4F5D6B;font-variant-numeric:tabular-nums}",
    ".wsc-qty{display:flex;align-items:center;gap:6px;margin-top:6px}",
    ".wsc-qty button{min-width:28px;min-height:28px;border:1px solid #D5DCE3;background:#F4F6F8;color:#14202B;border-radius:3px;cursor:pointer;font-weight:700;padding:0;line-height:1}",
    ".wsc-rm{background:none;border:0;color:#9A3B26;cursor:pointer;font-size:12px;padding:4px 6px;text-decoration:underline}",
    ".wsc-foot{border-top:1px solid #D5DCE3;padding:14px 18px calc(14px + env(safe-area-inset-bottom,0px));background:#F4F6F8}",
    ".wsc-row{display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:5px;font-variant-numeric:tabular-nums}",
    ".wsc-row.total{font-weight:700;font-size:15px;padding-top:6px;margin-top:6px;border-top:1px solid #D5DCE3}",
    ".wsc-field{display:block;margin:10px 0 6px;font-size:12.5px;font-weight:600;color:#14202B}",
    ".wsc-input,.wsc-select{width:100%;padding:8px 10px;border:1px solid #D5DCE3;border-radius:4px;font:16px system-ui,-apple-system,Segoe UI,sans-serif;background:#fff;color:#14202B}",
    ".wsc-pay-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:6px 0 10px}",
    ".wsc-pay-opt{border:1px solid #D5DCE3;background:#fff;color:#14202B;border-radius:4px;padding:8px 8px;font-size:12.5px;font-weight:600;cursor:pointer;text-align:center}",
    ".wsc-pay-opt.is-active{border-color:#0E5A6B;background:#E8F1F3;color:#0E5A6B}",
    ".wsc-btn{width:100%;padding:10px 14px;border:0;border-radius:4px;background:#0E5A6B;color:#fff;font:600 14px system-ui,-apple-system,Segoe UI,sans-serif;cursor:pointer;margin-top:8px}",
    ".wsc-btn:hover{background:#093F4B}",
    ".wsc-btn--ghost{background:#fff;color:#14202B;border:1px solid #D5DCE3}",
    ".wsc-btn--ghost:hover{background:#EBEEF2}",
    ".wsc-receipt{background:#E8F1F3;border-left:3px solid #0E5A6B;padding:14px;border-radius:4px;margin:10px 0}",
    ".wsc-receipt h4{margin:0 0 6px;color:#0E5A6B;font-size:15px}",
    ".wsc-note-sm{font-size:11.5px;color:#4F5D6B;margin:8px 0 0;line-height:1.4}",
    ".wsc-warn{color:#9A3B26;font-size:12px;margin:6px 0 0;font-weight:600}",
    "html body .nori-rich-footer h4,html body .nori-rich-footer .nori-footer-heading{color:#FFFFFF !important}",
    "html body .nori-rich-footer p,html body .nori-rich-footer .nori-footer-desc{color:#CBD5E1 !important}",
    "@media(max-width:768px){html:has(.b-glass-nav),body:has(.b-glass-nav){overflow-x:hidden !important;max-width:100vw !important}html body .b-glass-nav .header-inner{flex-wrap:wrap !important;gap:10px !important;padding:10px 14px !important;max-width:100% !important}html body .b-glass-nav .main-navigation{max-width:100% !important}html body .b-glass-nav .main-navigation ul.fallback-menu{flex-wrap:wrap !important;gap:8px 14px !important;font-size:13px !important}html body .b-glass-nav .header-actions{flex-wrap:wrap !important;gap:8px !important;width:100% !important;max-width:100% !important;justify-content:space-between !important}html body .b-glass-nav .search-bar,html body .b-glass-nav .search-bar form{width:100% !important;max-width:100% !important;min-width:0 !important}body:has(.b-glass-nav) img.zoomImg{max-width:100% !important}}",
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
  fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = '<span>Demo Cart</span><span class="wsc-fab-count" id="wsc-count">0</span>';
  document.body.appendChild(fab);

  var backdrop = document.createElement("div");
  backdrop.className = "wsc-backdrop";
  backdrop.innerHTML = [
    '<aside class="wsc-drawer" role="dialog" aria-modal="true" aria-labelledby="wsc-title">',
    '  <div class="wsc-head">',
    '    <div><h3 id="wsc-title">' + esc(STORE_LABEL) + ' Cart</h3><span class="wsc-demo-pill">Demo checkout only</span></div>',
    '    <button type="button" class="wsc-close" id="wsc-close" aria-label="Close cart">&times;</button>',
    '  </div>',
    '  <div class="wsc-body" id="wsc-body"></div>',
    '  <div class="wsc-foot" id="wsc-foot"></div>',
    '</aside>',
  ].join("");
  document.body.appendChild(backdrop);

  var drawerEl = backdrop.querySelector(".wsc-drawer");
  var drawerOpen = false;
  var viewMode = "cart"; // cart | checkout | receipt
  var selectedPay = "bKash";
  var deliveryZone = "dhaka";
  var customerName = "";
  var customerPhone = "";
  var lastReceipt = null;
  var lastTrigger = null;
  var prevBodyOverflow = "";

  function captureCustomerInputs() {
    var n = document.getElementById("wsc-name");
    var ph = document.getElementById("wsc-phone");
    if (n) customerName = n.value;
    if (ph) customerPhone = ph.value;
  }

  function renderBadge(items) {
    var count = items.reduce(function (s, x) { return s + clampQtyOrOne(x.qty); }, 0);
    var el = document.getElementById("wsc-count");
    if (el) el.textContent = String(count);
    // Sync theme cart badges if present
    document.querySelectorAll(".cart-contents .count, .header-cart-count, .shop-cart-count").forEach(function (b) {
      b.textContent = String(count);
    });
  }

  function totals(items) {
    var sub = items.reduce(function (s, x) { return s + (Number(x.price) || 0) * clampQtyOrOne(x.qty); }, 0);
    var fee = items.length ? (deliveryZone === "dhaka" ? 60 : 120) : 0;
    return { sub: sub, fee: fee, grand: sub + fee };
  }

  function getFocusKey(el) {
    if (!el || !drawerEl.contains(el)) return null;
    if (el.id) return { type: "id", value: el.id };
    if (el.dataset) {
      if (el.dataset.inc) return { type: "inc", value: el.dataset.inc };
      if (el.dataset.dec) return { type: "dec", value: el.dataset.dec };
      if (el.dataset.rm) return { type: "rm", value: el.dataset.rm };
      if (el.dataset.pay) return { type: "pay", value: el.dataset.pay };
    }
    return null;
  }

  function restoreFocusKey(key) {
    if (!drawerOpen || !key) return;
    var target = null;
    if (key.type === "id") {
      target = document.getElementById(key.value);
    } else {
      var attr = "data-" + key.type;
      var nodes = drawerEl.querySelectorAll("[" + attr + "]");
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].getAttribute(attr) === key.value) {
          target = nodes[i];
          break;
        }
      }
    }
    if (target && typeof target.focus === "function") {
      target.focus();
    } else {
      var closeBtn = document.getElementById("wsc-close");
      if (closeBtn) closeBtn.focus();
    }
  }

  function renderDrawer() {
    var body = document.getElementById("wsc-body");
    var foot = document.getElementById("wsc-foot");
    var prevScroll = body ? body.scrollTop : 0;
    var focusKey = getFocusKey(document.activeElement);
    var items = loadCart();
    var storageNote = storageFailed
      ? '<p class="wsc-warn">Browser storage is unavailable — cart changes apply to this page only.</p>'
      : "";

    if (viewMode === "receipt" && lastReceipt) {
      var rCount = parseStrictQty(lastReceipt.count);
      body.innerHTML =
        '<div class="wsc-receipt">' +
        '<h4>Demo order placed: ' + esc(lastReceipt.code) + '</h4>' +
        '<p style="margin:0 0 6px"><strong>Payment method:</strong> ' + esc(lastReceipt.pay) + '<br>' +
        '<strong>Customer:</strong> ' + esc(lastReceipt.name) + '<br>' +
        '<strong>Total:</strong> ' + esc(fmtBDT(lastReceipt.total)) + ' (' + esc(String(rCount)) + ' item' + (rCount === 1 ? '' : 's') + ')</p>' +
        '<p class="wsc-note-sm">No real payment was charged and no order was transmitted. This simulates the storefront checkout flow client-side.</p>' +
        '</div>';
      foot.innerHTML = '<button type="button" class="wsc-btn" id="wsc-done">Continue browsing</button>' + storageNote;
      restoreFocusKey(focusKey);
      return;
    }

    if (!items.length) {
      body.innerHTML = '<div class="wsc-empty"><p style="margin:0 0 8px;font-weight:600;color:#14202B">Your demo cart is empty.</p><p style="margin:0">Click <strong>Add to cart</strong> on any product to try the checkout flow.</p></div>';
      foot.innerHTML = '<p class="wsc-note-sm" style="margin:0">Stored locally in your browser. No backend or real orders.</p>' + storageNote;
      restoreFocusKey(focusKey);
      return;
    }

    var t = totals(items);
    if (viewMode === "checkout") {
      var payOpts = ["bKash", "Nagad", "Rocket", "Cash on Delivery"].map(function (m) {
        var active = selectedPay === m;
        return '<button type="button" class="wsc-pay-opt' + (active ? ' is-active' : '') + '" data-pay="' + esc(m) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(m) + '</button>';
      }).join("");
      body.innerHTML =
        '<form id="wsc-checkout-form">' +
        '<label class="wsc-field" for="wsc-name">Full name</label>' +
        '<input class="wsc-input" id="wsc-name" type="text" autocomplete="name" maxlength="100" required value="' + esc(customerName) + '" placeholder="e.g. Demo Customer">' +
        '<label class="wsc-field" for="wsc-phone">Phone (demo)</label>' +
        '<input class="wsc-input" id="wsc-phone" type="tel" autocomplete="tel" maxlength="30" required value="' + esc(customerPhone) + '" placeholder="01700-000000">' +
        '<label class="wsc-field" for="wsc-zone">Delivery area</label>' +
        '<select class="wsc-select" id="wsc-zone">' +
        '<option value="dhaka"' + (deliveryZone === "dhaka" ? " selected" : "") + '>Inside Dhaka (' + esc(fmtBDT(60)) + ')</option>' +
        '<option value="outside"' + (deliveryZone === "outside" ? " selected" : "") + '>Outside Dhaka (' + esc(fmtBDT(120)) + ')</option>' +
        '</select>' +
        '<span class="wsc-field">Payment method</span>' +
        '<div class="wsc-pay-grid" role="group" aria-label="Payment method">' + payOpts + '</div>' +
        '<p class="wsc-note-sm">Demo simulation only — no payment gateway is called and no data leaves your browser.</p>' +
        '</form>';
      foot.innerHTML =
        '<div class="wsc-row"><span>Subtotal</span><span>' + esc(fmtBDT(t.sub)) + '</span></div>' +
        '<div class="wsc-row"><span>Delivery (' + (deliveryZone === "dhaka" ? "Inside Dhaka" : "Outside Dhaka") + ')</span><span>' + esc(fmtBDT(t.fee)) + '</span></div>' +
        '<div class="wsc-row total"><span>Total</span><span>' + esc(fmtBDT(t.grand)) + '</span></div>' +
        '<button type="submit" form="wsc-checkout-form" class="wsc-btn">Place demo order (' + esc(selectedPay) + ')</button>' +
        '<button type="button" class="wsc-btn wsc-btn--ghost" id="wsc-back">Back to cart</button>' +
        storageNote;
      body.scrollTop = prevScroll;
      restoreFocusKey(focusKey);
      return;
    }

    body.innerHTML = items.map(function (item) {
      var imgSrc = sanitizeUrl(item.img);
      var imgTag = imgSrc
        ? '<img src="' + esc(imgSrc) + '" alt="">'
        : '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="">';
      var priceStr = item.price ? esc(fmtBDT(item.price)) : "Demo item";
      var qtyNum = clampQtyOrOne(item.qty);
      var varLine = item.variant ? '<p class="wsc-item-var">' + esc(item.variant) + '</p>' : "";
      return (
        '<div class="wsc-item">' +
        imgTag +
        '<div>' +
        '<p class="wsc-item-name">' + esc(item.name) + '</p>' +
        varLine +
        '<div class="wsc-item-price">' + priceStr + '</div>' +
        '<div class="wsc-qty">' +
        '<button type="button" data-dec="' + esc(item.id) + '" aria-label="Decrease quantity">&minus;</button>' +
        '<span>' + esc(String(qtyNum)) + '</span>' +
        '<button type="button" data-inc="' + esc(item.id) + '" aria-label="Increase quantity">+</button>' +
        '</div>' +
        '</div>' +
        '<button type="button" class="wsc-rm" data-rm="' + esc(item.id) + '">Remove</button>' +
        '</div>'
      );
    }).join("");

    var feeLabel = deliveryZone === "dhaka" ? "Est. delivery (Inside Dhaka)" : "Est. delivery (Outside Dhaka)";
    foot.innerHTML =
      '<div class="wsc-row"><span>Subtotal</span><span>' + esc(fmtBDT(t.sub)) + '</span></div>' +
      '<div class="wsc-row"><span>' + feeLabel + '</span><span>' + esc(fmtBDT(t.fee)) + '</span></div>' +
      '<div class="wsc-row total"><span>Total</span><span>' + esc(fmtBDT(t.grand)) + '</span></div>' +
      '<button type="button" class="wsc-btn" id="wsc-go-checkout">Demo checkout</button>' +
      '<button type="button" class="wsc-btn wsc-btn--ghost" id="wsc-clear">Clear cart</button>' +
      '<p class="wsc-note-sm">Static site archive — cart runs locally in your browser.</p>' +
      storageNote;
    body.scrollTop = prevScroll;
    restoreFocusKey(focusKey);
  }

  function openDrawer(mode, triggerEl) {
    lastTrigger = triggerEl || document.activeElement || fab;
    viewMode = mode || "cart";
    if (!drawerOpen) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    drawerOpen = true;
    document.body.classList.add("wsc-drawer-open");
    backdrop.classList.add("is-open");
    fab.setAttribute("aria-expanded", "true");
    renderDrawer();
    var closeBtn = document.getElementById("wsc-close");
    if (closeBtn) closeBtn.focus();
  }

  function closeDrawer() {
    if (!drawerOpen) return;
    drawerOpen = false;
    document.body.classList.remove("wsc-drawer-open");
    backdrop.classList.remove("is-open");
    fab.setAttribute("aria-expanded", "false");
    document.body.style.overflow = prevBodyOverflow;
    var target = lastTrigger && document.contains(lastTrigger) ? lastTrigger : fab;
    if (target && typeof target.focus === "function") target.focus();
    lastTrigger = null;
  }

  fab.addEventListener("click", function () { openDrawer("cart", fab); });
  backdrop.addEventListener("click", function (e) {
    if (e.target === backdrop) { closeDrawer(); return; }
    var el = e.target && e.target.closest ? e.target.closest("button, [data-inc], [data-dec], [data-rm], [data-pay]") : e.target;
    if (!el) return;
    if (el.id === "wsc-close" || el.id === "wsc-done") { closeDrawer(); return; }
    if (el.id === "wsc-go-checkout") { viewMode = "checkout"; renderDrawer(); return; }
    if (el.id === "wsc-back") { captureCustomerInputs(); viewMode = "cart"; renderDrawer(); return; }
    if (el.id === "wsc-clear") { saveCart([]); renderDrawer(); return; }
    if (el.dataset && el.dataset.inc) { updateQty(el.dataset.inc, 1); return; }
    if (el.dataset && el.dataset.dec) { updateQty(el.dataset.dec, -1); return; }
    if (el.dataset && el.dataset.rm) { removeItem(el.dataset.rm); return; }
    if (el.dataset && el.dataset.pay) { captureCustomerInputs(); selectedPay = el.dataset.pay; renderDrawer(); return; }
  });

  backdrop.addEventListener("change", function (e) {
    if (e.target && e.target.id === "wsc-zone") {
      captureCustomerInputs();
      deliveryZone = e.target.value === "outside" ? "outside" : "dhaka";
      renderDrawer();
    }
  });

  backdrop.addEventListener("submit", function (e) {
    if (e.target && e.target.id === "wsc-checkout-form") {
      e.preventDefault();
      e.stopPropagation();
      var items = loadCart();
      if (!items.length) {
        viewMode = "cart";
        renderDrawer();
        return;
      }
      var nameEl = document.getElementById("wsc-name");
      var phoneEl = document.getElementById("wsc-phone");
      var nameVal = nameEl ? nameEl.value.trim() : "";
      var phoneVal = phoneEl ? phoneEl.value.trim() : "";
      if (nameEl) nameEl.setCustomValidity(nameVal ? "" : "Please enter a name.");
      if (phoneEl) phoneEl.setCustomValidity(phoneVal ? "" : "Please enter a phone number.");
      if (!nameVal) {
        if (nameEl && nameEl.reportValidity) nameEl.reportValidity();
        if (nameEl) nameEl.focus();
        return;
      }
      if (!phoneVal) {
        if (phoneEl && phoneEl.reportValidity) phoneEl.reportValidity();
        if (phoneEl) phoneEl.focus();
        return;
      }
      var t = totals(items);
      var count = items.reduce(function (s, x) { return s + clampQtyOrOne(x.qty); }, 0);
      lastReceipt = {
        code: "DEMO-" + Math.floor(1000 + Math.random() * 9000),
        name: nameVal,
        pay: selectedPay,
        total: t.grand,
        count: count,
      };
      customerName = "";
      customerPhone = "";
      saveCart([]);
      viewMode = "receipt";
      renderDrawer();
      var doneBtn = document.getElementById("wsc-done");
      if (doneBtn) doneBtn.focus();
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if (!drawerOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeDrawer();
      return;
    }
    if (e.key === "Tab") {
      var focusables = Array.prototype.slice.call(drawerEl.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (!drawerEl.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Cross-tab & bfcache cart sync
  window.addEventListener("storage", function (e) {
    if (e.key === CART_KEY || e.key === null) {
      var items = loadCart();
      renderBadge(items);
      if (drawerOpen) renderDrawer();
    }
  });
  window.addEventListener("pageshow", function () {
    var items = loadCart();
    renderBadge(items);
    if (drawerOpen) renderDrawer();
  });

  function isVariationSelectionNeeded(el) {
    if (!el || !el.classList) return false;
    return el.classList.contains("wc-variation-selection-needed")
      || el.classList.contains("disabled")
      || el.getAttribute("aria-disabled") === "true"
      || !!el.disabled;
  }

  // Intercept Add to Cart, Wishlist, and Cart/Checkout links
  document.addEventListener("click", function (event) {
    if (!event.target || !event.target.closest) return;
    if (event.target.closest(".wsc-drawer, .wsc-fab")) return;

    var addBtn = event.target.closest(ADD_SELECTOR);
    if (addBtn) {
      var isSingleBtn = addBtn.classList.contains("single_add_to_cart_button") || !!addBtn.closest("form.cart");
      if (!isSingleBtn && addBtn.classList.contains("product_type_variable")) {
        // Let visitors navigate to the product page to pick options/variants.
        return;
      }
      if (isSingleBtn && isVariationSelectionNeeded(addBtn)) {
        event.preventDefault();
        event.stopPropagation();
        showToast("Please choose a product option first.");
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      addItem(extractItem(addBtn));
      return;
    }

    var wishBtn = event.target.closest(WISH_SELECTOR);
    if (wishBtn) {
      event.preventDefault();
      event.stopPropagation();
      announce("Wishlist requires a live WordPress account. Use the Demo Cart button to test ordering.", false);
      return;
    }

    var cartLink = event.target.closest(CART_OPEN_SELECTOR);
    if (cartLink) {
      event.preventDefault();
      event.stopPropagation();
      var href = cartLink.getAttribute("href") || "";
      openDrawer(href.indexOf("checkout") > -1 ? "checkout" : "cart", cartLink);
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
      if (isVariationSelectionNeeded(btn)) {
        showToast("Please choose a product option first.");
        return;
      }
      addItem(extractItem(btn));
      return;
    }

    var message = "Static archive \u2014 this form needs the WordPress server, so it cannot submit.";
    if (form.matches('[role="search"], .search-form, .woocommerce-product-search')) {
      message = "Static archive \u2014 search needs the WordPress server. Browse by shop or category instead.";
    } else if (form.classList.contains("wpcf7-form") || form.classList.contains("um-form")) {
      message = "Static archive \u2014 this form cannot send. Email mahinahmed923@gmail.com instead.";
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

  syncNoteOffset();
  window.addEventListener("resize", syncNoteOffset);
  if (note && window.ResizeObserver) {
    new ResizeObserver(syncNoteOffset).observe(note);
  }
  renderBadge(loadCart());
  sweep();
  [400, 1200, 2500].forEach(function (delay) {
    setTimeout(function () {
      syncNoteOffset();
      sweep();
    }, delay);
  });
})();
