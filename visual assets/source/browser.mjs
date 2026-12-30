// Starts the Chrome that is already on this PC. Set CHROME to use another one.
import puppeteer from "puppeteer-core";

const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

export const launch = () =>
  puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--lang=en-GB", "--hide-scrollbars", "--force-color-profile=srgb"],
    env: { ...process.env, LANGUAGE: "en-GB" },
  });
