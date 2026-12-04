import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthProvider } from "../features/auth/AuthProvider.js";
import { LandingPage } from "../features/landing/LandingPage.js";

const BASE = "http://localhost:5173";

const server = setupServer(
  http.get(`${BASE}/api/v1/healthz`, () => HttpResponse.json({ status: "ok" })),
  http.post(`${BASE}/api/v1/auth/refresh`, () =>
    HttpResponse.json(
      { error: { code: "unauthorized", message: "No session", request_id: "r1" } },
      { status: 401 },
    ),
  ),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("LandingPage", () => {
  it("renders public hero, interactive preview tabs, workflow steps, and Sign in CTA", async () => {
    render(
      <MemoryRouter initialEntries={["/welcome"]}>
        <AuthProvider>
          <LandingPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("heading", { name: /Track every application\. Miss zero follow-ups\./i }),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: /Calendar & ICS/i }));
    await waitFor(() => {
      expect(screen.getByText("Timezone-aware rounds")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: /3\. Prepare/i }));
    await waitFor(() => {
      expect(
        screen.getByText("Interviews, deadlines, contacts, and resume versions together"),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: /Sign in to workspace/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
