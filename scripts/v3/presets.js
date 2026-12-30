/* Topology V3 style presets, semantic planes, ISA-101 quiet mode, and static export compensation.
 * Shared by Node build tools and the self-contained offline viewer.
 */
(function (root, factory) {
  const catalog = typeof module === 'object' && module.exports
    ? require('../../assets/style-presets.json')
    : root.TopologyStylePresets;
  const api = factory(catalog);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TopologyV3Presets = api;
})(typeof globalThis === 'object' ? globalThis : this, function (catalog) {
  'use strict';

  const FALLBACK_CATALOG = {
    default: 'precision-disc',
    presets: {
      'precision-disc': {
        id: 'precision-disc',
        archetype: '02',
        label: '精密圆盘 · v2.2 基线',
        shortLabel: '精密圆盘',
        nodeShape: 'circle',
        lightOnly: false,
        exportFallback: false,
        regionRadius: 10,
        bandRadius: 6,
        edgeWidthScale: 1,
        edgeCornerRadius: 12
      }
    }
  };
  const store = catalog && catalog.presets ? catalog : FALLBACK_CATALOG;
  const presetIds = Object.keys(store.presets);
  const defaultPreset = store.default || 'precision-disc';

  const PLANE_META = Object.freeze({
    'scale-up':  { id: 'scale-up',  label: 'Scale-Up 互联',  shortLabel: 'Scale-Up',  width: 2.8, dash: '',    colorKey: 'cyan',    category: 'ai' },
    'scale-out': { id: 'scale-out', label: 'Scale-Out 织网',  shortLabel: 'Scale-Out', width: 2.1, dash: '',    colorKey: 'blue',    category: 'ai' },
    'storage':   { id: 'storage',   label: 'Storage 存储面', shortLabel: 'Storage',   width: 2.0, dash: '',    colorKey: 'green',   category: 'ai' },
    'mgmt':      { id: 'mgmt',      label: 'OOB / 管理面',   shortLabel: 'Mgmt',      width: 1.4, dash: '1 5', colorKey: 'soft',    category: 'ops' },
    'control':   { id: 'control',   label: 'Control 控制面', shortLabel: 'Control',   width: 1.45, dash: '5 4', colorKey: 'control', category: 'dual' },
    'data':      { id: 'data',      label: 'Data 数据面',    shortLabel: 'Data',      width: 2.2, dash: '',    colorKey: 'line',    category: 'dual' }
  });
  const planeIds = Object.keys(PLANE_META);

  function getPreset(id) {
    return store.presets[presetIds.includes(id) ? id : defaultPreset];
  }

  function resolveTheme(presetId, requestedTheme) {
    const preset = getPreset(presetId);
    const wanted = requestedTheme === 'dark' ? 'dark' : 'light';
    if (preset.lightOnly && wanted === 'dark') {
      return { theme: 'light', fallbackFromDark: true };
    }
    return { theme: wanted, fallbackFromDark: false };
  }

  function resolvePalette(presetId, requestedTheme, basePalettes, options = {}) {
    const preset = getPreset(presetId);
    const { theme, fallbackFromDark } = resolveTheme(preset.id, requestedTheme);
    const base = { ...(basePalettes[theme] || basePalettes.light) };
    const override = preset.surface?.[theme] || preset.surface?.light || {};
    const merged = {
      ...base,
      ...override,
      rule: override.rule || (theme === 'dark' ? '#758EA9' : '#697C91'),
      control: override.control || (theme === 'dark' ? '#818CF8' : '#4F46E5'),
      controlZone: override.controlZone || (theme === 'dark' ? '#151B30' : '#F3F4FB'),
      controlRule: override.controlRule || (theme === 'dark' ? '#818CF8' : '#6467C4')
    };

    if (options.isa101) {
      // ISA-101 High-Performance HMI: calm neutral canvas + quiet normal state, high-contrast abnormal pop-out.
      const quiet = theme === 'dark'
        ? {
            paper: '#1B1F24',
            ink: '#E2E7EE',
            muted: '#9AA5B1',
            soft: '#92A0B1',
            rule: '#798694',
            zone: '#22272E',
            inner: '#272D35',
            note: '#232931',
            pipe: '#2B323B',
            disc: '#262C34',
            border: '#798694',
            line: '#8B96A3',
            blue: '#7C8B9B',
            cyan: '#7C8B9B',
            pink: '#8A8694',
            green: '#7E8C88',
            amber: '#F59E0B',
            failure: '#FF7981',
            standby: '#92A0B1',
            control: '#8A93A6',
            cardBg: '#252B33'
          }
        : {
            paper: '#ECEFF2',
            ink: '#1F2933',
            muted: '#52606D',
            soft: '#515E6B',
            rule: '#667481',
            zone: '#E3E7EC',
            inner: '#EFF2F5',
            note: '#E8ECEF',
            pipe: '#DCE2E8',
            disc: '#E4E8ED',
            border: '#6C7A89',
            line: '#5C6B7A',
            blue: '#5C6B7A',
            cyan: '#5C6B7A',
            pink: '#6B6675',
            green: '#5A6B66',
            amber: '#974306',
            failure: '#B91C1C',
            standby: '#515E6B',
            control: '#5A6475',
            cardBg: '#F4F6F8'
          };
      Object.assign(merged, quiet, { controlZone: quiet.zone, controlRule: quiet.rule });
    }

    // Preserve the light hairline on decorative frames only. Semantic boundaries
    // need the same contrast floor as paths, even in quiet/export mode.
    merged.divider = preset.id === 'precision-disc' && !options.isa101 ? base.rule : merged.rule;
    if (options.exportSafe && theme === 'dark' && !options.isa101) {
      merged.line = '#9EB4CE';
      merged.border = '#89A4C4';
    }
    if (options.exportSafe && preset.exportFallback) merged.glassOpacity = 1;

    return { palette: merged, preset, effectiveTheme: theme, fallbackFromDark };
  }

  function resolveIconColors(iconPal, presetId, theme, options = {}) {
    const preset = getPreset(presetId);
    let out = { ...iconPal };
    if (preset.id === 'risograph-duotone') {
      out = {
        ...out,
        ink: '#1D3557',
        accent: preset.surface.light.spotSecondary,
        muted: '#586B82',
        disc: '#FBF8F1',
        border: '#1D3557',
        categories: undefined
      };
    }
    if (options.isa101) {
      out = theme === 'dark'
        ? { ...out, ink: '#D7DEE6', accent: '#9BA7B5', muted: '#91A0B1', disc: '#272D35', border: '#85919E', categories: undefined }
        : { ...out, ink: '#2F3B47', accent: '#5C6B7A', muted: '#657381', disc: '#E6EAEF', border: '#657381', categories: undefined };
    }
    // Palette assets stay immutable. Secondary icon strokes and rims may
    // sit on a darker band than the palette's own disc.
    if (!options.isa101 && preset.id !== 'risograph-duotone' && theme === 'light') {
      const shade = (hex, factor) => '#' + hex.slice(1).match(/../g)
        .map(pair => Math.round(parseInt(pair, 16) * factor).toString(16).padStart(2, '0')).join('');
      out.muted = shade(out.muted, .64);
      out.border = shade(out.border, .92);
    }
    return out;
  }

  function hasValidSparkline(n) {
    const values = n.sparkline?.values;
    return Array.isArray(values) && values.length >= 2 && values.length <= 120 && values.every(Number.isFinite);
  }

  function validKpis(n) {
    return Array.isArray(n.kpis) ? n.kpis.filter(k => typeof k?.label === 'string' && k.label.trim() &&
      (Number.isFinite(k.value) || (typeof k.value === 'string' && k.value.trim()))).slice(0, 3) : [];
  }

  function nodeFootprint(node, presetId) {
    if (node.isCluster) return {shape:'rect', w:244, h:88, rx:12, r:122};
    const preset = getPreset(presetId);
    if (preset.nodeShape === 'card') {
      const spark = hasValidSparkline(node), count = validKpis(node).length;
      const w = Math.max(node.compact ? preset.compactCardWidth : preset.cardWidth, count === 3 ? 166 : 0);
      // Leave a separate header for badges. Offsets from free-standing disc
      // labels are retained in the model but never move text out of its cell.
      const badges = !!(node.deployment || node.count || node.focus || node.standby || (node.status && node.status !== 'normal'));
      const header = badges ? 24 : 0;
      if (node.stacked_card && node.compact && !node.meta && !node.deployment && !node.count && !spark && !count && !node.sla) {
        return {shape:'rect', stacked:true, w:82, h:60+header, rx:9, r:41, header, body:60};
      }
      const body = Math.max(node.compact ? preset.compactCardHeight : preset.cardHeight, node.meta ? 62 : 52);
      const h = header + body + (spark ? 20 : 0) + (count ? 22 : 0);
      return { shape: 'rect', w, h, rx: preset.cardRadius, r: Math.max(w,h)/2, header, body };
    }
    const baseR = node.compact ? 32 : 42;
    const r = preset.id === 'dual-plane-split' && node.plane === 'control' ? Math.round(baseR * .86) : baseR;
    return { shape: 'circle', r, w: r * 2, h: r * 2, rx: r };
  }

  function planeStyle(plane, palette) {
    const meta = PLANE_META[plane];
    if (!meta) return null;
    return {
      ...meta,
      color: palette[meta.colorKey] || palette.line
    };
  }

  function exportStrokeWidth(width, exportSafe) {
    const w = Number(width) || 1.8;
    return exportSafe ? Math.max(1.35, w) : w;
  }

  return {
    catalog: store,
    presetIds,
    defaultPreset,
    PLANE_META,
    planeIds,
    getPreset,
    resolveTheme,
    resolvePalette,
    resolveIconColors,
    hasValidSparkline, validKpis, nodeFootprint,
    planeStyle,
    exportStrokeWidth
  };
});
