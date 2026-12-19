import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const [input, output] = process.argv.slice(2);
if (!input || !output)
  throw Error("Indica el archivo original y una ruta SQL privada.");
const bytes = readFileSync(input);
const hash = createHash("sha256").update(bytes).digest("hex");
if (bytes.length > 2097152 || bytes.readUInt16BE() !== 0x504b)
  throw Error("Plantilla XLSX inválida.");
writeFileSync(
  output,
  "do $$ begin if (select count(*) from public.reyquin_sheets where hash='" +
    hash +
    "')<>10 then raise exception 'La plantilla no corresponde al libro cargado'; end if; end $$;\n" +
    "insert into public.reyquin_templates(hash,source_xlsx) values ('" +
    hash +
    "',decode('" +
    bytes.toString("base64") +
    "','base64')) on conflict do nothing;\n",
  { flag: "wx", mode: 0o600 },
);
