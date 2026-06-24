// Shared app preferences — stored in localStorage since they're device-level
// display choices, not server-side data.

const PREFS_KEY = "casefile_prefs";

export interface AppPreferences {
  // Display
  theme: "light" | "dark" | "system";
  dateFormat: "MM/DD/YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD";
  compactDebtTable: boolean;

  // Workflow
  defaultStrategy: "Snowball" | "Avalanche";
  defaultBudgetIncrement: number;
  showFollowUpBadge: boolean;

  // Notification preferences
  followUpWarningDays: number; // warn when follow-up is within X days
  highlightOverdueFollowUps: boolean;

  // Session template
  sessionNotesTemplate: string;
  sessionGoalsTemplate: string;
}

export const DEFAULT_PREFS: AppPreferences = {
  theme: "system",
  dateFormat: "MM/DD/YYYY",
  compactDebtTable: false,
  defaultStrategy: "Snowball",
  defaultBudgetIncrement: 150,
  showFollowUpBadge: true,
  followUpWarningDays: 7,
  highlightOverdueFollowUps: true,
  sessionNotesTemplate: "",
  sessionGoalsTemplate: "",
};

export function loadPrefs(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: AppPreferences): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

/**
 * Applies the theme preference to the <html> element via a data-theme attribute.
 * CSS variable overrides in index.css respond to [data-theme="dark"] and
 * [data-theme="system"] (which defers to prefers-color-scheme).
 * Call this once on app startup and whenever the theme setting changes.
 */
export function applyTheme(theme: AppPreferences["theme"]): void {
  document.documentElement.setAttribute("data-theme", theme);
}

export function formatDate(iso: string, format: AppPreferences["dateFormat"]): string {
  const d = new Date(iso);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  switch (format) {
    case "DD/MM/YYYY": return `${day}/${month}/${year}`;
    case "YYYY-MM-DD": return `${year}-${month}-${day}`;
    default: return `${month}/${day}/${year}`;
  }
}
