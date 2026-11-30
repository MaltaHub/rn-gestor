import { existsSync } from "node:fs";

/**
 * HTML -> PDF com Chromium headless. Na Vercel: @sparticuz/chromium (binário próprio
 * para serverless). Fora dela (dev/Windows): o Chrome instalado, ou CHROME_EXECUTABLE_PATH.
 * Imports dinâmicos: o binário (~75 MB) só carrega quando um PDF é pedido.
 */
const CHROME_LOCAL = [
  process.env.CHROME_EXECUTABLE_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].filter((path): path is string => Boolean(path));

export async function renderizarPdf(html: string): Promise<Uint8Array> {
  const puppeteer = (await import("puppeteer-core")).default;
  const serverless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

  let executablePath: string;
  let args: string[] = [];
  if (serverless) {
    const chromium = (await import("@sparticuz/chromium")).default;
    executablePath = await chromium.executablePath();
    args = chromium.args;
  } else {
    const local = CHROME_LOCAL.find((path) => existsSync(path));
    if (!local) throw new Error("PDF_SEM_CHROME: defina CHROME_EXECUTABLE_PATH.");
    executablePath = local;
  }

  const browser = await puppeteer.launch({ executablePath, args, headless: true });
  try {
    const page = await browser.newPage();
    // O HTML é nosso e não carrega nada de fora: bloqueia qualquer requisição de rede.
    await page.setRequestInterception(true);
    page.on("request", (request) => (request.url().startsWith("data:") ? request.continue() : request.abort()));
    await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    return new Uint8Array(pdf);
  } finally {
    await browser.close();
  }
}
