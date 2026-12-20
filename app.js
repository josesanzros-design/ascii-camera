import { AsciiEngine, CHARSETS, COLOR_MODES, DemoScene } from './ascii-engine.js?v=3';

const DEFAULT_SETTINGS = {
  cols: 160,
  charset: 'classic',
  colorMode: 'mono',
  contrast: 1.15,
  brightness: 0,
  invert: false,
};

const PALETTE_SWATCHES = {
  mono: '#f4f4f5',
  color: 'conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #ef4444)',
  phosphor: '#4ade80',
  amber: '#f59e0b',
  paper: '#f4f1ea',
};

const CANDIDATE_VIDEO_MIMES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

const $ = (id) => document.getElementById(id);

class AsciiCameraApp {
  constructor() {
    // DOM elements
    this.appShell = $('app');
    this.canvas = $('ascii-canvas');
    this.video = $('camera-video');
    this.photoInput = $('photo-input');
    this.shutterFlash = $('shutter-flash');
    this.hudToast = $('hud-toast');
    this.recIndicator = $('rec-indicator');
    this.recTimer = $('rec-timer');

    this.statusDot = $('status-dot');
    this.statusLabel = $('status-label');
    this.gridReadout = $('grid-readout');

    this.btnMirror = $('btn-mirror');
    this.btnUpload = $('btn-upload');
    this.btnSourceToggle = $('btn-source-toggle');
    this.sourceToggleText = $('source-toggle-text');

    this.launchOverlay = $('launch-overlay');
    this.launchSubtitle = $('launch-subtitle');
    this.launchError = $('launch-error');
    this.btnStartCamera = $('btn-start-camera');
    this.btnLaunchPhoto = $('btn-launch-photo');
    this.btnLaunchDemo = $('btn-launch-demo');

    this.paletteStrip = $('palette-strip');
    this.charsetPills = $('charset-pills');
    this.adjustmentsSheet = $('adjustments-sheet');
    this.btnAdjustments = $('btn-adjustments');
    this.btnCloseAdjustments = $('btn-close-adjustments');
    this.btnResetSettings = $('btn-reset-settings');

    this.sliderDensity = $('slider-density');
    this.valDensity = $('val-density');
    this.sliderContrast = $('slider-contrast');
    this.valContrast = $('val-contrast');
    this.sliderBrightness = $('slider-brightness');
    this.valBrightness = $('val-brightness');
    this.btnInvert = $('btn-invert');

    this.modeSwitch = $('capture-mode-switch');
    this.modePhotoBtn = $('mode-photo');
    this.modeVideoBtn = $('mode-video');
    this.btnShutter = $('btn-shutter');
    this.btnFlip = $('btn-flip');

    this.captureModal = $('capture-modal');
    this.btnCloseCapture = $('btn-close-capture');
    this.capturePhotoTabs = $('capture-photo-tabs');
    this.captureVideoBadge = $('capture-video-badge');
    this.tabPreviewImg = $('tab-preview-img');
    this.tabPreviewTxt = $('tab-preview-txt');
    this.captureMeta = $('capture-meta');
    this.captureImg = $('capture-img');
    this.captureText = $('capture-text');
    this.captureVideo = $('capture-video');
    this.capturePhotoActions = $('capture-photo-actions');
    this.captureVideoActions = $('capture-video-actions');
    this.btnSavePng = $('btn-save-png');
    this.savePngLabel = $('save-png-label');
    this.btnCopyText = $('btn-copy-text');
    this.btnDownloadTxt = $('btn-download-txt');
    this.btnExportVideo = $('btn-export-video');
    this.exportVideoLabel = $('export-video-label');
    this.btnDownloadVideo = $('btn-download-video');
    this.downloadVideoLabel = $('download-video-label');

    // Engine & State
    this.engine = new AsciiEngine(this.canvas);
    this.demoScene = new DemoScene(640, 480);

    // Prefer rear camera on mobile/tablet touch devices (including iPadOS desktop-class Safari), front webcam on desktop
    this.isTouchDevice =
      window.matchMedia('(pointer: coarse)').matches ||
      (navigator.maxTouchPoints || 0) > 1 ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    this.facingMode = this.isTouchDevice ? 'environment' : 'user';

    // Source mode: 'demo' | 'camera' | 'photo'
    this.sourceMode = 'demo';
    // Capture mode: 'photo' | 'video'
    this.captureMode = 'photo';
    this.mediaStream = null;
    this.loadedImage = null;
    this.isSwitchingCamera = false;
    this.rafId = null;
    this.isPaused = false;
    this.lastCapture = null;
    this.lastVideo = null;
    this.toastTimer = null;

    // Video recording state
    this.isRecording = false;
    this.isStoppingRecording = false;
    this.mediaRecorder = null;
    this.recordingStream = null;
    this.recordingChunks = [];
    this.recordingMimeType = '';
    this.recordingStartTime = 0;
    this.recordingTimerId = null;
    this.pendingResize = false;

    // Touch gesture state
    this.lastTapTime = 0;
    this.pinchStartDist = null;
    this.pinchStartCols = DEFAULT_SETTINGS.cols;

    this._initResponsiveDefaultCols();
    this._buildControls();
    this._bindEvents();
    this._syncControlUI();
    this._syncCaptureModeUI();
    this._handleResize();
    this._checkSecureContextNotice();
    this._updateStatusHUD();
    this._startLoop();
  }

