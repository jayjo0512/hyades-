import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("App", () => {
  it("shows the Hyades name and logo", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Hyades" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Hyades logo" })).toBeTruthy();
  });
});
