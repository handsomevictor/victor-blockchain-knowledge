// 侧栏的显示/隐藏与拖动调宽。状态存在 localStorage；首屏前由 head 里的内联脚本先恢复（见 astro.config.mjs）。
export const SB_MIN = 220;
export const SB_MAX = 480;
export const KEY_WIDTH = "kb:sbw";
export const KEY_HIDDEN = "kb:sbhide";

export function clampSidebarWidth(px: number): number {
  return Math.round(Math.min(SB_MAX, Math.max(SB_MIN, px)));
}

export function parseStoredWidth(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) && v.trim() !== "" ? clampSidebarWidth(n) : null;
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* 隐私模式下 localStorage 不可用：只是不记忆，不影响使用 */
  }
}

export function initSidebarControls(): void {
  const root = document.documentElement;
  const toggle = () => {
    const hidden = root.classList.toggle("kb-sb-hidden");
    store(KEY_HIDDEN, hidden ? "1" : null);
  };
  // 这个按钮只在桌面宽度显示；手机上用 Starlight 自带的菜单按钮
  document.querySelector(".kb-sb-toggle")?.addEventListener("click", toggle);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (!matchMedia("(min-width: 50em)").matches) return;
    e.preventDefault();
    toggle();
  });

  const handle = document.querySelector<HTMLElement>(".kb-sb-resizer");
  if (!handle) return;
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("drag");
    root.classList.add("kb-sb-dragging");
    const move = (ev: PointerEvent) => root.style.setProperty("--kb-sb-w", `${clampSidebarWidth(ev.clientX)}px`);
    const up = (ev: PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.classList.remove("drag");
      root.classList.remove("kb-sb-dragging");
      store(KEY_WIDTH, String(clampSidebarWidth(ev.clientX)));
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  });
  handle.addEventListener("dblclick", () => {
    root.style.removeProperty("--kb-sb-w");
    store(KEY_WIDTH, null);
  });
}
