(function () {
  'use strict';

  var orca = window.orca;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var state = null;
  var selectedId = '01-kpi-hero';
  var selectedCategory = 'ALL';
  var searchQuery = '';
  var previewWidth = 320;
  var editingCustomId = null;
  var lastRenderedHtml = '';
  var lastPromptText = '';
  var validateTimer = null;
  var toastTimer = null;

  var FREQUENCY_OPTIONS = [
    {
      id: 'minimal',
      label: '控えめ',
      sub: '依頼時中心',
      note: '図解を頼んだときや複雑な整理時のみ1枚出力（新規チャットから反映）'
    },
    {
      id: 'balanced',
      label: '標準',
      sub: '1〜2枚目安',
      note: '数値・比較・構造・分析の回答で自動的に1〜2枚添える既定モード（新規チャットから反映）'
    },
    {
      id: 'proactive',
      label: '積極的',
      sub: '1要点1枚・3〜6枚',
      note: '1段落・1要点につき1枚（目安3〜6枚・最大8枚）を各セクション直下へ積極的に挿入（新規チャットから反映）'
    }
  ];

  var $ = function (id) { return document.getElementById(id); };

  function showToast(msg) {
    var box = $('toast');
    if (!box) return;
    box.textContent = String(msg || '');
    box.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      box.classList.remove('show');
    }, 2400);
  }

  function copyText(text, label) {
    var str = String(text || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(function () {
        showToast(label + 'をコピーしました');
      }).catch(function () {
        fallbackCopy(str, label);
      });
    } else {
      fallbackCopy(str, label);
    }
  }

  function fallbackCopy(str, label) {
    var ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(label + 'をコピーしました');
    } catch (e) {
      showToast('コピーに失敗しました');
    }
    document.body.removeChild(ta);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    return n;
  }

  function getSelectedTemplate() {
    if (!state || !state.templates.length) return null;
    return state.templates.find(function (t) { return t.id === selectedId; }) || state.templates[0];
  }

  function getActiveThemeColors() {
    var pal = state && state.palettes
      ? (state.palettes.find(function (p) { return p.id === state.settings.defaultPalette; }) || state.palettes[0])
      : null;
    var base = {
      bg: (pal && pal.bg) || '#F6F5F0',
      card: (pal && pal.card) || '#FFFFFF',
      ink: (pal && pal.ink) || '#11151E',
      line: (pal && pal.line) || '#DCD9CE',
      muted: (pal && pal.muted) || '#989EAC',
      primary: (pal && pal.primary) || '#1D4ED8',
      primarySoft: (pal && pal.primarySoft) || '#E8F0FE',
      secondary: (pal && pal.secondary) || '#C81E1E',
      secondarySoft: (pal && pal.secondarySoft) || '#FDECEC'
    };
    if (state && state.settings) {
      if (state.settings.customBg) base.bg = state.settings.customBg;
      if (state.settings.customPrimary) base.primary = state.settings.customPrimary;
      if (state.settings.customSecondary) base.secondary = state.settings.customSecondary;
    }
    return base;
  }

  function createTemplateIconSvg(templateId, c) {
    var svg = svgEl('svg', { viewBox: '0 0 40 30', width: '40', height: '30', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 40, height: 30, fill: c.bg }));

    var addR = function (x, y, w, h, fill, rx, stroke, sw, dash) {
      var a = { x: x, y: y, width: w, height: h, fill: fill };
      if (rx) a.rx = rx;
      if (stroke) a.stroke = stroke;
      if (sw) a['stroke-width'] = sw;
      if (dash) a['stroke-dasharray'] = dash;
      svg.appendChild(svgEl('rect', a));
    };
    var addL = function (x1, y1, x2, y2, stroke, sw, dash) {
      var a = { x1: x1, y1: y1, x2: x2, y2: y2, stroke: stroke, 'stroke-width': sw || 1.4, 'stroke-linecap': 'round' };
      if (dash) a['stroke-dasharray'] = dash;
      svg.appendChild(svgEl('line', a));
    };
    var addP = function (pts, fill, stroke, sw, dash) {
      var a = { points: pts, fill: fill || 'none' };
      if (stroke) {
        a.stroke = stroke;
        a['stroke-width'] = sw || 1.5;
        a['stroke-linejoin'] = 'round';
        a['stroke-linecap'] = 'round';
      }
      if (dash) a['stroke-dasharray'] = dash;
      svg.appendChild(svgEl('polygon', a));
    };
    var addPoly = function (pts, stroke, sw, dash) {
      var a = { points: pts, fill: 'none', stroke: stroke, 'stroke-width': sw || 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
      if (dash) a['stroke-dasharray'] = dash;
      svg.appendChild(svgEl('polyline', a));
    };
    var addPath = function (d, fill, stroke, sw, dash, op) {
      var a = { d: d, fill: fill || 'none' };
      if (stroke) {
        a.stroke = stroke;
        a['stroke-width'] = sw || 1.4;
        a['stroke-linecap'] = 'round';
        a['stroke-linejoin'] = 'round';
      }
      if (dash) a['stroke-dasharray'] = dash;
      if (op != null) a.opacity = op;
      svg.appendChild(svgEl('path', a));
    };
    var addC = function (cx, cy, r, fill, stroke, sw, op) {
      var a = { cx: cx, cy: cy, r: r, fill: fill };
      if (stroke) { a.stroke = stroke; a['stroke-width'] = sw || 1.2; }
      if (op != null) a.opacity = op;
      svg.appendChild(svgEl('circle', a));
    };

    switch (templateId) {
      case '01-kpi-hero':
        addR(3, 3, 16, 12, c.card, 2, c.primary, 1.4);
        addR(6, 7, 10, 4.5, c.primary, 1);
        addR(21, 3, 16, 12, c.card, 2, c.secondary, 1.4);
        addR(24, 7, 10, 4.5, c.secondary, 1);
        addR(3, 18, 34, 4, c.card, 1.5, c.line, 1);
        addR(25, 19.2, 9, 1.6, c.ink, 0.8);
        addR(3, 24, 34, 4, c.card, 1.5, c.line, 1);
        addR(27, 25.2, 7, 1.6, c.muted, 0.8);
        break;
      case '02-rank-bars':
        addR(4, 4, 32, 5.5, c.primary, 1.5);
        addR(4, 11.5, 22, 4, c.ink, 1.2);
        addR(4, 17.5, 15, 4, c.muted, 1.2);
        addR(4, 23.5, 10, 4, c.secondary, 1.2);
        break;
      case '03-bridge-delta':
        addL(3, 25, 37, 25, c.line, 1);
        addR(4, 15, 6, 10, c.ink, 1);
        addR(12, 8, 6, 7, c.primary, 1);
        addR(20, 8, 6, 5, c.secondary, 1);
        addR(28, 13, 8, 12, c.ink, 1);
        break;
      case '04-mix-breakdown':
        addR(3, 6, 17, 6.5, c.primary, 1.5);
        addR(21, 6, 9, 6.5, c.ink, 1.5);
        addR(31, 6, 6, 6.5, c.secondary, 1.5);
        addR(3, 17.5, 11, 6.5, c.primary, 1.5);
        addR(15, 17.5, 13, 6.5, c.muted, 1.5);
        addR(29, 17.5, 8, 6.5, c.secondary, 1.5);
        break;
      case '05-trend-steps':
        addL(4, 24, 36, 24, c.line, 1);
        addPoly('5,22 15,18 25,13 35,6', c.primary, 2);
        addC(5, 22, 2, c.ink);
        addC(15, 18, 2, c.ink);
        addC(25, 13, 2, c.primary);
        addC(35, 6, 2.5, c.secondary);
        break;
      case '06-versus-compare':
        addR(3, 4, 14, 22, c.primarySoft, 2, c.primary, 1.2);
        addR(6, 8, 8, 3, c.primary, 1);
        addR(6, 14, 8, 2, c.ink, 0.8);
        addR(6, 18, 6, 2, c.ink, 0.8);
        addR(23, 4, 14, 22, c.secondarySoft, 2, c.secondary, 1.2);
        addR(26, 8, 8, 3, c.secondary, 1);
        addR(26, 14, 8, 2, c.ink, 0.8);
        addR(26, 18, 6, 2, c.ink, 0.8);
        addC(20, 15, 3, c.ink);
        break;
      case '07-before-after':
        addR(3, 6, 12, 18, c.line, 2, c.muted, 1);
        addR(5, 10, 8, 2, c.muted, 0.8);
        addR(5, 15, 6, 2, c.muted, 0.8);
        addL(17, 15, 22, 15, c.primary, 2.2);
        addP('21,12 24.5,15 21,18', c.primary);
        addR(25, 6, 12, 18, c.card, 2, c.primary, 1.6);
        addR(27, 10, 8, 2.5, c.primary, 1);
        addR(27, 15, 8, 2.5, c.ink, 1);
        break;
      case '08-funnel-drop':
        addR(4, 4, 32, 4.5, c.ink, 1.5);
        addR(8, 10, 24, 4.5, c.primary, 1.5);
        addR(12, 16, 16, 4.5, c.primary, 1.5);
        addR(15.5, 22, 9, 4.5, c.secondary, 1.5);
        break;
      case '09-timeline-alert':
        addL(4, 18, 36, 18, c.ink, 1.6);
        addC(8, 18, 2.3, c.primary);
        addC(20, 18, 2.3, c.ink);
        addC(32, 18, 3, c.secondary);
        addL(32, 14, 32, 6, c.secondary, 1.6);
        addP('32,4 35,7.5 32,11 29,7.5', c.secondary);
        break;
      case '10-quadrant-map':
        addR(20, 3, 17, 12, c.primarySoft, 1);
        addL(4, 15, 36, 15, c.muted, 1.2);
        addL(20, 3, 20, 27, c.muted, 1.2);
        addC(30, 8, 3, c.primary);
        addC(11, 9, 2.1, c.ink);
        addC(12, 22, 2.1, c.secondary);
        addC(28, 21, 2.1, c.muted);
        break;
      case '11-tier-pricing':
        addR(3, 15, 10, 12, c.card, 1.5, c.line, 1);
        addR(15, 9, 10, 18, c.primarySoft, 1.5, c.primary, 1.4);
        addR(17, 12, 6, 2.5, c.primary, 0.8);
        addR(27, 4, 10, 23, c.card, 1.5, c.ink, 1.2);
        addR(29, 7, 6, 2.5, c.secondary, 0.8);
        break;
      case '12-score-card':
        addR(4, 4, 32, 4, c.card, 1, c.line, 1);
        addR(4, 4, 24, 4, c.primary, 1);
        addR(4, 10.5, 32, 4, c.card, 1, c.line, 1);
        addR(4, 10.5, 29, 4, c.primary, 1);
        addR(4, 17, 32, 4, c.card, 1, c.line, 1);
        addR(4, 17, 16, 4, c.ink, 1);
        addR(4, 23.5, 32, 4, c.card, 1, c.line, 1);
        addR(4, 23.5, 11, 4, c.secondary, 1);
        break;
      case '13-flywheel-loop':
        addC(20, 15, 9, 'none', c.primary, 2);
        addC(20, 6, 3, c.primary);
        addC(28, 20, 3, c.secondary);
        addC(12, 20, 3, c.ink);
        addP('23,4.5 26,7.5 22,8', c.primary);
        break;
      case '14-value-chain':
        addP('3,8 13,8 16,15 13,22 3,22 6,15', c.ink);
        addP('15,8 25,8 28,15 25,22 15,22 18,15', c.primary);
        addP('27,8 36,8 38.5,15 36,22 27,22 30,15', c.secondary);
        break;
      case '15-layer-stack':
        addR(5, 4, 30, 6, c.primary, 2);
        addR(5, 12, 30, 6, c.card, 2, c.ink, 1.3);
        addR(5, 20, 30, 6, c.ink, 2);
        break;
      case '16-pillars-grid':
        addR(4, 4, 32, 4.5, c.ink, 1.5);
        addR(5, 10.5, 8.5, 15.5, c.primarySoft, 1.5, c.primary, 1.3);
        addR(15.75, 10.5, 8.5, 15.5, c.card, 1.5, c.ink, 1.3);
        addR(26.5, 10.5, 8.5, 15.5, c.secondarySoft, 1.5, c.secondary, 1.3);
        break;
      case '17-pros-cons':
        addL(20, 4, 20, 26, c.line, 1.2);
        addR(4, 6, 13, 18, c.primarySoft, 2, c.primary, 1.1);
        addL(10.5, 11, 10.5, 19, c.primary, 2);
        addL(6.5, 15, 14.5, 15, c.primary, 2);
        addR(23, 6, 13, 18, c.secondarySoft, 2, c.secondary, 1.1);
        addL(25.5, 15, 33.5, 15, c.secondary, 2);
        break;
      case '18-reality-gap':
        addR(6, 4, 10, 22, c.muted, 1.5);
        addR(24, 16, 10, 10, c.primary, 1.5);
        addL(29, 5, 29, 13.5, c.secondary, 2);
        addP('26,12 29,15 32,12', c.secondary);
        addL(4, 4.5, 34, 4.5, c.secondary, 1.2, '2,2');
        break;
      case '19-decision-tree':
        addP('20,3 26,7.5 20,12 14,7.5', c.ink);
        addL(17, 11, 10, 18, c.primary, 1.5);
        addL(23, 11, 30, 18, c.secondary, 1.5);
        addR(4, 18, 12, 8, c.primary, 1.8);
        addR(24, 18, 12, 8, c.secondary, 1.8);
        break;
      case '20-risk-domino': {
        var r1 = svgEl('rect', { x: 6, y: 10, width: 5.5, height: 15, rx: 1, fill: c.ink, transform: 'rotate(12 8.5 24)' });
        var r2 = svgEl('rect', { x: 16, y: 10, width: 5.5, height: 15, rx: 1, fill: c.primary, transform: 'rotate(24 18.5 24)' });
        var r3 = svgEl('rect', { x: 26, y: 11, width: 5.5, height: 15, rx: 1, fill: c.secondary, transform: 'rotate(42 28.5 24)' });
        svg.appendChild(r1);
        svg.appendChild(r2);
        svg.appendChild(r3);
        addPath('M8 7 Q20 2 33 10', 'none', c.secondary, 1.4, '2,2');
        break;
      }
      case '21-story-stepper':
        addR(4, 4, 9.5, 3, c.primary, 1.2);
        addR(15.25, 4, 9.5, 3, c.line, 1.2);
        addR(26.5, 4, 9.5, 3, c.line, 1.2);
        addR(4, 9.5, 32, 16.5, c.card, 2, c.ink, 1.2);
        addP('17,13.5 25,17.75 17,22', c.primary);
        break;
      case '22-check-matrix':
        addR(4, 4, 32, 22, c.card, 2, c.line, 1.1);
        addL(14.5, 4, 14.5, 26, c.line, 1);
        addL(25.2, 4, 25.2, 26, c.line, 1);
        addL(4, 11.5, 36, 11.5, c.line, 1);
        addL(4, 18.8, 36, 18.8, c.line, 1);
        addC(9.2, 7.8, 2, c.primary);
        addC(19.8, 7.8, 2, c.primary);
        addC(30.5, 7.8, 2, c.secondary);
        addC(9.2, 15.2, 2, c.primary);
        addC(19.8, 15.2, 2, c.muted);
        addC(30.5, 15.2, 2, c.primary);
        addC(9.2, 22.5, 2, c.secondary);
        addC(19.8, 22.5, 2, c.primary);
        addC(30.5, 22.5, 2, c.secondary);
        break;
      case '23-action-playbook':
        addR(4, 4, 32, 6, c.card, 1.5, c.line, 1);
        addR(4, 4, 4, 6, c.secondary, 1);
        addR(10, 6, 18, 2, c.ink, 0.8);
        addR(4, 12, 32, 6, c.card, 1.5, c.line, 1);
        addR(4, 12, 4, 6, c.primary, 1);
        addR(10, 14, 21, 2, c.ink, 0.8);
        addR(4, 20, 32, 6, c.card, 1.5, c.line, 1);
        addR(4, 20, 4, 6, c.ink, 1);
        addR(10, 22, 15, 2, c.muted, 0.8);
        break;
      case '24-punch-quote':
        addR(4, 4, 32, 22, c.card, 2, c.line, 1);
        addR(4, 4, 5, 22, c.primary, 1.5);
        addR(12, 8, 20, 3.5, c.ink, 1);
        addR(12, 13.5, 15, 3.5, c.secondary, 1);
        addR(12, 20, 18, 2, c.muted, 0.8);
        break;
      case '25-positioning-bubble':
        addL(5, 25, 36, 25, c.ink, 1.2);
        addL(5, 4, 5, 25, c.ink, 1.2);
        addC(29, 9.5, 5, c.primarySoft, c.primary, 1.5);
        addC(16, 14, 3.5, c.secondarySoft, c.secondary, 1.4);
        addC(11, 20, 2.2, c.muted);
        addC(25, 19, 2.5, c.ink);
        break;
      case '26-swot-matrix':
        addR(4, 4, 15, 10, c.primarySoft, 1.5, c.primary, 1.2);
        addR(21, 4, 15, 10, c.secondarySoft, 1.5, c.secondary, 1.2);
        addR(4, 16, 15, 10, c.card, 1.5, c.ink, 1.1);
        addR(21, 16, 15, 10, c.card, 1.5, c.muted, 1.1);
        break;
      case '27-five-forces':
        addC(20, 15, 4.5, c.primary);
        addL(20, 3, 20, 9.5, c.secondary, 1.8);
        addL(20, 27, 20, 20.5, c.ink, 1.6);
        addL(4, 15, 14, 15, c.ink, 1.6);
        addL(36, 15, 26, 15, c.ink, 1.6);
        break;
      case '28-bcg-portfolio':
        addR(4, 4, 15, 10, c.primarySoft, 1.5, c.primary, 1.1);
        addR(21, 4, 15, 10, c.secondarySoft, 1.5, c.secondary, 1.1);
        addR(4, 16, 15, 10, c.card, 1.5, c.ink, 1.1);
        addR(21, 16, 15, 10, c.card, 1.5, c.muted, 1.1);
        addPath('M12 20 Q20 12 28 9', 'none', c.primary, 1.6);
        addP('26,7.5 30,8.5 27.5,11.5', c.primary);
        break;
      case '29-strategy-canvas':
        addL(5, 25, 35, 25, c.line, 1);
        addPoly('5,22 15,10 25,18 35,6', c.primary, 2);
        addPoly('5,10 15,18 25,9 35,21', c.secondary, 1.8, '3,2');
        break;
      case '30-smart-table':
        addR(4, 4, 32, 22, c.card, 2, c.line, 1);
        addR(4, 4, 32, 5.5, c.ink, 1.5);
        addR(14.5, 9.5, 10.5, 16.5, c.primarySoft);
        addL(4, 15, 36, 15, c.line, 1);
        addL(4, 20.5, 36, 20.5, c.line, 1);
        break;
      case '31-driver-equation':
        addR(3, 8, 10, 14, c.primary, 1.8);
        addL(14.5, 13.5, 17.5, 13.5, c.ink, 1.5);
        addL(14.5, 16.5, 17.5, 16.5, c.ink, 1.5);
        addR(19, 8, 7.5, 14, c.card, 1.5, c.ink, 1.3);
        addC(28, 15, 1.6, c.secondary);
        addR(29.5, 8, 7.5, 14, c.primarySoft, 1.5, c.primary, 1.3);
        break;
      case '32-money-sankey':
        addR(3, 5, 5, 20, c.ink, 1);
        addPath('M8,8 C19,8 21,6 32,6 L32,12 C21,12 19,14 8,14 Z', c.primary, null, null, null, 0.85);
        addPath('M8,14.5 C19,14.5 21,15.5 32,15.5 L32,19.5 C21,19.5 19,18.5 8,18.5 Z', c.muted, null, null, null, 0.75);
        addPath('M8,19 C19,19 21,22 32,22 L32,25.5 C21,25.5 19,23.5 8,23.5 Z', c.secondary, null, null, null, 0.85);
        addR(32, 5.5, 5, 7, c.primary, 1);
        addR(32, 15, 5, 5, c.ink, 1);
        addR(32, 21.5, 5, 4.5, c.secondary, 1);
        break;
      case '33-roadmap-lanes':
        addR(4, 5, 15, 4.5, c.ink, 2);
        addR(11, 12.5, 17, 4.5, c.primary, 2);
        addR(19, 20, 16, 4.5, c.primarySoft, 2, c.primary, 1.2);
        addL(23, 3, 23, 27, c.secondary, 1.6, '2.5,2');
        break;
      case '34-runway-ladder':
        addL(4, 26, 36, 26, c.line, 1);
        addR(5, 19, 6, 7, c.ink, 1);
        addR(13, 16, 6, 10, c.ink, 1);
        addR(21, 13, 6, 13, c.primary, 1);
        addR(29, 5, 6, 21, c.secondary, 1);
        addL(3, 12, 37, 12, c.primary, 1.4, '2.5,2');
        break;
      case '35-sensitivity-tornado':
        addL(20, 3, 20, 27, c.ink, 1.3);
        addR(5, 5, 15, 4, c.secondary, 1);
        addR(20, 5, 16, 4, c.primary, 1);
        addR(9, 11, 11, 4, c.secondary, 1);
        addR(20, 11, 12, 4, c.primary, 1);
        addR(13, 17, 7, 4, c.secondary, 1);
        addR(20, 17, 8, 4, c.primary, 1);
        addR(16, 23, 4, 4, c.secondary, 1);
        addR(20, 23, 5, 4, c.primary, 1);
        break;
      case '36-cohort-heatmap': {
        var opacities = [
          [1.0, 0.78, 0.56, 0.35],
          [0.95, 0.72, 0.45, null],
          [0.9, 0.62, null, null],
          [0.85, null, null, null]
        ];
        for (var r = 0; r < 4; r++) {
          for (var col = 0; col < 4; col++) {
            var x = 5 + col * 8;
            var y = 4 + r * 5.8;
            var op = opacities[r][col];
            if (op == null) {
              addR(x, y, 6.8, 4.6, c.card, 1, c.line, 0.9, '1.5,1.5');
            } else {
              var cell = svgEl('rect', { x: x, y: y, width: 6.8, height: 4.6, rx: 1, fill: c.primary, opacity: op });
              svg.appendChild(cell);
            }
          }
        }
        break;
      }
      case '37-gap-trend':
        addPath('M5,11 L18,16 L5,21 Z', c.secondarySoft);
        addPath('M18,16 L35,7 L35,21 Z', c.primarySoft);
        addPoly('5,11 18,16 35,21', c.secondary, 1.8);
        addPoly('5,21 18,16 35,7', c.primary, 2);
        addC(18, 16, 2, c.ink);
        break;
      case '38-target-pace':
        addR(4, 5, 32, 5, c.line, 1.5);
        addR(4, 5, 25, 5, c.primary, 1.5);
        addR(4, 12.5, 32, 5, c.line, 1.5);
        addR(4, 12.5, 19, 5, c.ink, 1.5);
        addR(4, 20, 32, 5, c.line, 1.5);
        addR(4, 20, 11, 5, c.secondary, 1.5);
        addL(21, 3.5, 21, 26.5, c.secondary, 1.8, '2,2');
        break;
      case '39-stacked-trend':
        addL(3, 26, 37, 26, c.line, 1);
        addR(6, 17, 7, 9, c.primary, 1);
        addR(6, 13, 7, 4, c.muted, 0.8);
        addR(16.5, 12, 7, 14, c.primary, 1);
        addR(16.5, 8, 7, 4, c.secondary, 0.8);
        addR(27, 7, 7, 19, c.primary, 1);
        addR(27, 4, 7, 3, c.secondary, 0.8);
        break;
      case '40-grouped-bars':
        addR(4, 4, 22, 3.2, c.muted, 1);
        addR(4, 8, 30, 3.2, c.primary, 1);
        addR(4, 14, 17, 3.2, c.muted, 1);
        addR(4, 18, 26, 3.2, c.primary, 1);
        addR(4, 24, 14, 3.2, c.secondary, 1);
        break;
      case '41-multi-period-pl':
        addR(4, 4, 32, 4.5, c.ink, 1);
        addR(4, 10, 32, 16, c.card, 1.5, c.line, 1);
        addL(15, 10, 15, 26, c.line, 0.9);
        addL(26, 10, 26, 26, c.line, 0.9);
        addR(26.5, 20.5, 9, 5, c.primarySoft, 0.8);
        break;
      case '42-io-pipeline':
        addR(3, 5, 8, 5, c.card, 1, c.line, 1);
        addR(3, 12.5, 8, 5, c.card, 1, c.line, 1);
        addR(3, 20, 8, 5, c.card, 1, c.line, 1);
        addR(15.5, 8, 9, 14, c.primary, 1.8);
        addR(29, 7, 8, 6.5, c.primarySoft, 1, c.primary, 1);
        addR(29, 16.5, 8, 6.5, c.secondarySoft, 1, c.secondary, 1);
        addL(11, 7.5, 15.5, 13, c.muted, 1.2);
        addL(11, 22.5, 15.5, 17, c.muted, 1.2);
        addL(24.5, 13, 29, 10.2, c.primary, 1.4);
        addL(24.5, 17, 29, 19.7, c.secondary, 1.4);
        break;
      case '43-hub-integration':
        addC(20, 15, 5.5, c.primary);
        addR(3, 5, 8, 5, c.card, 1.2, c.line, 1);
        addR(3, 20, 8, 5, c.card, 1.2, c.line, 1);
        addR(29, 5, 8, 5, c.card, 1.2, c.line, 1);
        addR(29, 20, 8, 5, c.card, 1.2, c.secondary, 1);
        addL(11, 7.5, 15.5, 13, c.primary, 1.2);
        addL(11, 22.5, 15.5, 17, c.muted, 1.2);
        addL(24.5, 13, 29, 7.5, c.primary, 1.2);
        addL(24.5, 17, 29, 22.5, c.secondary, 1.2);
        break;
      case '44-boundary-gate':
        addR(3, 5, 11, 20, c.card, 1.5, c.primary, 1.2);
        addR(26, 5, 11, 20, c.card, 1.5, c.secondary, 1.2);
        addL(20, 3, 20, 27, c.ink, 1.4, '2,2');
        addC(20, 9, 2.2, c.primary);
        addC(20, 21, 2.2, c.secondary);
        break;
      case '45-howto-steps':
        addL(8, 7, 8, 23, c.line, 1.3);
        addC(8, 7, 2.8, c.primary);
        addC(8, 15, 2.8, c.primary);
        addC(8, 23, 2.8, c.primary);
        addR(14, 5, 22, 4.5, c.card, 1, c.line, 1);
        addR(14, 12.8, 22, 4.5, c.card, 1, c.line, 1);
        addR(14, 20.8, 22, 4.5, c.primarySoft, 1, c.primary, 1);
        break;
      case '46-do-dont-checklist':
        addR(3, 5, 16, 8.5, c.secondarySoft, 1.5, c.secondary, 1);
        addR(21, 5, 16, 8.5, c.primarySoft, 1.5, c.primary, 1);
        addR(3, 16.5, 16, 8.5, c.secondarySoft, 1.5, c.secondary, 1);
        addR(21, 16.5, 16, 8.5, c.primarySoft, 1.5, c.primary, 1);
        break;
      case '47-troubleshoot-map':
        addR(3, 4.5, 34, 6, c.card, 1.2, c.line, 1);
        addR(3, 12, 34, 6, c.card, 1.2, c.line, 1);
        addR(3, 19.5, 34, 6, c.card, 1.2, c.line, 1);
        addC(6.5, 7.5, 1.6, c.secondary);
        addC(6.5, 15, 1.6, c.ink);
        addC(6.5, 22.5, 1.6, c.primary);
        addR(25, 6, 10, 3, c.secondarySoft, 0.8);
        addR(25, 13.5, 10, 3, c.primarySoft, 0.8);
        addR(25, 21, 10, 3, c.primarySoft, 0.8);
        break;
      case '48-ops-impact-guide':
        addR(3, 4, 16, 10, c.card, 1.5, c.line, 1);
        addR(3, 4, 2.5, 10, c.primary, 0.8);
        addR(21, 4, 16, 10, c.card, 1.5, c.line, 1);
        addR(21, 4, 2.5, 10, c.ink, 0.8);
        addR(3, 16, 16, 10, c.card, 1.5, c.line, 1);
        addR(3, 16, 2.5, 10, c.primary, 0.8);
        addR(21, 16, 16, 10, c.secondarySoft, 1.5, c.secondary, 1);
        addR(21, 16, 2.5, 10, c.secondary, 0.8);
        break;
      default:
        addR(4, 4, 32, 22, c.card, 2, c.primary, 1.4, '3,2');
        addP('20,7 22,12 27,14 22,16 20,21 18,16 13,14 18,12', c.primary);
        addC(30, 9, 2.5, c.secondary);
        break;
    }

    return svg;
  }

  function formatDisplayPath(targetPath) {
    var p = String(targetPath || '');
    return p
      .replace(/^\/Users\/[^/]+\//, '~/')
      .replace(/^\/home\/[^/]+\//, '~/')
      .replace(/^[A-Za-z]:\\Users\\[^\\]+\\/, '~\\');
  }

  function renderIconInto(container, templateId, baseTemplateId) {
    if (!container) return;
    container.innerHTML = '';
    container.appendChild(createTemplateIconSvg(baseTemplateId || templateId, getActiveThemeColors()));
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'tab-' + tabName);
    });
    if (tabName === 'gallery') {
      scalePreviewFrame();
    }
  }

  function scalePreviewFrame() {
    var stage = $('preview-stage');
    var frame = $('preview-frame');
    if (!stage || !frame) return;
    var avail = stage.clientWidth || 320;
    var logicalW = previewWidth;
    var fallbackH = previewWidth <= 390 ? 314 : 344;
    var measuredH = fallbackH;
    try {
      var doc = frame.contentDocument;
      var board = doc && doc.querySelector ? doc.querySelector('.paper-board') : null;
      var h = board ? board.scrollHeight : (doc && doc.documentElement ? doc.documentElement.scrollHeight : 0);
      if (h && h >= 180) {
        measuredH = Math.min(760, Math.max(fallbackH, Math.ceil(h + 6)));
      }
    } catch (e) {}
    var scale = Math.min(1, avail / logicalW);
    frame.style.width = logicalW + 'px';
    frame.style.height = measuredH + 'px';
    frame.style.transform = 'scale(' + scale + ')';
    stage.style.height = Math.ceil(measuredH * scale) + 'px';
  }

  function renderPaletteStripTo(stripEl) {
    if (!stripEl || !state) return;
    stripEl.innerHTML = '';

    state.palettes.forEach(function (p) {
      var btn = el('button', 'pal-btn');
      btn.type = 'button';
      if (p.id === state.settings.defaultPalette) btn.classList.add('active');

      var dots = el('span', 'pal-dots');
      [p.bg, p.primary, p.secondary].forEach(function (c) {
        var d = el('span', 'dot');
        d.style.background = c;
        dots.appendChild(d);
      });
      btn.appendChild(dots);
      btn.appendChild(el('span', 'pal-name', p.label.replace(/（[^）]*）/g, '')));
      btn.title = p.label;
      btn.addEventListener('click', function () {
        orca.plugin.request('settings.update', { defaultPalette: p.id }).then(function (res) {
          applyState(res.state);
          showToast('カラーテーマを「' + p.label.replace(/（[^）]*）/g, '') + '」へ変更しました');
        }).catch(function (err) {
          showToast('エラー: ' + (err && err.message ? err.message : err));
        });
      });
      stripEl.appendChild(btn);
    });
  }

  function renderPaletteStrip() {
    renderPaletteStripTo($('palette-strip'));
    renderPaletteStripTo($('settings-palette-strip'));
    if (!state) return;
    var hasCustom = Boolean(state.settings.customPrimary || state.settings.customSecondary || state.settings.customBg);
    $('custom-hex-badge').classList.toggle('hidden', !hasCustom);
  }

  function renderFrequencyStrip() {
    var stripEl = $('settings-freq-strip');
    var noteEl = $('settings-freq-note');
    if (!stripEl || !state) return;
    var currentFreq = (state.settings && state.settings.visualFrequency) || 'balanced';
    stripEl.innerHTML = '';

    var activeOpt = FREQUENCY_OPTIONS[1];
    FREQUENCY_OPTIONS.forEach(function (opt) {
      var btn = el('button', 'freq-btn');
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      var isActive = opt.id === currentFreq;
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
      if (isActive) {
        btn.classList.add('active');
        activeOpt = opt;
      }
      btn.appendChild(el('span', 'freq-title', opt.label));
      btn.appendChild(el('span', 'freq-sub', opt.sub));
      btn.addEventListener('click', function () {
        orca.plugin.request('settings.update', { visualFrequency: opt.id }).then(function (res) {
          applyState(res.state);
          showToast('カードの出現頻度を「' + opt.label + '」にしました（新規チャットから反映）');
        }).catch(function (err) {
          showToast('設定エラー: ' + (err && err.message ? err.message : err));
        });
      });
      stripEl.appendChild(btn);
    });
    if (noteEl && activeOpt) {
      noteEl.textContent = activeOpt.note;
    }
  }

  function renderCategoryChips() {
    var wrap = $('cat-strip');
    wrap.innerHTML = '';
    if (!state) return;

    var customCnt = state.templates.filter(function (t) { return t.isCustom; }).length;
    var favCnt = state.templates.filter(function (t) { return t.isFavorite; }).length;

    var chips = [
      { id: 'ALL', label: 'すべて (' + state.templates.length + ')' },
      { id: 'FAV', label: '★ お気に入り (' + favCnt + ')' },
      { id: 'CUSTOM', label: 'プリセット (' + customCnt + ')' }
    ].concat(state.categories.map(function (c) {
      return { id: c, label: c };
    }));

    chips.forEach(function (c) {
      var b = el('button', 'cat-chip', c.label);
      b.type = 'button';
      if (selectedCategory === c.id) b.classList.add('active');
      b.addEventListener('click', function () {
        selectedCategory = c.id;
        renderCategoryChips();
        renderTemplateList();
      });
      wrap.appendChild(b);
    });
  }

  function filteredTemplates() {
    if (!state) return [];
    var q = searchQuery.trim().toLowerCase();
    return state.templates.filter(function (t) {
      if (selectedCategory === 'FAV' && !t.isFavorite) return false;
      if (selectedCategory === 'CUSTOM' && !t.isCustom) return false;
      if (selectedCategory !== 'ALL' && selectedCategory !== 'FAV' && selectedCategory !== 'CUSTOM' && t.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        t.id.toLowerCase().indexOf(q) >= 0 ||
        t.name.toLowerCase().indexOf(q) >= 0 ||
        t.category.toLowerCase().indexOf(q) >= 0 ||
        t.description.toLowerCase().indexOf(q) >= 0
      );
    });
  }

  function renderTemplateList() {
    var list = $('tpl-list');
    list.innerHTML = '';
    var items = filteredTemplates();
    if (!items.length) {
      list.appendChild(el('div', 'status-box', '該当するテンプレートがありません。'));
      return;
    }

    items.forEach(function (t) {
      var btn = el('button', 'tpl-item');
      btn.type = 'button';
      if (t.id === selectedId) btn.classList.add('active');

      var iconWrap = el('div', 'tpl-icon-wrap');
      renderIconInto(iconWrap, t.id, t.baseTemplateId);

      var body = el('div', 'tpl-body');

      var top = el('div', 'tpl-top');
      var titleSpan = el('span', 'tpl-name', (t.isFavorite ? '★ ' : '') + t.name);
      var badges = el('span', 'pill', t.isCustom ? 'プリセット' : t.id.slice(0, 2));
      top.appendChild(titleSpan);
      top.appendChild(badges);

      var subText = t.id + ' ・ ' + (t.isCustom && t.baseTemplateId ? 'ベース: ' + t.baseTemplateId : t.category) + (t.usageCount > 0 ? ' ・ 利用 ' + t.usageCount + '回' : '');
      var sub = el('div', 'tpl-sub', subText);
      var desc = el('div', 'tpl-desc', t.description);

      body.appendChild(top);
      body.appendChild(sub);
      body.appendChild(desc);

      btn.appendChild(iconWrap);
      btn.appendChild(body);

      btn.addEventListener('click', function () {
        selectedId = t.id;
        renderTemplateList();
        renderLivePreview(false);
        updateAgentPromptPreview();
      });
      list.appendChild(btn);
    });
  }

  function renderLivePreview(recordUsage) {
    var tpl = getSelectedTemplate();
    if (!tpl) return;
    selectedId = tpl.id;
    renderIconInto($('preview-icon'), tpl.id, tpl.baseTemplateId);
    $('preview-title').textContent = (tpl.isCustom ? '[プリセット] ' : '') + tpl.id + '｜' + tpl.name;
    $('btn-toggle-fav').textContent = tpl.isFavorite ? '★ 解除' : '☆ お気に入り';

    orca.plugin.request('template.render', {
      templateId: tpl.id,
      palette: state.settings.defaultPalette,
      motion: state.settings.motionEnabled,
      recordUsage: Boolean(recordUsage)
    }).then(function (res) {
      lastRenderedHtml = res.html;
      lastPromptText = res.promptText;
      var frame = $('preview-frame');
      frame.onload = function () {
        setTimeout(scalePreviewFrame, 80);
        setTimeout(scalePreviewFrame, 260);
      };
      frame.srcdoc = res.html;
      scalePreviewFrame();
    }).catch(function (err) {
      showToast('描画エラー: ' + (err && err.message ? err.message : err));
    });
  }

  function buildAgentNewTemplatePrompt() {
    var pal = state && state.settings ? state.settings.defaultPalette : 'paper';
    return [
      'BriefCard（Orcaプラグイン）の「自作プリセット → AIが作ったJSONを取り込む」へ',
      'そのまま貼り付けられる宣言的プリセットJSONを1件作成してください。',
      '',
      '【出力フォーマット（そのまま貼れるJSON1つのみ・HTMLコードは書かない）】',
      '```json',
      '{',
      '  "format": "briefcard-preset-bundle",',
      '  "schemaVersion": 2,',
      '  "presets": [',
      '    {',
      '      "id": "my-preset-kpi",',
      '      "name": "わかりやすいプリセット名",',
      '      "baseTemplateId": "01-kpi-hero",',
      '      "category": "自作プリセット",',
      '      "defaultPalette": "' + pal + '",',
      '      "theme": { "primary": "#1D4ED8" },',
      '      "description": "いつ使う図解かの短い説明",',
      '      "sampleData": { "headline": "見出し{{primary:強調}}サンプル" }',
      '    }',
      '  ]',
      '}',
      '```',
      '',
      '【ルール】',
      '1. baseTemplateId は BriefCard 内蔵48型（get_visual_schemas で確認可）から最適な1つを選ぶ。',
      '2. 選んだ baseTemplateId の構造に合わせて sampleData（headline、3幅可変の {text, medium, short}）を組む。',
      '3. html や <script> は書かない（安全な内蔵レンダラーが描画）。',
      '',
      '【作りたいプリセットの用途・項目】',
      '（ここに「月次売上・粗利・解約率の定例報告用」「3プラン比較用」などを書いて送信）'
    ].join('\n');
  }

  function buildAgentRemixTemplatePrompt(tpl) {
    var baseId = tpl ? (tpl.baseTemplateId || tpl.id) : '01-kpi-hero';
    var name = tpl ? tpl.name : 'KPIヒーロー';
    return [
      'BriefCard 内蔵テンプレート「' + baseId + '（' + name + '）」をベースにした',
      '新しい自作プリセットJSON（format: "briefcard-preset-bundle"）を1件作成してください。',
      '※ `get_visual_schemas` で "' + baseId + '" の構造を確認し、html は書かず baseTemplateId + sampleData + 任意theme(HEX) だけで構成してください。',
      '',
      '```json',
      '{"format":"briefcard-preset-bundle","schemaVersion":2,"presets":[{"id":"' + baseId + '-custom","name":"' + name + '・定例用","baseTemplateId":"' + baseId + '","category":"自作プリセット","description":"用途説明","sampleData":{}}]}',
      '```',
      '',
      '【変えたいポイント・初期データ】',
      '（ここに「項目名を変えたい」「色味を強調したい」などを書いて送信）'
    ].join('\n');
  }

  function updateAgentPromptPreview() {
    var pre = $('agent-prompt-preview');
    if (pre) pre.textContent = buildAgentNewTemplatePrompt();
  }

  function normalizeImportJson(rawText) {
    var s = String(rawText || '').trim();
    if (!s) return '';
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) {
      s = fence[1].trim();
    }
    var firstBrace = s.indexOf('{');
    var lastBrace = s.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      s = s.slice(firstBrace, lastBrace + 1);
    }
    try {
      var obj = JSON.parse(s);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        if (typeof obj.baseTemplateId === 'string' && !Array.isArray(obj.presets)) {
          return JSON.stringify({ format: 'briefcard-preset-bundle', schemaVersion: 2, presets: [obj] });
        }
        if (Array.isArray(obj.presets) && !obj.format) {
          obj.format = 'briefcard-preset-bundle';
          return JSON.stringify(obj);
        }
        if (Array.isArray(obj.templates) && !Array.isArray(obj.presets)) {
          return JSON.stringify({ format: 'briefcard-preset-bundle', schemaVersion: 2, presets: obj.templates });
        }
      }
      if (Array.isArray(obj)) {
        return JSON.stringify({ format: 'briefcard-preset-bundle', schemaVersion: 2, presets: obj });
      }
      return s;
    } catch (e) {
      return s;
    }
  }

  function renderCustomTabList() {
    var wrap = $('custom-list');
    wrap.innerHTML = '';
    if (!state) return;

    var customs = state.templates.filter(function (t) { return t.isCustom; });
    $('custom-count-badge').textContent = customs.length + '件';

    if (!customs.length) {
      wrap.appendChild(el('div', 'status-box', 'まだ自作プリセットはありません。上の「新しく作る依頼文をコピー」からAIに作ってもらうのが簡単です。'));
      return;
    }

    customs.forEach(function (c) {
      var box = el('div', 'tpl-item');
      box.style.cursor = 'default';

      var iconWrap = el('div', 'tpl-icon-wrap');
      renderIconInto(iconWrap, c.id, c.baseTemplateId);

      var body = el('div', 'tpl-body');
      var top = el('div', 'tpl-top');
      top.appendChild(el('span', 'tpl-name', c.name + ' (' + c.id + ')'));

      var btns = el('div', '');
      btns.style.display = 'flex';
      btns.style.gap = '4px';
      btns.style.flex = 'none';

      var editBtn = el('button', 'btn', '編集');
      editBtn.type = 'button';
      editBtn.style.padding = '4px 8px';
      editBtn.addEventListener('click', function () {
        loadCustomEditor(c.id);
      });

      var delBtn = el('button', 'btn danger', '削除');
      delBtn.type = 'button';
      delBtn.style.padding = '4px 8px';
      delBtn.addEventListener('click', function () {
        orca.plugin.request('custom.delete', { templateId: c.id }).then(function (res) {
          if (editingCustomId === c.id) resetCustomForm();
          applyState(res.state);
          showToast('「' + c.id + '」を削除しました');
        }).catch(function (err) {
          showToast('削除エラー: ' + (err && err.message ? err.message : err));
        });
      });

      btns.appendChild(editBtn);
      btns.appendChild(delBtn);
      top.appendChild(btns);
      body.appendChild(top);
      body.appendChild(el('div', 'tpl-desc', (c.baseTemplateId ? 'ベース: ' + c.baseTemplateId + ' ・ ' : '') + c.description));

      box.appendChild(iconWrap);
      box.appendChild(body);
      wrap.appendChild(box);
    });
  }

  function loadCustomEditor(templateId) {
    var tpl = state && state.templates ? state.templates.find(function (t) { return t.id === templateId; }) : null;
    if (!tpl) return;
    editingCustomId = tpl.isCustom ? tpl.id : null;
    $('c-id').value = tpl.isCustom ? tpl.id : tpl.id + '-custom';
    $('c-name').value = tpl.isCustom ? tpl.name : tpl.name + '（プリセット）';
    $('c-base').value = tpl.baseTemplateId || (tpl.isCustom ? '01-kpi-hero' : tpl.id);
    $('c-cat').value = tpl.isCustom ? tpl.category : '自作プリセット';
    $('c-pal').value = tpl.defaultPalette || state.settings.defaultPalette;
    $('c-desc').value = tpl.description || '';
    $('c-primary').value = (tpl.theme && tpl.theme.primary) || '';
    $('c-secondary').value = (tpl.theme && tpl.theme.secondary) || '';
    $('c-bg').value = (tpl.theme && tpl.theme.bg) || '';
    $('c-sample').value = JSON.stringify(tpl.sampleData || {}, null, 2);
    switchTab('custom');
    var manual = $('manual-custom-details');
    if (manual) {
      manual.open = true;
      if (manual.scrollIntoView) manual.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    runCustomValidation();
  }

  function resetCustomForm() {
    editingCustomId = null;
    $('c-id').value = '';
    $('c-name').value = '';
    if (state && state.templates) {
      var firstBuiltIn = state.templates.find(function (t) { return !t.isCustom; });
      if (firstBuiltIn) $('c-base').value = firstBuiltIn.id;
    }
    $('c-cat').value = '自作プリセット';
    if (state) $('c-pal').value = state.settings.defaultPalette;
    $('c-desc').value = '';
    $('c-primary').value = '';
    $('c-secondary').value = '';
    $('c-bg').value = '';
    $('c-sample').value = '';
    var box = $('c-validation');
    box.className = 'status-box';
    box.textContent = 'ベース型を選び「＋ ベース型のサンプルJSONを差し込む」を押してください。';
  }

  function collectFormTheme() {
    var out = {};
    var p = $('c-primary').value.trim();
    var s = $('c-secondary').value.trim();
    var b = $('c-bg').value.trim();
    if (p) out.primary = p;
    if (s) out.secondary = s;
    if (b) out.bg = b;
    return Object.keys(out).length ? out : undefined;
  }

  function runCustomValidation() {
    var id = $('c-id').value.trim();
    var name = $('c-name').value.trim();
    var baseTemplateId = $('c-base').value;
    var rawSample = $('c-sample').value.trim();
    if (!id && !name && !rawSample) return;

    var box = $('c-validation');
    var parsedSample = null;
    try {
      parsedSample = rawSample ? JSON.parse(rawSample) : {};
    } catch (err) {
      box.innerHTML = '';
      box.className = 'status-box err';
      box.appendChild(el('strong', '', 'JSON構文エラー（保存前に修正してください）'));
      var ul = document.createElement('ul');
      ul.appendChild(el('li', '', '✖ ' + (err && err.message ? err.message : String(err))));
      box.appendChild(ul);
      return;
    }

    orca.plugin.request('custom.validate', {
      id: id || 'sample-preset',
      name: name || '名称未入力',
      baseTemplateId: baseTemplateId,
      defaultPalette: $('c-pal').value,
      theme: collectFormTheme(),
      sampleData: parsedSample,
      editingId: editingCustomId || undefined
    }).then(function (res) {
      box.innerHTML = '';
      box.className = 'status-box ' + (res.valid ? 'ok' : 'err');
      var title = res.valid
        ? '検証合格（' + res.bytes + ' bytes）— 保存できます'
        : 'エラー ' + res.errors.length + '件（保存前に修正してください）';
      box.appendChild(el('strong', '', title));

      var allMsgs = res.errors.map(function (m) { return '✖ ' + m; })
        .concat(res.warnings.map(function (m) { return '⚠ ' + m; }));
      if (allMsgs.length) {
        var ul2 = document.createElement('ul');
        allMsgs.forEach(function (msg) {
          ul2.appendChild(el('li', '', msg));
        });
        box.appendChild(ul2);
      }
    }).catch(function () {});
  }

  function scheduleValidation() {
    if (validateTimer) clearTimeout(validateTimer);
    validateTimer = setTimeout(runCustomValidation, 240);
  }

  function renderSettingsAndStats() {
    if (!state) return;
    renderFrequencyStrip();

    var baseSel = $('c-base');
    if (baseSel) {
      var prevBase = baseSel.value;
      baseSel.innerHTML = '';
      state.templates.filter(function (t) { return !t.isCustom; }).forEach(function (t) {
        var o = document.createElement('option');
        o.value = t.id;
        o.textContent = t.id + '｜' + t.name;
        baseSel.appendChild(o);
      });
      if (prevBase && state.templates.some(function (t) { return !t.isCustom && t.id === prevBase; })) {
        baseSel.value = prevBase;
      }
    }

    var palSel = $('c-pal');
    if (palSel) {
      var prev = palSel.value;
      palSel.innerHTML = '';
      state.palettes.forEach(function (p) {
        var o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.label;
        palSel.appendChild(o);
      });
      palSel.value = prev && state.palettes.some(function (p) { return p.id === prev; })
        ? prev
        : state.settings.defaultPalette;
    }

    $('s-primary').value = state.settings.customPrimary;
    $('s-primary-pick').value = state.settings.customPrimary || '#1D4ED8';
    $('s-secondary').value = state.settings.customSecondary;
    $('s-secondary-pick').value = state.settings.customSecondary || '#C81E1E';
    $('s-bg').value = state.settings.customBg;
    $('s-bg-pick').value = state.settings.customBg || '#F6F5F0';

    var hasCustomColor = Boolean(state.settings.customPrimary || state.settings.customSecondary || state.settings.customBg);
    var colorBadge = $('adv-colors-badge');
    if (colorBadge) {
      colorBadge.textContent = hasCustomColor ? 'カスタム中' : '既定色';
      colorBadge.classList.toggle('accent', hasCustomColor);
    }

    var archiveOn = state.settings.archiveEnabled !== false;
    $('s-motion').checked = Boolean(state.settings.motionEnabled);
    $('s-archive-enabled').checked = archiveOn;
    $('s-archive-index').checked = state.settings.archiveIndexEnabled !== false;
    $('s-archive-index').disabled = !archiveOn;
    var idxRow = $('row-archive-index');
    if (idxRow) idxRow.classList.toggle('is-disabled', !archiveOn);

    var folderName = state.settings.archiveFolderName || 'briefcard-files';
    $('s-archive-folder').value = folderName;
    if ($('adv-folder-badge')) $('adv-folder-badge').textContent = folderName;

    $('menu-len-pill').textContent = state.compactMenu.length + '文字';
    $('menu-preview').textContent = state.compactMenu;

    var statsWrap = $('stats-summary');
    statsWrap.innerHTML = '';
    var totalRow = el('div', 'stat-row');
    totalRow.appendChild(el('span', '', '累計生成数（端末内ローカル集計）'));
    totalRow.appendChild(el('strong', '', state.stats.totalRenders + '回'));
    statsWrap.appendChild(totalRow);

    var entries = Object.entries(state.stats.templateCounts || {}).sort(function (a, b) {
      return b[1] - a[1];
    }).slice(0, 5);
    entries.forEach(function (pair) {
      var r = el('div', 'stat-row');
      r.appendChild(el('span', '', pair[0]));
      r.appendChild(el('span', 'pill', pair[1] + '回'));
      statsWrap.appendChild(r);
    });
  }

  function renderOnboardingAndSkillStatus() {
    if (!state) return;
    var ob = state.onboarding || {
      completed: false,
      skillInstalled: false,
      skillInstalledPath: null,
      skillDefaultTargetPath: '~/.gemini/config/skills/briefcard-lite/SKILL.md'
    };

    var banner = $('onboarding-banner');
    if (banner) {
      banner.classList.toggle('hidden', Boolean(ob.completed));
    }

    var displayTarget = formatDisplayPath(ob.skillInstalled ? (ob.skillInstalledPath || ob.skillDefaultTargetPath) : ob.skillDefaultTargetPath);
    var targetPathText = ob.skillInstalled ? ('導入済み先: ' + displayTarget) : ('配置先: ' + displayTarget);

    [
      ['onboard-skill-badge', 'onboard-skill-path', 'btn-onboard-install-skill'],
      ['settings-skill-badge', 'settings-skill-path', 'btn-install-skill']
    ].forEach(function (ids) {
      var badge = $(ids[0]);
      var pathEl = $(ids[1]);
      var btn = $(ids[2]);
      if (badge) {
        badge.textContent = ob.skillInstalled ? '✓ 導入済み' : '未導入';
        badge.classList.toggle('ok', Boolean(ob.skillInstalled));
      }
      if (pathEl) pathEl.textContent = targetPathText;
      if (btn) btn.classList.toggle('hidden', Boolean(ob.skillInstalled));
    });
  }

  function applyState(nextState) {
    state = nextState;
    $('hdr-count').textContent = state.templates.length + '型';
    $('hdr-palette').textContent = state.settings.defaultPalette;
    renderOnboardingAndSkillStatus();
    renderPaletteStrip();
    renderCategoryChips();
    renderTemplateList();
    renderCustomTabList();
    renderSettingsAndStats();
    updateAgentPromptPreview();
    renderLivePreview(false);
  }

  function bindInstantToggle(inputId, settingKey, label) {
    var input = $(inputId);
    if (!input) return;
    input.addEventListener('change', function () {
      var patch = {};
      patch[settingKey] = Boolean(input.checked);
      orca.plugin.request('settings.update', patch).then(function (res) {
        applyState(res.state);
        showToast(label + (input.checked ? 'をONにしました' : 'をOFFにしました'));
      }).catch(function (err) {
        input.checked = !input.checked;
        showToast('設定エラー: ' + (err && err.message ? err.message : err));
      });
    });
  }

  function bindEvents() {
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.tab);
      });
    });

    $('width-group').querySelectorAll('.w-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        previewWidth = Number(btn.dataset.width) || 320;
        $('width-group').querySelectorAll('.w-btn').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        scalePreviewFrame();
      });
    });

    $('btn-rerender').addEventListener('click', function () {
      renderLivePreview(false);
    });

    $('search-input').addEventListener('input', function (e) {
      searchQuery = e.target.value || '';
      renderTemplateList();
    });

    $('btn-copy-prompt').addEventListener('click', function () {
      var tpl = getSelectedTemplate();
      if (!tpl) return;
      copyText(lastPromptText || ('テンプレート ' + tpl.id + ' で図解を作成してください'), '指示プロンプト');
    });

    $('btn-copy-json').addEventListener('click', function () {
      var tpl = getSelectedTemplate();
      if (!tpl) return;
      copyText(JSON.stringify(tpl.sampleData, null, 2), 'サンプルJSON');
    });

    $('btn-save-html').addEventListener('click', function () {
      var tpl = getSelectedTemplate();
      if (!tpl || !lastRenderedHtml) return;
      if (!orca.files || !orca.files.saveAs) {
        copyText(lastRenderedHtml, 'HTML');
        return;
      }
      orca.files.saveAs({
        suggestedName: tpl.id + '-' + state.settings.defaultPalette + '.html',
        mimeType: 'text/html;charset=utf-8',
        data: lastRenderedHtml
      }).then(function (res) {
        if (res && res.status === 'saved') showToast('HTMLを保存しました');
      }).catch(function (err) {
        showToast('保存エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-toggle-fav').addEventListener('click', function () {
      var tpl = getSelectedTemplate();
      if (!tpl) return;
      orca.plugin.request('favorite.toggle', { templateId: tpl.id }).then(function (res) {
        tpl.isFavorite = res.isFavorite;
        renderCategoryChips();
        renderTemplateList();
        $('btn-toggle-fav').textContent = res.isFavorite ? '★ 解除' : '☆ お気に入り';
      }).catch(function (err) {
        showToast('エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-clone-custom').addEventListener('click', function () {
      var tpl = getSelectedTemplate();
      if (!tpl) return;
      loadCustomEditor(tpl.id);
    });

    $('btn-copy-agent-new').addEventListener('click', function () {
      copyText(buildAgentNewTemplatePrompt(), 'AIへの新規作成依頼文');
    });

    $('btn-copy-agent-remix').addEventListener('click', function () {
      var tpl = getSelectedTemplate();
      copyText(buildAgentRemixTemplatePrompt(tpl), '選択中の型の改造依頼文');
    });

    $('btn-insert-base-sample').addEventListener('click', function () {
      var baseId = $('c-base').value;
      var baseTpl = state && state.templates ? state.templates.find(function (t) { return !t.isCustom && t.id === baseId; }) : null;
      if (!baseTpl) return;
      if (!$('c-id').value.trim()) $('c-id').value = baseId + '-custom';
      if (!$('c-name').value.trim()) $('c-name').value = baseTpl.name + '（プリセット）';
      if (!$('c-desc').value.trim()) $('c-desc').value = baseTpl.description || '';
      $('c-sample').value = JSON.stringify(baseTpl.sampleData || {}, null, 2);
      runCustomValidation();
    });

    ['c-id', 'c-name', 'c-base', 'c-pal', 'c-primary', 'c-secondary', 'c-bg', 'c-sample'].forEach(function (fieldId) {
      $(fieldId).addEventListener('input', scheduleValidation);
      $(fieldId).addEventListener('change', scheduleValidation);
    });

    $('btn-reset-custom-form').addEventListener('click', resetCustomForm);

    $('custom-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var parsedSample;
      try {
        parsedSample = JSON.parse($('c-sample').value || '{}');
      } catch (err) {
        showToast('サンプルJSON構文エラー: ' + (err && err.message ? err.message : err));
        return;
      }
      orca.plugin.request('custom.save', {
        id: $('c-id').value.trim(),
        name: $('c-name').value.trim(),
        baseTemplateId: $('c-base').value,
        category: $('c-cat').value.trim() || '自作プリセット',
        defaultPalette: $('c-pal').value,
        theme: collectFormTheme(),
        description: $('c-desc').value.trim(),
        sampleData: parsedSample,
        editingId: editingCustomId || undefined
      }).then(function (res) {
        selectedId = res.preset.id;
        editingCustomId = res.preset.id;
        applyState(res.state);
        showToast('プリセット「' + res.preset.id + '」を保存しました');
      }).catch(function (err) {
        showToast('保存エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-export-custom').addEventListener('click', function () {
      orca.plugin.request('custom.export', {}).then(function (res) {
        if (!res.count) {
          showToast('書き出し対象の自作プリセットがありません');
          return;
        }
        if (!orca.files || !orca.files.saveAs) {
          copyText(res.bundleJson, '自作プリセットJSON');
          return;
        }
        return orca.files.saveAs({
          suggestedName: res.filename,
          mimeType: 'application/json;charset=utf-8',
          data: res.bundleJson
        }).then(function (saved) {
          if (saved && saved.status === 'saved') showToast(res.count + '件を書き出しました');
        });
      }).catch(function (err) {
        showToast('エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-toggle-import').addEventListener('click', function () {
      $('import-box').classList.toggle('hidden');
    });

    $('btn-run-import').addEventListener('click', function () {
      var raw = normalizeImportJson($('import-json').value);
      if (!raw) return;
      var overwrite = $('import-overwrite') ? Boolean($('import-overwrite').checked) : false;
      orca.plugin.request('custom.import', { bundleJson: raw, overwrite: overwrite }).then(function (res) {
        applyState(res.state);
        $('import-box').classList.add('hidden');
        $('import-json').value = '';
        showToast(res.imported + '件取り込みました（スキップ ' + res.skipped.length + '件）');
      }).catch(function (err) {
        showToast('取込エラー: ' + (err && err.message ? err.message : err));
      });
    });

    bindInstantToggle('s-motion', 'motionEnabled', 'アニメーション設定');
    bindInstantToggle('s-archive-enabled', 'archiveEnabled', '案件フォルダへの自動保存');
    bindInstantToggle('s-archive-index', 'archiveIndexEnabled', '一覧ページ自動生成');

    [
      ['s-primary-pick', 's-primary'],
      ['s-secondary-pick', 's-secondary'],
      ['s-bg-pick', 's-bg']
    ].forEach(function (pair) {
      $(pair[0]).addEventListener('input', function (e) {
        $(pair[1]).value = String(e.target.value || '').toUpperCase();
      });
      $(pair[1]).addEventListener('input', function (e) {
        var v = String(e.target.value || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(v)) $(pair[0]).value = v;
      });
    });

    $('btn-save-settings').addEventListener('click', function () {
      orca.plugin.request('settings.update', {
        customPrimary: $('s-primary').value.trim(),
        customSecondary: $('s-secondary').value.trim(),
        customBg: $('s-bg').value.trim()
      }).then(function (res) {
        applyState(res.state);
        showToast('カスタム色を反映しました');
      }).catch(function (err) {
        showToast('設定エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-clear-colors').addEventListener('click', function () {
      orca.plugin.request('settings.update', {
        customPrimary: '',
        customSecondary: '',
        customBg: ''
      }).then(function (res) {
        applyState(res.state);
        showToast('既定色に戻しました');
      }).catch(function (err) {
        showToast('エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-save-archive').addEventListener('click', function () {
      orca.plugin.request('settings.update', {
        archiveFolderName: $('s-archive-folder').value.trim() || 'briefcard-files'
      }).then(function (res) {
        applyState(res.state);
        showToast('保存先フォルダ名を変更しました');
      }).catch(function (err) {
        showToast('設定エラー: ' + (err && err.message ? err.message : err));
      });
    });

    $('btn-copy-menu').addEventListener('click', function () {
      if (state) copyText(state.compactMenu, '軽量メニュー');
    });

    $('btn-copy-skill').addEventListener('click', function () {
      if (state) copyText(state.liteSkillMarkdown, '軽量スキル');
    });

    function runSkillInstall() {
      orca.plugin.request('skill.installLite', {}).then(function (res) {
        applyState(res.state);
        showToast(res.alreadyExisted ? 'スキルはすでに導入済みです' : 'Antigravity 用スキルを配置しました');
      }).catch(function (err) {
        showToast('配置エラー: ' + (err && err.message ? err.message : err));
      });
    }

    if ($('btn-onboard-install-skill')) {
      $('btn-onboard-install-skill').addEventListener('click', runSkillInstall);
    }
    if ($('btn-install-skill')) {
      $('btn-install-skill').addEventListener('click', runSkillInstall);
    }
    if ($('btn-onboard-copy-skill')) {
      $('btn-onboard-copy-skill').addEventListener('click', function () {
        if (state) copyText(state.liteSkillMarkdown, '軽量スキル');
      });
    }
    if ($('btn-onboard-finish')) {
      $('btn-onboard-finish').addEventListener('click', function () {
        orca.plugin.request('onboarding.complete', {}).then(function (res) {
          applyState(res.state);
          showToast('初期セットアップを完了しました（設定タブからいつでも開けます）');
        }).catch(function (err) {
          showToast('設定エラー: ' + (err && err.message ? err.message : err));
        });
      });
    }
    if ($('btn-onboard-skip')) {
      $('btn-onboard-skip').addEventListener('click', function () {
        orca.plugin.request('onboarding.complete', {}).then(function (res) {
          applyState(res.state);
          showToast('初期セットアップを設定タブへしまいました');
        }).catch(function (err) {
          showToast('エラー: ' + (err && err.message ? err.message : err));
        });
      });
    }
    if ($('btn-reopen-onboarding')) {
      $('btn-reopen-onboarding').addEventListener('click', function () {
        orca.plugin.request('onboarding.complete', { reset: true }).then(function (res) {
          applyState(res.state);
          switchTab('gallery');
          if (window.scrollTo) window.scrollTo({ top: 0, behavior: 'smooth' });
          showToast('初期セットアップを表示しました');
        }).catch(function (err) {
          showToast('エラー: ' + (err && err.message ? err.message : err));
        });
      });
    }

    $('btn-save-skill').addEventListener('click', function () {
      if (!state) return;
      if (!orca.files || !orca.files.saveAs) {
        copyText(state.liteSkillMarkdown, '軽量SKILL.md');
        return;
      }
      orca.files.saveAs({
        suggestedName: 'SKILL.md',
        mimeType: 'text/markdown;charset=utf-8',
        data: state.liteSkillMarkdown
      }).then(function (res) {
        if (res && res.status === 'saved') showToast('SKILL.md を保存しました');
      }).catch(function (err) {
        showToast('保存エラー: ' + (err && err.message ? err.message : err));
      });
    });

    if ($('btn-reset-usage')) {
      $('btn-reset-usage').addEventListener('click', function () {
        orca.plugin.request('usage.reset', {}).then(function (res) {
          applyState(res.state);
          showToast('ローカル利用カウントをリセットしました');
        }).catch(function (err) {
          showToast('エラー: ' + (err && err.message ? err.message : err));
        });
      });
    }

    window.addEventListener('resize', scalePreviewFrame);
    if ('ResizeObserver' in window) {
      var lastObservedWidth = 0;
      new ResizeObserver(function () {
        var stage = $('preview-stage');
        var w = stage ? stage.clientWidth : 0;
        if (w && w !== lastObservedWidth) {
          lastObservedWidth = w;
          if (window.requestAnimationFrame) {
            window.requestAnimationFrame(scalePreviewFrame);
          } else {
            scalePreviewFrame();
          }
        }
      }).observe($('preview-stage'));
    }
  }

  function init() {
    bindEvents();
    if (!orca || !orca.plugin) {
      $('preview-title').textContent = 'Orca フレームAPIが見つかりません';
      return;
    }

    orca.plugin.on('state.changed', function (nextState) {
      applyState(nextState);
    });

    orca.on('theme', function () {
      scalePreviewFrame();
    });

    orca.plugin.request('state.get').then(function (initialState) {
      applyState(initialState);
    }).catch(function (err) {
      $('preview-title').textContent = '初期化エラー: ' + (err && err.message ? err.message : err);
    });
  }

  init();
})();
