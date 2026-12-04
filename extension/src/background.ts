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
  return false;
});
