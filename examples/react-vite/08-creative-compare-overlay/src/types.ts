export interface ColorTheme {
  name: string;
  id: string;
  bg: string;
  overlay: string;
  equal: string;
  desc: string;
}

export interface RevisionPreset {
  version: string;
  title: string;
  date: string;
  urlA: string;
  urlB: string;
  dpi: number;
  themeId: string;
}

export interface LogEntry {
  timestamp: string;
  message: string;
  type: "info" | "success" | "warning" | "error" | "event";
}

export type ReviewStatus = "draft" | "in-review" | "approved";
