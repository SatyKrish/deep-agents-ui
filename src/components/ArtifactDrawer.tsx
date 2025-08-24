"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Artifact } from "@/lib/artifacts";
import { Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  artifact?: Artifact | null;
};

class InternalErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    // no-op: avoid crashing the app
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-3 text-sm text-destructive" role="alert" aria-live="polite">
          Failed to render artifact.
        </div>
      );
    }
    return this.props.children as React.ReactElement;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function coerceArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Array.isArray((value as { values?: unknown[] }).values)) {
    return (value as { values: unknown[] }).values;
  }
  return [];
}

function pickXYKeys(rows: Record<string, unknown>[]): { xKey: string; yKey: string } {
  const hasX = rows.some((r) => Object.prototype.hasOwnProperty.call(r, "x"));
  const hasY = rows.some((r) => Object.prototype.hasOwnProperty.call(r, "y"));
  if (hasX && hasY) return { xKey: "x", yKey: "y" };
  const keys = new Set<string>();
  rows.forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
  for (const k of keys) {
    const numeric = rows.find((r) => typeof r[k] === "number");
    if (numeric) return { xKey: "__index__", yKey: k };
  }
  const anyKey = [...keys][0] ?? "value";
  return { xKey: "__index__", yKey: anyKey };
}

function buildChartData(input: unknown): Array<Record<string, number | string>> {
  const arr = coerceArray(input).map((row, idx) => ({ row, idx }));
  const objectRows = arr
    .map(({ row, idx }) => ({
      obj: isRecord(row) ? (row as Record<string, unknown>) : ({} as Record<string, unknown>),
      idx,
    }))
    .map(({ obj, idx }) => ({ ...(obj as Record<string, unknown>), __index__: idx } as Record<string, unknown>));
  const { xKey, yKey } = pickXYKeys(objectRows);

  return objectRows.map((r) => {
    const rr = r as Record<string, unknown>;
    const xVal = rr[xKey];
    const yVal = rr[yKey];
    return {
      x: typeof xVal === "number" || typeof xVal === "string" ? (xVal as number | string) : r.__index__,
      y: typeof yVal === "number" ? yVal : 0,
    } as Record<string, number | string>;
  });
}

function formatCell(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function JsonBlock({ value }: { value: unknown }) {
  const json = useMemo(() => {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return "";
    }
  }, [value]);
  return (
    <pre className="whitespace-pre-wrap break-words rounded border bg-muted/50 p-3 text-xs">
      {json}
    </pre>
  );
}

type WindowedTableProps = {
  rows: Array<Record<string, unknown>>;
  cols: string[];
  height: number | string;
  rowHeight: number;
};