  _initResponsiveDefaultCols() {
    // Choose a fine, high-resolution starting column density based on screen width
    const w = window.innerWidth;
    let initialCols = 176;
    if (w < 430) {
      initialCols = 128; // iPhone / Android phone portrait
    } else if (w < 900) {
      initialCols = 176; // iPad / tablet portrait
    } else if (w < 1400) {
      initialCols = 224; // Laptop / iPad landscape
    } else {
      initialCols = 260; // Wide desktop
    }
    DEFAULT_SETTINGS.cols = initialCols;
    this.engine.updateSettings({ cols: initialCols });
    this.sliderDensity.value = String(initialCols);
  }

  _checkSecureContextNotice() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.launchError.hidden = false;
      this.launchError.textContent =
        'Live camera access requires an HTTPS connection on iPhone, iPad, and Android. You can still use Photo mode or Demo mode right now.';
    }

    if (typeof navigator.share === 'function' && this.isTouchDevice) {
      this.savePngLabel.textContent = 'Share / Save PNG';
    }
  }

  _buildControls() {
    // Palette chips
    this.paletteStrip.innerHTML = '';
    Object.entries(COLOR_MODES).forEach(([key, mode]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-chip';
      btn.dataset.mode = key;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(this.engine.settings.colorMode === key));

      const swatch = document.createElement('span');
      swatch.className = 'palette-swatch';
      swatch.style.background = PALETTE_SWATCHES[key] || mode.fg;

      const label = document.createElement('span');
      label.textContent = mode.label;

      btn.append(swatch, label);
      btn.addEventListener('click', () => {
        this.engine.updateSettings({ colorMode: key });
        this._syncControlUI();
        this._renderStaticIfNeeded();
      });
      this.paletteStrip.appendChild(btn);
    });

    // Charset pills
    this.charsetPills.innerHTML = '';
    Object.entries(CHARSETS).forEach(([key, set]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-pill';
      btn.dataset.charset = key;
      btn.textContent = set.label;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(this.engine.settings.charset === key));

      btn.addEventListener('click', () => {
        this.engine.updateSettings({ charset: key });
        this._syncControlUI();
        this._renderStaticIfNeeded();
      });
      this.charsetPills.appendChild(btn);
    });
  }

  _bindEvents() {
    // Resize & orientation changes (iOS Safari needs a tiny delayed pass after orientation change)
    window.addEventListener('resize', () => this._handleResize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this._handleResize(), 160);
    });

    // Pause animation loop when backgrounded to save mobile battery
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.isRecording) {
          this.stopRecording();
        }
        this._stopLoop();
      } else {
        this._handleResize();
        this._startLoop();
      }
    });

    // Launch overlay actions
    this.btnStartCamera.addEventListener('click', () => this.startCamera());
    this.btnLaunchDemo.addEventListener('click', () => {
      this.launchOverlay.hidden = true;
      this.sourceMode = 'demo';
      this._updateStatusHUD();
      this.showToast('Demo Mode active');
    });
    this.btnLaunchPhoto.addEventListener('click', () => {
      this.photoInput.click();
    });

    // Top HUD actions
    this.btnMirror.addEventListener('click', () => {
      const next = !this.engine.settings.mirror;
      this.engine.updateSettings({ mirror: next });
      this._syncControlUI();
      this._renderStaticIfNeeded();
      this.showToast(next ? 'Mirror on' : 'Mirror off');
    });

    this.btnUpload.addEventListener('click', () => {
      this.photoInput.click();
    });

    this.photoInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        this.loadPhotoFile(file);
      }
      // Reset input so choosing the same image again still triggers change
      this.photoInput.value = '';
    });

    this.btnSourceToggle.addEventListener('click', () => {
      if (this.sourceMode === 'camera') {
        this.stopCamera();
        this.sourceMode = 'demo';
        this.engine.updateSettings({ mirror: false });
        this._syncControlUI();
        this._updateStatusHUD();
        this.showToast('Switched to Demo');
      } else {
        this.startCamera();
      }
    });

    // Adjustments drawer
    this.btnAdjustments.addEventListener('click', () => {
      const open = this.adjustmentsSheet.hidden;
      this.adjustmentsSheet.hidden = !open;
      this.btnAdjustments.setAttribute('aria-expanded', String(open));
    });

    this.btnCloseAdjustments.addEventListener('click', () => {
      this.adjustmentsSheet.hidden = true;
      this.btnAdjustments.setAttribute('aria-expanded', 'false');
    });

    this.btnResetSettings.addEventListener('click', () => {
      this.engine.updateSettings({
        ...DEFAULT_SETTINGS,
        mirror: this.sourceMode === 'camera' && this.facingMode === 'user',
      });
      this._syncControlUI();
      this._renderStaticIfNeeded();
      this.showToast('Controls reset');
    });

    // Sliders & toggles
    this.sliderDensity.addEventListener('input', (e) => {
      this.engine.updateSettings({ cols: Number(e.target.value) });
      this._syncControlUI();
      this._renderStaticIfNeeded();
    });

    this.sliderContrast.addEventListener('input', (e) => {
      this.engine.updateSettings({ contrast: Number(e.target.value) });
      this._syncControlUI();
      this._renderStaticIfNeeded();
    });

    this.sliderBrightness.addEventListener('input', (e) => {
      this.engine.updateSettings({ brightness: Number(e.target.value) });
      this._syncControlUI();
      this._renderStaticIfNeeded();
    });

    this.btnInvert.addEventListener('click', () => {
      const next = !this.engine.settings.invert;
      this.engine.updateSettings({ invert: next });
      this._syncControlUI();
      this._renderStaticIfNeeded();
    });

    // Capture mode switch (Photo / Video) with container delegation for reliable mobile taps
    if (this.modeSwitch) {
      this.modeSwitch.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-capture-mode]');
        if (btn && !btn.disabled) {
          this._setCaptureMode(btn.dataset.captureMode);
        }
      });
    }

    // Primary camera actions
    this.btnShutter.addEventListener('click', () => this._onShutterAction());
    this.btnFlip.addEventListener('click', () => this.flipCamera());

    // Canvas touch gestures: double-tap to flip camera, two-finger pinch to adjust ASCII density
    this.canvas.addEventListener('touchstart', (e) => this._onCanvasTouchStart(e), { passive: true });
    this.canvas.addEventListener('touchmove', (e) => this._onCanvasTouchMove(e), { passive: false });
    this.canvas.addEventListener('touchend', () => {
      this.pinchStartDist = null;
    });
    this.canvas.addEventListener('dblclick', () => {
      if (this.sourceMode === 'camera') {
        this.flipCamera();
      }
    });

    // Capture review modal
    this.btnCloseCapture.addEventListener('click', () => this.closeCaptureModal());
    this.tabPreviewImg.addEventListener('click', () => this._setCaptureTab('img'));
    this.tabPreviewTxt.addEventListener('click', () => this._setCaptureTab('txt'));
    this.btnSavePng.addEventListener('click', () => this.saveCapturedPng());
    this.btnCopyText.addEventListener('click', () => this.copyCapturedText());
    this.btnDownloadTxt.addEventListener('click', () => this.downloadCapturedTxt());
    this.btnExportVideo.addEventListener('click', () => this.exportCapturedVideo());
    this.btnDownloadVideo.addEventListener('click', () => this.downloadCapturedVideo());

    // Keyboard shortcuts for desktop & iPad external keyboards
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space' && this.captureModal.hidden && this.launchOverlay.hidden) {
        e.preventDefault();
        this._onShutterAction();
      } else if (e.key === 'Escape') {
        if (this.isRecording) {
          this.stopRecording();
        } else if (!this.captureModal.hidden) {
          this.closeCaptureModal();
        } else if (!this.adjustmentsSheet.hidden) {
          this.adjustmentsSheet.hidden = true;
          this.btnAdjustments.setAttribute('aria-expanded', 'false');
        }
      }
    });
  }

  _onCanvasTouchStart(e) {
    // Close adjustments drawer if tapping empty viewfinder
    if (!this.adjustmentsSheet.hidden && e.touches.length === 1) {
      this.adjustmentsSheet.hidden = true;
      this.btnAdjustments.setAttribute('aria-expanded', 'false');
    }

    if (e.touches.length === 2) {
      this.pinchStartDist = this._touchDistance(e.touches[0], e.touches[1]);
      this.pinchStartCols = this.engine.settings.cols;
      return;
    }

    if (e.touches.length === 1 && this.sourceMode === 'camera') {
      const now = Date.now();
      if (now - this.lastTapTime < 280) {
        this.flipCamera();
        this.lastTapTime = 0;
      } else {
        this.lastTapTime = now;
      }
    }
  }

  _onCanvasTouchMove(e) {
    if (e.touches.length === 2 && this.pinchStartDist) {
      e.preventDefault();
      const dist = this._touchDistance(e.touches[0], e.touches[1]);
      const scale = dist / this.pinchStartDist;
      const minCols = Number(this.sliderDensity.min) || 32;
      const maxCols = Number(this.sliderDensity.max) || 320;
      // Spreading fingers zooms in (larger characters = fewer columns); pinching gives finer detail
      const nextCols = Math.round(Math.max(minCols, Math.min(maxCols, this.pinchStartCols / scale)));
      if (nextCols !== this.engine.settings.cols) {
        this.engine.updateSettings({ cols: nextCols });
        this._syncControlUI();
        this._renderStaticIfNeeded();
        this.showToast(`Resolution ${nextCols} cols`, 900);
      }
    }
  }

  _touchDistance(t1, t2) {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  }

  _handleResize() {
    // Keep canvas pixel dimensions stable while MediaRecorder is actively encoding
    if (this.isRecording) {
      this.pendingResize = true;
      return;
    }
    this.pendingResize = false;
    this.engine.resize(window.innerWidth, window.innerHeight);
    this._renderStaticIfNeeded();
  }

  _syncControlUI() {
    const s = this.engine.settings;

    // Palette active state
    this.paletteStrip.querySelectorAll('.palette-chip').forEach((btn) => {
      const active = btn.dataset.mode === s.colorMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    // Charset active state
    this.charsetPills.querySelectorAll('.choice-pill').forEach((btn) => {
      const active = btn.dataset.charset === s.charset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    // Sliders & readouts
    this.sliderDensity.value = String(s.cols);
    this.valDensity.textContent = `${s.cols} cols`;

    this.sliderContrast.value = String(s.contrast);
    this.valContrast.textContent = `${s.contrast.toFixed(2)}×`;

    this.sliderBrightness.value = String(s.brightness);
    this.valBrightness.textContent = s.brightness > 0 ? `+${s.brightness}` : `${s.brightness}`;

    this.btnInvert.setAttribute('aria-checked', String(s.invert));
    this.btnMirror.setAttribute('aria-pressed', String(s.mirror));
  }

  _updateStatusHUD() {
    this.statusDot.className = 'status-dot';
    if (this.sourceMode === 'camera') {
      this.statusDot.classList.add('status-dot--live');
      this.statusLabel.textContent = this.facingMode === 'user' ? 'FRONT' : 'REAR';
      this.sourceToggleText.textContent = 'Demo';
    } else if (this.sourceMode === 'photo') {
      this.statusDot.classList.add('status-dot--photo');
      this.statusLabel.textContent = 'PHOTO';
      this.sourceToggleText.textContent = 'Camera';
    } else {
      this.statusDot.classList.add('status-dot--demo');
      this.statusLabel.textContent = 'DEMO';
      this.sourceToggleText.textContent = 'Camera';
    }
  }

  async startCamera(preferredFacing = this.facingMode) {
    if (this.isSwitchingCamera) return;
    this.isSwitchingCamera = true;
    this.launchError.hidden = true;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('HTTPS_REQUIRED');
      }

      // IMPORTANT for iOS Safari & Android: always stop existing tracks BEFORE requesting a new stream
      this.stopCamera();

      let stream = null;
      const primaryConstraints = {
        audio: false,
        video: {
          facingMode: { ideal: preferredFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      try {
        stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
      } catch (constraintErr) {
        // Fallback for older webcams or single-camera Android/desktop devices
        if (constraintErr.name === 'OverconstrainedError' || constraintErr.name === 'NotFoundError') {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        } else {
          throw constraintErr;
        }
      }

      this.mediaStream = stream;
      this.video.srcObject = stream;
      this.video.setAttribute('playsinline', '');
      this.video.setAttribute('webkit-playsinline', 'true');
      this.video.muted = true;

      // Wait for metadata & play on iOS Safari
      await this.video.play();

      // Detect actual facingMode if reported by the camera track
      const track = stream.getVideoTracks()[0];
      const trackSettings = track && track.getSettings ? track.getSettings() : {};
      if (trackSettings.facingMode === 'user' || trackSettings.facingMode === 'environment') {
        this.facingMode = trackSettings.facingMode;
      } else {
        this.facingMode = preferredFacing;
      }

      // Auto-mirror front camera like native iOS/Android cameras
      this.engine.updateSettings({ mirror: this.facingMode === 'user' });
      this.sourceMode = 'camera';
      this.launchOverlay.hidden = true;
      this._syncControlUI();
      this._updateStatusHUD();
      this.showToast(this.facingMode === 'user' ? 'Front camera active' : 'Rear camera active');
    } catch (err) {
      let msg = 'Could not access the camera. Please allow camera permission in browser settings, or try Photo / Demo mode.';
      if (err.message === 'HTTPS_REQUIRED') {
        msg = 'Live camera requires HTTPS on iPhone, iPad, and Android. Host this app over HTTPS, or tap "Use Photo" to convert any image.';
      } else if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg = 'Camera permission was denied. Allow camera access in Safari/Chrome settings and tap Start Live Camera again.';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        msg = 'No camera was detected on this device. You can use Photo mode or Explore Demo instead.';
      } else if (err.name === 'NotReadableError') {
        msg = 'The camera is currently busy in another app. Close the other camera app and try again.';
      }

      this.launchError.textContent = msg;
      this.launchError.hidden = false;
      this.launchOverlay.hidden = false;
      this.showToast('Camera unavailable');
    } finally {
      this.isSwitchingCamera = false;
    }
  }

  stopCamera() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    this.video.srcObject = null;
  }

  async flipCamera() {
    if (this.sourceMode !== 'camera') {
      await this.startCamera(this.facingMode);
      return;
    }
    const nextFacing = this.facingMode === 'environment' ? 'user' : 'environment';
    await this.startCamera(nextFacing);
  }

  loadPhotoFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        this.stopCamera();
        this.loadedImage = img;
        this.sourceMode = 'photo';
        this.launchOverlay.hidden = true;
        this.engine.updateSettings({ mirror: false });
        this._syncControlUI();
        this._updateStatusHUD();
        this._renderStaticIfNeeded();
        this.showToast('Photo converted to ASCII');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  _renderStaticIfNeeded() {
    if (this.sourceMode === 'photo' && this.loadedImage) {
      const result = this.engine.renderFrame(
        this.loadedImage,
        this.loadedImage.naturalWidth,
        this.loadedImage.naturalHeight
      );
      if (result) {
        this.gridReadout.textContent = `${result.cols}×${result.rows}`;
      }
    }
  }

  _startLoop() {
    if (this.rafId !== null) return;
    let lastHudUpdate = 0;

    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);

      if (this.isPaused || !this.captureModal.hidden) return;

      let result = null;
      if (this.sourceMode === 'camera') {
        if (this.video.readyState >= 2 && this.video.videoWidth > 0) {
          result = this.engine.renderFrame(
            this.video,
            this.video.videoWidth,
            this.video.videoHeight
          );
        }
      } else if (this.sourceMode === 'demo') {
        const demoCanvas = this.demoScene.render(now);
        result = this.engine.renderFrame(demoCanvas, demoCanvas.width, demoCanvas.height);
      } else if (this.sourceMode === 'photo' && this.loadedImage) {
        // Keep feeding frames into the canvas while actively recording video in Photo mode
        if (!this.isRecording) return;
        result = this.engine.renderFrame(
          this.loadedImage,
          this.loadedImage.naturalWidth,
          this.loadedImage.naturalHeight
        );
      }

      if (result && now - lastHudUpdate > 240) {
        this.gridReadout.textContent = `${result.cols}×${result.rows}`;
        lastHudUpdate = now;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _setCaptureMode(mode) {
    if (this.isRecording || (mode !== 'photo' && mode !== 'video')) return;
    if (this.captureMode === mode) return;
    this.captureMode = mode;
    this._syncCaptureModeUI();
    this.showToast(mode === 'video' ? 'Video mode' : 'Photo mode', 1100);
  }

  _syncCaptureModeUI() {
    const isVideo = this.captureMode === 'video';
    this.modePhotoBtn.classList.toggle('is-active', !isVideo);
    this.modePhotoBtn.setAttribute('aria-checked', String(!isVideo));
    this.modePhotoBtn.disabled = this.isRecording;

    this.modeVideoBtn.classList.toggle('is-active', isVideo);
    this.modeVideoBtn.setAttribute('aria-checked', String(isVideo));
    this.modeVideoBtn.disabled = this.isRecording;

    this.btnShutter.classList.toggle('is-video-mode', isVideo);
    this.btnShutter.classList.toggle('is-recording', this.isRecording);

    if (this.isRecording) {
      this.btnShutter.setAttribute('aria-label', 'Stop video recording');
      this.btnShutter.title = 'Stop recording';
    } else if (isVideo) {
      this.btnShutter.setAttribute('aria-label', 'Start video recording');
      this.btnShutter.title = 'Record video';
    } else {
      this.btnShutter.setAttribute('aria-label', 'Capture ASCII frame');
      this.btnShutter.title = 'Capture frame';
    }
  }

  _onShutterAction() {
    if (this.captureMode === 'video') {
      if (this.isRecording) {
        this.stopRecording();
      } else {
        this.startRecording();
      }
    } else {
      this.captureFrame();
    }
  }

  _getSupportedVideoMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
    for (const mime of CANDIDATE_VIDEO_MIMES) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  startRecording() {
    if (this.isRecording || this.isStoppingRecording) return;

    if (typeof MediaRecorder === 'undefined' || typeof this.canvas.captureStream !== 'function') {
      this.showToast('Video recording is not supported in this browser', 2600);
      return;
    }

    let stream = null;
    try {
      stream = this.canvas.captureStream(30);
    } catch {
      this.showToast('Unable to start canvas video stream', 2400);
      return;
    }

    const mimeType = this._getSupportedVideoMimeType();
    let recorder = null;
    try {
      const options = { videoBitsPerSecond: 6000000 };
      if (mimeType) {
        options.mimeType = mimeType;
      }
      recorder = new MediaRecorder(stream, options);
    } catch {
      try {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch {
        stream.getTracks().forEach((track) => track.stop());
        this.showToast('Could not initialize video recorder', 2400);
        return;
      }
    }

    this.recordingStream = stream;
    this.mediaRecorder = recorder;
    this.recordingChunks = [];
    this.recordingMimeType = recorder.mimeType || mimeType || 'video/webm';
    this.recordingStartTime = performance.now();
    this.isRecording = true;
    this.isStoppingRecording = false;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.recordingChunks.push(e.data);
      }
    };

    recorder.onerror = () => {
      this._cleanupRecordingState();
      this.showToast('Recording error occurred', 2200);
    };

    recorder.onstop = () => {
      const durationMs = Math.max(0, performance.now() - this.recordingStartTime);
      const rawMime = recorder.mimeType || this.recordingMimeType || 'video/webm';
      const chunks = this.recordingChunks.slice();
      this._cleanupRecordingState();

      if (!chunks.length) {
        this.showToast('Recording was too short');
        return;
      }

      const blob = new Blob(chunks, { type: rawMime });
      if (!blob.size) {
        this.showToast('Recording was empty');
        return;
      }

      const isMp4 = rawMime.toLowerCase().includes('mp4');
      const ext = isMp4 ? 'mp4' : 'webm';
      const cleanMime = isMp4 ? 'video/mp4' : 'video/webm';

      if (this.lastVideo && this.lastVideo.url) {
        URL.revokeObjectURL(this.lastVideo.url);
      }

      const url = URL.createObjectURL(blob);
      this.lastVideo = {
        blob,
        url,
        mimeType: rawMime,
        cleanMime,
        ext,
        durationMs,
        grid: { ...this.engine.lastGrid },
      };

      this._openVideoCaptureModal(this.lastVideo);
    };

    try {
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      if (isSafari) {
        recorder.start();
      } else {
        recorder.start(500);
      }
    } catch {
      this._cleanupRecordingState();
      this.showToast('Failed to start video recording', 2400);
      return;
    }

    if (navigator.vibrate) {
      navigator.vibrate(20);
    }

    this.appShell.classList.add('is-recording');
    this.recIndicator.hidden = false;
    this.recTimer.textContent = '00:00';
    this._syncCaptureModeUI();

    clearInterval(this.recordingTimerId);
    this.recordingTimerId = setInterval(() => {
      const elapsed = performance.now() - this.recordingStartTime;
      this.recTimer.textContent = this._formatDuration(elapsed);
    }, 200);

    this.showToast('Recording video', 1200);
  }

  stopRecording() {
    if (!this.isRecording || this.isStoppingRecording) return;
    this.isStoppingRecording = true;
    clearInterval(this.recordingTimerId);
    this.recordingTimerId = null;

    if (navigator.vibrate) {
      navigator.vibrate(15);
    }

    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        this._cleanupRecordingState();
      }
    } else {
      this._cleanupRecordingState();
    }
  }

  _cleanupRecordingState() {
    clearInterval(this.recordingTimerId);
    this.recordingTimerId = null;

    if (this.recordingStream) {
      this.recordingStream.getTracks().forEach((track) => track.stop());
      this.recordingStream = null;
    }

    this.mediaRecorder = null;
    this.recordingChunks = [];
    this.isRecording = false;
    this.isStoppingRecording = false;

    this.appShell.classList.remove('is-recording');
    this.recIndicator.hidden = true;
    this._syncCaptureModeUI();

    if (this.pendingResize) {
      this._handleResize();
    }
  }

  async captureFrame() {
    // Tactile shutter flash feedback
    this.shutterFlash.classList.add('is-flashing');
    requestAnimationFrame(() => {
      setTimeout(() => this.shutterFlash.classList.remove('is-flashing'), 40);
    });

    // Subtle haptic vibration on Android when supported
    if (navigator.vibrate) {
      navigator.vibrate(15);
    }

    const capture = await this.engine.capture();
    this.lastCapture = capture;

    this.captureVideo.pause();
    this.captureVideo.hidden = true;
    this.captureVideoBadge.hidden = true;
    this.captureVideoActions.hidden = true;

    this.capturePhotoTabs.hidden = false;
    this.capturePhotoActions.hidden = false;
    this.captureImg.src = capture.dataUrl;
    this.captureText.textContent = capture.text;
    this.captureMeta.textContent = `${capture.grid.cols}×${capture.grid.rows}`;

    this._setCaptureTab('img');
    this.captureModal.hidden = false;
  }

  _openVideoCaptureModal(videoData) {
    this.capturePhotoTabs.hidden = true;
    this.capturePhotoActions.hidden = true;
    this.captureImg.hidden = true;
    this.captureText.hidden = true;

    this.captureVideoBadge.hidden = false;
    this.captureVideo.hidden = false;
    this.captureVideo.src = videoData.url;
    this.captureVideo.load();
    this.captureVideo.play().catch(() => {});

    const durationLabel = this._formatDuration(videoData.durationMs);
    const sizeLabel = this._formatFileSize(videoData.blob.size);
    this.captureMeta.textContent = `${durationLabel} · ${sizeLabel} · ${videoData.ext.toUpperCase()}`;

    let canShareVideo = false;
    if (this.isTouchDevice && navigator.canShare && navigator.share) {
      try {
        const probe = new File([videoData.blob], `ascii-camera.${videoData.ext}`, {
          type: videoData.cleanMime,
        });
        canShareVideo = navigator.canShare({ files: [probe] });
      } catch {
        canShareVideo = false;
      }
    }

    if (canShareVideo) {
      this.exportVideoLabel.textContent = 'Share / Save Video';
      this.downloadVideoLabel.textContent = `.${videoData.ext.toUpperCase()}`;
      this.btnDownloadVideo.hidden = false;
      this.captureVideoActions.classList.add('has-secondary');
    } else {
      this.exportVideoLabel.textContent = `Export ${videoData.ext.toUpperCase()}`;
      this.btnDownloadVideo.hidden = true;
      this.captureVideoActions.classList.remove('has-secondary');
    }

    this.captureVideoActions.hidden = false;
    this.captureModal.hidden = false;
  }

  closeCaptureModal() {
    if (this.captureVideo) {
      this.captureVideo.pause();
    }
    this.captureModal.hidden = true;
  }

  _setCaptureTab(tab) {
    const isImg = tab === 'img';
    this.tabPreviewImg.classList.toggle('is-active', isImg);
    this.tabPreviewImg.setAttribute('aria-selected', String(isImg));
    this.tabPreviewTxt.classList.toggle('is-active', !isImg);
    this.tabPreviewTxt.setAttribute('aria-selected', String(!isImg));

    this.captureImg.hidden = !isImg;
    this.captureText.hidden = isImg;
  }

  async saveCapturedPng() {
    if (!this.lastCapture) return;
    const filename = `ascii-camera-${Date.now()}.png`;

    // Prefer native Share Sheet on iPhone, iPad, and Android so users can save directly to Photos
    if (this.lastCapture.blob && navigator.canShare && navigator.share) {
      try {
        const file = new File([this.lastCapture.blob], filename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'ASCII Camera Capture',
          });
          this.showToast('Shared image');
          return;
        }
      } catch (err) {
        if (err.name === 'AbortError') return; // User dismissed share sheet
      }
    }

    // Fallback direct download (Desktop & older mobile browsers)
    const link = document.createElement('a');
    link.href = this.lastCapture.dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    this.showToast('Saved PNG');
  }

  async exportCapturedVideo() {
    if (!this.lastVideo) return;
    const filename = `ascii-camera-${Date.now()}.${this.lastVideo.ext}`;

    // Prefer native Share Sheet on mobile so users can save straight to Apple Photos / Android Gallery
    if (this.isTouchDevice && navigator.canShare && navigator.share) {
      try {
        const file = new File([this.lastVideo.blob], filename, {
          type: this.lastVideo.cleanMime,
        });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'ASCII Camera Video',
          });
          this.showToast('Shared video');
          return;
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    this.downloadCapturedVideo();
  }

  downloadCapturedVideo() {
    if (!this.lastVideo) return;
    const filename = `ascii-camera-${Date.now()}.${this.lastVideo.ext}`;
    const link = document.createElement('a');
    link.href = this.lastVideo.url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    this.showToast(`Exported .${this.lastVideo.ext}`);
  }

  async copyCapturedText() {
    if (!this.lastCapture || !this.lastCapture.text) return;
    try {
      await navigator.clipboard.writeText(this.lastCapture.text);
      this.showToast('ASCII text copied');
    } catch {
      // Fallback for Safari/older browsers
      const ta = document.createElement('textarea');
      ta.value = this.lastCapture.text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      ta.remove();
      this.showToast('ASCII text copied');
    }
  }

  downloadCapturedTxt() {
    if (!this.lastCapture || !this.lastCapture.text) return;
    const blob = new Blob([this.lastCapture.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ascii-camera-${Date.now()}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast('Downloaded .txt');
  }

  _formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  _formatFileSize(bytes) {
    if (bytes < 1024 * 1024) {
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  showToast(message, durationMs = 1700) {
    this.hudToast.textContent = message;
    this.hudToast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.hudToast.classList.remove('is-visible');
    }, durationMs);
  }
}

const bootApp = () => {
  new AsciiCameraApp();
};

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}
