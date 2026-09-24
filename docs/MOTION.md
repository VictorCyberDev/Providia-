# Motion system

`design/motion-system.md` was not supplied, so this is the working system. Implementation is in `src/lib/motion.ts`.

| Token | Value | Use |
| --- | --- | --- |
| `spring.snappy` | stiffness 520, damping 38 | toggles, tab indicator, chips |
| `spring.gentle` | stiffness 280, damping 32 | cards, layout shifts |
| `spring.sheet` | stiffness 380, damping 40 | sheets, dialogs |
| `ease.emphasized` | cubic-bezier(.3,0,0,1), 420ms | entrances (fade + 12px rise) |
| `ease.exit` | cubic-bezier(.4,0,1,1), 160ms | exits |

Rules:
- Only animate `transform` and `opacity`. Never animate layout properties in loops.
- Lists stagger at 45ms, capped at the first 8 items.
- Press feedback: `active:scale-[0.97]` on buttons and 0.92 on icon buttons.
- The shared element runs from opportunity card to article (Framer `layoutId` on artwork + title).

## Reduced-motion map
`prefers-reduced-motion: reduce` **or** Quick Panel → Reduce motion:

| Normal | Reduced |
| --- | --- |
| Fade + rise entrances | Opacity-only, 120ms |
| Sheet slide-up and drag | Opacity fade, no drag |
| Shared-element card → article | Instant cross-fade |
| Landing logo cold open | Static logo, no draw-on |
| Landing GSAP scroll story (pin/scrub/parallax) | Not loaded; sections render statically |
| Skeleton shimmer | Static tint |
| Haptics | Off |
