# Providia Motion System

> Derived from the **Motion System** board (`design/canvas/Motion.dc.html`, text in `design/canvas-text/Motion.txt`). The implementation lives in `src/lib/motion.ts`. `docs/MOTION.md` records the working springs used in code.

**Quick to respond, calm to settle.** Motion explains where things came from, and every tap is confirmed within 100ms.

- Only `transform` and `opacity` animate, so it holds 60fps on low-end Android.
- Under `prefers-reduced-motion`, every movement becomes a 120ms cross-fade and looping shimmer stops.
- Tools:
  - **Framer Motion** (MIT) for UI.
  - **GSAP** (free, standard licence) for the landing scroll story only, loaded dynamically.
  - **Lottie** (MIT) for the logo on the marketing site.

## Tokens

| Token | Duration | Easing | Used for |
| --- | --- | --- | --- |
| `motion.instant` | 100ms | `cubic-bezier(.2,.8,.2,1)` | Press scale 0.97, toggle thumb, checkbox |
| `motion.fast` | 160ms | `ease` | Hover, colour, chip select, tooltip |
| `motion.base` | 240ms | glide · `cubic-bezier(.2,.8,.2,1)` | Screen push, card expand, toast |
| `motion.sheet` | 380ms | emphasized · `cubic-bezier(.3,0,0,1)` | Bottom sheet, Quick Panel drop |
| `motion.ring` | 900ms | glide | Profile / progress ring fill (once per session) |
| `motion.story` | 700ms | `cubic-bezier(.65,0,.35,1)` | Landing scroll scenes, logo stroke |
| `motion.exit` | −30% of enter | `cubic-bezier(.4,0,1,1)` | Everything leaves faster than it arrives |
| `motion.spring` | stiffness 380 · damping 32 | Framer Motion | Shared element card → article, drag release |

## Patterns

### Logo cold open (2.5s, skippable)
| Time | Beat |
| --- | --- |
| 0–1.1s | The stroke draws the P |
| 1.0s | The star and wordmark rise |
| 1.65s | Light sweep |
| 2.5s | Hand-off to the landing page |

It is shown **once per device**, with "Skip" available from frame 1.

### Press feedback (100ms)
Scale to 0.97 and darken the surface on **pointer-down**, not on release. Primary actions get a light haptic impact (`navigator.vibrate(8)` on Android PWA).

### Progress ring fill (900ms)
The ring fills from 0 on the first view in each session, and the number counts up in sync. With reduced motion, it shows the final value.

### Shared element: card → article
The card lifts (shadow 1 → 2), its headline morphs into the article H1, and the deadline chip docks in the sticky bar. It uses spring 380/32. Going back reverses it.

### Skeleton shimmer (1.4s loop)
Skeletons match the final layout exactly, so nothing jumps. Content fades in over 160ms. The shimmer stops under reduced motion.

### Restrained success
When an application is submitted, a check draws in over 300ms, the ring pulses once, and one line of copy appears ("Submitted. Good luck, Chidera."). There is no confetti and no sound. The success haptic is two short pulses.

### Page transitions
| Transition | Behaviour |
| --- | --- |
| Push | The new screen slides 24px and fades in (base). The old screen dims to 96%. |
| Tabs | Cross-fade only, with no slide, so the bottom nav stays stable. |
| Modal sheet | Rises with the sheet token. The background scales to 0.98. |

### Collapsing large title
The 34px title shrinks into the 17px nav title between scroll positions 0 and 52px. It is tied directly to scroll position, with no easing. The glass bar appears as content passes under it.

### Quick Panel
Pull down anywhere in the top 80px, or tap **Ask**. The panel follows the finger and snaps with the sheet token when dragged past 30% or when velocity exceeds 0.5. There is a haptic tick at the snap point.

### Landing scroll story (GSAP ScrollTrigger)
- There are four pinned scenes: Find, Match, Apply with AI and Get reminded.
- Phone mockups move at 0.85× scroll speed for parallax (on the desktop board, the back phone moves at 0.85× and the front at 1.1×). Copy fades in over 12px.
- Each scene is 700px tall and pinned for 60% of its height (self-critique n3).
- **Mobile:** pinning is off and the scenes simply stack.

### Haptic-style cues (mobile)
| Cue | When |
| --- | --- |
| Selection tick | Chips, steppers |
| Light impact | Primary buttons |
| Success double-pulse | Submit |
| Warning triple-pulse | A scam warning |

Haptics are always paired with a visual change.

## Reduced-motion map

| Normal | Reduced |
| --- | --- |
| Slide | 120ms fade |
| Spring | 120ms fade |
| Ring fill | Final value shown instantly |
| Shimmer | Static tint |
| Logo draw | Lockup shown at once |
| Parallax | Off |
