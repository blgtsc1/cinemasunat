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

  // ============================================================
  // Header "Utilitare" Dropdown Menu (Desktop)
  // ============================================================
  var utilBtn = document.getElementById('util-menu-btn');
  var utilPanel = document.getElementById('util-menu-panel');
  if (utilBtn && utilPanel) {
    utilBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = utilBtn.getAttribute('aria-expanded') === 'true';
      utilBtn.setAttribute('aria-expanded', String(!open));
      utilPanel.classList.toggle('hidden');
    });
    document.addEventListener('click', function (e) {
      if (!utilPanel.classList.contains('hidden') && !utilPanel.contains(e.target) && e.target !== utilBtn) {
        utilPanel.classList.add('hidden');
        utilBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !utilPanel.classList.contains('hidden')) {
        utilPanel.classList.add('hidden');
        utilBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ============================================================
  // International Prefixes Filter (/prefixe-internationale)
  // ============================================================
  var intlFilter = document.getElementById('intl-filter');
  if (intlFilter) {
    intlFilter.addEventListener('input', function () {
      var q = intlFilter.value.trim().toLowerCase();
      var cards = document.querySelectorAll('[data-intl-card]');
      cards.forEach(function (card) {
        var hay = card.getAttribute('data-intl-card') || '';
        card.style.display = !q || hay.indexOf(q) !== -1 ? '' : 'none';
      });
    });
  }

  // ============================================================
  // Official Numbers Search & Category Filter (/numere-oficiale)
  // ============================================================
  var officialFilter = document.getElementById('official-filter');
  var officialCatBtns = document.querySelectorAll('[data-official-cat]');
  if (officialFilter || officialCatBtns.length > 0) {
    var activeOfficialCat = 'all';
    var applyOfficialFilters = function () {
      var q = officialFilter ? officialFilter.value.trim().toLowerCase() : '';
      var cards = document.querySelectorAll('[data-official-card]');
      cards.forEach(function (card) {
        var hay = card.getAttribute('data-official-card') || '';
        var cat = card.getAttribute('data-official-category') || '';
        var matchCat = activeOfficialCat === 'all' || cat === activeOfficialCat;
        var matchQuery = !q || hay.indexOf(q) !== -1;
        card.style.display = matchCat && matchQuery ? '' : 'none';
      });
    };

    if (officialFilter) {
      officialFilter.addEventListener('input', applyOfficialFilters);
    }
    officialCatBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeOfficialCat = btn.getAttribute('data-official-cat') || 'all';
        officialCatBtns.forEach(function (b) {
          var isSel = b === btn;
          b.className = isSel
            ? 'px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white cursor-pointer'
            : 'px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 cursor-pointer';
        });
        applyOfficialFilters();
      });
    });
  }

  // ============================================================
  // SMS / WhatsApp / Link Scam Analyzer (/verifica-sms)
  // ============================================================
  var smsForm = document.getElementById('sms-analyzer-form');
  var smsInput = document.getElementById('sms-input');
  var smsCharCount = document.getElementById('sms-char-count');
  var smsErrorBox = document.getElementById('sms-error-box');
  var smsResultBox = document.getElementById('sms-result-box');
  var smsSubmitBtn = document.getElementById('sms-submit-btn');
  var smsClearBtn = document.getElementById('sms-clear-btn');

  if (smsForm && smsInput && smsResultBox) {
    var updateSmsCount = function () {
      if (smsCharCount) smsCharCount.textContent = smsInput.value.length + ' / 2000';
    };
    smsInput.addEventListener('input', updateSmsCount);
    updateSmsCount();

    var renderSmsResult = function (data) {
      var bannerClasses =
        data.level === 'critic'
          ? 'border-red-700/80 bg-red-950/60 text-red-100'
          : data.level === 'ridicat'
            ? 'border-orange-700/80 bg-orange-950/60 text-orange-100'
            : data.level === 'mediu'
              ? 'border-amber-700/80 bg-amber-950/50 text-amber-100'
              : 'border-emerald-700/80 bg-emerald-950/50 text-emerald-100';
      var barColor =
        data.level === 'critic'
          ? 'bg-red-500'
          : data.level === 'ridicat'
            ? 'bg-orange-500'
            : data.level === 'mediu'
              ? 'bg-amber-400'
              : 'bg-emerald-500';

      var html =
        '<div class="rounded-2xl border p-6 ' +
        bannerClasses +
        '">' +
        '<div class="flex flex-wrap items-center justify-between gap-3">' +
        '<h2 class="text-lg font-extrabold text-white">' +
        escapeHtml(data.verdictTitle) +
        '</h2>' +
        '<span class="font-mono-num text-xl font-extrabold text-white">' +
        escapeHtml(String(data.score)) +
        '% risc</span>' +
        '</div>' +
        '<div class="mt-3 h-2 w-full rounded-full bg-black/40 overflow-hidden">' +
        '<div class="h-full rounded-full ' +
        barColor +
        '" style="width:' +
        Math.max(4, Number(data.score) || 0) +
        '%"></div></div>' +
        '<p class="mt-3 text-sm leading-relaxed">' +
        escapeHtml(data.verdictSummary) +
        '</p>' +
        '</div>';

      if (data.signals && data.signals.length > 0) {
        html +=
          '<div class="rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-3">' +
          '<h3 class="text-sm font-bold text-white">Semnale detectate (' +
          data.signals.length +
          ')</h3>';
        data.signals.forEach(function (sig) {
          var sBadge =
            sig.severity === 'critic'
              ? 'bg-red-950/80 text-red-300 border-red-800/70'
              : sig.severity === 'ridicat'
                ? 'bg-orange-950/80 text-orange-300 border-orange-800/70'
                : 'bg-amber-950/80 text-amber-300 border-amber-800/70';
          html +=
            '<div class="rounded-xl border border-slate-800 bg-[#0d1321] p-4">' +
            '<div class="flex flex-wrap items-center justify-between gap-2">' +
            '<p class="text-sm font-bold text-white">' +
            escapeHtml(sig.title) +
            '</p>' +
            '<span class="px-2 py-0.5 rounded border text-[11px] font-bold uppercase ' +
            sBadge +
            '">' +
            escapeHtml(sig.severity) +
            '</span></div>' +
            '<p class="mt-1.5 text-xs text-slate-300 leading-relaxed">' +
            escapeHtml(sig.detail) +
            '</p></div>';
        });
        html += '</div>';
      }

      if (data.phones && data.phones.length > 0) {
        html +=
          '<div class="rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-3">' +
          '<h3 class="text-sm font-bold text-white">Numere de telefon extrase din mesaj</h3>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">';
        data.phones.forEach(function (ph) {
          html +=
            '<a href="/numar/' +
            encodeURIComponent(ph.phone) +
            '" class="rounded-xl border border-slate-700 bg-[#0d1321] p-3.5 hover:border-blue-500/60 flex items-center justify-between gap-3">' +
            '<div><p class="font-mono-num text-sm font-bold text-blue-400">' +
            escapeHtml(ph.displayPhone) +
            '</p><p class="text-xs text-slate-400">' +
            escapeHtml(ph.riskTitle) +
            (ph.reportCount > 0 ? ' · ' + ph.reportCount + ' rap.' : '') +
            '</p></div><span class="text-xs font-semibold text-blue-400">Verifică &rarr;</span></a>';
        });
        html += '</div></div>';
      }

      if (data.nextSteps && data.nextSteps.length > 0) {
        html +=
          '<div class="rounded-2xl border border-slate-800 bg-[#111827] p-5">' +
          '<h3 class="text-sm font-bold text-white">Ce îți recomandăm să faci acum</h3>' +
          '<ul class="mt-2.5 space-y-2 text-xs sm:text-sm text-slate-300 list-disc list-inside leading-relaxed">';
        data.nextSteps.forEach(function (st) {
          html += '<li>' + escapeHtml(st) + '</li>';
        });
        html += '</ul></div>';
      }

      smsResultBox.innerHTML = html;
      smsResultBox.classList.remove('hidden');
    };

    var runSmsAnalysis = function () {
      var textVal = smsInput.value.trim();
      if (smsErrorBox) smsErrorBox.classList.add('hidden');
      if (textVal.length < 5) {
        if (smsErrorBox) {
          smsErrorBox.textContent = 'Introdu cel puțin 5 caractere pentru analiză.';
          smsErrorBox.classList.remove('hidden');
        }
        return;
      }
      if (smsSubmitBtn) {
        smsSubmitBtn.disabled = true;
        smsSubmitBtn.textContent = 'Se analizează...';
      }

      fetch('/api/analyze-sms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ text: textVal }),
      })
        .then(function (r) {
          return r.json().then(function (d) {
            return { ok: r.ok, data: d };
          });
        })
        .then(function (res) {
          if (!res.ok) {
            if (smsErrorBox) {
              smsErrorBox.textContent = (res.data && res.data.error) || 'Eroare la analiza mesajului.';
              smsErrorBox.classList.remove('hidden');
            }
            return;
          }
          renderSmsResult(res.data);
        })
        .catch(function () {
          if (smsErrorBox) {
            smsErrorBox.textContent = 'Eroare de conexiune. Încearcă din nou.';
            smsErrorBox.classList.remove('hidden');
          }
        })
        .finally(function () {
          if (smsSubmitBtn) {
            smsSubmitBtn.disabled = false;
            smsSubmitBtn.textContent = 'Analizează mesajul acum';
          }
        });
    };

    smsForm.addEventListener('submit', function (e) {
      e.preventDefault();
      runSmsAnalysis();
    });

    if (smsClearBtn) {
      smsClearBtn.addEventListener('click', function () {
        smsInput.value = '';
        updateSmsCount();
        smsResultBox.classList.add('hidden');
        smsResultBox.innerHTML = '';
        if (smsErrorBox) smsErrorBox.classList.add('hidden');
        smsInput.focus();
      });
    }

    document.querySelectorAll('[data-sms-demo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        smsInput.value = btn.getAttribute('data-sms-demo') || '';
        updateSmsCount();
        runSmsAnalysis();
      });
    });
  }

  // ============================================================
  // Client-Side Fraud / GDPR Complaint Generator (/raporteaza-frauda)
  // ============================================================
  var fraudForm = document.getElementById('fraud-report-form');
  var fraudOutput = document.getElementById('fr-output');
  if (fraudForm && fraudOutput) {
    var frAuthority = document.getElementById('fr-authority');
    var frPhone = document.getElementById('fr-phone');
    var frDate = document.getElementById('fr-date');
    var frChannel = document.getElementById('fr-channel');
    var frScenario = document.getElementById('fr-scenario');
    var frDetails = document.getElementById('fr-details');
    var frCopyBtn = document.getElementById('fr-copy-btn');
    var frDownloadBtn = document.getElementById('fr-download-btn');

    var buildFraudTemplate = function () {
      var auth = frAuthority ? frAuthority.value : 'dnsc';
      var phone = (frPhone && frPhone.value.trim()) || '[Introdu numărul apelant / expeditor]';
      var dt = (frDate && frDate.value.trim()) || new Date().toLocaleString('ro-RO');
      var chan = frChannel ? frChannel.value : 'Apel telefonic';
      var scen = frScenario ? frScenario.value : 'Tentativă de fraudă';
      var det =
        (frDetails && frDetails.value.trim()) ||
        '[Descrie pe scurt ce a solicitat apelantul, eventualele link-uri sau mesaje primite și dacă au fost divulgate date.]';

      var header = '';
      var requestLine = '';
      if (auth === 'dnsc') {
        header = 'Către: Directoratul Național de Securitate Cibernetică (DNSC – 1911)\nSubiect: Sesizare incident cibernetic / tentativă de phishing';
        requestLine = 'Vă rog să analizați incidentul și să includeți numărul / link-urile raportate în alertele și mecanismele de protecție ale DNSC.';
      } else if (auth === 'politie') {
        header = 'Către: Poliția Română – Unitatea Teritorială Competentă\nSubiect: Sesizare privind tentativă de înșelăciune / fraudă informatică';
        requestLine = 'Solicit efectuarea verificărilor legale în vederea identificării autorilor și dispunerea măsurilor legale. Anexez capturi de ecran relevante (istoric apeluri / mesaje).';
      } else if (auth === 'anspdcp') {
        header = 'Către: Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP)\nSubiect: Plângere privind apeluri comerciale nesolicitate fără consimțământ (GDPR)';
        requestLine = 'Precizez că nu mi-am exprimat consimțământul pentru prelucrarea numărului meu de telefon în scop de marketing direct. Solicit verificarea legalității prelucrării datelor conform Regulamentului (UE) 2016/679 (GDPR).';
      } else {
        header = 'Către: Serviciul Relații Clienți / Echipa Anti-Abuz a Operatorului Telecom\nSubiect: Sesizare abuz telefonic / apeluri frauduloase sau spam';
        requestLine = 'Vă solicit verificarea și luarea măsurilor tehnice de limitare/blocare a traficului abuziv provenit de la numărul indicat mai sus.';
      }

      fraudOutput.value =
        header +
        '\n\nBună ziua,\n\n' +
        'Subsemnatul(a) [Nume și Prenume], domiciliat(ă) în [Localitate, Județ], tel. [Numărul tău], email [Emailul tău], vă transmit prezenta sesizare privind următorul incident:\n\n' +
        '- Număr apelant / expeditor: ' + phone + '\n' +
        '- Data și ora incidentului: ' + dt + '\n' +
        '- Canal: ' + chan + '\n' +
        '- Tip incident: ' + scen + '\n\n' +
        'Descrierea faptelor:\n' +
        det +
        '\n\n' +
        requestLine +
        '\n\nDovezi atașate: capturi de ecran cu jurnalul de apeluri / SMS / mesaje.\n\n' +
        'Cu stimă,\n[Nume și Prenume]\nData: ' +
        new Date().toLocaleDateString('ro-RO');
    };

    fraudForm.addEventListener('submit', function (e) {
      e.preventDefault();
      buildFraudTemplate();
    });
    [frAuthority, frPhone, frDate, frChannel, frScenario, frDetails].forEach(function (el) {
      if (el) el.addEventListener('input', buildFraudTemplate);
      if (el) el.addEventListener('change', buildFraudTemplate);
    });
    document.querySelectorAll('[data-fraud-demo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (frAuthority) frAuthority.value = btn.getAttribute('data-fr-auth') || 'dnsc';
        if (frPhone) frPhone.value = btn.getAttribute('data-fr-phone') || '';
        if (frDate && !frDate.value.trim()) frDate.value = new Date().toLocaleString('ro-RO');
        if (frChannel) frChannel.value = btn.getAttribute('data-fr-channel') || 'Apel telefonic';
        if (frScenario) frScenario.value = btn.getAttribute('data-fr-scenario') || 'Tentativă de fraudă bancară / phishing';
        if (frDetails) frDetails.value = btn.getAttribute('data-fr-details') || '';
        buildFraudTemplate();
      });
    });
    buildFraudTemplate();

    if (frCopyBtn) {
      frCopyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(fraudOutput.value).then(function () {
            var old = frCopyBtn.textContent;
            frCopyBtn.textContent = 'Copiat!';
            setTimeout(function () {
              frCopyBtn.textContent = old;
            }, 1800);
          }).catch(function () {});
        }
      });
    }

    if (frDownloadBtn) {
      frDownloadBtn.addEventListener('click', function () {
        var blob = new Blob([fraudOutput.value], { type: 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'sesizare-frauda-cinemasunat.txt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
      });
    }
  }

  // ============================================================
  // Live Chat SSE Client (/chat) – CSP-safe DOM API + phone auto-linking
  // ============================================================
  var chatApp = document.getElementById('chat-app');
  if (chatApp) {
    var chatRoom = chatApp.getAttribute('data-room') || 'general';
    var lastChatId = Number(chatApp.getAttribute('data-last-id') || '0') || 0;
    var chatViewport = document.getElementById('chat-messages');
    var chatForm = document.getElementById('chat-form');
    var chatAuthor = document.getElementById('chat-author');
    var chatMsgInput = document.getElementById('chat-message');
    var chatCounter = document.getElementById('chat-counter');
    var chatError = document.getElementById('chat-error');
    var chatSubmit = document.getElementById('chat-submit');
    var chatStatusText = document.getElementById('chat-status-text');
    var chatStatusBadge = document.getElementById('chat-status-badge');
    var chatOnlineEl = document.getElementById('chat-online-count');

    var PHONE_AUTO_RE = /((?:\+40|0040|0)[\s.\-]?[237]\d{2}[\s.\-]?\d{3}[\s.\-]?\d{3}|\b0[237]\d{8}\b)/g;

    function normalizeRoQuick(raw) {
      var d = String(raw || '').replace(/\D+/g, '');
      if (d.indexOf('0040') === 0 && d.length === 13) d = '0' + d.slice(4);
      else if (d.indexOf('40') === 0 && d.length === 11) d = '0' + d.slice(2);
      if (d.length === 10 && d.charAt(0) === '0' && (d.charAt(1) === '2' || d.charAt(1) === '3' || d.charAt(1) === '7')) {
        return d;
      }
      return null;
    }

    function appendLinkedText(targetEl, rawText) {
      var text = String(rawText || '');
      targetEl.textContent = '';
      var lastIdx = 0;
      PHONE_AUTO_RE.lastIndex = 0;
      var match;
      while ((match = PHONE_AUTO_RE.exec(text)) !== null) {
        if (match.index > lastIdx) {
          targetEl.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
        }
        var canon = normalizeRoQuick(match[0]);
        if (canon) {
          var link = document.createElement('a');
          link.href = '/numar/' + canon;
          link.textContent = match[0];
          link.className = 'font-mono-num text-cyan-300 underline decoration-cyan-500/50 hover:text-cyan-200';
          targetEl.appendChild(link);
        } else {
          targetEl.appendChild(document.createTextNode(match[0]));
        }
        lastIdx = PHONE_AUTO_RE.lastIndex;
      }
      if (lastIdx < text.length) {
        targetEl.appendChild(document.createTextNode(text.slice(lastIdx)));
      }
    }

    // Auto-link initial server-rendered chat messages safely
    if (chatViewport) {
      var initialTexts = chatViewport.querySelectorAll('[data-chat-text]');
      initialTexts.forEach(function (el) {
        appendLinkedText(el, el.textContent || '');
      });
      chatViewport.scrollTop = chatViewport.scrollHeight;
    }

    // Restore saved nickname from localStorage
    if (chatAuthor) {
      try {
        var savedNick = localStorage.getItem('cms_chat_nick');
        if (savedNick) chatAuthor.value = savedNick;
      } catch (e) {}
    }

    if (chatMsgInput && chatCounter) {
      var updateChatCount = function () {
        chatCounter.textContent = chatMsgInput.value.length + ' / 320';
      };
      chatMsgInput.addEventListener('input', updateChatCount);
      updateChatCount();
    }

    function setChatError(msg) {
      if (!chatError) return;
      if (!msg) {
        chatError.textContent = '';
        chatError.classList.add('hidden');
      } else {
        chatError.textContent = msg;
        chatError.classList.remove('hidden');
      }
    }

    function setChatConnectionState(state) {
      if (!chatStatusText || !chatStatusBadge) return;
      if (state === 'live') {
        chatStatusText.textContent = 'Conectat live';
        chatStatusBadge.className =
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/50 text-emerald-200 font-semibold';
      } else {
        chatStatusText.textContent = 'Reconectare…';
        chatStatusBadge.className =
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-950/50 text-amber-200 font-semibold';
      }
    }

    function formatTimeShort(iso) {
      try {
        return new Date(iso).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
      } catch (e) {
        return '';
      }
    }

    function renderChatMessage(msg) {
      if (!chatViewport || !msg || !msg.id) return;
      if (chatViewport.querySelector('[data-chat-msg-id="' + msg.id + '"]')) return;

      var emptyState = document.getElementById('chat-empty-state');
      if (emptyState) emptyState.remove();

      var nearBottom = chatViewport.scrollHeight - chatViewport.scrollTop - chatViewport.clientHeight < 120;

      var article = document.createElement('article');
      article.setAttribute('data-chat-msg-id', String(msg.id));
      article.className =
        'rounded-xl border p-3.5 ' +
        (msg.isAdmin ? 'border-cyan-500/45 bg-cyan-950/30' : 'border-slate-800 bg-[#0f172a]/85');

      var header = document.createElement('div');
      header.className = 'flex flex-wrap items-center justify-between gap-2 text-xs';

      var authorWrap = document.createElement('div');
      authorWrap.className = 'flex items-center gap-2';

      var strong = document.createElement('strong');
      strong.className = 'font-bold ' + (msg.isAdmin ? 'text-cyan-300' : 'text-white');
      strong.textContent = msg.authorName || 'Anonim';
      authorWrap.appendChild(strong);

      if (msg.isAdmin) {
        var badge = document.createElement('span');
        badge.className =
          'px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 text-[10px] font-bold uppercase tracking-wider';
        badge.textContent = 'Oficial';
        authorWrap.appendChild(badge);
      }

      var timeEl = document.createElement('time');
      timeEl.className = 'font-mono-num text-[11px] text-slate-500';
      timeEl.textContent = formatTimeShort(msg.createdAt);

      header.appendChild(authorWrap);
      header.appendChild(timeEl);

      var body = document.createElement('p');
      body.className = 'mt-1.5 text-sm text-slate-200 leading-relaxed break-words whitespace-pre-wrap';
      appendLinkedText(body, msg.message || '');

      article.appendChild(header);
      article.appendChild(body);
      chatViewport.appendChild(article);

      if (msg.id > lastChatId) lastChatId = msg.id;
      if (nearBottom) {
        chatViewport.scrollTop = chatViewport.scrollHeight;
      }
    }

    function pollChatMessages() {
      fetch('/api/chat/messages?room=' + encodeURIComponent(chatRoom) + '&afterId=' + lastChatId)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (!data || !Array.isArray(data.messages)) return;
          if (chatOnlineEl && data.onlineCount) chatOnlineEl.textContent = String(data.onlineCount);
          data.messages.forEach(renderChatMessage);
        })
        .catch(function () {});
    }

    var pollTimer = null;
    if (window.EventSource) {
      var es = new EventSource('/api/chat/stream?room=' + encodeURIComponent(chatRoom));
      es.addEventListener('hello', function (ev) {
        setChatConnectionState('live');
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        try {
          var payload = JSON.parse(ev.data || '{}');
          if (chatOnlineEl && payload.onlineCount) chatOnlineEl.textContent = String(payload.onlineCount);
        } catch (e) {}
      });
      es.addEventListener('message', function (ev) {
        try {
          renderChatMessage(JSON.parse(ev.data));
        } catch (e) {}
      });
      es.addEventListener('delete', function (ev) {
        try {
          var payload = JSON.parse(ev.data || '{}');
          if (payload.id && chatViewport) {
            var target = chatViewport.querySelector('[data-chat-msg-id="' + payload.id + '"]');
            if (target) target.remove();
          }
        } catch (e) {}
      });
      es.onerror = function () {
        setChatConnectionState('reconnecting');
        if (!pollTimer) {
          pollTimer = setInterval(pollChatMessages, 8000);
        }
      };
    } else {
      setChatConnectionState('live');
      pollTimer = setInterval(pollChatMessages, 6000);
    }

    if (chatForm) {
      chatForm.addEventListener('submit', function (e) {
        e.preventDefault();
        setChatError('');
        var authorVal = chatAuthor ? chatAuthor.value.trim() : '';
        var msgVal = chatMsgInput ? chatMsgInput.value.trim() : '';
        if (authorVal.length < 2 || msgVal.length < 2) {
          setChatError('Completează pseudonimul și mesajul (minim 2 caractere).');
          return;
        }
        try {
          localStorage.setItem('cms_chat_nick', authorVal);
        } catch (err) {}

        var sigEl = chatForm.querySelector('input[name="_bot_sig"]');
        var jsEl = chatForm.querySelector('input[name="_bot_js"]');
        var hpEl = chatForm.querySelector('input[name="website"]');

        if (chatSubmit) chatSubmit.disabled = true;
        fetch('/api/chat/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            room: chatRoom,
            authorName: authorVal,
            message: msgVal,
            website: hpEl ? hpEl.value : '',
            _bot_sig: sigEl ? sigEl.value : '',
            _bot_js: jsEl ? jsEl.value : '',
          }),
        })
          .then(function (r) {
            return r.json().then(function (d) { return { status: r.status, data: d }; });
          })
          .then(function (res) {
            if (res.status >= 400 || !res.data.ok) {
              setChatError(res.data.error || 'Nu am putut trimite mesajul.');
              return;
            }
            if (res.data.message) renderChatMessage(res.data.message);
            if (chatMsgInput) {
              chatMsgInput.value = '';
              chatMsgInput.dispatchEvent(new Event('input'));
              chatMsgInput.focus();
            }
            if (chatViewport) chatViewport.scrollTop = chatViewport.scrollHeight;
          })
          .catch(function () {
            setChatError('Eroare de conexiune. Încearcă din nou.');
          })
          .finally(function () {
            if (chatSubmit) chatSubmit.disabled = false;
          });
      });
    }
  }

  // ============================================================
  // Forum Reply Helpful Upvote (/forum/:id-:slug)
  // ============================================================
  document.addEventListener('click', function (e) {
    var forumBtn = e.target.closest('[data-forum-helpful-id]');
    if (!forumBtn) return;
    e.preventDefault();
    var replyId = forumBtn.getAttribute('data-forum-helpful-id');
    if (!replyId || forumBtn.disabled) return;
    forumBtn.disabled = true;

    fetch('/api/forum/replies/' + encodeURIComponent(replyId) + '/helpful', { method: 'POST' })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
      .then(function (res) {
        var countEl = forumBtn.querySelector('[data-forum-helpful-count]');
        if (countEl && typeof res.data.helpfulCount === 'number') {
          countEl.textContent = String(res.data.helpfulCount);
        }
        if (res.status === 200) {
          forumBtn.classList.add('border-emerald-500/70', 'bg-emerald-950/50', 'text-emerald-300');
        }
      })
      .catch(function () {
        forumBtn.disabled = false;
      });
  });

  // ============================================================
  // Weather City Filter (/vremea) – hides empty region containers
  // ============================================================
  var weatherFilter = document.getElementById('weather-city-filter');
  if (weatherFilter) {
    weatherFilter.addEventListener('input', function () {
      var q = weatherFilter.value.trim().toLowerCase();
      var totalVisible = 0;
      var cards = document.querySelectorAll('[data-weather-city]');
      cards.forEach(function (el) {
        var hay = el.getAttribute('data-weather-city') || '';
        var show = !q || hay.indexOf(q) !== -1;
        el.style.display = show ? '' : 'none';
        if (show) totalVisible += 1;
      });

      var majorSection = document.querySelector('[data-weather-major-section]');
      if (majorSection) {
        var majorMatches = 0;
        majorSection.querySelectorAll('[data-weather-city]').forEach(function (c) {
          if (c.style.display !== 'none') majorMatches += 1;
        });
        majorSection.style.display = majorMatches > 0 || !q ? '' : 'none';
      }

      var visibleRegions = 0;
      document.querySelectorAll('[data-weather-region]').forEach(function (reg) {
        var regMatches = 0;
        reg.querySelectorAll('[data-weather-city]').forEach(function (c) {
          if (c.style.display !== 'none') regMatches += 1;
        });
        var showReg = regMatches > 0 || !q;
        reg.style.display = showReg ? '' : 'none';
        if (showReg) visibleRegions += 1;
      });

      var regionsSection = document.querySelector('[data-weather-regions-section]');
      if (regionsSection) {
        regionsSection.style.display = visibleRegions > 0 || !q ? '' : 'none';
      }

      var noResultsEl = document.getElementById('weather-no-results');
      if (noResultsEl) {
        if (q && totalVisible === 0) noResultsEl.classList.remove('hidden');
        else noResultsEl.classList.add('hidden');
      }
    });
  }

  // ============================================================
  // Interactive BNR Currency Converter & Table Filter (/curs-valutar)
  // ============================================================
  var fxDataEl = document.getElementById('bnr-rates-data');
  if (fxDataEl) {
    var fxRates = [];
    try {
      fxRates = JSON.parse(fxDataEl.textContent || '[]');
    } catch (e) {}

    var rateMap = {};
    fxRates.forEach(function (item) {
      rateMap[item.code] = Number(item.unitRate) || 1;
    });

    var fxAmount = document.getElementById('fx-amount');
    var fxFrom = document.getElementById('fx-from');
    var fxTo = document.getElementById('fx-to');
    var fxSwap = document.getElementById('fx-swap');
    var fxResult = document.getElementById('fx-result');
    var fxUnitRate = document.getElementById('fx-unit-rate');

    function updateFxConversion() {
      if (!fxAmount || !fxFrom || !fxTo || !fxResult) return;
      var amount = parseFloat(fxAmount.value);
      if (!isFinite(amount) || amount < 0) {
        fxResult.textContent = '—';
        if (fxUnitRate) fxUnitRate.textContent = '';
        return;
      }
      var fromCode = fxFrom.value;
      var toCode = fxTo.value;
      var fromRon = rateMap[fromCode] || 1;
      var toRon = rateMap[toCode] || 1;
      var converted = (amount * fromRon) / toRon;
      var unit = fromRon / toRon;
      fxResult.textContent =
        converted.toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + ' ' + toCode;
      if (fxUnitRate) {
        fxUnitRate.textContent = '1 ' + fromCode + ' = ' + unit.toFixed(4) + ' ' + toCode;
      }
    }

    if (fxAmount) fxAmount.addEventListener('input', updateFxConversion);
    if (fxFrom) fxFrom.addEventListener('change', updateFxConversion);
    if (fxTo) fxTo.addEventListener('change', updateFxConversion);
    if (fxSwap && fxFrom && fxTo) {
      fxSwap.addEventListener('click', function () {
        var tmp = fxFrom.value;
        fxFrom.value = fxTo.value;
        fxTo.value = tmp;
        updateFxConversion();
      });
    }
    document.querySelectorAll('[data-fx-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!fxAmount) return;
        fxAmount.value = btn.getAttribute('data-fx-preset') || '100';
        updateFxConversion();
      });
    });
    var fxCopyBtn = document.getElementById('fx-copy-result');
    if (fxCopyBtn && fxResult) {
      fxCopyBtn.addEventListener('click', function () {
        var text = (fxResult.textContent || '').trim();
        if (!text || text === '—') return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            var old = fxCopyBtn.textContent;
            fxCopyBtn.textContent = 'Copiat!';
            setTimeout(function () {
              fxCopyBtn.textContent = old;
            }, 1600);
          }).catch(function () {});
        }
      });
    }
    updateFxConversion();
  }

  var fxFilter = document.getElementById('fx-filter');
  if (fxFilter) {
    fxFilter.addEventListener('input', function () {
      var q = fxFilter.value.trim().toLowerCase();
      document.querySelectorAll('[data-fx-row]').forEach(function (row) {
        var hay = row.getAttribute('data-fx-row') || '';
        row.style.display = !q || hay.indexOf(q) !== -1 ? '' : 'none';
      });
    });
  }
})();
