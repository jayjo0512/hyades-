import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Clear the screen between tests so one test's buttons don't leak into the next.
afterEach(() => cleanup());
