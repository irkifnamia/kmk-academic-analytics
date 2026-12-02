/* Palette (validated): programmes in fixed order navy, gold, red; grades diverge navy → grey → red. */
export const PROG_COLOR: Record<string, string> = { "SDS-1|2": "#3b47b0", "SES-1|2": "#c99000", "SES-3|4": "#e0242b" };
export const GRADES = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F"];
export const GRADE_COLOR: Record<string, string> = {
  A: "#1b2266", "A-": "#3b47b0", "B+": "#7f89d6", B: "#c3c7d6", "B-": "#f4a7a9",
  "C+": "#ec6b6f", C: "#e0242b", "C-": "#b3151b", "D+": "#8e1015", D: "#700c10", F: "#4d080b",
};
export const BANDS = ["A*", "A", "B", "C", "D"];
export const BAND_COLOR: Record<string, string> = { "A*": "#1b2266", A: "#6e79cc", B: "#c3c7d6", C: "#ec6b6f", D: "#b3151b" };
