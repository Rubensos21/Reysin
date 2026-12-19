import { expect, test, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import {
  captureSchema,
  prepare,
} from "../../src/server/modules/workbook/capture.js";
import { forms } from "../../src/server/modules/workbook/forms.js";
import {
  names,
  type Sheet,
} from "../../src/server/modules/workbook/service.js";

const empty: Sheet = { rows: 1, cols: 10, merges: [], revision: 1, cells: {} };
const url = "**/__playwright__/workbook**";
async function fits(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
}
test("protege las hojas y permite revisar la contraseña sin enviarla", async ({
  page,
  isMobile,
}) => {
  await page.goto("/hojas/CARTERA");
  await expect(
    page.getByRole("heading", { name: "Bienvenido de vuelta" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Descargar Excel" }),
  ).toHaveCount(0);
  const password = page.getByLabel("Contraseña", { exact: true });
  await password.fill("prueba-local");
  await password.press("Tab");
  const toggle = page.getByRole("button", { name: "Mostrar contraseña" });
  await expect(toggle).toBeFocused();
  await toggle.press("Enter");
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar contraseña" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveValue("prueba-local");
  const signIn = page.getByRole("button", { name: "Iniciar sesión" });
  await signIn.click();
  await expect(page.getByLabel("Correo electrónico")).toBeFocused();
  if (isMobile)
    expect(
      await signIn.evaluate((e) => getComputedStyle(e).transitionDuration),
    ).toBe("0s");
  for (const width of [320, 650, 768, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await fits(page);
  }
});

test("las diez hojas y sus operaciones son accesibles sin desbordar la pantalla", async ({
  mount,
  page,
}) => {
  await page.route(url, async (route) => {
    const name = names.find(
      (n) => n === new URL(route.request().url()).searchParams.get("name"),
    )!;
    expect(new URL(route.request().url()).search).toContain(
      "name=" + encodeURIComponent(name),
    );
    await route.fulfill({ json: { forms: forms(name, empty), revision: 1 } });
  });
  const ui = await mount("workbook/Capture", { name: names[0] as string });
  for (const name of names) {
    await ui.update({ name });
    const actions = forms(name, empty);
    for (const action of actions) {
      if (actions.length > 1) {
        const button = ui.getByRole("button", {
          name: action.label,
          exact: true,
        });
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
      }
      await expect(
        ui.getByRole("heading", { name: action.label, exact: true }),
      ).toBeVisible();
      await expect(
        ui.getByRole("button", { name: "Guardar", exact: true }),
      ).toBeDisabled();
      await fits(page);
    }
  }
});

test("nota con teclado, resumen exacto y un solo envío al guardar", async ({
  mount,
  page,
}) => {
  let revision = 1;
  const keys: string[] = [];
  let permitSave!: () => void;
  const pending = new Promise<void>((resolve) => {
    permitSave = resolve;
  });
  await page.route(url, async (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({
        json: { forms: forms("CONSECUTIVO DE NOTAS", empty), revision },
      });
    const input = captureSchema.parse(req.postDataJSON());
    const { result } = prepare({ ...empty, revision }, input);
    if (input.preview) return route.fulfill({ json: result });
    keys.push(req.headers()["idempotency-key"]);
    await pending;
    revision += result.count;
    await route.fulfill({ json: { ...result, revision } });
  });
  const ui = await mount("workbook/Capture");
  const folio = ui.getByLabel("Folio");
  await folio.focus();
  for (const field of [
    "R-PRUEBA",
    "Prueba de interfaz",
    "Producto de prueba",
    "2",
    "10.50",
    "2.25",
  ]) {
    await page.keyboard.press("Control+a");
    await page.keyboard.type(field);
    await page.keyboard.press("Tab");
  }
  const summary = ui.getByRole("region", { name: "Resumen" });
  await expect(summary.getByText("16.50", { exact: true })).toBeVisible();
  const add = ui.getByRole("button", { name: "Agregar producto" });
  await expect(add).toBeFocused();
  await add.press("Enter");
  const second = ui.getByRole("group", { name: "Producto 2", exact: true });
  await expect(second.getByLabel("Modelo o descripción")).toBeFocused();
  await second.getByLabel("Modelo o descripción").fill("Otra línea");
  await second.getByLabel("Precio unitario").fill("4.00");
  await second.getByLabel("Costo unitario").fill("1.00");
  await expect(summary.getByText("19.50", { exact: true })).toBeVisible();
  await second
    .getByRole("button", { name: "Quitar producto 2" })
    .press("Enter");
  await expect(add).toBeFocused();
  await expect(summary.getByText("16.50", { exact: true })).toBeVisible();
  const save = ui.getByRole("button", { name: "Guardar", exact: true });
  await add.press("Tab");
  await expect(save).toBeFocused();
  await save.press("Enter");
  await expect(ui.getByRole("button", { name: "Guardando…" })).toBeDisabled();
  await page.keyboard.press("Enter");
  permitSave();
  await expect(ui.getByText(/Guardado en CONSECUTIVO/)).toBeVisible();
  await expect(ui.getByLabel("Folio")).toBeEmpty();
  await ui.getByRole("button", { name: "Ver en la hoja" }).click();
  await expect(ui.getByTestId("saved-row")).toHaveText("2");
  expect(keys).toHaveLength(1);
  expect(keys[0]).toMatch(/^[a-f0-9-]{36}$/);
  await fits(page);
});

test("la descarga conserva el ancho y admite reintentar tras un error", async ({
  mount,
  page,
}) => {
  let attempts = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    if (!route.request().url().includes("view=export"))
      return route.fulfill({
        json: { revision: 1, forms: forms("Hoja1", empty) },
      });
    if (++attempts === 1) {
      await gate;
      return route.fulfill({
        status: 503,
        body: "Descarga temporalmente no disponible.",
      });
    }
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([["Prueba local"]]),
      "Hoja1",
    );
    await route.fulfill({
      body: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  });
  const ui = await mount("workbook/Capture", { name: "Hoja1" });
  const action = ui.getByRole("button", { name: "Descargar Excel" });
  await expect(action).toBeVisible();
  const width = await action.evaluate((el) => el.clientWidth);
  await action.click();
  const busy = ui.getByRole("button", { name: "Preparando libro…" });
  await expect(busy).toBeDisabled();
  expect(await busy.evaluate((el) => el.clientWidth)).toEqual(width);
  release();
  await expect(ui.getByRole("alert")).toHaveText(
    "Descarga temporalmente no disponible.",
  );
  const event = page.waitForEvent("download");
  await action.click();
  const file = await event;
  expect(file.suggestedFilename()).toMatch(
    /^INVENTARIO REYQUIN \d{4}-\d{2}-\d{2}\.xlsx$/,
  );
  expect(await file.failure()).toBeNull();
  await expect(ui.getByRole("alert")).toHaveCount(0);
  await fits(page);
});

test("oculta los totales anteriores mientras recalcula y respeta el movimiento reducido", async ({
  mount,
  page,
  isMobile,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({
        json: { revision: 1, forms: forms("Hoja2", empty) },
      });
    const input = captureSchema.parse(req.postDataJSON());
    if (input.values.total === "232") await gate;
    return route.fulfill({ json: prepare(empty, input).result });
  });
  const ui = await mount("workbook/Capture", { name: "Hoja2" });
  await ui.getByLabel("Modelo o descripción").fill("Prueba local");
  const price = ui.getByLabel("Precio con IVA");
  await price.fill("116");
  await ui.getByLabel("Existencia").fill("1");
  const summary = ui.getByRole("region", { name: "Resumen" });
  const save = summary.getByRole("button", { name: "Guardar" });
  await expect(summary.getByText("145.00", { exact: true })).toBeVisible();
  await expect(save).toBeEnabled();
  const height = await summary.evaluate((el) => el.clientHeight);
  await price.fill("232");
  await expect(summary.getByText("Calculando…")).toBeVisible();
  await expect(summary.getByText("145.00", { exact: true })).toHaveCount(0);
  await expect(save).toBeDisabled();
  expect(await summary.evaluate((el) => el.clientHeight)).toBe(height);
  release();
  await expect(summary.getByText("290.00", { exact: true })).toBeVisible();
  await save.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(save).toBeFocused();
  expect(
    await save.evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe("0s");
  if (isMobile) {
    await save.blur();
    expect(
      await save.evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
  }
});
