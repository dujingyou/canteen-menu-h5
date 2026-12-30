import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { CropBox } from "../types";
import {
  applyCropDrag,
  CROP_PRESETS,
  RegionCropper,
} from "../components/upload/RegionCropper";

function CropperHarness({
  width,
  height,
  initialBox = CROP_PRESETS.full,
}: {
  width: number;
  height: number;
  initialBox?: CropBox;
}) {
  const [box, setBox] = useState<CropBox>(initialBox);
  return (
    <div>
      <RegionCropper
        imageUrl="blob:mock-menu"
        cropBox={box}
        onChange={setBox}
        imageDimensions={{ width, height }}
      />
      <pre data-testid="box-json">{JSON.stringify(box)}</pre>
    </div>
  );
}

describe("RegionCropper presets, clamping & <900px low-res tip", () => {
  it("switches presets cleanly (full, upper lunch, lower dinner)", () => {
    render(<CropperHarness width={1400} height={1800} />);

    fireEvent.click(screen.getByTestId("crop-preset-upper"));
    expect(JSON.parse(screen.getByTestId("box-json").textContent!)).toEqual(
      CROP_PRESETS.upper
    );

    fireEvent.click(screen.getByTestId("crop-preset-lower"));
    expect(JSON.parse(screen.getByTestId("box-json").textContent!)).toEqual(
      CROP_PRESETS.lower
    );

    fireEvent.click(screen.getByTestId("crop-preset-full"));
    expect(JSON.parse(screen.getByTestId("box-json").textContent!)).toEqual(
      CROP_PRESETS.full
    );
  });

  it("clamps corner drag strictly within [0, 1] with w >= 0.1 and h >= 0.1", () => {
    const start: CropBox = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };

    // Drag NW way past top-left boundary
    const nwOut = applyCropDrag(start, "nw", -0.9, -0.9, 0.1);
    expect(nwOut.x).toBe(0);
    expect(nwOut.y).toBe(0);
    expect(nwOut.x + nwOut.w).toBeLessThanOrEqual(1);
    expect(nwOut.y + nwOut.h).toBeLessThanOrEqual(1);

    // Drag NW past bottom-right corner (should clamp to min 0.1)
    const nwMin = applyCropDrag(start, "nw", 0.9, 0.9, 0.1);
    expect(nwMin.w).toBeGreaterThanOrEqual(0.1);
    expect(nwMin.h).toBeGreaterThanOrEqual(0.1);

    // Drag SE past 1.0 boundary
    const seOut = applyCropDrag(start, "se", 0.9, 0.9, 0.1);
    expect(seOut.x + seOut.w).toBeLessThanOrEqual(1);
    expect(seOut.y + seOut.h).toBeLessThanOrEqual(1);

    // Drag SE inward to minimum size
    const seMin = applyCropDrag(start, "se", -0.9, -0.9, 0.1);
    expect(seMin.w).toBe(0.1);
    expect(seMin.h).toBe(0.1);
  });

  it("displays amber low-res tip when cropped width < 900px and hides when >= 900px", () => {
    const { rerender } = render(
      <CropperHarness
        width={1000}
        height={1200}
        initialBox={{ x: 0.1, y: 0, w: 0.8, h: 1 }}
      />
    );
    expect(screen.getByTestId("crop-dimensions-readout")).toHaveTextContent(
      "800×1200px"
    );
    expect(screen.getByTestId("crop-low-res-tip")).toBeInTheDocument();

    rerender(
      <CropperHarness
        key="hd"
        width={1400}
        height={1800}
        initialBox={{ x: 0, y: 0, w: 0.9, h: 1 }}
      />
    );
    expect(screen.getByTestId("crop-dimensions-readout")).toHaveTextContent(
      "1260×1800px"
    );
    expect(screen.queryByTestId("crop-low-res-tip")).not.toBeInTheDocument();
  });
});
