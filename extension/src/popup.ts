import type { ExtractedJob } from "./adapters/extract.js";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const settingsPanel = byId<HTMLDivElement>("settings-panel");
const toggleSettings = byId<HTMLAnchorElement>("toggle-settings");
const cfgOrigin = byId<HTMLInputElement>("cfg-origin");
const cfgToken = byId<HTMLInputElement>("cfg-token");
const saveCfgBtn = byId<HTMLButtonElement>("save-cfg");

const form = byId<HTMLFormElement>("capture-form");
const fCompany = byId<HTMLInputElement>("f-company");
const fTitle = byId<HTMLInputElement>("f-title");
const fUrl = byId<HTMLInputElement>("f-url");
const fLocation = byId<HTMLInputElement>("f-location");
const fDesc = byId<HTMLTextAreaElement>("f-desc");
const fApplied = byId<HTMLInputElement>("f-applied");
const submitBtn = byId<HTMLButtonElement>("submit-btn");
const dupBanner = byId<HTMLDivElement>("dup-banner");
const statusMsg = byId<HTMLDivElement>("status-msg");
const forceBtn = byId<HTMLButtonElement>("force-btn");

let lastSource = "other";

function checkExistingDuplicate(apiOrigin: string, token: string) {
  if (!token || (!fUrl.value.trim() && !(fCompany.value.trim() && fTitle.value.trim()))) {
    return;
  }
  chrome.runtime.sendMessage(
    {
      type: "JOBTRAIL_CHECK_DUPLICATE",
      apiOrigin,
      token,
      jobUrl: fUrl.value.trim(),
      company: fCompany.value.trim(),
      title: fTitle.value.trim(),
    },
    (resp?: {
      status: number;
      data?: {
        matches?: Array<{ id: string; company: string; title: string; applied_on: string | null }>;
      };
    }) => {
      const match = resp?.status === 200 ? resp.data?.matches?.[0] : undefined;
      if (!match) return;
      dupBanner.replaceChildren();
      const text = document.createTextNode(
        `Already tracked: ${match.company} — ${match.title}${match.applied_on ? ` (${match.applied_on})` : ""}`,
      );
      if (/^https?:\/\//i.test(apiOrigin)) {
        const link = document.createElement("a");
        link.href = `${apiOrigin.replace(/\/+$/, "")}/applications/${match.id}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "dup-link";
        link.textContent = "Open";
        dupBanner.append(text, link);
      } else {
        dupBanner.append(text);
      }
      dupBanner.className = "msg warn";
    },
  );
}

toggleSettings.addEventListener("click", (e) => {
  e.preventDefault();
  settingsPanel.style.display = settingsPanel.style.display === "block" ? "none" : "block";
});

fApplied.addEventListener("change", () => {
  submitBtn.textContent = fApplied.checked ? "Save as Applied" : "Save to Wishlist";
});

async function init() {
  const stored = await chrome.storage.local.get(["apiOrigin", "token"]);
  cfgOrigin.value = (stored.apiOrigin as string) || "http://localhost:5173";
  cfgToken.value = (stored.token as string) || "";
  if (!stored.token) {
    settingsPanel.style.display = "block";
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"],
      });
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () =>
          (globalThis as unknown as { __jobtrailCaptureResult?: ExtractedJob })
            .__jobtrailCaptureResult,
      });
      const data = results[0]?.result as ExtractedJob | undefined;
      if (data) {
        fCompany.value = data.company || "";
        fTitle.value = data.title || "";
        fUrl.value = data.job_url || tab.url || "";
        fLocation.value = data.location || "";
        fDesc.value = data.job_description || "";
        lastSource = data.source || "other";
      }
    } catch {
      fUrl.value = tab.url ?? "";
      fTitle.value = tab.title ?? "";
    }
  }

  checkExistingDuplicate(cfgOrigin.value.trim(), cfgToken.value.trim());
}

saveCfgBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({
    apiOrigin: cfgOrigin.value.trim(),
    token: cfgToken.value.trim(),
  });
  statusMsg.className = "msg ok";
  statusMsg.textContent = "Settings saved.";
});

async function sendCapture(force: boolean) {
  const stored = await chrome.storage.local.get(["apiOrigin", "token"]);
  const apiOrigin = ((stored.apiOrigin as string) || cfgOrigin.value).trim();
  const token = ((stored.token as string) || cfgToken.value).trim();

  if (!token) {
    settingsPanel.style.display = "block";
    statusMsg.className = "msg err";
    statusMsg.textContent = "Set your personal access token first.";
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const payload: Record<string, unknown> = {
    company: fCompany.value.trim(),
    title: fTitle.value.trim(),
    job_url: fUrl.value.trim(),
    location: fLocation.value.trim(),
    job_description: fDesc.value,
    source: lastSource,
    status: fApplied.checked ? "applied" : "wishlist",
    ...(fApplied.checked ? { applied_on: today } : {}),
    force,
  };

  submitBtn.disabled = true;
  forceBtn.style.display = "none";
  chrome.runtime.sendMessage(
    { type: "JOBTRAIL_CAPTURE", apiOrigin, token, payload },
    (resp?: { status: number; data?: { existing_id?: string; error?: { message?: string } }; error?: string }) => {
      submitBtn.disabled = false;
      if (!resp || resp.status === 0) {
        statusMsg.className = "msg err";
        statusMsg.textContent = resp?.error || "Network error";
        return;
      }
      if (resp.status === 201) {
        statusMsg.className = "msg ok";
        statusMsg.textContent = fApplied.checked ? "Saved as Applied!" : "Saved to Wishlist!";
        return;
      }
      if (resp.status === 409) {
        statusMsg.className = "msg err";
        statusMsg.textContent = "Already tracked in JobTrail.";
        forceBtn.style.display = "block";
        return;
      }
      statusMsg.className = "msg err";
      statusMsg.textContent = resp.data?.error?.message || `Error (${resp.status})`;
    },
  );
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  void sendCapture(false);
});

forceBtn.addEventListener("click", () => {
  void sendCapture(true);
});

void init();
