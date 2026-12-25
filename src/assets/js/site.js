(function () {
  var button = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (button && nav) {
    button.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      button.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && nav.classList.contains("is-open")) {
        nav.classList.remove("is-open");
        button.setAttribute("aria-expanded", "false");
        button.focus();
      }
    });
  }

  var storageKey = "did_affiliate_tracking";
  var pageParams = new URLSearchParams(window.location.search);
  var incoming = {
    sub1: pageParams.get("sub1") || pageParams.get("gclid") || "",
    sub2: pageParams.get("sub2") || pageParams.get("keyword") || "",
    sub3: pageParams.get("sub3") || pageParams.get("campaignid") || pageParams.get("utm_campaign") || "",
    sub4: pageParams.get("sub4") || pageParams.get("adgroupid") || "",
    sub5: pageParams.get("sub5") || pageParams.get("creative") || pageParams.get("utm_content") || ""
  };
  var saved = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
  } catch (error) {
    saved = {};
  }
  var tracking = {
    sub1: incoming.sub1 || saved.sub1 || "",
    sub2: incoming.sub2 || saved.sub2 || "",
    sub3: incoming.sub3 || saved.sub3 || "",
    sub4: incoming.sub4 || saved.sub4 || "",
    sub5: incoming.sub5 || saved.sub5 || ""
  };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(tracking));
  } catch (error) {
    /* The current page can still append what it already has. */
  }

  document.querySelectorAll('a.affiliate-link[href*="clickrtrckr.com"], a.affiliate-link[href*="clickomundo.com"], a.affiliate-link[href*="treejammer.com"], a.affiliate-link[href*="tricklyn.com"], a.affiliate-link[href*="flatmountains.com"], a.affiliate-link[href*="pixlbonk.com"]').forEach(function (link) {
    var href = link.getAttribute("href");
    var extra = [];
    Object.keys(tracking).forEach(function (key) {
      if (tracking[key] && href.indexOf(key + "=") === -1) {
        extra.push(encodeURIComponent(key) + "=" + encodeURIComponent(tracking[key]));
      }
    });
    if (extra.length) {
      link.setAttribute("href", href + (href.indexOf("?") === -1 ? "?" : "&") + extra.join("&"));
    }
    link.addEventListener("click", function () {
      if (typeof window.gtag === "function") {
        window.gtag("event", "affiliate_outbound_click", {
          link_url: link.href,
          product_name: link.getAttribute("data-product") || "",
          transport_type: "beacon"
        });
      }
    });
  });

  // Video facade (fix 2026-12-25): the facade is a plain link to YouTube
  // for no-JS readers, but with JS the click must play inline inside the
  // article instead of sending the visitor to YouTube. The iframe only
  // loads on click (light embed) and rel=0 keeps related videos to the
  // channel's own uploads.
  document.querySelectorAll(".yt-facade a[data-yt], a.yt-play[data-yt]").forEach(function (link) {
    link.addEventListener("click", function (event) {
      var id = link.getAttribute("data-yt");
      if (!id) return;
      event.preventDefault();
      var box = link.closest ? link.closest(".yt-facade") : null;
      if (!box) box = link.parentElement;
      if (!box) return;
      var iframe = document.createElement("iframe");
      iframe.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?autoplay=1&playsinline=1&rel=0";
      iframe.title = link.getAttribute("aria-label") || "Video";
      iframe.setAttribute("allow", "accelerometer; autoplay; encrypted-media; picture-in-picture; web-share");
      iframe.setAttribute("allowfullscreen", "");
      iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      iframe.style.width = "100%";
      iframe.style.height = "100%";
      iframe.style.border = "0";
      iframe.style.display = "block";
      box.textContent = "";
      box.appendChild(iframe);
    });
  });

})();

