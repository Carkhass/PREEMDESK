# Accessibility Statement

Preemdesk aims to make homelab monitoring usable across desktop, mobile,
keyboard, and reduced-motion preferences while keeping its cyberpunk/OLED
aesthetic readable.

## What Is Built In

- **Contrast**: theme colors (`jaune`, `cyan`, `rose`, `signature`, `synthwave`,
  and custom `perso` accents) and muted labels (`#8a8a8a` minimum) are
  automatically verified against black (`>= 4.5:1` contrast) by the test suite.
- **Reduced motion & visual comfort**: `prefers-reduced-motion` is respected
  across animations, glitches, scanlines, and canvases. Users can also enable
  `lightMode` (no glow, no glitch, no scanlines, static background) or disable
  animations (`animations: false`) and scanlines (`scanlines: 0`) in settings.
- **Touch targets & semantics**: interactive controls use native HTML elements
  (`<button>`, `<a>`, `<label>`) with `>= 44 px` touch targets on coarse
  pointers.
- **Keyboard navigation & scaling**: root sizing scales via `rem` (`scale: 80–130 %`),
  search opens with `/` or `Ctrl+K`, and desks support `0–9` / arrow navigation.

## Known Limitations

- The interactive **Topology** and **Flow** visualizations rely on custom SVG/3D
  projections that are not yet fully navigable via screen readers alone.
- Live camera feeds (go2rtc / MJPEG) and the integrated terminal (`xterm.js`)
  have inherent visual/interactive constraints.
- A dedicated high-contrast theme is planned for `v1.0.0`.

## Reporting Accessibility Barriers

If you encounter an accessibility issue or barrier while using Preemdesk, please
open an issue on [GitHub Issues](https://github.com/Carkhass/PREEMDESK/issues)
describing the page/widget, your browser or assistive technology, and what
blocked you.
