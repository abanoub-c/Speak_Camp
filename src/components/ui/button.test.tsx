import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "./button";
import { DeltaBadge } from "./badge";

describe("UI primitives", () => {
  it("renders Button in loading state as disabled and aria-busy", () => {
    render(<Button loading>Saving</Button>);
    const btn = screen.getByRole("button", { name: /saving/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("renders direction-aware DeltaBadge for down-is-better metrics", () => {
    render(<DeltaBadge value={-18} better="down" />);
    const badge = screen.getByText("↓ 18%");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("text-accent");
  });
});
