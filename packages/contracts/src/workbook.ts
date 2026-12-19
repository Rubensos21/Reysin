export type Choice = { value: string; label: string; parent?: string };
export type Field = {
  key: string;
  label: string;
  kind: "text" | "date" | "quantity" | "amount" | "positive" | "select";
  optional?: boolean;
  choices?: Choice[];
  parent?: string;
};
export type CaptureForm = {
  action: string;
  label: string;
  fields: Field[];
  items?: Field[];
  hint?: string;
};
export type CaptureConfig = { forms: CaptureForm[]; revision: number };
export type CaptureResult = {
  row: number;
  count: number;
  totals: Record<string, string>;
  revision?: number;
};
