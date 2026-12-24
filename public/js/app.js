(function () {
  'use strict';

  // Mobile nav drawer toggle
  var menuBtn = document.getElementById('mobile-menu-toggle');
  var mobileNav = document.getElementById('mobile-nav');
  if (menuBtn && mobileNav) {
    menuBtn.addEventListener('click', function () {
      var expanded = menuBtn.getAttribute('aria-expanded') === 'true';
      menuBtn.setAttribute('aria-expanded', String(!expanded));
      mobileNav.classList.toggle('hidden');
    });
  }

  // Anti-bot lightweight JS proof calculation for protected forms
  function computeJsProof(token) {
    var hash = 2166136261;
    var input = 'cms:' + token + ':ro';
    for (var i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash.toString(36);
  }

  var sigInputs = document.querySelectorAll('input[name="_bot_sig"]');
  sigInputs.forEach(function (sigEl) {
    var form = sigEl.form;
    if (!form) return;
    var jsEl = form.querySelector('input[name="_bot_js"]');
    if (jsEl && sigEl.value) {
      jsEl.value = computeJsProof(sigEl.value);
    }
  });

  // Live character counter on report textarea
  var commentInput = document.getElementById('comment-input');
  var commentCounter = document.getElementById('comment-counter');
  if (commentInput && commentCounter) {
    var updateCounter = function () {
      var len = commentInput.value.trim().length;
      commentCounter.textContent = len + ' / 500 caractere';
      if (len > 500 || (len > 0 && len < 10)) {
        commentCounter.className = 'text-xs font-medium text-amber-400 tabular-nums';
      } else {
        commentCounter.className = 'text-xs text-slate-400 tabular-nums';
      }
    };
    commentInput.addEventListener('input', updateCounter);
    updateCounter();
  }

  // Copy phone number button on /numar/:phone
  document.addEventListener('click', function (e) {
    var copyBtn = e.target.closest('[data-copy-phone]');
    if (copyBtn) {
      var phoneVal = copyBtn.getAttribute('data-copy-phone') || '';
      if (!phoneVal) return;
      var originalLabel = copyBtn.getAttribute('data-original-label') || copyBtn.textContent || 'Copiază numărul';
      copyBtn.setAttribute('data-original-label', originalLabel);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(phoneVal).then(function () {
          copyBtn.textContent = 'Copiat!';
          copyBtn.classList.add('text-emerald-300', 'border-emerald-700');
          setTimeout(function () {
            copyBtn.textContent = originalLabel;
            copyBtn.classList.remove('text-emerald-300', 'border-emerald-700');
          }, 1800);
        }).catch(function () {});
      }
      return;
    }

    // Quick-fill report preset chips on /numar/:phone
    var quickBtn = e.target.closest('[data-quick-verdict]');
    if (quickBtn) {
      var qVerdict = quickBtn.getAttribute('data-quick-verdict');
      var qCategory = quickBtn.getAttribute('data-quick-category');
      var qText = quickBtn.getAttribute('data-quick-text') || '';

      if (qVerdict) {
        var radio = document.querySelector('input[name="verdict"][value="' + qVerdict + '"]');
        if (radio) radio.checked = true;
      }
      if (qCategory) {
        var catSelect = document.getElementById('category-select');
        if (catSelect) catSelect.value = qCategory;
      }
      if (commentInput && qText) {
        var currentVal = commentInput.value.trim();
        var lastPreset = commentInput.getAttribute('data-last-preset') || '';
        if (!currentVal || currentVal === lastPreset) {
          commentInput.value = qText;
          commentInput.setAttribute('data-last-preset', qText);
          commentInput.dispatchEvent(new Event('input'));
        }
        commentInput.focus();
      }
    }
  });

  // Prefix filter on /prefixe page
  var prefixFilter = document.getElementById('prefix-filter');
  if (prefixFilter) {
    prefixFilter.addEventListener('input', function () {
      var q = prefixFilter.value.trim().toLowerCase();
      var rows = document.querySelectorAll('[data-prefix-row]');
      rows.forEach(function (row) {
        var text = (row.getAttribute('data-prefix-row') || '').toLowerCase();
        row.style.display = !q || text.indexOf(q) !== -1 ? '' : 'none';
      });
    });
  }

  // Upvote ("Util") & Flag ("Raportează comentariu") progressive handlers
  document.addEventListener('click', function (e) {
    var helpfulBtn = e.target.closest('[data-helpful-id]');
    if (helpfulBtn) {
      e.preventDefault();
      var reportId = helpfulBtn.getAttribute('data-helpful-id');
      if (helpfulBtn.disabled) return;
      helpfulBtn.disabled = true;

      fetch('/api/reports/' + encodeURIComponent(reportId) + '/helpful', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      })
        .then(function (r) {
          return r.json().then(function (data) {
            return { ok: r.ok, status: r.status, data: data };
          });
        })
        .then(function (res) {
          var countEl = helpfulBtn.querySelector('[data-helpful-count]');
          if (res.data && typeof res.data.helpfulCount === 'number' && countEl) {
            countEl.textContent = String(res.data.helpfulCount);
          }
          if (res.ok) {
            helpfulBtn.classList.add('text-blue-300', 'border-blue-500/60', 'bg-blue-950/60');
            helpfulBtn.setAttribute('aria-pressed', 'true');
          } else {
            var feedback = document.getElementById('vote-feedback-' + reportId);
            if (feedback && res.data && res.data.error) {
              feedback.textContent = res.data.error;
              feedback.classList.remove('hidden');
            }
          }
        })
        .catch(function () {
          helpfulBtn.disabled = false;
        });
      return;
    }

    var flagBtn = e.target.closest('[data-flag-id]');
    if (flagBtn) {
      e.preventDefault();
      var flagId = flagBtn.getAttribute('data-flag-id');
      if (flagBtn.disabled) return;
      flagBtn.disabled = true;

      fetch('/api/reports/' + encodeURIComponent(flagId) + '/flag', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      })
        .then(function (r) {
          return r.json().then(function (data) {
            return { ok: r.ok, data: data };
          });
        })
        .then(function (res) {
          var feedback = document.getElementById('vote-feedback-' + flagId);
          if (feedback) {
            feedback.textContent =
              (res.data && (res.data.message || res.data.error)) || 'Comentariul a fost semnalat.';
            feedback.classList.remove('hidden');
          }
          if (res.ok) {
            flagBtn.textContent = 'Raportat';
            flagBtn.classList.add('text-red-400');
          }
        })
        .catch(function () {
          flagBtn.disabled = false;
        });
    }
  });

  // ============================================================
  // Interactive Dark Leaflet Maps (#phone-map & #locator-map)
  // ============================================================
  function getRiskColor(riskLabel) {
    switch (riskLabel) {
      case 'sigur':
        return '#10b981';
      case 'suspect':
        return '#f59e0b';
      case 'spam':
        return '#f97316';
      case 'teapa':
        return '#ef4444';
      default:
        return '#3b82f6';
    }
  }

  function createPulseIcon(color) {
    return window.L.divIcon({
      className: '',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -10],
      html:
        '<div class="cms-map-pin" style="color:' +
        color +
        '"><span class="cms-map-pin-ring" style="background:' +
        color +
        '66"></span><span class="cms-map-pin-core" style="background:' +
        color +
        '"></span></div>',
    });
  }

  function addDarkTiles(map) {
    window.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri',
        maxZoom: 16,
      },
    ).addTo(map);
    window.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 16,
      },
    ).addTo(map);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  if (typeof window.L !== 'undefined') {
    // 1. Embedded phone page map
    var phoneMapEl = document.getElementById('phone-map');
    if (phoneMapEl) {
      var lat = parseFloat(phoneMapEl.getAttribute('data-lat') || '45.9432');
      var lng = parseFloat(phoneMapEl.getAttribute('data-lng') || '24.9668');
      var zoom = parseInt(phoneMapEl.getAttribute('data-zoom') || '6', 10);
      var radius = parseInt(phoneMapEl.getAttribute('data-radius') || '22000', 10);
      var label = phoneMapEl.getAttribute('data-label') || 'România';
      var sublabel = phoneMapEl.getAttribute('data-sublabel') || '';
      var color = getRiskColor(phoneMapEl.getAttribute('data-risk') || 'neutru');

      var pMap = window.L.map(phoneMapEl, { scrollWheelZoom: false }).setView([lat, lng], zoom);
      addDarkTiles(pMap);

      window.L.circle([lat, lng], {
        radius: radius,
        color: color,
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.14,
      }).addTo(pMap);

      window.L.marker([lat, lng], { icon: createPulseIcon(color) })
        .addTo(pMap)
        .bindPopup(
          '<div style="font-size:12px;line-height:1.5"><strong>' +
            escapeHtml(label) +
            '</strong><br/><span style="color:#94a3b8">' +
            escapeHtml(sublabel) +
            '</span></div>',
        )
        .openPopup();
    }

    // 2. Full /locator interactive map
    var locatorMapEl = document.getElementById('locator-map');
    if (locatorMapEl) {
      var hasTarget = locatorMapEl.getAttribute('data-has-target') === '1';
      var lLat = parseFloat(locatorMapEl.getAttribute('data-lat') || '45.9432');
      var lLng = parseFloat(locatorMapEl.getAttribute('data-lng') || '24.9668');
      var lZoom = parseInt(locatorMapEl.getAttribute('data-zoom') || '6', 10);
      var lRadius = parseInt(locatorMapEl.getAttribute('data-radius') || '0', 10);
      var lLabel = locatorMapEl.getAttribute('data-label') || '';
      var lSublabel = locatorMapEl.getAttribute('data-sublabel') || '';
      var lColor = getRiskColor(locatorMapEl.getAttribute('data-risk') || 'neutru');

      var lMap = window.L.map(locatorMapEl, { scrollWheelZoom: true }).setView([lLat, lLng], lZoom);
      addDarkTiles(lMap);

      var activeLayer = window.L.layerGroup().addTo(lMap);

      function focusLocation(tLat, tLng, tZoom, tRadius, tTitle, tSub, tColor) {
        activeLayer.clearLayers();
        if (tRadius > 0) {
          window.L.circle([tLat, tLng], {
            radius: tRadius,
            color: tColor,
            weight: 1.5,
            fillColor: tColor,
            fillOpacity: 0.16,
          }).addTo(activeLayer);
        }
        window.L.marker([tLat, tLng], { icon: createPulseIcon(tColor) })
          .addTo(activeLayer)
          .bindPopup(
            '<div style="font-size:12px;line-height:1.5"><strong>' +
              escapeHtml(tTitle) +
              '</strong><br/><span style="color:#94a3b8">' +
              escapeHtml(tSub) +
              '</span></div>',
          )
          .openPopup();
        lMap.flyTo([tLat, tLng], tZoom, { duration: 0.7 });
      }

      if (hasTarget) {
        focusLocation(lLat, lLng, lZoom, lRadius, lLabel, lSublabel, lColor);
      }

      // Plot reported county spam pins
      var heatmapScript = document.getElementById('locator-heatmap-data');
      var countiesScript = document.getElementById('locator-counties-data');
      var heatmap = [];
      var allCounties = [];
      try {
        heatmap = heatmapScript ? JSON.parse(heatmapScript.textContent || '[]') : [];
        allCounties = countiesScript ? JSON.parse(countiesScript.textContent || '[]') : [];
      } catch (_err) {
        heatmap = [];
      }

      if (heatmap.length > 0) {
        heatmap.forEach(function (pt) {
          var pinColor = pt.avgRisk >= 65 ? '#ef4444' : pt.avgRisk >= 45 ? '#f59e0b' : '#3b82f6';
          window.L.circleMarker([pt.lat, pt.lng], {
            radius: Math.min(18, 6 + Math.sqrt(pt.totalReports || 1) * 3),
            color: pinColor,
            weight: 1.5,
            fillColor: pinColor,
            fillOpacity: 0.45,
          })
            .addTo(lMap)
            .bindPopup(
              '<div style="font-size:12px;line-height:1.5"><strong>' +
                escapeHtml(pt.city + ', jud. ' + pt.county) +
                '</strong><br/><span style="color:#94a3b8">Prefixe: ' +
                escapeHtml(pt.code2 + ' / ' + pt.code3) +
                '</span><br/>Numere: <strong>' +
                pt.numbersCount +
                '</strong> · Raportări: <strong>' +
                pt.totalReports +
                '</strong></div>',
            );
        });
      } else if (!hasTarget && allCounties.length > 0) {
        // Subtle county dots when DB is fresh so map looks rich and interactive immediately
        allCounties.forEach(function (c) {
          window.L.circleMarker([c.lat, c.lng], {
            radius: c.code2 === '021' ? 7 : 4.5,
            color: '#60a5fa',
            weight: 1,
            fillColor: '#3b82f6',
            fillOpacity: 0.55,
          })
            .addTo(lMap)
            .bindPopup(
              '<div style="font-size:12px;line-height:1.5"><strong>' +
                escapeHtml(c.city + ', jud. ' + c.county) +
                '</strong><br/><span style="color:#94a3b8">Prefixe fixe: ' +
                escapeHtml(c.code2 + ' / ' + c.code3) +
                ' (' +
                escapeHtml(c.region) +
                ')</span></div>',
            );
        });
      }

      // Sidebar county search + click-to-fly
      var countySearch = document.getElementById('locator-county-search');
      var countyBtns = document.querySelectorAll('[data-fly-county]');
      if (countySearch) {
        countySearch.addEventListener('input', function () {
          var q = countySearch.value.trim().toLowerCase();
          countyBtns.forEach(function (btn) {
            var txt = (btn.getAttribute('data-search-text') || '').toLowerCase();
            btn.style.display = !q || txt.indexOf(q) !== -1 ? '' : 'none';
          });
        });
      }
      countyBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cLat = parseFloat(btn.getAttribute('data-lat') || '45.9432');
          var cLng = parseFloat(btn.getAttribute('data-lng') || '24.9668');
          var cTitle = btn.getAttribute('data-title') || '';
          var cSub = btn.getAttribute('data-sub') || '';
          focusLocation(cLat, cLng, 10, 22000, cTitle, cSub, '#3b82f6');
        });
      });
    }
  }

  // ============================================================
  // Site Ads: Dismiss persistence, click tracking & Floating Movers
  // ============================================================
  var adBoxes = document.querySelectorAll('[data-ad-box]');
  adBoxes.forEach(function (box) {
    var adId = box.getAttribute('data-ad-box');
    try {
      if (adId && sessionStorage.getItem('cms_ad_closed_' + adId) === '1') {
        box.remove();
      }
    } catch (_err) {}
  });

  document.addEventListener('click', function (e) {
    var dismissBtn = e.target.closest('[data-dismiss-ad]');
    if (dismissBtn) {
      var dId = dismissBtn.getAttribute('data-dismiss-ad');
      var container = dismissBtn.closest('[data-ad-box]');
      if (container) container.remove();
      try {
        if (dId) sessionStorage.setItem('cms_ad_closed_' + dId, '1');
      } catch (_err) {}
      return;
    }

    var adLink = e.target.closest('[data-ad-click]');
    if (adLink) {
      var clickId = adLink.getAttribute('data-ad-click');
      if (clickId) {
        var clickUrl = '/api/ads/' + encodeURIComponent(clickId) + '/click';
        if (navigator.sendBeacon) {
          navigator.sendBeacon(clickUrl);
        } else {
          fetch(clickUrl, { method: 'POST', keepalive: true }).catch(function () {});
        }
      }
    }
  });

  // Smooth viewport-bouncing animation for floating mover ads ("reclame care se plimbă pe ecran")
  var floatingAds = document.querySelectorAll('[data-floating-ad="1"]');
  if (floatingAds.length > 0) {
    var reducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var speedMap = { slow: 42, normal: 85, fast: 155 }; // px per second
    var margin = 12;

    floatingAds.forEach(function (el) {
      var idx = parseInt(el.getAttribute('data-floating-index') || '0', 10);
      var speedKey = el.getAttribute('data-floating-speed') || 'normal';
      var speed = speedMap[speedKey] || speedMap.normal;

      var vw = window.innerWidth;
      var vh = window.innerHeight;
      var rect = el.getBoundingClientRect();
      var w = rect.width || 272;
      var h = rect.height || 150;

      if (reducedMotion) {
        el.style.transform =
          'translate3d(' +
          Math.max(margin, vw - w - margin) +
          'px, ' +
          Math.max(margin, vh - h - margin - idx * (h + 12)) +
          'px, 0)';
        return;
      }

      var maxX = Math.max(margin, vw - w - margin);
      var maxY = Math.max(margin, vh - h - margin);
      var x = idx % 2 === 0 ? Math.min(maxX, 24 + idx * 90) : Math.max(margin, maxX - 24 - idx * 60);
      var y = Math.min(maxY, 84 + idx * 70);
      var vx = (idx % 2 === 0 ? 1 : -1) * speed;
      var vy = (idx % 3 === 0 ? 1 : -1) * (speed * 0.72);
      var paused = false;
      var lastTs = performance.now();

      el.addEventListener('mouseenter', function () {
        paused = true;
      });
      el.addEventListener('mouseleave', function () {
        paused = false;
        lastTs = performance.now();
      });
      el.addEventListener('focusin', function () {
        paused = true;
      });
      el.addEventListener('focusout', function () {
        paused = false;
        lastTs = performance.now();
      });

      el.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0)';

      function tick(now) {
        if (!document.body.contains(el)) return;
        var dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;

        if (!paused && !document.hidden) {
          var curRect = el.getBoundingClientRect();
          var curW = curRect.width || w;
          var curH = curRect.height || h;
          var curMaxX = Math.max(margin, window.innerWidth - curW - margin);
          var curMaxY = Math.max(margin, window.innerHeight - curH - margin);

          x += vx * dt;
          y += vy * dt;

          if (x <= margin) {
            x = margin;
            vx = Math.abs(vx);
          } else if (x >= curMaxX) {
            x = curMaxX;
            vx = -Math.abs(vx);
          }

          if (y <= margin + 56) {
            y = margin + 56;
            vy = Math.abs(vy);
          } else if (y >= curMaxY) {
            y = curMaxY;
            vy = -Math.abs(vy);
          }

          el.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0)';
        }

        window.requestAnimationFrame(tick);
      }

      window.requestAnimationFrame(tick);
    });
  }
})();
