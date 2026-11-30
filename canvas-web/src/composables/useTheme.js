import { computed, ref, watch } from "vue";
import { darkTheme } from "naive-ui";

/** 与莲花主站 `frontend/app/composables/useTheme.ts` 共用，保证主题一致 */
const LOTUS_THEME_KEY = "lotus:theme";
/** 旧画布键，仅作迁移回退 */
const LEGACY_THEME_KEY = "chatfire-theme";

const THEME_MODES = ["light", "dark", "system"];

function readLotusMode() {
  try {
    const v = localStorage.getItem(LOTUS_THEME_KEY);
    if (v && THEME_MODES.includes(v)) return v;
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === "light" || legacy === "dark") return legacy;
  } catch { /* ignore */ }
  return "system";
}

function systemPrefersDark() {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

function resolveIsDark(mode = readLotusMode()) {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return systemPrefersDark();
}

function getInitialDark() {
  return resolveIsDark();
}

// 共享的响应式主题状态（模块级单例，所有 useTheme() 调用共享）
const isDark = ref(getInitialDark());

function applyDarkClass(dark) {
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

watch(isDark, applyDarkClass, { immediate: true });

if (typeof window !== "undefined") {
  try {
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    mql.addEventListener("change", () => {
      if (readLotusMode() === "system") {
        isDark.value = mql.matches;
      }
    });
  } catch { /* ignore */ }

  window.addEventListener("storage", (event) => {
    if (event.key !== LOTUS_THEME_KEY && event.key !== LEGACY_THEME_KEY) return;
    isDark.value = resolveIsDark();
  });
}

export function useTheme() {
  const theme = computed(() => {
    return isDark.value ? darkTheme : null;
  });

  const themeOverrides = computed(() => {
    // 表格统一融入页面背景：把 naive 注入到行内 style 的颜色在源头设为透明
    const dataTable = {
      tdColor: "transparent",
      thColor: "transparent",
      tdColorHover: "var(--cf-bg-subtle)",
      borderColor: "var(--cf-border)",
      thTextColor: "var(--cf-text-tertiary)",
      tdTextColor: "var(--cf-text-primary)",
    };
    return isDark.value
      ? {
          common: {
            primaryColor: "#ffb076",
            primaryColorHover: "#ffc194",
            primaryColorPressed: "#f5934e",
            successColor: "#4ade80",
            warningColor: "#fbbf24",
            errorColor: "#f87171",
            infoColor: "#60a5fa",
            bodyColor: "#0b0f16",
            cardColor: "#131a24",
            modalColor: "#131a24",
            popoverColor: "#182230",
            inputColor: "rgba(148, 163, 184, .08)",
            actionColor: "rgba(148, 163, 184, .08)",
            hoverColor: "rgba(148, 163, 184, .14)",
            borderColor: "rgba(148, 163, 184, .14)",
            dividerColor: "rgba(148, 163, 184, .14)",
            textColor1: "#f1f5f9",
            textColor2: "rgba(226, 232, 240, .65)",
            textColor3: "#8b94a3",
            fontWeight: "400",
            fontWeightStrong: "600",
          },
          Card: {
            borderRadius: "14px",
          },
          Dropdown: {
            color: "#182230",
            optionColorHover: "rgba(255, 176, 118, .14)",
            borderRadius: "10px",
            padding: "6px",
          },
          Dialog: {
            borderRadius: "16px",
            titleFontSize: "16px",
            titleFontWeight: "800",
          },
          DataTable: dataTable,
        }
      : {
          // 浅色：对齐莲花短剧 studio.css（奶油纸 × 陶土）
          common: {
            primaryColor: "#c45a48",
            primaryColorHover: "#a33b2b",
            primaryColorPressed: "#8c3124",
            successColor: "#4a7a54",
            warningColor: "#b08a45",
            errorColor: "#a33b2b",
            infoColor: "#5b6f8a",
            bodyColor: "#f6f2e8",
            cardColor: "#fffdf8",
            modalColor: "#fffdf8",
            popoverColor: "#fffdf8",
            inputColor: "#fffdf8",
            actionColor: "#f3eee3",
            hoverColor: "rgba(20, 17, 12, 0.04)",
            borderColor: "rgba(20, 17, 12, 0.12)",
            dividerColor: "rgba(20, 17, 12, 0.12)",
            textColor1: "#14110c",
            textColor2: "#5c5548",
            textColor3: "#7b7265",
            fontWeight: "400",
            fontWeightStrong: "600",
          },
          Card: {
            borderRadius: "14px",
          },
          Dropdown: {
            color: "#fffdf8",
            optionColorHover: "rgba(163, 59, 43, 0.1)",
            borderRadius: "10px",
            padding: "6px",
          },
          Dialog: {
            borderRadius: "16px",
            titleFontSize: "16px",
            titleFontWeight: "800",
          },
          DataTable: dataTable,
        };
  });

  const toggleTheme = () => {
    isDark.value = !isDark.value;
    const next = isDark.value ? "dark" : "light";
    try {
      localStorage.setItem(LOTUS_THEME_KEY, next);
      localStorage.setItem(LEGACY_THEME_KEY, next);
    } catch { /* ignore */ }
    applyDarkClass(isDark.value);
  };

  return { theme, themeOverrides, isDark, toggleTheme };
}