function WindowedTable({ rows, cols, height, rowHeight }: WindowedTableProps) {
  const [scrollTop, setScrollTop] = useState(0);
  const total = rows.length;
  const numericHeight = typeof height === "number" ? height : 500;
  const containerStyle = {
    height: typeof height === "number" ? `${height}px` : height,
  } as React.CSSProperties;
  const visibleCount = Math.max(1, Math.ceil(numericHeight / rowHeight) + 10);
  const start = Math.max(0, Math.floor(scrollTop / rowHeight));
  const end = Math.min(total, start + visibleCount);
  const topSpacer = start * rowHeight;
  const bottomSpacer = (total - end) * rowHeight;

  return (
    <div
      className="w-full overflow-auto rounded border"
      style={containerStyle}
      onScroll={(e) => setScrollTop((e.currentTarget as HTMLDivElement).scrollTop)}
      role="region"
      aria-label="Table data"
    >
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background">
          <tr>
            {cols.map((c) => (
              <th key={c} className="border-b p-2 text-left font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {topSpacer > 0 && (
            <tr style={{ height: topSpacer }} aria-hidden>
              <td colSpan={cols.length} />
            </tr>
          )}
          {rows.slice(start, end).map((r, idx) => (
            <tr key={`${start + idx}`} style={{ height: rowHeight }} className="odd:bg-muted/20">
              {cols.map((c) => (
                <td key={c} className="max-w-[20rem] truncate p-2">
                  {formatCell(r[c])}
                </td>
              ))}
            </tr>
          ))}
          {bottomSpacer > 0 && (
            <tr style={{ height: bottomSpacer }} aria-hidden>
              <td colSpan={cols.length} />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function ArtifactDrawer({ open, onOpenChange, artifact }: Props) {
  const a = artifact ?? null;
  const [useWindowing, setUseWindowing] = useState(false);

  // Close on ESC explicitly (Radix handles it, but we add a guard for robustness)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  // Internal error guard for tab contents
  const renderPreview = () => {
    try {
      // Telemetry start
      try {
        const size = (() => {
          if (!a) return 0;
          try {
            return (a.inline?.data && Array.isArray(a.inline.data) ? a.inline.data.length : 0) ||
              JSON.stringify(a.inline ?? a.ref ?? {}).length;
          } catch { return 0; }
        })();
        console.info("artifact.render.start", { type: a?.type, size });
      } catch {}

      let out: React.ReactNode = null;

      if (!a) {
        out = <div className="text-sm text-muted-foreground">No artifact selected.</div>;
      } else if (a.type === "chart.vegaLite") {
        const data = a.inline?.data ?? [];
        const rows = buildChartData(data);
        out = (
          <div className="h-[320px] w-full" role="img" aria-label="Artifact chart preview">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <XAxis dataKey="x" />
                <YAxis />
                <RTooltip contentStyle={{ fontSize: 12 }} labelStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="y" stroke="hsl(var(--primary))" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        );
      } else if (a.type === "table.json") {
        const rowsUnknown = coerceArray(a.inline?.data ?? []);
        const rows: Record<string, unknown>[] = rowsUnknown.map((r) =>
          isRecord(r) ? (r as Record<string, unknown>) : Array.isArray(r)
            ? Object.fromEntries((r as unknown[]).map((v, i) => [String(i + 1), v]))
            : { value: r },
        );
        const cols = Array.from(
          rows.reduce((set, r) => {
            Object.keys(r).forEach((k) => set.add(k));
            return set;
          }, new Set<string>()),
        );
        const pageSize = 200;
        const pages = Math.ceil(rows.length / pageSize);
        // decide whether to window
        const shouldWindow = rows.length > 2000;
        if (useWindowing !== shouldWindow) setUseWindowing(shouldWindow);
        out = (
          <div className="flex h-[70vh] min-h-[360px] w-full flex-col">
            <div className="mb-2 text-xs text-muted-foreground">
              {rows.length.toLocaleString()} rows, {cols.length} columns
            </div>
            {shouldWindow ? (
              <WindowedTable rows={rows} cols={cols} height={"calc(70vh - 2rem)"} rowHeight={32} />
            ) : (
              <ScrollArea className="h-full w-full rounded border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-background">
                    <tr>
                      {cols.map((c) => (
                        <th key={c} className="border-b p-2 text-left font-medium">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: pages }).map((_, p) =>
                      rows
                        .slice(p * pageSize, (p + 1) * pageSize)
                        .map((r, idx) => (
                          <tr key={`${p}-${idx}`} className="odd:bg-muted/20">
                            {cols.map((c) => (
                              <td key={c} className="max-w-[20rem] truncate p-2">
                                {formatCell(r[c])}
                              </td>
                            ))}
                          </tr>
                        )),
                    )}
                  </tbody>
                </table>
              </ScrollArea>
            )}
          </div>
        );
      } else if (a.type === "code") {
        out = (
          <div className="flex h-[70vh] min-h-[360px] w-full flex-col">
            {a.inline?.language ? (
              <div className="mb-2 text-xs text-muted-foreground">{a.inline.language}</div>
            ) : null}
            <ScrollArea className="h-full w-full rounded border">
              <pre className="min-h-full whitespace-pre break-words p-3 text-xs">
                {a.inline?.text ?? ""}
              </pre>
            </ScrollArea>
          </div>
        );
      } else {
        out = <div className="text-sm text-muted-foreground">Unsupported artifact type</div>;
      }

      try { console.info("artifact.render.end", { type: a?.type }); } catch {}
      return out;
    } catch {
  const out = (
        <div className="text-sm text-destructive" role="alert" aria-live="polite">
          Failed to render preview.
        </div>
      );
  try { console.info("artifact.render.end", { type: a?.type, error: true }); } catch {}
  return out;
    }
  };

  const renderData = () => {
    try {
      if (!a) return null;
      const value = a.inline ?? a.ref?.spec ?? null;
      return (
        <ScrollArea className="h-[70vh] min-h-[360px] w-full rounded border">
          <div className="p-3">
            <JsonBlock value={value} />
          </div>
        </ScrollArea>
      );
    } catch {
      return null;
    }
  };

  const renderMeta = () => {
    try {
      if (!a) return null;
      const rows: Array<[string, string]> = [];
      if (a.limits) {
        if (typeof a.limits.truncated !== "undefined") rows.push(["truncated", String(a.limits.truncated)]);
        if (typeof a.limits.row_cap !== "undefined") rows.push(["row_cap", String(a.limits.row_cap)]);
        if (typeof a.limits.note !== "undefined") rows.push(["note", String(a.limits.note)]);
      }
      if (a.ref) {
        rows.push(["uri", a.ref.uri]);
        if (typeof a.ref.preview_uri !== "undefined") rows.push(["preview_uri", String(a.ref.preview_uri)]);
        if (typeof a.ref.bytes !== "undefined") rows.push(["bytes", String(a.ref.bytes)]);
        if (typeof a.ref.checksum !== "undefined") rows.push(["checksum", String(a.ref.checksum)]);
      }
      if (rows.length === 0) return <div className="text-sm text-muted-foreground">No metadata.</div>;
      return (
        <div className="overflow-hidden rounded border">
          <table className="w-full text-sm">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} className="odd:bg-muted/20">
                  <td className="w-40 border-b p-2 font-medium">{k}</td>
                  <td className="border-b p-2">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } catch {
      return null;
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[90vw] max-w-[600px] p-0 sm:w-[480px]"
        aria-describedby={undefined}
      >
        <InternalErrorBoundary>
          <div className="flex h-full min-h-0 flex-col">
          <div className="border-b p-4">
            <SheetTitle className="text-base">
              {a?.title ?? a?.type ?? "Artifact"}
            </SheetTitle>
          </div>
          <Tabs defaultValue="preview" className="flex h-full min-h-0 flex-1 flex-col">
            <div className="border-b p-2">
              <TabsList>
                <TabsTrigger value="preview">Preview</TabsTrigger>
                <TabsTrigger value="data">Data</TabsTrigger>
                <TabsTrigger value="meta">Meta</TabsTrigger>
                <TabsTrigger value="download">Download</TabsTrigger>
              </TabsList>
            </div>
            <div className="flex-1 p-3">
              <TabsContent value="preview" className="h-full">
                {renderPreview()}
              </TabsContent>
              <TabsContent value="data" className="h-full">
                {renderData()}
              </TabsContent>
              <TabsContent value="meta" className="h-full">
                {renderMeta()}
              </TabsContent>
              <TabsContent value="download" className="h-full">
                <div className="p-2">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button disabled size="sm" aria-disabled>
                        Download (enable Blob later)
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Download will be enabled when Blob is added</TooltipContent>
                  </Tooltip>
                </div>
              </TabsContent>
            </div>
          </Tabs>
          </div>
        </InternalErrorBoundary>
      </SheetContent>
    </Sheet>
  );
}
