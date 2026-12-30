import type { StudioCopy } from "../types";
import type { ColorKey } from "./mask";
import { rangeFor } from "./range";

type Labels = StudioCopy["pixels"];
export type SampleMode = "include" | "exclude";
export function ColorRange({
  t,
  sample,
  mode,
  choose,
  patch,
}: {
  t: Labels;
  sample: ColorKey;
  mode?: SampleMode;
  choose: (mode?: SampleMode) => void;
  patch: (part: Partial<ColorKey>) => void;
}) {
  const limits = sample.range ?? rangeFor(sample.color);
  const neutral = rangeFor(sample.color).satLow === 0;
  return (
    <>
      <div className="ds-pixel-row">
        {(["include", "exclude"] as const).map((k) => (
          <button
            type="button"
            key={k}
            data-sample={k}
            aria-pressed={mode === k}
            onClick={() => choose(mode === k ? undefined : k)}
          >
            {k === "include" ? t.addSample : t.minusSample}
          </button>
        ))}
      </div>
      {sample.include?.length || sample.exclude?.length ? (
        <div className="ds-pixel-row ds-range-samples">
          {(["include", "exclude"] as const).flatMap((k) =>
            sample[k]?.map((v) => (
              <button
                type="button"
                key={k + v}
                dir="ltr"
                aria-label={t.removeKey + " " + v}
                onClick={() => patch({ [k]: sample[k]?.filter((c) => c !== v) })}
              >
                <i style={{ backgroundColor: v }} />
                {k === "include" ? "+" : "−"} {v} ×
              </button>
            )),
          )}
        </div>
      ) : null}
      <details className="ds-range">
        <summary>
          {t.range}
          {sample.range ? " •" : ""}
        </summary>
        <p>{neutral ? t.neutralRange : t.hueWrap}</p>
        {(["hue", "sat", "light"] as const).map((channel) => {
          const hue = channel === "hue",
            max = hue ? 360 : 100;
          if (hue && neutral) return null;
          const title = hue ? t.hueRange : channel === "sat" ? t.saturation : t.lightness;
          return (
            <fieldset key={channel}>
              <legend>{title}</legend>
              {(["Low", "High"] as const).map((edge) => {
                const field = `${channel}${edge}` as const;
                const low = edge === "Low";
                return (
                  <label key={field}>
                    {low ? t.low : t.high}
                    <input
                      type="range"
                      dir="ltr"
                      min={0}
                      max={max}
                      value={limits[field]}
                      aria-label={title + " " + (low ? t.low : t.high)}
                      data-range={field}
                      onChange={(e) => {
                        const v = e.currentTarget.valueAsNumber;
                        const range = { ...limits, [field]: v };
                        if (!hue && range[`${channel}High`] < range[`${channel}Low`])
                          range[(low ? `${channel}High` : `${channel}Low`) as keyof typeof limits] =
                            v;
                        patch({ range });
                      }}
                    />
                    <bdi dir="ltr">
                      {limits[field]}
                      {hue ? "°" : "%"}
                    </bdi>
                  </label>
                );
              })}
            </fieldset>
          );
        })}
        <button type="button" disabled={!sample.range} onClick={() => patch({ range: undefined })}>
          {t.rangeReset}
        </button>
      </details>
    </>
  );
}
