# JobTrail Browser Extension (MV3)

Manifest V3 extension that extracts job details (`title`, `company`, `location`, `salary_text`, `job_url`, `source`, `jd_snapshot`, `notes`) from active tabs via JSON-LD (`JobPosting`), OpenGraph, and site-specific adapters (LinkedIn, Indeed, Greenhouse, Lever, Ashby, Workday).

## Build

```bash
npm run build -w extension
```

Outputs `extension/dist/{manifest.json,background.js,content.js,popup.html,popup.js}`.

## Load Unpacked

- **Chrome / Edge / Brave**: Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `extension/dist/`.
- **Firefox**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select `extension/dist/manifest.json`.

## Usage

1. Configure your JobTrail web URL (default `http://localhost:5173`) in the popup settings if needed.
2. Open any job posting and click the extension icon (or right-click -> **Save to JobTrail**).
3. Review extracted fields and click **Save & Open JobTrail** to open `/capture?...` in JobTrail where you can submit to `POST /api/v1/capture` (with duplicate-URL detection).
