/* ============================================================
 * Variant System — Unity-Prefab-Variant style overrides for any
 * data type. Project-agnostic: works with balls, levels, NPCs,
 * weapons, anything that has a typeId + variantId + props.
 *
 *   window.VariantSystem.defineBase(typeId, defaultProps)
 *   window.VariantSystem.registerVariant(typeId, variantId, name, overrides?)
 *   window.VariantSystem.resolve(typeId, variantId)   -> {prop: value}
 *   window.VariantSystem.setOverride(typeId, variantId, prop, value)
 *   window.VariantSystem.unsetOverride(typeId, variantId, prop)
 *   window.VariantSystem.setBase(typeId, prop, value)
 *   window.VariantSystem.isOverridden(typeId, variantId, prop)
 *   window.VariantSystem.listVariants(typeId)
 *   window.VariantSystem.listProps(typeId)
 *   window.VariantSystem.save() / load()
 *   window.VariantSystem.on('change', cb) -> off()
 *   window.VariantSystem.mountEditor({container, typeId, propsSchema?,
 *                                      onSelect, renderThumb?})
 *
 * Storage: localStorage['gpc_variants']
 *   {[typeId]: {base: {...}, variants: {[variantId]: {name, overrides}}}}
 * ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'gpc_variants';
  var store = {};   // in-memory mirror
  var listeners = { change: [] };

  // ---------- storage ----------
  function load() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      store = raw ? JSON.parse(raw) : {};
    } catch (e) { store = {}; }
    return store;
  }
  function save() {
    try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); }
    catch (e) {}
    fire('change', { type: 'save' });
  }
  function ensureType(typeId) {
    if (!store[typeId]) store[typeId] = { base: {}, variants: {} };
    if (!store[typeId].base) store[typeId].base = {};
    if (!store[typeId].variants) store[typeId].variants = {};
    return store[typeId];
  }

  // ---------- core API ----------
  function defineBase(typeId, defaults) {
    var t = ensureType(typeId);
    // Only seed missing keys; don't clobber user edits.
    Object.keys(defaults || {}).forEach(function (k) {
      if (!(k in t.base)) t.base[k] = defaults[k];
    });
    save();
  }

  function registerVariant(typeId, variantId, name, overrides) {
    var t = ensureType(typeId);
    if (!t.variants[variantId]) {
      t.variants[variantId] = { name: name || variantId, overrides: {} };
    } else if (name && !t.variants[variantId].name) {
      t.variants[variantId].name = name;
    }
    if (overrides && typeof overrides === 'object') {
      Object.keys(overrides).forEach(function (k) {
        if (!(k in t.variants[variantId].overrides)) {
          t.variants[variantId].overrides[k] = overrides[k];
        }
      });
    }
    save();
    return t.variants[variantId];
  }

  function resolve(typeId, variantId) {
    var t = store[typeId];
    if (!t) return {};
    var out = {};
    Object.keys(t.base).forEach(function (k) { out[k] = t.base[k]; });
    var v = t.variants && t.variants[variantId];
    if (v && v.overrides) {
      Object.keys(v.overrides).forEach(function (k) { out[k] = v.overrides[k]; });
    }
    return out;
  }

  function setOverride(typeId, variantId, prop, value) {
    var t = ensureType(typeId);
    if (!t.variants[variantId]) registerVariant(typeId, variantId, variantId);
    t.variants[variantId].overrides[prop] = value;
    save();
    fire('change', { type: 'override', typeId: typeId, variantId: variantId, prop: prop });
  }

  function unsetOverride(typeId, variantId, prop) {
    var t = store[typeId];
    if (!t || !t.variants[variantId]) return;
    delete t.variants[variantId].overrides[prop];
    save();
    fire('change', { type: 'unset', typeId: typeId, variantId: variantId, prop: prop });
  }

  function setBase(typeId, prop, value) {
    var t = ensureType(typeId);
    t.base[prop] = value;
    save();
    fire('change', { type: 'base', typeId: typeId, prop: prop });
  }

  function isOverridden(typeId, variantId, prop) {
    var t = store[typeId];
    if (!t || !t.variants[variantId]) return false;
    return Object.prototype.hasOwnProperty.call(t.variants[variantId].overrides, prop);
  }

  function listVariants(typeId) {
    var t = store[typeId];
    if (!t) return [];
    return Object.keys(t.variants).map(function (id) {
      return {
        id: id,
        name: t.variants[id].name || id,
        overrideCount: Object.keys(t.variants[id].overrides || {}).length
      };
    });
  }

  function listProps(typeId) {
    var t = store[typeId];
    if (!t) return [];
    return Object.keys(t.base);
  }

  function applyVariantToBase(typeId, variantId) {
    var t = store[typeId];
    if (!t || !t.variants[variantId]) return;
    var ov = t.variants[variantId].overrides || {};
    Object.keys(ov).forEach(function (k) { t.base[k] = ov[k]; });
    t.variants[variantId].overrides = {};
    save();
    fire('change', { type: 'apply-to-base', typeId: typeId, variantId: variantId });
  }

  function revertAll(typeId, variantId) {
    var t = store[typeId];
    if (!t || !t.variants[variantId]) return;
    t.variants[variantId].overrides = {};
    save();
    fire('change', { type: 'revert-all', typeId: typeId, variantId: variantId });
  }

  // ---------- events ----------
  function on(evt, cb) {
    if (!listeners[evt]) listeners[evt] = [];
    listeners[evt].push(cb);
    return function off() {
      listeners[evt] = listeners[evt].filter(function (x) { return x !== cb; });
    };
  }
  function fire(evt, payload) {
    (listeners[evt] || []).forEach(function (cb) {
      try { cb(payload); } catch (e) { /* swallow */ }
    });
  }

  // Cross-tab sync via storage events.
  if (global.addEventListener) {
    global.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY) { load(); fire('change', { type: 'storage' }); }
    });
  }

  // ---------- editor UI ----------
  function inferType(val) {
    if (val === null || val === undefined) return 'string';
    if (typeof val === 'boolean') return 'boolean';
    if (typeof val === 'number') return 'number';
    return 'string';
  }

  function mountEditor(opts) {
    opts = opts || {};
    var container = typeof opts.container === 'string'
      ? document.querySelector(opts.container)
      : opts.container;
    if (!container) throw new Error('VariantSystem.mountEditor: container required');
    var typeId = opts.typeId;
    if (!typeId) throw new Error('VariantSystem.mountEditor: typeId required');

    container.innerHTML = '';
    container.classList.add('vs-root');

    var state = { selected: '__base__', modifyMode: false };

    var leftPane = document.createElement('div');
    leftPane.className = 'vs-left';
    var rightPane = document.createElement('div');
    rightPane.className = 'vs-right';
    container.appendChild(leftPane);
    container.appendChild(rightPane);

    function renderLeft() {
      leftPane.innerHTML = '';
      var header = document.createElement('div');
      header.className = 'vs-left-header';
      header.textContent = 'Prefab Variants';
      leftPane.appendChild(header);

      var baseRow = makeVariantRow({ id: '__base__', name: 'Base Prefab', overrideCount: 0, isBase: true });
      leftPane.appendChild(baseRow);

      var variants = listVariants(typeId);
      variants.forEach(function (v) {
        leftPane.appendChild(makeVariantRow(v));
      });
    }

    function makeVariantRow(v) {
      var row = document.createElement('div');
      row.className = 'vs-variant-row' + (state.selected === v.id ? ' is-selected' : '') + (v.isBase ? ' is-base' : '');
      var thumb = document.createElement('div');
      thumb.className = 'vs-thumb';
      if (typeof opts.renderThumb === 'function' && !v.isBase) {
        try { opts.renderThumb(thumb, v.id, resolve(typeId, v.id)); }
        catch (e) { thumb.textContent = '?'; }
      } else {
        thumb.textContent = v.isBase ? '◆' : '●';
      }
      var nameWrap = document.createElement('div');
      nameWrap.className = 'vs-name-wrap';
      var name = document.createElement('div');
      name.className = 'vs-name';
      name.textContent = v.name;
      var sub = document.createElement('div');
      sub.className = 'vs-sub';
      sub.textContent = v.isBase ? 'Edit base values' : (v.overrideCount + ' override' + (v.overrideCount === 1 ? '' : 's'));
      nameWrap.appendChild(name);
      nameWrap.appendChild(sub);
      var badge = document.createElement('div');
      badge.className = 'vs-badge';
      if (!v.isBase && v.overrideCount > 0) {
        badge.textContent = v.overrideCount;
        badge.classList.add('is-active');
      }
      row.appendChild(thumb);
      row.appendChild(nameWrap);
      row.appendChild(badge);
      row.addEventListener('click', function () {
        state.selected = v.id;
        state.modifyMode = false;
        if (typeof opts.onSelect === 'function') opts.onSelect(v.id);
        renderAll();
      });
      return row;
    }

    function renderRight() {
      rightPane.innerHTML = '';
      var isBase = state.selected === '__base__';
      var data = store[typeId] || ensureType(typeId);
      var props = listProps(typeId);

      var header = document.createElement('div');
      header.className = 'vs-right-header';
      var title = document.createElement('div');
      title.className = 'vs-title';
      title.textContent = isBase
        ? 'Base Prefab — ' + typeId
        : ((data.variants[state.selected] && data.variants[state.selected].name) || state.selected);
      header.appendChild(title);

      var actions = document.createElement('div');
      actions.className = 'vs-actions';
      if (!isBase) {
        var modBtn = document.createElement('button');
        modBtn.className = 'vs-btn' + (state.modifyMode ? ' is-active' : '');
        modBtn.textContent = state.modifyMode ? '🔓 Modifying' : '⚙️ Modify Variant';
        modBtn.addEventListener('click', function () {
          state.modifyMode = !state.modifyMode;
          renderRight();
        });
        actions.appendChild(modBtn);

        var applyBtn = document.createElement('button');
        applyBtn.className = 'vs-btn vs-btn-secondary';
        applyBtn.textContent = '↥ Apply to Base';
        applyBtn.title = 'Promote this variant\'s overrides into the base prefab';
        applyBtn.addEventListener('click', function () {
          if (!confirm('Apply ' + (data.variants[state.selected].name || state.selected) +
                       ' overrides to base? This affects ALL variants that don\'t override these props.')) return;
          applyVariantToBase(typeId, state.selected);
          renderAll();
        });
        actions.appendChild(applyBtn);

        var revertBtn = document.createElement('button');
        revertBtn.className = 'vs-btn vs-btn-danger';
        revertBtn.textContent = '↺ Revert All to Base';
        revertBtn.addEventListener('click', function () {
          if (!confirm('Revert ALL overrides on this variant?')) return;
          revertAll(typeId, state.selected);
          renderAll();
        });
        actions.appendChild(revertBtn);
      }
      header.appendChild(actions);
      rightPane.appendChild(header);

      var hint = document.createElement('div');
      hint.className = 'vs-hint';
      hint.textContent = isBase
        ? 'Changes to base propagate to every variant unless that variant overrides the same prop.'
        : (state.modifyMode
            ? 'Modify mode ON: editing any inherited value creates an override.'
            : 'Click "Modify Variant" to edit inherited values, or use the "·· override" button per row.');
      rightPane.appendChild(hint);

      var grid = document.createElement('div');
      grid.className = 'vs-prop-grid';
      props.forEach(function (prop) {
        grid.appendChild(makePropRow(prop, isBase));
      });
      rightPane.appendChild(grid);

      // "Add base prop" if base
      if (isBase) {
        var addRow = document.createElement('div');
        addRow.className = 'vs-add-prop';
        var nameI = document.createElement('input');
        nameI.placeholder = 'newPropName';
        nameI.className = 'vs-input';
        var valI = document.createElement('input');
        valI.placeholder = 'value';
        valI.className = 'vs-input';
        var addB = document.createElement('button');
        addB.textContent = '+ Add base prop';
        addB.className = 'vs-btn vs-btn-secondary';
        addB.addEventListener('click', function () {
          var k = nameI.value.trim();
          if (!k) return;
          var v = parseValue(valI.value);
          setBase(typeId, k, v);
          renderAll();
        });
        addRow.appendChild(nameI);
        addRow.appendChild(valI);
        addRow.appendChild(addB);
        rightPane.appendChild(addRow);
      }
    }

    function makePropRow(prop, isBase) {
      var t = store[typeId];
      var schema = (opts.propsSchema && opts.propsSchema[prop]) || {};
      var baseVal = t.base[prop];
      var overridden = !isBase && isOverridden(typeId, state.selected, prop);
      var resolved = isBase ? baseVal
        : (overridden ? t.variants[state.selected].overrides[prop] : baseVal);

      var row = document.createElement('div');
      row.className = 'vs-prop-row' + (overridden ? ' is-overridden' : '');

      var label = document.createElement('div');
      label.className = 'vs-prop-label';
      label.textContent = prop;
      var typeBadge = document.createElement('span');
      typeBadge.className = 'vs-type';
      typeBadge.textContent = schema.type || inferType(resolved);
      label.appendChild(typeBadge);
      row.appendChild(label);

      var statusBadge = document.createElement('div');
      statusBadge.className = 'vs-status';
      if (isBase) {
        statusBadge.textContent = 'BASE';
        statusBadge.classList.add('is-base');
      } else if (overridden) {
        statusBadge.textContent = '⚙️ Overridden';
        statusBadge.classList.add('is-active');
      } else {
        statusBadge.textContent = '✓ Inherited';
      }
      row.appendChild(statusBadge);

      var input = makeInput(resolved, schema);
      input.disabled = !isBase && !state.modifyMode && !overridden;
      input.addEventListener('change', function () {
        var val = readInput(input, schema);
        if (isBase) {
          setBase(typeId, prop, val);
        } else {
          setOverride(typeId, state.selected, prop, val);
        }
        renderAll();
      });
      row.appendChild(input);

      var actions = document.createElement('div');
      actions.className = 'vs-prop-actions';
      if (!isBase) {
        if (overridden) {
          var revertBtn = document.createElement('button');
          revertBtn.className = 'vs-btn vs-btn-mini';
          revertBtn.textContent = '↺ Revert';
          revertBtn.title = 'Revert to base';
          revertBtn.addEventListener('click', function () {
            unsetOverride(typeId, state.selected, prop);
            renderAll();
          });
          actions.appendChild(revertBtn);
        } else if (!state.modifyMode) {
          var ovBtn = document.createElement('button');
          ovBtn.className = 'vs-btn vs-btn-mini vs-btn-secondary';
          ovBtn.textContent = '·· override';
          ovBtn.addEventListener('click', function () {
            setOverride(typeId, state.selected, prop, baseVal);
            renderAll();
          });
          actions.appendChild(ovBtn);
        }
      }
      row.appendChild(actions);
      return row;
    }

    function makeInput(value, schema) {
      var type = schema.type || inferType(value);
      var input;
      if (type === 'boolean') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'vs-input vs-input-bool';
        input.checked = !!value;
      } else if (type === 'number') {
        input = document.createElement('input');
        input.type = 'number';
        input.className = 'vs-input';
        if (schema.min !== undefined) input.min = schema.min;
        if (schema.max !== undefined) input.max = schema.max;
        if (schema.step !== undefined) input.step = schema.step;
        input.value = value === null || value === undefined ? '' : value;
      } else if (Array.isArray(schema.enum)) {
        input = document.createElement('select');
        input.className = 'vs-input';
        schema.enum.forEach(function (opt) {
          var o = document.createElement('option');
          o.value = opt; o.textContent = opt;
          if (opt === value) o.selected = true;
          input.appendChild(o);
        });
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.className = 'vs-input';
        input.value = value === null ? 'null' : (value === undefined ? '' : String(value));
      }
      return input;
    }

    function readInput(input, schema) {
      var type = schema.type || (input.type === 'checkbox' ? 'boolean' : input.type === 'number' ? 'number' : 'string');
      if (type === 'boolean') return input.checked;
      if (type === 'number') {
        var n = parseFloat(input.value);
        return isNaN(n) ? 0 : n;
      }
      if (input.value === 'null') return null;
      if (input.value === 'true') return true;
      if (input.value === 'false') return false;
      return input.value;
    }

    function parseValue(s) {
      if (s === 'true') return true;
      if (s === 'false') return false;
      if (s === 'null') return null;
      if (s === '') return '';
      var n = parseFloat(s);
      if (!isNaN(n) && String(n) === s) return n;
      return s;
    }

    function renderAll() { renderLeft(); renderRight(); }

    var off = on('change', function () { renderAll(); });
    renderAll();
    return {
      destroy: function () { off(); container.innerHTML = ''; },
      select: function (id) { state.selected = id; renderAll(); },
      refresh: renderAll
    };
  }

  // ---------- gpc_asset_overrides integration ----------
  // resolveAssetProp: walks the manifestParents chain to find the first
  // gpc_asset_overrides entry that defines `prop`.
  // Returns { value, fromId } — value is undefined if nothing found.
  function resolveAssetProp(assetId, prop, allOverrides, manifestParents) {
    var visited = {};
    var current = assetId;
    while (current && !visited[current]) {
      visited[current] = true;
      var ovr = allOverrides[current] || {};
      var val = ovr[prop];
      if (val !== undefined && val !== null &&
          (!Array.isArray(val) || val.length > 0)) {
        return { value: val, fromId: current };
      }
      current = manifestParents && manifestParents[current];
    }
    return { value: undefined, fromId: null };
  }

  // getAssetOverride(name, manifestParents?): returns the merged override
  // object for an asset, walking the parent chain for any missing props.
  // Props present in the asset's own override always win.
  // manifestParents: { assetId -> parentId } (optional)
  function getAssetOverride(assetId, manifestParents) {
    var allOverrides = {};
    try {
      var raw = global.localStorage && global.localStorage.getItem('gpc_asset_overrides');
      allOverrides = raw ? JSON.parse(raw) : {};
    } catch (e) {}
    var PROPS = ['pivot', 'colliders', 'anchor', 'groundYOffset'];
    var result = Object.assign({}, allOverrides[assetId] || {});
    PROPS.forEach(function (prop) {
      if (result[prop] !== undefined && result[prop] !== null &&
          (!Array.isArray(result[prop]) || result[prop].length > 0)) return; // own override present
      var resolved = resolveAssetProp(assetId, prop, allOverrides, manifestParents || {});
      if (resolved.value !== undefined) {
        result[prop] = resolved.value;
      }
    });
    return result;
  }

  // ---------- public ----------
  load();
  global.VariantSystem = {
    defineBase: defineBase,
    registerVariant: registerVariant,
    resolve: resolve,
    setOverride: setOverride,
    unsetOverride: unsetOverride,
    setBase: setBase,
    isOverridden: isOverridden,
    listVariants: listVariants,
    listProps: listProps,
    applyVariantToBase: applyVariantToBase,
    revertAll: revertAll,
    save: save,
    load: load,
    on: on,
    mountEditor: mountEditor,
    resolveAssetProp: resolveAssetProp,
    getAssetOverride: getAssetOverride,
    _store: function () { return store; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
