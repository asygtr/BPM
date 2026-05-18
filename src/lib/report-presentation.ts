export type ReportPrintOrientation = "portrait" | "landscape";
export type ReportPreset = "standard" | "executive" | "personal" | "official";

export type ReportPresentation = {
  preset: ReportPreset;
  title: string;
  description: string;
  audience: string;
  orientation: ReportPrintOrientation;
};

export const defaultReportPresentation: ReportPresentation = {
  preset: "standard",
  title: "",
  description: "",
  audience: "",
  orientation: "landscape",
};

export function parseReportPresentation(params: URLSearchParams | Record<string, string | string[] | undefined>): ReportPresentation {
  const read = (key: string) => {
    if (params instanceof URLSearchParams) {
      return params.get(key) ?? "";
    }

    const value = params[key];
    return Array.isArray(value) ? value[0] ?? "" : value ?? "";
  };

  const orientation = read("orientation");
  const preset = read("reportPreset");

  return {
    preset:
      preset === "executive" || preset === "personal" || preset === "official"
        ? preset
        : "standard",
    title: read("reportTitle"),
    description: read("reportDescription"),
    audience: read("reportAudience"),
    orientation: orientation === "portrait" ? "portrait" : "landscape",
  };
}
