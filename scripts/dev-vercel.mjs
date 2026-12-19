import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const envFile = path.join(projectRoot, ".env.local");

if (!existsSync(envFile)) {
  console.error(
    "Falta .env.local en la raíz del proyecto. Créalo desde .env.example.",
  );
  process.exit(1);
}

try {
  process.loadEnvFile(envFile);
} catch (error) {
  console.error("No se pudo leer .env.local.");
  console.error(error instanceof Error ? error.message : "Error desconocido.");
  process.exit(1);
}

const requiredVariables = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
const missingVariables = requiredVariables.filter((name) => !process.env[name]);

if (missingVariables.length > 0) {
  console.error(
    `Falta configurar en .env.local: ${missingVariables.join(", ")}.`,
  );
  process.exit(1);
}

const vercelDirectory = path.join(projectRoot, ".vercel");
const localVercelConfigPath = path.join(
  vercelDirectory,
  "vercel.dev.generated.json",
);
const functionVariables = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "APP_TIMEZONE",
  "APP_CURRENCY",
  "APP_ENV",
  "CRON_SECRET",
];
const functionEnvironment = Object.fromEntries(
  functionVariables
    .filter((name) => process.env[name])
    .map((name) => [name, process.env[name]]),
);
const localVercelConfig = JSON.parse(
  readFileSync(path.join(projectRoot, "vercel.dev.json"), "utf8"),
);
localVercelConfig.env = functionEnvironment;

mkdirSync(vercelDirectory, { recursive: true });
writeFileSync(
  localVercelConfigPath,
  `${JSON.stringify(localVercelConfig, null, 2)}\n`,
  {
    encoding: "utf8",
    mode: 0o600,
  },
);

const args = [
  "dlx",
  "vercel",
  "dev",
  "--local",
  "--local-config",
  path.relative(projectRoot, localVercelConfigPath),
];
const cliArguments = process.argv.slice(2);
if (
  cliArguments.length !== 0 &&
  (cliArguments.length !== 2 || cliArguments[0] !== "--listen")
) {
  console.error("El único argumento opcional es --listen <puerto>.");
  process.exit(1);
}

const requestedPort = cliArguments[1] ?? process.env.VERCEL_DEV_PORT;

if (requestedPort) {
  const port = Number(requestedPort);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    console.error("VERCEL_DEV_PORT debe ser un puerto entre 1 y 65535.");
    process.exit(1);
  }
  args.push("--listen", String(port));
}

const spawnOptions = {
  cwd: projectRoot,
  env: process.env,
  stdio: "inherit",
};
const server =
  process.platform === "win32"
    ? spawn(`pnpm.cmd ${args.join(" ")}`, { ...spawnOptions, shell: true })
    : spawn("pnpm", args, spawnOptions);

server.on("error", (error) => {
  console.error("No se pudo iniciar Vercel Dev.");
  console.error(error.message);
  process.exitCode = 1;
});

server.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exitCode = code ?? 1;
});
