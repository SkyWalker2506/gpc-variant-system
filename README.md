# gpc-variant-system

Project-agnostic Unity-Prefab-Variant style override system for browser apps. Define a base prefab + N variants. Variants inherit base props until overridden. Edit the base and changes propagate to every variant that hasn't overridden the same prop.

Pure vanilla JS, no dependencies, ~14KB. localStorage backed.

## Install

Drop the two files into your project (or add as a git submodule):

```html
<link rel="stylesheet" href="./src/variant-system.css">
<script src="./src/variant-system.js"></script>
```

`window.VariantSystem` is now available.

## API

```js
VariantSystem.defineBase(typeId, defaultProps)
VariantSystem.registerVariant(typeId, variantId, name, initialOverrides?)
VariantSystem.resolve(typeId, variantId)            // -> {prop: value} merged
VariantSystem.setOverride(typeId, variantId, prop, value)
VariantSystem.unsetOverride(typeId, variantId, prop) // revert single prop
VariantSystem.setBase(typeId, prop, value)           // propagates
VariantSystem.isOverridden(typeId, variantId, prop)
VariantSystem.listVariants(typeId)                   // -> [{id,name,overrideCount}]
VariantSystem.listProps(typeId)
VariantSystem.applyVariantToBase(typeId, variantId)  // promote overrides to base
VariantSystem.revertAll(typeId, variantId)
VariantSystem.save() / VariantSystem.load()
VariantSystem.on('change', cb)                       // -> off()
VariantSystem.mountEditor({container, typeId, propsSchema?, onSelect, renderThumb?})
```

## Editor UI

```js
VariantSystem.mountEditor({
  container: '#host',                // DOM node or selector
  typeId: 'ball',
  propsSchema: {                     // optional — improves input widgets
    size: { type: 'number', min: 1, max: 64, step: 1 },
    eyeStyle: { type: 'string', enum: ['normal','sleepy','wide'] },
    hideFace: { type: 'boolean' }
  },
  renderThumb: function (host, variantId, resolvedProps) { /* draw into host */ },
  onSelect: function (variantId) { /* user picked a variant */ }
});
```

Layout: left pane lists variants (with override-count badges); right pane is a per-prop inspector. Each prop shows `BASE` / `✓ Inherited` / `⚙️ Overridden` status with revert-per-prop and "Modify Variant" / "Apply to Base" / "Revert All" actions.

## Storage

```json
{
  "ball": {
    "base":     { "size": 16, "sprite": "ball-01.png" },
    "variants": {
      "ninja": { "name": "Ninja", "overrides": { "sprite": "ball-08.png" } }
    }
  }
}
```

Single key `localStorage['gpc_variants']`. Cross-tab sync via `storage` events.

## License

MIT.
