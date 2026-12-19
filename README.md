# ASCII Camera

A fast, mobile-first web app that transforms your iPhone, iPad, Android, or desktop camera into a live ASCII art viewfinder.

**Live App (HTTPS):** https://josesanzros-design.github.io/ascii-camera/

## Features

- **Real-time Canvas ASCII Engine** — Smooth hardware-accelerated rendering with aspect-ratio-corrected center cropping so subjects never look stretched.
- **iPhone, iPad & Android Ready** — Safe-area inset layout (`100dvh`, Dynamic Island / notch / home bar aware), `playsinline` iOS Safari camera playback, clean front/rear track teardown on flip, auto-mirroring on front camera, and adaptive portrait/landscape camera docks.
- **5 Color Palettes** — Mono, Full Color, Phosphor Green, Amber CRT, and Paper Ink.
- **6 Character Ramps** — Classic, Detailed, Blocks (`░▒▓█`), Minimal, Binary, and Dots.
- **Optical Controls & Touch Gestures** — Adjust column resolution, contrast, exposure, and luminance invert; double-tap the viewfinder to flip cameras; pinch with two fingers to adjust ASCII density.
- **Capture & Share** — Snap a frame, inspect both the crisp PNG and raw ASCII text, save/share directly to Apple Photos or Android Photos via the Web Share API, copy ASCII text to clipboard, or download `.txt`.
- **Photo & Demo Modes** — Convert any image from your photo library or explore the built-in animated demo scene without a camera.
- **Add to Home Screen (PWA)** — Installable directly from Safari (Share → Add to Home Screen) or Chrome on Android.

## Running Locally

Serve the static files over HTTP (or HTTPS for mobile camera access on a local network):

```bash
python3 -m http.server 8000
```
