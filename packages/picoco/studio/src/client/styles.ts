const CSS = `
:root, [data-theme="light"] {
  --pcc-bg: var(--dsw-alias-bg-base, #f8f9fa);
  --pcc-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --pcc-elevated: var(--dsw-alias-bg-overlay, #ffffff);
  --pcc-subtle: var(--dsw-alias-bg-layer-2, #f2f3f5);
  --pcc-track: #f0f1f4;
  --pcc-hover: rgba(0, 0, 0, 0.04);
  --pcc-active: #eef0f3;
  --pcc-glass: rgba(255, 255, 255, 0.88);
  --pcc-glass-dark: rgba(24, 26, 31, 0.72);
  --pcc-line: var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.06));
  --pcc-line-mid: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.09));
  --pcc-line-strong: rgba(0, 0, 0, 0.15);
  --pcc-fg: var(--dsw-alias-label-primary, #181a1f);
  --pcc-fg-2: var(--dsw-alias-label-secondary, #5c6270);
  --pcc-fg-3: #7a818f;
  --pcc-accent: #007ce6;
  --pcc-accent-fg: #ffffff;
  --pcc-accent-text: #0072dc;
  --pcc-accent-grad: linear-gradient(135deg, #1692ff 0%, #0074e0 100%);
  --pcc-accent-grad-hover: linear-gradient(135deg, #0b86f5 0%, #0067cc 100%);
  --pcc-accent-weak: rgba(0, 124, 230, 0.08);
  --pcc-accent-line: rgba(0, 124, 230, 0.32);
  --pcc-danger: #e03e4e;
  --pcc-danger-weak: rgba(224, 62, 78, 0.1);
  --pcc-ok: #109963;
  --pcc-ok-weak: rgba(16, 153, 99, 0.1);
  --pcc-warn: #d97706;
  --pcc-warn-weak: rgba(217, 119, 6, 0.12);
  --pcc-shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.04);
  --pcc-shadow-dock: 0 2px 12px rgba(0, 0, 0, 0.035);
  --pcc-shadow-dock-focus: 0 4px 18px rgba(0, 124, 230, 0.08);
  --pcc-shadow-pop: 0 10px 32px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(0, 0, 0, 0.05);
}

body[data-ds-dark-theme], [data-theme="dark"], .dark {
  --pcc-bg: var(--dsw-alias-bg-base, #131417);
  --pcc-surface: var(--dsw-alias-bg-layer-1, #1b1d22);
  --pcc-elevated: var(--dsw-alias-bg-overlay, #23262d);
  --pcc-subtle: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.055));
  --pcc-track: rgba(255, 255, 255, 0.06);
  --pcc-hover: rgba(255, 255, 255, 0.055);
  --pcc-active: rgba(255, 255, 255, 0.11);
  --pcc-glass: rgba(27, 29, 34, 0.86);
  --pcc-glass-dark: rgba(19, 20, 23, 0.78);
  --pcc-line: var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.07));
  --pcc-line-mid: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.11));
  --pcc-line-strong: rgba(255, 255, 255, 0.18);
  --pcc-fg: var(--dsw-alias-label-primary, #f0f2f5);
  --pcc-fg-2: var(--dsw-alias-label-secondary, rgba(240, 242, 245, 0.68));
  --pcc-fg-3: rgba(240, 242, 245, 0.48);
  --pcc-accent: #2b9cff;
  --pcc-accent-fg: #ffffff;
  --pcc-accent-text: #52b0ff;
  --pcc-accent-grad: linear-gradient(135deg, #3bb0ff 0%, #178af5 100%);
  --pcc-accent-grad-hover: linear-gradient(135deg, #52bcff 0%, #2796ff 100%);
  --pcc-accent-weak: rgba(43, 156, 255, 0.14);
  --pcc-accent-line: rgba(43, 156, 255, 0.36);
  --pcc-danger: #f87171;
  --pcc-danger-weak: rgba(248, 113, 113, 0.14);
  --pcc-ok: #34d399;
  --pcc-ok-weak: rgba(52, 211, 153, 0.14);
  --pcc-warn: #fbbf24;
  --pcc-warn-weak: rgba(251, 191, 36, 0.14);
  --pcc-shadow-sm: none;
  --pcc-shadow-dock: 0 2px 12px rgba(0, 0, 0, 0.24);
  --pcc-shadow-dock-focus: 0 4px 20px rgba(43, 156, 255, 0.14);
  --pcc-shadow-pop: 0 14px 40px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.pcc-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow-x: hidden;
  background: var(--pcc-bg);
  color: var(--pcc-fg);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.pcc-root *, .pcc-modal *, .pcc-popover * {
  box-sizing: border-box;
}
.pcc-root :focus-visible, .pcc-modal :focus-visible, .pcc-popover :focus-visible {
  outline: 2px solid var(--pcc-accent);
  outline-offset: 2px;
}
.pcc-num {
  font-variant-numeric: tabular-nums;
}

/* Header */
.pcc-header {
  height: 56px;
  flex-shrink: 0;
  padding: 0 20px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  background: var(--pcc-glass);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-bottom: 1px solid var(--pcc-line);
  position: relative;
  z-index: 20;
}
.pcc-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-size: 15px;
  font-weight: 600;
  color: var(--pcc-fg);
  min-width: 0;
}
.pcc-header-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
@media (max-width: 760px) {
  .pcc-header {
    height: auto;
    padding: 10px 14px;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
  }
  .pcc-header-center {
    order: 3;
    width: 100%;
    display: flex;
    justify-content: center;
  }
}

/* Segmented Track & Pills (Piccc v3.1 neutral gray active) */
.pcc-seg-track {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  max-width: 100%;
  border-radius: 10px;
  background: var(--pcc-track);
}
.pcc-seg-item {
  border: 1px solid transparent;
  background: transparent;
  color: var(--pcc-fg-2);
  padding: 5px 12px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  box-shadow: none;
}
.pcc-seg-item:hover {
  color: var(--pcc-fg);
}
.pcc-seg-item[data-active="true"] {
  background: var(--pcc-surface);
  color: var(--pcc-fg);
  border-color: var(--pcc-line);
  font-weight: 600;
  box-shadow: var(--pcc-shadow-sm);
}
body[data-ds-dark-theme] .pcc-seg-item[data-active="true"],
[data-theme="dark"] .pcc-seg-item[data-active="true"],
.dark .pcc-seg-item[data-active="true"] {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  border-color: transparent;
  box-shadow: none;
}
.pcc-tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--pcc-accent-weak);
  color: var(--pcc-accent-text);
  font-size: 11px;
  font-weight: 600;
}

.pcc-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  background: transparent;
  color: var(--pcc-fg-2);
  border: 1px solid transparent;
  cursor: pointer;
  white-space: nowrap;
}
.pcc-pill-btn:hover {
  background: var(--pcc-hover);
  color: var(--pcc-fg);
}
.pcc-pill-btn[data-active="true"] {
  background: var(--pcc-active);
  color: var(--pcc-fg);
  font-weight: 600;
}

/* Account Pill & Popover */
.pcc-account-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px 0 5px;
  border-radius: 999px;
  border: 1px solid var(--pcc-line);
  background: var(--pcc-surface);
  color: var(--pcc-fg);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: none;
}
.pcc-account-pill:hover {
  background: var(--pcc-subtle);
  border-color: var(--pcc-line-strong);
}
.pcc-avatar-dot {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: var(--pcc-accent-weak);
  color: var(--pcc-accent-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
}
.pcc-popover-wrap {
  position: relative;
  display: inline-flex;
}
.pcc-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 60;
  min-width: 230px;
  max-width: 340px;
  max-height: 320px;
  overflow-y: auto;
  padding: 6px;
  border-radius: 14px;
  background: var(--pcc-elevated);
  border: 1px solid var(--pcc-line);
  box-shadow: var(--pcc-shadow-pop);
  color: var(--pcc-fg);
}
.pcc-popover[data-align="end"] {
  left: auto;
  right: 0;
}
.pcc-popover[data-side="top"] {
  top: auto;
  bottom: calc(100% + 6px);
}
.pcc-pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--pcc-fg-2);
}
.pcc-pop-item {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--pcc-fg);
  padding: 8px 10px;
  border-radius: 9px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  font-size: 13px;
}
.pcc-pop-item:hover {
  background: var(--pcc-hover);
}
.pcc-pop-item[data-selected="true"] {
  background: var(--pcc-active);
  font-weight: 600;
}
.pcc-pop-sub {
  font-size: 12px;
  color: var(--pcc-fg-3);
  margin-top: 2px;
  font-weight: 400;
}
.pcc-pop-divider {
  height: 1px;
  background: var(--pcc-line);
  margin: 6px 4px;
}

/* Buttons (no transition on background-color so theme switching never stalls mid-gray) */
.pcc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--pcc-line-mid);
  background: var(--pcc-surface);
  color: var(--pcc-fg);
  text-decoration: none;
  white-space: nowrap;
  box-shadow: none;
}
.pcc-btn:hover:not(:disabled) {
  background: var(--pcc-subtle);
  border-color: var(--pcc-line-strong);
}
.pcc-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.pcc-btn-primary {
  background: var(--pcc-accent-grad);
  color: var(--pcc-accent-fg);
  border-color: transparent;
  box-shadow: none;
}
.pcc-btn-primary:hover:not(:disabled) {
  background: var(--pcc-accent-grad-hover);
  border-color: transparent;
}
.pcc-btn-subtle {
  background: var(--pcc-subtle);
  border-color: transparent;
  color: var(--pcc-fg);
}
.pcc-btn-subtle:hover:not(:disabled) {
  background: var(--pcc-active);
  border-color: transparent;
}
.pcc-btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--pcc-fg-2);
}
.pcc-btn-ghost:hover:not(:disabled) {
  background: var(--pcc-hover);
  color: var(--pcc-fg);
  border-color: transparent;
}
.pcc-btn-sm {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
  border-radius: 7px;
}
.pcc-btn-icon {
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 8px;
}
.pcc-btn-danger {
  color: var(--pcc-danger);
}
.pcc-btn-danger:hover:not(:disabled) {
  background: var(--pcc-danger-weak);
  border-color: transparent;
}

/* Main Scroll Stage */
.pcc-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 28px 28px 64px;
}
@media (max-width: 640px) {
  .pcc-scroll {
    padding: 18px 14px 48px;
  }
  .pcc-composer-section > .pcc-seg-track {
    flex-wrap: wrap;
    justify-content: center;
  }
  .pcc-seg-item {
    padding: 5px 9px;
    font-size: 12px;
  }
  .pcc-search-input {
    width: 160px;
  }
}
.pcc-container {
  width: 100%;
  min-width: 0;
  max-width: 1120px;
  margin: 0 auto;
}

/* Auth Onboarding Card */
.pcc-auth-hero {
  max-width: 460px;
  margin: 44px auto;
  padding: 32px;
  border-radius: 20px;
  background: var(--pcc-surface);
  border: 1px solid var(--pcc-line);
  box-shadow: var(--pcc-shadow-dock);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.pcc-auth-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
}
.pcc-auth-head h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}
.pcc-auth-head p {
  margin: 0;
  font-size: 13px;
  color: var(--pcc-fg-2);
  line-height: 1.6;
}
.pcc-cap-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pcc-cap-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--pcc-subtle);
  font-size: 13px;
  color: var(--pcc-fg);
}
.pcc-cap-icon {
  color: var(--pcc-accent-text);
  display: inline-flex;
  flex-shrink: 0;
}

/* Centered Studio Hero + Composer Dock */
.pcc-composer-section {
  width: 100%;
  min-width: 0;
  max-width: 820px;
  margin: 0 auto 36px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.pcc-hero-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--pcc-fg);
  text-align: center;
}
.pcc-composer {
  width: 100%;
  border-radius: 20px;
  background: var(--pcc-surface);
  border: 1px solid var(--pcc-line-mid);
  box-shadow: var(--pcc-shadow-dock);
  padding: 14px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}
.pcc-composer:focus-within {
  border-color: var(--pcc-accent-line);
  box-shadow: var(--pcc-shadow-dock-focus);
}
.pcc-composer-substrip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pcc-composer-refs {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pcc-ref-thumb {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--pcc-subtle);
  border: 1px solid var(--pcc-line);
}
.pcc-ref-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.pcc-ref-remove {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: none;
  background: var(--pcc-glass-dark);
  color: #ffffff;
  font-size: 12px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.pcc-composer-textarea {
  width: 100%;
  min-height: 76px;
  max-height: 220px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--pcc-fg);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.6;
  padding: 2px 0;
}
.pcc-composer-textarea::placeholder {
  color: var(--pcc-fg-3);
}
.pcc-composer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--pcc-line);
  flex-wrap: wrap;
}
.pcc-composer-params {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pcc-param-chip {
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--pcc-line);
  background: var(--pcc-subtle);
  color: var(--pcc-fg);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.pcc-param-chip:hover {
  background: var(--pcc-active);
  border-color: var(--pcc-line-mid);
}
.pcc-composer-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}
.pcc-cost-text {
  font-size: 12px;
  color: var(--pcc-fg-3);
  font-variant-numeric: tabular-nums;
}

/* Gallery Section & Visual-First Art Cards */
.pcc-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.pcc-section-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--pcc-fg);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.pcc-section-count {
  font-size: 12px;
  font-weight: 500;
  color: var(--pcc-fg-3);
}
.pcc-gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
  gap: 16px;
  width: 100%;
  min-width: 0;
}
@media (max-width: 540px) {
  .pcc-gallery-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
}
.pcc-art-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.pcc-art-frame {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 14px;
  overflow: hidden;
  background: var(--pcc-subtle);
  border: 1px solid var(--pcc-line);
  cursor: pointer;
}
.pcc-art-frame img,
.pcc-art-frame video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
}
.pcc-art-card:hover .pcc-art-frame img {
  transform: scale(1.025);
}
.pcc-art-kind-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--pcc-glass-dark);
  color: #ffffff;
  font-size: 11px;
  font-weight: 500;
  backdrop-filter: blur(8px);
}
.pcc-art-top-actions {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.14s ease;
}
.pcc-art-card:hover .pcc-art-top-actions,
.pcc-art-card:focus-within .pcc-art-top-actions,
.pcc-art-top-actions[data-visible="true"] {
  opacity: 1;
}
.pcc-art-overlay-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: var(--pcc-glass-dark);
  color: #ffffff;
  backdrop-filter: blur(10px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.pcc-art-overlay-btn[data-active="true"] {
  background: var(--pcc-accent);
  border-color: var(--pcc-accent);
  color: #ffffff;
}
.pcc-art-dock {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  z-index: 3;
  padding: 5px;
  border-radius: 10px;
  background: var(--pcc-glass-dark);
  backdrop-filter: blur(12px);
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.pcc-art-card:hover .pcc-art-dock,
.pcc-art-card:focus-within .pcc-art-dock {
  opacity: 1;
  transform: translateY(0);
}
@media (hover: none) {
  .pcc-art-top-actions,
  .pcc-art-dock {
    opacity: 1;
    transform: none;
  }
}
.pcc-dock-btn {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 6px;
  border: none;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  text-decoration: none;
  white-space: nowrap;
}
.pcc-dock-btn:hover {
  background: rgba(255, 255, 255, 0.22);
}
.pcc-dock-icon {
  flex: 0 0 26px;
  padding: 0;
}
.pcc-art-meta {
  padding: 0 2px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.pcc-art-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--pcc-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pcc-art-sub {
  font-size: 12px;
  color: var(--pcc-fg-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Bespoke Video & Audio Card Stages */
.pcc-video-stage {
  width: 100%;
  height: 100%;
  background: #101116;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pcc-video-play {
  position: absolute;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(8px);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.pcc-audio-stage {
  width: 100%;
  height: 100%;
  background: linear-gradient(155deg, var(--pcc-accent-weak) 0%, var(--pcc-subtle) 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 16px;
}
.pcc-audio-orb {
  width: 44px;
  height: 44px;
  border-radius: 999px;
  background: var(--pcc-surface);
  border: 1px solid var(--pcc-line);
  color: var(--pcc-accent-text);
  display: flex;
  align-items: center;
  justify-content: center;
}
.pcc-wave-bars {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
}
.pcc-wave-bars span {
  width: 3px;
  border-radius: 999px;
  background: var(--pcc-accent);
  opacity: 0.72;
}

/* Empty Canvas */
.pcc-empty-stage {
  border-radius: 16px;
  border: 1px solid var(--pcc-line);
  background: var(--pcc-surface);
  padding: 40px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.pcc-empty-stage h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.pcc-empty-stage p {
  margin: 0;
  max-width: 460px;
  font-size: 13px;
  color: var(--pcc-fg-2);
}

/* Library Toolbar & Stitch Dock */
.pcc-library-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
  flex-wrap: wrap;
}
.pcc-filter-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pcc-search-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.pcc-search-icon {
  position: absolute;
  left: 10px;
  color: var(--pcc-fg-3);
  pointer-events: none;
  display: inline-flex;
}
.pcc-search-input {
  height: 32px;
  width: 220px;
  padding: 0 12px 0 32px;
  border-radius: 999px;
  border: 1px solid var(--pcc-line-mid);
  background: var(--pcc-surface);
  color: var(--pcc-fg);
  font-family: inherit;
  font-size: 13px;
}
.pcc-search-input:focus {
  outline: none;
  border-color: var(--pcc-accent);
}
.pcc-float-dock {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 45;
  padding: 6px 8px 6px 16px;
  border-radius: 999px;
  background: var(--pcc-elevated);
  border: 1px solid var(--pcc-line);
  box-shadow: var(--pcc-shadow-pop);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

/* Task Queue Feed */
.pcc-tasks-wrap {
  max-width: 920px;
  margin: 0 auto;
}
.pcc-task-list {
  border-radius: 14px;
  border: 1px solid var(--pcc-line);
  background: var(--pcc-surface);
  overflow: hidden;
}
.pcc-task-row {
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  border-bottom: 1px solid var(--pcc-line);
}
.pcc-task-row:last-child {
  border-bottom: none;
}
.pcc-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
}
.pcc-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
}
.pcc-status-badge[data-status="succeeded"] { background: var(--pcc-ok-weak); color: var(--pcc-ok); }
.pcc-status-badge[data-status="running"],
.pcc-status-badge[data-status="queued"] { background: var(--pcc-accent-weak); color: var(--pcc-accent-text); }
.pcc-status-badge[data-status="failed"] { background: var(--pcc-danger-weak); color: var(--pcc-danger); }
.pcc-status-badge[data-status="cancelled"] { background: var(--pcc-subtle); color: var(--pcc-fg-3); }

/* Inputs & Generic Controls */
.pcc-input, .pcc-select, .pcc-textarea {
  width: 100%;
  border-radius: 8px;
  border: 1px solid var(--pcc-line-mid);
  background: var(--pcc-surface);
  color: var(--pcc-fg);
  padding: 7px 10px;
  font-family: inherit;
  font-size: 13px;
}
.pcc-input:focus, .pcc-select:focus, .pcc-textarea:focus {
  outline: none;
  border-color: var(--pcc-accent);
  box-shadow: 0 0 0 3px var(--pcc-accent-weak);
}
.pcc-subpanel {
  background: var(--pcc-subtle);
  border-radius: 12px;
  padding: 12px 14px;
}
.pcc-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pcc-progress-bar {
  height: 3px;
  border-radius: 999px;
  background: var(--pcc-subtle);
  overflow: hidden;
}
.pcc-progress-fill {
  height: 100%;
  background: var(--pcc-accent);
  transition: width 0.25s ease;
}

/* Settings Split-Pane */
.pcc-settings-shell {
  display: grid;
  grid-template-columns: 180px 1fr;
  gap: 20px;
  min-height: 380px;
}
@media (max-width: 680px) {
  .pcc-settings-shell {
    grid-template-columns: 1fr;
    gap: 12px;
  }
}
.pcc-settings-nav {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
@media (max-width: 680px) {
  .pcc-settings-nav {
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: 4px;
  }
}
.pcc-settings-nav-item {
  border: none;
  background: transparent;
  color: var(--pcc-fg-2);
  padding: 8px 11px;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  white-space: nowrap;
}
.pcc-settings-nav-item:hover {
  background: var(--pcc-hover);
  color: var(--pcc-fg);
}
.pcc-settings-nav-item[data-active="true"] {
  background: var(--pcc-active);
  color: var(--pcc-fg);
  font-weight: 600;
}
.pcc-settings-pane {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.pcc-settings-pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--pcc-line);
  margin-bottom: 4px;
}
.pcc-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--pcc-line);
  flex-wrap: wrap;
}
.pcc-setting-row:last-child {
  border-bottom: none;
}
.pcc-setting-info {
  flex: 1 1 200px;
  min-width: 0;
}
.pcc-setting-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--pcc-fg);
}
.pcc-setting-desc {
  font-size: 12px;
  color: var(--pcc-fg-3);
  margin-top: 2px;
}
.pcc-setting-ctrl {
  flex: 0 0 auto;
  min-width: 190px;
  max-width: 280px;
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  flex-wrap: wrap;
}
.pcc-switch {
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid var(--pcc-line-mid);
  background: var(--pcc-subtle);
  cursor: pointer;
  padding: 0;
  flex-shrink: 0;
}
.pcc-switch[data-checked="true"] {
  background: var(--pcc-accent);
  border-color: var(--pcc-accent);
}
.pcc-switch-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);
  transition: transform 0.16s ease;
}
.pcc-switch[data-checked="true"] .pcc-switch-knob {
  transform: translateX(16px);
}

/* Modals, Lightbox, Mask Editor, Toast */
.pcc-overlay-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147480000;
  background: rgba(15, 18, 24, 0.56);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.pcc-modal {
  background: var(--pcc-elevated);
  color: var(--pcc-fg);
  border: 1px solid var(--pcc-line);
  border-radius: 18px;
  box-shadow: var(--pcc-shadow-pop);
  width: min(1040px, 95vw);
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.pcc-modal-sm {
  width: min(820px, 95vw);
}
.pcc-modal-head {
  height: 54px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 18px;
  border-bottom: 1px solid var(--pcc-line);
}
.pcc-modal-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px;
}
.pcc-lightbox-layout {
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 16px;
}
@media (max-width: 780px) {
  .pcc-lightbox-layout {
    grid-template-columns: 1fr;
  }
}
.pcc-checkerboard {
  background-image: linear-gradient(45deg, #d4d4d8 25%, transparent 25%),
    linear-gradient(-45deg, #d4d4d8 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #d4d4d8 75%),
    linear-gradient(-45deg, transparent 75%, #d4d4d8 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  background-color: #f4f4f5;
}
.pcc-toast {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 2147482000;
  background: var(--pcc-elevated);
  color: var(--pcc-fg);
  border: 1px solid var(--pcc-line);
  box-shadow: var(--pcc-shadow-pop);
  border-radius: 10px;
  padding: 10px 14px;
  font-size: 13px;
}

/* Chat Inline Cards & Sidebar Badge */
.pcc-tool-card {
  border: 1px solid var(--pcc-line);
  background: var(--pcc-surface);
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 4px 0;
}
.pcc-tool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pcc-tool-images {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 240px));
  gap: 10px;
}
.pcc-sidebar-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--pcc-accent);
  color: var(--pcc-accent-fg);
  font-size: 11px;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .pcc-art-frame img,
  .pcc-art-dock,
  .pcc-art-top-actions,
  .pcc-switch-knob,
  .pcc-composer,
  .pcc-progress-fill {
    transition: none !important;
  }
}
`

export function installPicccStyles(): () => void {
  const existing = document.querySelector('style[data-dsh-piccc="1"]')
  if (existing) existing.remove()
  const el = document.createElement('style')
  el.setAttribute('data-dsh-piccc', '1')
  el.textContent = CSS
  document.head.appendChild(el)
  return () => {
    el.remove()
  }
}
