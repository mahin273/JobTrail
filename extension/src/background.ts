chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "JOBTRAIL_CAPTURE") {
    const { apiOrigin, token, payload } = message as {
      apiOrigin: string;
      token: string;
      payload: Record<string, unknown>;
    };
    const base = apiOrigin.replace(/\/+$/, "");
    fetch(`${base}/api/v1/capture`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        sendResponse({ status: res.status, data });
      })
      .catch((err) => {
        sendResponse({ status: 0, error: String(err) });
      });
    return true;
  }
  if (message?.type === "JOBTRAIL_CHECK_DUPLICATE") {
    const { apiOrigin, token, jobUrl, company, title } = message as {
      apiOrigin: string;
      token: string;
      jobUrl?: string;
      company?: string;
      title?: string;
    };
    const base = apiOrigin.replace(/\/+$/, "");
    const sp = new URLSearchParams();
    if (jobUrl) sp.set("job_url", jobUrl);
    if (company) sp.set("company", company);
    if (title) sp.set("title", title);
    fetch(`${base}/api/v1/capture/check?${sp.toString()}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        sendResponse({ status: res.status, data });
      })
      .catch((err) => {
        sendResponse({ status: 0, error: String(err) });
      });
    return true;
  }
  return false;
});
