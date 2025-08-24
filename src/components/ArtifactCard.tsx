"use client";

import React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import type { Artifact } from "@/lib/artifacts";

type Props = {
  a: Artifact;
  onExpand: (a: Artifact) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function coerceArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Array.isArray((value as { values?: unknown[] }).values)) {
    return (value as { values: unknown[] }).values;
  }
  return [];
}

function pickXYKeys(rows: Record<string, unknown>[]): { xKey: string; yKey: string } {
  // Prefer conventional keys
  const hasX = rows.some((r) => Object.prototype.hasOwnProperty.call(r, "x"));
  const hasY = rows.some((r) => Object.prototype.hasOwnProperty.call(r, "y"));
  if (hasX && hasY) return { xKey: "x", yKey: "y" };

  // Otherwise find first numeric column for y, and use index for x
  const keys = new Set<string>();
  rows.forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
  for (const k of keys) {
    const numeric = rows.find((r) => typeof r[k] === "number");
    if (numeric) return { xKey: "__index__", yKey: k };
  }
  // Fallback: any key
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

function ChartPreview({ data }: { data: unknown }) {
  const rows = buildChartData(data);
  return (
    <div className="h-32 w-full" role="img" aria-label="Chart preview">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
          <XAxis dataKey="x" hide />
          <YAxis hide />
          <RTooltip wrapperStyle={{ fontSize: 12 }} labelStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="y" stroke="hsl(var(--primary))" dot={false} strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function TablePreview({ data }: { data: unknown }) {
  const rowsUnknown = coerceArray(data);
  const rows: Record<string, unknown>[] = rowsUnknown.map((r) =>
    isRecord(r) ? (r as Record<string, unknown>) : Array.isArray(r)
      ? Object.fromEntries((r as unknown[]).slice(0, 6).map((v, i) => [String(i + 1), v]))
      : { value: r },
  );
  const cols = Array.from(
    rows.reduce((set, r) => {
      Object.keys(r).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  ).slice(0, 6);

  const previewRows = rows.slice(0, 3);

  return (
    <div className="w-full overflow-x-auto">
      <Table aria-label="Table preview" className="text-sm">
        <TableHeader>
          <TableRow>
            {cols.map((c) => (
              <TableHead key={c} className="font-medium">
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {previewRows.map((r, idx) => (
            <TableRow key={idx}>
              {cols.map((c) => (
                <TableCell key={c} className="max-w-[12rem] truncate">
                  {formatCell(r[c])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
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

function CodePreview({ language, text }: { language?: string; text?: string }) {
  return (
    <pre
      aria-label={`Code preview${language ? `, language ${language}` : ""}`}
      className="max-h-32 overflow-x-auto rounded border bg-muted/50 p-2 text-xs"
    >
      {text ?? ""}
    </pre>
  );
}

export const ArtifactCard = React.memo(function ArtifactCard({ a, onExpand }: Props) {
  class InternalErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
    constructor(props: { children: React.ReactNode }) {
      super(props);
      this.state = { hasError: false };
    }
    static getDerivedStateFromError() {
      return { hasError: true };
    }
    componentDidCatch() {}
    render() {
      if (this.state.hasError) {
        return (
          <div className="text-sm text-destructive" role="alert" aria-live="polite">
            Failed to render preview.
          </div>
        );
      }
      return this.props.children as React.ReactElement;
    }
  }

  // Telemetry: start
  try {
    const size = (() => {
      try {
        return (a.inline?.data && Array.isArray(a.inline.data) ? a.inline.data.length : 0) ||
          JSON.stringify(a.inline ?? a.ref ?? {}).length;
      } catch {
        return 0;
      }
    })();
    console.info("artifact.render.start", { type: a.type, size });
  } catch {}

  let body: React.ReactNode = null;
  try {
    if (a.type === "chart.vegaLite") {
      const data = a.inline?.data ?? [];
      body = <ChartPreview data={data} />;
    } else if (a.type === "table.json") {
      const data = a.inline?.data ?? [];
      body = <TablePreview data={data} />;
    } else if (a.type === "code") {
      body = <CodePreview language={a.inline?.language} text={a.inline?.text} />;
    } else {
      body = <div className="text-sm text-muted-foreground">Unsupported artifact type</div>;
    }
  } catch (err) {
    body = (
      <div className="text-sm text-destructive" role="alert" aria-live="polite">
        Failed to render preview.
      </div>
    );
  }

  // Telemetry: end
  try {
    console.info("artifact.render.end", { type: a.type });
  } catch {}

  return (
    <Card className="w-full">
      {a.title ? (
        <CardHeader className="py-3">
          <CardTitle className="text-sm font-semibold leading-tight">
            {a.title}
          </CardTitle>
        </CardHeader>
      ) : null}
      <CardContent className="pt-3">
        <InternalErrorBoundary>
          {body}
        </InternalErrorBoundary>
      </CardContent>
      <CardFooter className="pt-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm" variant="outline" aria-label="Expand artifact" onClick={() => onExpand(a)}>
              Expand
            </Button>
          </TooltipTrigger>
          <TooltipContent>Expand artifact</TooltipContent>
        </Tooltip>
      </CardFooter>
    </Card>
  );
});

ArtifactCard.displayName = "ArtifactCard";
